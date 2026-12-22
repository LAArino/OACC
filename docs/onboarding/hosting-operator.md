<!-- SPDX-FileCopyrightText: 2026 Lluís Alfons Ariño -->
<!-- SPDX-License-Identifier: EUPL-1.2 -->

# Guide E: hosting operator, from an empty server to the pilot

## 0. Who this is for

For the **hosting operator**: the IT team of the institution that installs and runs OACC for an alliance. In the first deployment this is URV for the Aurora alliance [DL 2], with the pilot on `lspurv.urv.cat` (portal) and `auth.lspurv.urv.cat` (Keycloak).

At the end you have the reference Docker Compose deployment of release 0.15 running on one host, with production TLS, an SMTP relay, backups with a passed restore drill, alerting and logs, the organizations seeded and a first alliance admin invited, and a list of what you run every week, month, quarter and year.

This guide is the **ordered path**. The detail lives in three documents, and each step below links to the section that has it:

- [deploy/compose/README.md](../../deploy/compose/README.md) (the Compose README): services, configuration, backups, alerting, logs, production checklist. Its "Quick start" is the local-development one: do not follow it on a production host.
- [docs/production/runbook.md](../production/runbook.md) (the runbook): day-2 operation, in 12 sections.
- [deploy/compose/secrets/README.md](../../deploy/compose/secrets/README.md): the Docker secrets.

The alliance's side of the same work (legal, identity choices, organizations, attributes, administrators) is [Guide A](alliance.md). Where a step needs the alliance, this guide says **Hand over**. Values the URV pilot has not settled yet are collected in [section 5](#5-the-pilot-at-urv-worked-example).

## 1. Day 0: before touching the server

### 1.1 What to ask for and decide

Settle these with the institution's network, mail, identity and security teams and with the alliance before installing. Each answer goes into `.env`, a secret or the runbook.

| Item | What you need | Where it is used |
|---|---|---|
| **Hostnames** | Two DNS names: the portal and the auth host. The auth host must be on the **same registrable domain** as the portal (`portal.example.eu` and `auth.example.eu`, or `auth.lspurv.urv.cat` under `lspurv.urv.cat`), or the admin session cannot survive a page reload ([spec §4](../spec-v4.1.md#4-identity), "Session restore after a reload"). | `OECP_PORTAL_HOST`, `OECP_AUTH_HOST` |
| **DNS records** | Both names pointing at the server. | Compose README, [Production checklist](../../deploy/compose/README.md#production-checklist) item 1 |
| **TLS** | Either ACME (Let's Encrypt) with the TLS-ALPN challenge on port 443, which is what `compose.yaml` prepares (commented *PRODUCTION* block of `traefik`), or certificates issued by the institution (URV issues its own: PEM certificate, PEM intermediate chain and private key; one certificate with both hosts as SAN, or one per host). ACME needs port 443 reachable from Let's Encrypt. | `ACME_EMAIL` and [step 2.4](#24-switch-traefik-to-production-tls), or the files of [step 2.4b](#24b-tls-with-certificates-issued-by-the-institution) |
| **Inbound ports** | 443 for both hosts (users, partners' browsers, the ACME challenge). Port 80 is published by Traefik only to redirect to HTTPS; the TLS-ALPN challenge does not use it. The Compose README asks for both ports free on the host. | `OECP_HTTPS_PORT`, `OECP_HTTP_PORT` (change only behind another proxy: the public URLs assume 443) |
| **Outbound traffic** | From the worker (network `egress`): every partner OEAPI endpoint (`https` on port 443 only, spec §6.2.6) and, once a partner IdP is connected, the federation aggregate (`https://mds.edugain.org/edugain-v2.xml` or the federation's feed). From `api`, `keycloak` and `alertmanager` (network `edge`): the SMTP relay; from Alertmanager also the webhook target, if any. From Traefik: Let's Encrypt (ACME). From `postgres` and `backup`, once repo2 is configured (network `egress`): the second backup site. For building the images on the server: the container registries of the base images (Docker Hub, quay.io), the npm registry (`pnpm install`) and the Debian/PGDG apt repositories (`postgres.Dockerfile`). | [Compose README, network diagram](../../deploy/compose/README.md) |
| **Public outbound IP** | The address the worker's requests leave from. Partners with an OEAPI endpoint put it on their allowlist. | Runbook [§1](../production/runbook.md#1-topology-and-environments); Guide A step 2 item 6 |
| **SMTP relay** | Host, port, STARTTLS or not, and how it authorises the server. Keycloak's realm SMTP has **no authentication** and no implicit TLS (`auth: "false"`, `ssl: "false"` in `realm-oecp.yaml`), so the relay must accept mail from the server by **source address**, on a port with STARTTLS or plain SMTP. The api can also use SMTP AUTH (`OECP_SMTP_USER` + secret `smtp_password`), but Keycloak cannot. Use a sender address (`OECP_SMTP_FROM`) in the institution's own domain: SPF, DKIM and DMARC are then the institution's, nothing has to be published or signed by OACC, and a sender from another domain would fail SPF alignment at many recipients. | `OECP_SMTP_*`; runbook [§7](../production/runbook.md#7-monitoring-and-alerts) "Mail" |
| **Alert recipient** | A mailbox (or on-call address) and/or a webhook. | `OECP_ALERT_EMAIL_TO`, `OECP_ALERT_WEBHOOK_URL` |
| **Keycloak admin networks** | The CIDRs of the operators' networks (for example the institution's VPN range), never the Docker bridge ranges. | `KEYCLOAK_ADMIN_ALLOWLIST` |
| **Second backup site** | An S3/MinIO bucket or an SFTP server away from the host, with an owner. Until it exists every backup lives on the production host. | `.env.pgbackrest`; runbook [§3](../production/runbook.md#3-backups-and-point-in-time-recovery) |
| **Off-host availability probe** | An HTTPS check of the portal and the auth host from outside the host (the institution's monitoring or an external service). Not built into OACC (backlog "Off-host availability probe"). | Runbook §7 "Still manual" |
| **Identity provider** | For each university that will sign in through its own IdP: an exchange of SAML metadata. The alliance side sends the SP entity ID `https://<auth host>/realms/oecp`, the per-IdP descriptor `https://<auth host>/realms/oecp/broker/<alias>/endpoint/descriptor` and the requested attributes (`subject-id` or `pairwise-id`, `mail`, `schacHomeOrganization`, `displayName`, `givenName`, `sn`); it receives the IdP's entity ID, SSO URL and signing certificates. | [step 2.13](#213-connect-an-identity-provider); [identity/keycloak/README.md](../../identity/keycloak/README.md#adding-a-partner-idp) |
| **Offline secrets store** | An access-controlled place for the offline copy of every secret. | Runbook [§2](../production/runbook.md#2-secrets-inventory-and-rotation) |

**Hand over:** the public outbound IP to the alliance (Guide A step 2 item 6), which passes it to the partners.

### 1.2 The host

**Sizing.** One server, physical or virtual, runs the whole stack. The recommendation is the right-hand column; the reasoning is in the [Compose README, Requirements](../../deploy/compose/README.md#requirements).

| Resource | To try it out (core services and the `dev` profile) | Pilot or production (profiles `backup` and `observability`) |
|---|---|---|
| CPU | 2 vCPU | **4 vCPU** |
| Memory | 4 GB | **8 GB** |
| Disk | 20 GB free | **60 GB**, on SSD |

No host of the smaller size has been tried yet, and everything has been built and run on x86-64 only.

What the sizes are based on, measured on 2026-12-15 with the code of release 0.13.0 on a new installation:

| What | Measured | Notes |
|---|---|---|
| Memory at rest, core services | 1.7 GiB | Keycloak 1.0 GiB; Traefik 0.2 GiB; PostgreSQL 0.17 GiB; `api`, `worker`, `web` and Valkey under 0.1 GiB each |
| Memory at rest, profile `observability` | 2.2 GiB | Grafana 0.7 GiB; Alloy 0.5 GiB; OpenTelemetry Collector 0.4 GiB; Loki 0.24 GiB; Prometheus 0.16 GiB |
| Memory at rest, profile `backup` | under 0.01 GiB | |
| **Memory at rest, all of the above** | **3.8 GiB** | Supersedes the 1.7 GiB for the whole stack measured on 2026-10-16 with 0.7.0 |
| Memory peak of the `worker` | about 1 GiB more | While it verifies the eduGAIN aggregate: keep 2 GB free for it (runbook [§9](../production/runbook.md#9-capacity)) |
| CPU at rest | under 3 % of a core per container | The cores are for the image build, the harvests and search under load |
| Disk, images | 7.4 GB | Core services 3.1 GB, `observability` 4.3 GB; the `dev` profile would add 1.2 GB |
| Disk, volumes of a new installation | 0.6 GB | Grows with the 35-day backup window, 90 days of logs and 30 days of metrics |
| Disk, left behind by building each release on the host | 65 GB on the pilot host by 2026-12-15 | Build cache 41 GB and images of earlier releases 24 GB: clean them up after each upgrade (runbook [§11](../production/runbook.md#11-housekeeping-checklist)) |
| Image build (step 2.5) | not measured | The heaviest moment for CPU and memory |

Record the real sizes in runbook [§9](../production/runbook.md#9-capacity) after the first months.

**Operating system.** One Linux host with:

| What | Requirement | Reason or source |
|---|---|---|
| Container runtime | Docker Engine 25+ and Compose v2.24+ | [Compose README, Requirements](../../deploy/compose/README.md#requirements) |
| Tools | `git` and `openssl` | The images are built from the release tag; `openssl` generates the secrets |
| Operator account | A dedicated account that runs the `docker compose` commands | The sources do not specify this account. Access to the Docker daemon is equivalent to root on the host |
| Disk layout | Every named volume lives under Docker's data directory: `postgres_data`, `pgbackrest-repo`, `uploads`, `idp-metadata`, `traefik_acme`, `valkey_data`, and with the profiles `prometheus_data`, `loki_data`, `alloy_data`, `grafana_data`, `alertmanager_data` | Runbook §9 recommends keeping `pgbackrest-repo` on a different disk from `postgres_data` if possible; the sources do not describe how |
| Clock | Synchronised (NTP) | The sources do not mention it, but every schedule is in UTC (backups 02:00, maintenance jobs 00:10 to 05:15), and TOTP codes and SAML assertions depend on the time |
| File ownership: branding | The branding directory and its files readable by **uid 1000** | The `web` container reads them ([branding/README.md](../../deploy/compose/branding/README.md)) |
| File ownership: backup key | An SFTP private key for the second backup site with mode 0600, readable by **uid 999** | `postgres` and `backup` use it ([pgbackrest-repo2.env.example](../../deploy/compose/postgres/pgbackrest-repo2.env.example)) |

Check: `docker version` and `docker compose version` report at least 25 and v2.24.

## 2. Day 1: installation

> **Verified** on 2026-10-16: steps 2.1 to 2.3 and 2.5 to 2.10 were run in this order on a fresh clone of 0.7.0 on a clean Docker host (local hostnames, Traefik's self-signed certificate instead of ACME, images already built), each check as written. Only step 2.4 (ACME) and the second backup site could not be exercised locally. Step 2.4b was exercised on 2026-10-21 with Traefik 3.7.14 and a self-signed test chain (served certificate with and without SNI, chain verifying, read-only mount, renewal with `touch`, mismatched key); the institution's own certificates have not been loaded yet.

Run every command in `deploy/compose` of the checkout, as the operator account. Each step ends with **Check:** lines. Do not go on while one fails.

### 2.1 Check out the release

```sh
git clone https://github.com/LAArino/OACC.git && cd OACC
git checkout v0.15.0          # or the latest release: only the latest minor is supported
cd deploy/compose
```

Clone the whole repository: `compose.yaml` builds from the repository root and mounts `identity/keycloak`. Images are not published yet: you build them on the server from the tag ([RELEASING.md](../RELEASING.md#support-policy)).

Check: `git describe --tags` prints `v0.15.0`.

### 2.2 Write `.env`

```sh
cp .env.example .env
```

Every variable is documented in `.env.example`. Set these, and leave every other line as it is:

| Group | Variables |
|---|---|
| Hosts | `OECP_PORTAL_HOST`, `OECP_AUTH_HOST` (the ports stay 80 and 443); `OECP_ENVIRONMENT=production` (shown in telemetry and alerts) |
| TLS | `ACME_EMAIL` (the ACME account contact) |
| Images | `OECP_IMAGE_TAG=0.15.0` (the release you checked out; default `dev`); `OECP_GIT_COMMIT` (e.g. `git rev-parse --short HEAD`) |
| Keycloak | `KEYCLOAK_ADMIN_ALLOWLIST` (operators' networks only); `OECP_REALM_DISPLAY_NAME` (login page) |
| Portal | `OECP_ALLIANCE_NAME`; the branding variables come in [step 2.11](#211-branding) |
| Mail | `OECP_SMTP_HOST`, `OECP_SMTP_PORT`, `OECP_SMTP_FROM`, `OECP_SMTP_STARTTLS` (`true`, the default, requires the relay to offer STARTTLS; `false` for a relay without TLS); for SMTP AUTH of the api: `OECP_SMTP_USER`, `OECP_SMTP_PASSWORD_FILE=/run/secrets/smtp_password` and the secret `smtp_password` uncommented in `compose.yaml` (both the `x-oecp-backend-secrets` list and the top-level `secrets:`); the api refuses one without the other. `OECP_MAIL_LOG_LINKS=false` |
| Profiles | `COMPOSE_PROFILES=backup,observability` (add the line: plain `docker compose` commands then include both profiles) |
| Alerting | `OECP_ALERT_EMAIL_TO` and/or `OECP_ALERT_WEBHOOK_URL`; `OECP_ALERT_SMTP_*` only if alert mail uses another relay than the application's; `OECP_ALERT_SMTP_USER` with `OECP_ALERT_SMTP_PASSWORD_FILE=/run/secrets/alert_smtp_password` and the secret `alert_smtp_password` uncommented, for SMTP AUTH |
| Backups | `OECP_WAL_ARCHIVE=auto` for now (`on` in [step 2.9](#29-backups)); `OECP_BACKUP_TIME`, `OECP_BACKUP_FULL_DAY`, `OECP_BACKUP_UPLOADS_RETENTION_DAYS`, `OECP_BACKUP_CATCHUP_HOURS` keep their defaults unless decided otherwise |
| Logs | `OECP_LOG_MAX_SIZE`, `OECP_LOG_MAX_FILE`, `OECP_TRAEFIK_LOG_MAX_SIZE`, `OECP_TRAEFIK_LOG_MAX_FILE`: the defaults are fine with Loki ([step 2.10](#210-alerting-and-logs)); `OECP_TRAEFIK_ACCESS_LOG=false` unless the alliance decides otherwise (30 days at most); `OECP_LOG_CLIENT_ADDRESSES=false` |

Keep these at their defaults, which are the production values: `OECP_ALLOW_INSECURE_PARTNER_HTTP=false`, `OECP_PUBLISH_RULE=warn`, `OECP_DORMANCY_DRY_RUN=true`, `OECP_ACCOUNT_CLEANUP_DRY_RUN=true` (the alliance decides when to change the last three: Guide A [step 9](alliance.md#9-operate), [DL 26]), `NUXT_CSP_MODE=enforce`. Leave `OECP_IDP_METADATA_*` empty until a partner IdP is connected (Guide A [step 3](alliance.md#3-identity)), and the `EXAMPLE_PARTNER_IDP_*` placeholders as they are (a disabled template).

**Never in production:** the `dev` profile (the four commented lines `COMPOSE_PROFILES=dev`, `OECP_SMTP_HOST=mailpit`, `OECP_SMTP_PORT=1025`, `OECP_SMTP_STARTTLS=false` stay commented; they come after the real `OECP_SMTP_*` lines, and the last definition wins), `OECP_DEV_IDP_ENABLED=true`, `OECP_MAIL_LOG_LINKS=true`, `OECP_ALLOW_INSECURE_PARTNER_HTTP=true`. The remaining development variables (`MAILPIT_PORT`, `OECP_DEV_IDP_PORT`, `OEAPI_MOCK_*`) are read only by `dev` services.

Check:

- `docker compose config --quiet` prints nothing and exits 0 (it fails on a missing `OECP_PORTAL_HOST` or `OECP_AUTH_HOST`).
- `docker compose config --services` lists `backup`, `alertmanager`, `grafana`, `loki`, `alloy` and **not** `mailpit`, `oeapi-mock` or `test-saml-idp`.
- `grep -nE '^(COMPOSE_PROFILES|OECP_SMTP_HOST|OECP_MAIL_LOG_LINKS|OECP_ALLOW_INSECURE_PARTNER_HTTP|OECP_DEV_IDP_ENABLED)=' .env` shows one line each with the production value (no `OECP_DEV_IDP_ENABLED` line at all).

### 2.3 Create the secrets

Generate them on the server with the commands of [secrets/README.md, "Create them"](../../deploy/compose/secrets/README.md#create-them): six random passwords (`openssl rand -hex 32`), the master key `oecp_master_key` (`openssl rand -base64 32`) and the four SAML key-pair files `keycloak_saml_sig_key`, `keycloak_saml_sig_cert`, `keycloak_saml_enc_key` and `keycloak_saml_enc_cert` (`bash ../../tools/scripts/gen-saml-keys.sh --dir secrets`: RSA 3072, certificates valid 10 years, one line of base64 each; they become the realm's SAML signing and encryption keys, so the SP certificates registered at the federation do not depend on the server and survive a reinstall; if the SP metadata was already prepared with the same script before the server existed, copy those four files here instead of generating new ones), with **no trailing newline**, directory mode 700, files mode 644 (or, on a shared host, owned by the container uids 999 and 1000 or a dedicated group). Add the optional ones you need, in the same way: `smtp_password`, `alert_smtp_password`; the repo2 secrets come in step 2.9.

Check:

- `ls -l secrets/` shows the eleven files `postgres_superuser_password`, `oecp_db_password`, `keycloak_db_password`, `keycloak_admin_password`, `oecp_backend_client_secret`, `oecp_master_key`, `grafana_admin_password` and `keycloak_saml_sig_key`, `keycloak_saml_sig_cert`, `keycloak_saml_enc_key`, `keycloak_saml_enc_cert`.
- `git status --short --ignored .` lists `.env` and the secrets as ignored (`!!`).
- An offline, access-controlled copy of **every** secret exists (runbook [§2](../production/runbook.md#2-secrets-inventory-and-rotation)). Without `oecp_master_key` the stored partner credentials cannot be decrypted; without the four `keycloak_saml_*` files a reinstall changes the SAML certificates registered at the federation.

### 2.4 Switch Traefik to production TLS

This step is the ACME (Let's Encrypt) path. With certificates issued by the institution, do items 2 and the load-balancer paragraph here, and [step 2.4b](#24b-tls-with-certificates-issued-by-the-institution) in place of items 1 and 3.

Edit the `traefik` service in `compose.yaml` as its *PRODUCTION* comment says ([Production checklist](../../deploy/compose/README.md#production-checklist) item 1):

1. Uncomment the four flags `--certificatesresolvers.le.acme.email`, `…acme.storage`, `…acme.tlschallenge` and `--entrypoints.websecure.http.tls.certresolver=le` (ACME account, storage on the volume `traefik_acme`, TLS-ALPN challenge, a certificate for every router).
2. Remove `--api.insecure=true` and the dashboard port `127.0.0.1:${TRAEFIK_DASHBOARD_PORT:-8080}:8080`.
3. Make the portal's ACME certificate Traefik's **default** one, so that the in-host TLS probe (no SNI) watches it. Traefik takes these as labels on its own service:

   ```yaml
   labels:
     traefik.tls.stores.default.defaultgeneratedcert.resolver: le
     traefik.tls.stores.default.defaultgeneratedcert.domain.main: ${OECP_PORTAL_HOST}
   ```

   The sources give the two labels but no complete example: they do not say whether Traefik, which runs with `--providers.docker.exposedbydefault=false`, also needs `traefik.enable` on its own service to read them. The check in step 2.10 tells you whether it worked.

If a load balancer fronts Traefik, also set `--entrypoints.websecure.forwardedheaders.trustedips` and the rate limits' `ipStrategy` (comments in `compose.yaml` and `traefik/dynamic/middlewares.yaml`), so that rate limits and the admin allowlist see the client address. Consider a Docker socket proxy for Traefik instead of the raw socket (checklist item 1).

Check: `docker compose config --quiet` still passes. The certificates themselves are checked after the first start.

### 2.4b TLS with certificates issued by the institution

Use this **instead of** the ACME flags and labels of step 2.4 (items 1 and 3 stay commented; item 2, removing `--api.insecure` and the dashboard port, and the load-balancer paragraph still apply). It is the path for a host whose institution issues its own server certificates, as URV does for `lspurv.urv.cat` and `auth.lspurv.urv.cat`, and for a host that Let's Encrypt cannot reach. Do not enable both: ACME and these files for the same names would compete.

Most issuing teams ask for a **certificate signing request (CSR)** rather than issuing a key for you, so that the private key never leaves the host. Generate both on the host, in `deploy/compose`, with the portal as common name and both hosts as subject alternative names (SAN):

```sh
openssl req -new -newkey rsa:3072 -nodes -keyout tls/portal.key.pem -out tls/portal.csr \
  -subj "/C=<country>/O=<institution>/CN=<portal host>" \
  -addext "subjectAltName=DNS:<portal host>,DNS:<auth host>"
chmod 600 tls/portal.key.pem
openssl req -in tls/portal.csr -noout -subject -text | grep -E 'Subject:|DNS:'   # both names present
```

Send **only** the `.csr` file; the key stays in `tls/` and goes into the offline copy of the secrets. If the team issues one certificate per host, generate a second pair (`auth.key.pem`, `auth.csr`) the same way. Ask for the certificate as PEM together with the intermediate chain as PEM (a "bundle" file with the leaf first is ideal; a bundle that ends with the self-signed root is not wrong, but the root is not served, see below). They may issue **one certificate** with both hosts as SAN or **two**, one per host. The files and their roles, in `deploy/compose/tls/` ([its README](../../deploy/compose/tls/README.md)):

| File | Content |
|---|---|
| `portal.fullchain.pem` | The portal certificate **first**, then the intermediate certificate(s) in order, root left out. With a single SAN certificate this is the only certificate file |
| `portal.key.pem` | Its private key, PEM, unencrypted |
| `auth.fullchain.pem`, `auth.key.pem` | Only with two certificates: the auth host's pair, same layout |

1. **Drop the files in and lock them down.** If the chain came as separate files: `cat portal.crt intermediate.pem > tls/portal.fullchain.pem`. Then, in `deploy/compose`:

   ```sh
   sudo chown -R root:root tls && sudo chmod 700 tls
   sudo chmod 600 tls/portal.key.pem && sudo chmod 644 tls/portal.fullchain.pem   # and the auth pair, if any
   ```

   Name the files explicitly: once the directory is `700` and root's, your own shell can no longer expand `tls/*.key.pem`, and `chmod` fails with "No such file or directory". From here on, listing `tls/` needs `sudo`.

   Traefik runs as root in its container and mounts the directory **read-only**; nobody else needs to read the keys. The directory is git-ignored (only its README is tracked): never commit or e-mail a key; keep an offline copy with the other secrets (runbook [§2](../production/runbook.md#2-secrets-inventory-and-rotation)).
2. **Check them before Traefik sees them.** For each certificate file:

   ```sh
   openssl x509 -in tls/portal.fullchain.pem -noout -dates -subject -ext subjectAltName
   ```

   `notAfter` is the expiry, and the SAN list must contain the exact host names (`lspurv.urv.cat` and `auth.lspurv.urv.cat`; with two certificates, each file its own name). The chain must be in order, leaf first:

   ```sh
   openssl crl2pkcs7 -nocrl -certfile tls/portal.fullchain.pem | openssl pkcs7 -print_certs -noout
   ```

   prints the leaf's `subject=` first and the next block's `subject=` equals the previous `issuer=`. The key must belong to the certificate (the two digests are equal; a mismatch makes Traefik serve **no** certificate, see below):

   ```sh
   openssl x509 -in tls/portal.fullchain.pem -noout -pubkey | openssl sha256
   openssl pkey -in tls/portal.key.pem -pubout | openssl sha256
   ```
3. **Tell Traefik about them.** `cp traefik/dynamic/tls.yaml.example traefik/dynamic/tls.yaml` (git-ignored). With two certificates, uncomment the second pair in it. It lists the certificates and sets the **portal certificate as Traefik's default**, so the in-host TLS probe, which sends no SNI, watches it (step 2.10). Directory elsewhere: `OECP_TLS_DIR` in `.env`.
4. **Start.** `docker compose config --quiet`, then `docker compose up -d traefik` (needed once: the new bind mount is created with the container).

Check:

- `docker compose logs traefik | grep -E 'ERR'` shows nothing about certificates (a wrong file shows `Unable to parse certificate` or `failed to load X509 key pair`).
- From any machine, without `-k`: `openssl s_client -connect <host>:443 -servername <host> </dev/null 2>/dev/null | openssl x509 -noout -subject -issuer -dates`, for the portal host **and** the auth host, shows the institution's issuer and the new dates; `curl -sSI https://<host>/` verifies (the institution's root must be in the machine's trust store). Add `-noservername` instead of `-servername` to see the default certificate: it must be the portal's.

**Reload on renewal.** Traefik's file provider watches `traefik/dynamic/` (`--providers.file.watch=true`) and re-reads `tls.yaml` when that file changes, with no restart. It does **not** watch the PEM files that `tls.yaml` points to: if you only replace them, Traefik keeps serving the old certificate. After replacing them, `touch traefik/dynamic/tls.yaml` makes it re-read them (a few seconds). Observed with Traefik 3.7.14 on 2026-10-21: replacing the PEM files alone left the old certificate in place; after `touch` the new one was served on the next handshake. And with a key that does not match the new certificate, Traefik logged `failed to load X509 key pair: tls: private key does not match public key` and then **served no certificate** on the default store: every connection failed until the right key was in place. Hence the checks of item 2 **before** the `touch`.

**Renewal** (institution-issued certificates are short-lived: the one URV obtained for the pilot through GÉANT TCS in November 2026 is valid for 198 days, not a year, so plan on two renewals a year; the alert `OecpTlsCertificateExpiring` fires at 21 and 7 days). Each renewal is a new CSR as above, unless the issuer re-uses the key of the previous one. The full procedure with rollback is runbook [§6, Certificate renewal (institution-issued)](../production/runbook.md#certificate-renewal-institution-issued). In short: request the new certificate about two months ahead; keep a copy of the current `tls/`; write the new `*.fullchain.pem` (and `*.key.pem` if the key changed) under the same names; repeat the checks of item 2; `touch traefik/dynamic/tls.yaml`; verify what is served for both hosts; confirm the alert clears at the next probe (1 minute). Write the new `notAfter` into the calendar.

### 2.5 First start

```sh
docker compose up -d --build --wait
docker compose ps -a keycloak-config --format '{{.Status}}'   # Exited (0): realm applied
docker compose logs keycloak-config | grep -i import          # the realm file imported, no error
```

The first run builds the images (`oecp/api`, `oecp/web`, `oecp/keycloak`, `oecp/postgres`) and, with `COMPOSE_PROFILES`, also starts `backup` and the monitoring stack.

Check:

- `docker compose ps` shows every long-running service *healthy* (or running, for those without a healthcheck) and `keycloak-config` exited with 0 (`Exited (0)` in the status above; `docker compose wait keycloak-config` is not a reliable check: on Compose v2.27 it fails with "no containers for project" once the one-shot container has exited). The `grep -i import` shows the realm file imported and no error. If the api restarts, read `docker compose logs api`: an empty `OECP_SMTP_HOST` stops it in production.
- `docker compose logs traefik | grep -i acme` shows no error (with institution certificates: `grep -E 'ERR'`, see 2.4b); `https://<portal host>/` and `https://<auth host>/` present a valid certificate in a browser (no warning).
- Problems: [Compose README, Troubleshooting](../../deploy/compose/README.md#troubleshooting).

### 2.6 Database schema and seeds

```sh
docker compose run --rm api pnpm db:migrate
```

Then the organizations and the attribute definitions. Their content belongs to the alliance (Guide A [step 4](alliance.md#4-seed-the-organizations) and [step 5](alliance.md#5-define-the-course-attributes)): get the reviewed files from it and run the commands of those steps, `--dry-run` first. For Aurora, copy `apps/api/db/seed/organizations.aurora.json` to `deploy/compose/organizations.alliance.json`; the Aurora file sets `keycloak_idp_alias` to the slug for the partners, so in your copy set it to `null` for every university whose IdP is not connected yet (Guide A step 3), or invitations to its administrators are refused. The default attribute file is the Aurora list; any other alliance passes its own with `--file`.

**Competence frameworks (optional).** The release ships six framework files (`greencomp.json`, `digcomp.json`, `researchcomp.json`, `rmcomp.json`, `entrecomp.json` and `lifecomp.json`) in `apps/api/db/frameworks/` inside the api image ([README of the files](../../apps/api/db/frameworks/README.md)). **Nothing is loaded by the migration, at start-up or by an upgrade**: the alliance decides which frameworks it wants (Guide A [step 5a](alliance.md#5a-choose-the-competence-frameworks)) and you load them, a trial run first (it validates the file, writes nothing and prints what would change); [Loading a competence framework](../guides/competence-frameworks.md) has three worked examples, with the output of each step:

```sh
docker compose run --rm -T api node dist/cli.js import-competence-framework \
  --file db/frameworks/greencomp.json --dry-run
docker compose run --rm -T api node dist/cli.js import-competence-framework \
  --file db/frameworks/greencomp.json
```

After the first import the framework exists but is switched off; an alliance administrator enables it in the *Competence frameworks* page, not you. Importing the same file again changes no term and no tag, and the command runs in one transaction. A **file of the alliance's own** is private material, never in the repository: keep it next to the other seed files in `deploy/compose` and mount it read-only, as for the organizations and the images, giving the path inside the container:

```sh
docker compose run --rm -T -v "$PWD/framework.alliance.json:/seed/framework.json:ro" \
  api node dist/cli.js import-competence-framework --file /seed/framework.json --dry-run
```

Exit codes: `0` loaded, or a trial run (`--dry-run`) of a file that could be loaded; `1` the file cannot be read or is not a valid framework file, or a database error; `2` refused, with nothing written and every reason printed; `64` invalid command line. The command refuses when a term URI already belongs to another term that stays in the database (of another framework, or one of this framework that the file no longer has), when a file with the **same `version`** as the one loaded differs in more than labels, descriptions and order (use a new version string whenever terms are added, removed or moved), and when terms that courses are tagged with would become **obsolete**. For the last case run the trial run first: it is not refused, it lists each such term with the number of courses, the first of them and the replacements the file names, and it says that the import will need `--confirm-obsolete`. Pass the report to the alliance, and repeat without `--dry-run` and with `--confirm-obsolete` only when the alliance agrees. Terms nobody uses become obsolete without it, and a term is never deleted.

**ESCO** has its own command, because it is not in the repository: you download the Commission's CSV package, one per language, unzip it in a folder outside version control, and import the collections and languages the alliance has chosen ([the package, the collections and the output](../guides/competence-frameworks.md#example-3-esco-imported-from-the-official-package)):

```sh
docker compose run --rm -T -v "$PWD/esco:/esco:ro" api node dist/cli.js import-esco \
  --dir /esco --esco-version 1.2.1 --collections digital,green --languages en,es --dry-run
```

The rules, the exit codes and `--confirm-obsolete` are the same, with one difference: with the same ESCO version the command may be repeated with other collections or languages, and what is no longer in the list becomes obsolete.

A deployment for demonstration or testing can seed the fictional `apps/api/db/seed/organizations.example.json` (with the default attribute file) and upload the CSV pairs of [docs/data/example-alliance-2026-27](../data/example-alliance-2026-27/README.md).

**Course images (optional).** Once the courses exist (uploaded through the CSV console), a folder of images can be loaded in one go, for the example alliance or for a real alliance's own material, without the web form and without a public URL. Put the files and an `images.csv` in one folder (UTF-8; `course_code` and `file` are required, `file` is relative to the folder; `alt_en` is required unless `decorative` is `true`; `decorative` defaults to `false`; `credit` is optional; each text at most 300 characters):

```csv
course_code,file,alt_en,decorative,credit
MATH101,math101.jpg,"A lecture hall seen from the back",,"Photo: A. Smith, CC BY 4.0"
ART200,art200.png,,true,
```

The command reads the folder from inside the container, so mount it read-only; run the dry run first (it decodes every file and checks every code, and writes nothing), then the same command without `--dry-run`:

```sh
docker compose run --rm -T -v "$PWD/images:/seed/images:ro" api \
  node dist/cli.js import-course-images --org <slug> --dir /seed/images --dry-run
```

Courses are looked up by course code (`ext_id`) among the courses of the organization `--org`, as in a CSV upload. One line is printed per row (`set`, `replaced`, `unchanged` or `error`, with `would set` and `would replace` in a dry run); a bad line (unknown code, missing or invalid file, missing alt text) is reported and the others still go on, and the exit code is 1 if any line failed. The command is idempotent: a second run reports `unchanged` for every image whose content, English alt text, decorative flag and credit are as stored. It uses the pipeline of the web form (≤ 5 MiB; JPEG, PNG or WebP; ≤ 40 megapixels; re-encoded to WebP without metadata) and audits each change as `course.image_set` by `system:cli`. The rules of [decision 27](../decisions-log.md) apply to what you load: the partner holds the rights to each image, no identifiable people, and a meaningful English alt text (or `decorative`). Without `images.csv` the command refuses to run: alt text cannot be derived from a file name.

Check:

- `docker compose run --rm api pnpm db:migrate` run a second time prints only `Migrations complete!` (no migration name: nothing was pending).
- The dry runs list exactly the organizations and attributes the alliance approved; the real runs exit 0.
- `curl -s https://<portal host>/api/public/v1/reference | jq '.organizations[].slug'` lists the seeded slugs.
- After a framework is loaded **and** an alliance administrator has enabled it, `curl -s https://<portal host>/api/public/v1/reference | jq '.competence_frameworks[].key'` lists its key (the public reference changes within five minutes of the switch).

### 2.7 The first alliance admin

```sh
docker compose run --rm -T api node dist/cli.js bootstrap-alliance-admin \
  --email <named Foundation person> --org aurora --ttl-hours 48
```

The command prints an invitation link (24 hours by default, at most 168) and works only while no alliance admin exists or is invited. It does **not** e-mail the link; Keycloak separately e-mails a password and TOTP set-up link (Guide A [step 6](alliance.md#6-bootstrap-the-first-alliance-admin)).

**Hand over:** the link to that person over a trusted channel, never by plain e-mail. The new admin invites a second alliance admin and then the partner admins (Guide A step 8).

Check: the Keycloak set-up e-mail arrives (the first proof that the relay accepts Keycloak's mail; if the command prints `No set-password e-mail was sent; check the realm SMTP settings or send it from the Keycloak admin console.`, see [Keycloak "Failed to send email"](../../deploy/compose/README.md#troubleshooting)); the person signs in at `https://<portal host>/en/admin` and the page shows the alliance administration screens.

![The Keycloak "Update Your Account" e-mail as it arrives, here caught by Mailpit on the development stack: sender, the named person as recipient, the Update Password and Configure OTP actions, the account update link and the two-day expiry](../images/ops-setup-email.png)

What the new admin sees after signing in is the dashboard of the [alliance administrator manual](../manuals/alliance-admin.md) (`manual-dashboard.png`): *Your account*, the organization list and the *Alliance administration* tiles.

### 2.8 Smoke test

The [smoke test of the Compose README](../../deploy/compose/README.md#smoke-test), with your hosts and without `-k` (the certificate must now verify):

```sh
PORTAL=lspurv.urv.cat AUTH=auth.lspurv.urv.cat     # your OECP_PORTAL_HOST and OECP_AUTH_HOST
curl -s -o /dev/null -w '%{http_code} %{redirect_url}\n' "https://$PORTAL/"     # 302 → /en
curl -s "https://$PORTAL/en" | grep -o '<html[^>]*>'                           # lang="en", no Set-Cookie
curl -s -i "https://$PORTAL/oeapi/v5/courses?pageSize=1" | head -1             # 200, OEAPI v5 envelope
curl -s -i "https://$PORTAL/api/admin/v1/me" | grep -i www-authenticate        # 401, WWW-Authenticate: Bearer
curl -s "https://$AUTH/realms/oecp/.well-known/openid-configuration" | grep -o '"issuer":"[^"]*"'
# → "issuer":"https://auth.lspurv.urv.cat/realms/oecp"
```

Check: every line gives the expected answer; the issuer is exactly `https://<auth host>/realms/oecp` (otherwise the api rejects every token).

### 2.9 Backups

Details: [Compose README, Backups](../../deploy/compose/README.md#backups-profile-backup) and runbook [§3](../production/runbook.md#3-backups-and-point-in-time-recovery). With `COMPOSE_PROFILES=backup` the `backup` service started in step 2.5: it created the stanza `oecp`, ran `check` and took a full backup at once because the repository was empty.

```sh
docker compose exec backup pgbackrest --stanza=oecp info          # the first full backup
docker compose exec backup oecp-backup backup full                # a fresh full, now that the seeds are in
docker compose exec postgres psql -U postgres -c 'SELECT * FROM pg_stat_archiver'
```

Then set `OECP_WAL_ARCHIVE=on` in `.env` and recreate PostgreSQL with `docker compose up -d postgres`: a failing archive then keeps WAL and raises `OecpWalArchivingFailing` instead of dropping segments.

**Second site.** Copy `postgres/pgbackrest-repo2.env.example` to `.env.pgbackrest` and follow its four steps: one block (S3/MinIO or SFTP), always encrypted (`pgbackrest_repo2_cipher_pass`, `openssl rand -base64 48`, kept with the offline secrets: without it repo2 cannot be restored), the `egress` network for `postgres` and `backup`, `stanza-create`, `check`, a first full backup on repo2. pgBackRest does not copy the uploads archives (`uploads/` of the volume `pgbackrest-repo`): set up that copy with your own tooling.

**Restore drill**, before go-live (runbook [§4](../production/runbook.md#4-restore-drill)):

```sh
scripts/restore-drill.sh | tee "drill-$(date -u +%F).txt"
scripts/restore-drill.sh --repo 2 --env-file .env.pgbackrest     # once repo2 exists
```

Check:

- `pgbackrest info` lists a full backup; `docker compose logs --since 24h backup | grep -E 'ERROR|WARN'` is empty.
- After `OECP_WAL_ARCHIVE=on`, `pg_stat_archiver` shows `last_archived_wal` advancing and no new `last_failed_wal`.
- The drill ends with PASS and exit status 0; file its report where runbook §4 says (`[TO COMPLETE]`).

### 2.10 Alerting and logs

Details: [Compose README, Alerting](../../deploy/compose/README.md#alerting) and [Log retention](../../deploy/compose/README.md#log-retention); runbook [§7](../production/runbook.md#7-monitoring-and-alerts) and [§10](../production/runbook.md#10-log-and-data-retention).

```sh
docker compose --profile observability exec alertmanager amtool --alertmanager.url=http://127.0.0.1:9093 \
  alert add OecpTestAlert severity=warning component=monitoring   # delivery test
docker compose exec prometheus wget -qO- localhost:9090/api/v1/alerts
docker compose exec prometheus wget -qO- 'localhost:9090/api/v1/query?query=probe_ssl_earliest_cert_expiry'
```

Grafana listens on `127.0.0.1:3001` and Alertmanager on `127.0.0.1:9093` of the server only (Grafana: user `admin`, password in `secrets/grafana_admin_password`). Reach both from your workstation with one SSH port forward, and leave it open while you work:

```sh
ssh -N -L 3001:127.0.0.1:3001 -L 9093:127.0.0.1:9093 <operator>@<host>
# Grafana: http://127.0.0.1:3001    Alertmanager: http://127.0.0.1:9093
```

The "View In Alertmanager" button of an alert mail points at `http://127.0.0.1:9093` (Alertmanager's `--web.external-url`), so it opens only while this tunnel is up. If you change `ALERTMANAGER_PORT` or `GRAFANA_PORT` in `.env`, use the same numbers on the local side.

Check:

- The test alert reaches `OECP_ALERT_EMAIL_TO` (and/or the webhook).
- No alert is firing that you cannot explain from runbook §7.
- The TLS probe reports the expiry of the portal certificate (ACME or institution-issued), not of Traefik's self-generated one: the *Certificates* row of the dashboard *OECP overview* shows it. If not, the default-certificate labels of step 2.4, or `defaultCertificate` in `traefik/dynamic/tls.yaml` (step 2.4b), are not in effect.
- The dashboard *OECP logs* shows recent lines for every service (else `docker compose logs alloy docker-socket-proxy loki`). Loki keeps the Traefik access log 30 days and everything else 90 days; the json-file sizes of step 2.2 only need to bridge an outage. Record the chosen sizes in runbook §10.

![The Alertmanager delivery test as it arrives: subject "[OECP local] FIRING:1 OecpTestAlert (warning)", one firing alert with its labels alertname, component and severity, and the View In Alertmanager button; caught by Mailpit on the development stack](../images/ops-alert-email.png)

![Grafana dashboard "OECP overview": Status row with api and worker up and ready, backup ages and firing alerts, then the HTTP, Harvests, Maintenance jobs and Backups rows, and the Certificates row with the days to IdP and TLS certificate expiry at the bottom](../images/ops-grafana-overview.png)

### 2.11 Branding

Optional. Put the alliance's header image and logo (the alliance holds their rights; for Aurora [DL 25]) in `branding/` (or `OECP_BRANDING_DIR`), readable by uid 1000, with the file names, sizes and variables of [branding/README.md](../../deploy/compose/branding/README.md); then `docker compose up -d web`. Partner logos (`partner-<slug>.svg`, `.png` or `.webp`) need no variable and the favicon is set with `OECP_FAVICON_IMAGE`; `curl -s "https://$PORTAL/branding/index.json"` lists the files the portal sees.

The same directory holds the two legal texts the alliance supplies, `privacy.en.md` and `accessibility.en.md` (and `privacy.<lang>.md`, `accessibility.<lang>.md` for other languages; English is the fallback), since 0.11.0 the portal serves them at `/en/privacy` and `/en/accessibility` and shows the footer links only once the English file exists, so both pages answer 404 until the alliance publishes them. The alliance writes them ([production documents](../production/README.md)); you copy them in and run `docker compose up -d web`.

Check: `curl -sI "https://$PORTAL/branding/<file>" | head -1` answers 200 for each file, and the home page shows the image and logo.

![Home page of the public portal with the deployment branding in place: the alliance logo in the header, the header image above the search box, the course count and the quick links by field and by university](../images/public-home.png)

### 2.12 Keycloak admin console

The admin console (`/admin`) and the `master` realm are reachable only from `KEYCLOAK_ADMIN_ALLOWLIST` ([Compose README, Keycloak admin allowlist](../../deploy/compose/README.md#keycloak-admin-allowlist)). Changing the value recreates `keycloak`.

The `master` realm has one account that is not a person: `KEYCLOAK_ADMIN_USER` (default `admin`), created at first start from `secrets/keycloak_admin_password`. It is the **configuration service account**: `keycloak-config` signs in with it on every `docker compose up` to re-apply `realm-oecp.yaml`, so it cannot carry MFA and must not be deleted (Keycloak's console labels it "temporary" because it was created by the bootstrap variables; that label is harmless here). Keep its password only in the secret file, rotate it with the procedure of [secrets/README.md, Rotation](../../deploy/compose/secrets/README.md#rotation), and rely on the allowlist to keep the console off the Internet. For the people who need the console, create separate permanent `master` administrators with MFA (checklist item 3) and never share the service account.

![Keycloak admin console, master realm, Users list: the single admin account with a warning icon and no e-mail, and the yellow banner "You are logged in as a temporary admin user. To harden security, create a permanent admin account and delete the temporary one."](../images/ops-keycloak-admin-console.png)

The banner is Keycloak's advice for a human bootstrap account. Here the account is the service account, so create the permanent administrators it asks for but do **not** delete this one.

Check:

- From an allowlisted network, `https://<auth host>/admin/` opens the console. The sign-in is the `master` realm's service account: user `admin` (`KEYCLOAK_ADMIN_USER`) and the password in `secrets/keycloak_admin_password`. An OACC administrator account (alliance or partner admin) does not work here: those users live in the `oecp` realm.
- From outside it, `curl -s -o /dev/null -w '%{http_code}\n' "https://$AUTH/admin/"` and the same for `/realms/master/` print 403, while `/realms/oecp/.well-known/openid-configuration` answers 200.
- After creating the human administrators and rotating the service account's password, `docker compose run --rm keycloak-config` still exits 0.

### 2.13 Connect an identity provider

Local accounts (alias `null`, step 2.6) are the permanent mode of a university outside eduGAIN, and the interim mode of one in eduGAIN until its IdP is connected and tested ([sign-in paths](identity-paths.md)). When the federation offers a proxy IdP (SIR2 for Spanish institutions), the alliance may connect that single IdP instead of one per university; this is pending for Aurora (proof of concept against the SIR2 test gateway, see the SIR2 paragraph after sub-step 2). To connect one (procedure: [identity/keycloak/README.md, "Adding a partner IdP"](../../identity/keycloak/README.md#adding-a-partner-idp); runbook [§6](../production/runbook.md#6-identity-operations)):

1. **Send** the institution's identity team the SP entity ID `https://<auth host>/realms/oecp`, the descriptor `https://<auth host>/realms/oecp/broker/<alias>/endpoint/descriptor` (alias = organization slug; it lists that IdP's assertion consumer service and the realm's signing and encryption certificates) and the attributes of Day 0. Assertions must be signed and encrypted. The combined multi-ACS metadata for the federation registration (SIR/RedIRIS for Aurora [DL 15]) is produced by `tools/scripts/sp-metadata.mjs` ([identity/keycloak/scripts/sp-metadata.md](../../identity/keycloak/scripts/sp-metadata.md)); it needs the SAML key pairs of step 2.3 (not the server), so it can be sent to the institution's identity team **before the server has DNS and TLS**, which lets the (slow) federation registration run in parallel with the installation.

   ```sh
   bash tools/scripts/gen-saml-keys.sh                 # once; skip if step 2.3 already created the four files
   cp identity/keycloak/sp-metadata.config.example.yaml identity/keycloak/sp-metadata.config.yaml
   $EDITOR identity/keycloak/sp-metadata.config.yaml  # organization, technical/support/security contacts, display names, logo, privacy URL
   node tools/scripts/sp-metadata.mjs --auth-host "$AUTH" --out sp-metadata.xml
   ```

   Send `sp-metadata.xml` for the registration (SIR/RedIRIS for Aurora); commit `identity/keycloak/sp-metadata.indexes.json` if it changed. The file lists one assertion consumer service per IdP alias, with a stable index, and also those named in `reserveAliases` of the config (`urv` in the example) so that the first registration already covers the host institution's own IdP; add the aliases of the partners expected soon. Resend it whenever an alias outside that list is added or the SAML keys are replaced.
2. **Receive** the IdP's entity ID, SSO URL, logout URL if any and signing certificates; write them in the IdP block of `identity/keycloak/realm-oecp.yaml` (for URV: replace the values of the development block `urv` and its `enabled` line, keeping the alias and the mappers) and apply with `docker compose run --rm keycloak-config`. Edit the file, never the console.
   **Through the SIR2 hub** the realm already contains the block `sir2` (disabled): instead of editing the file, set `OECP_SIR2_IDP_ENABLED=true`, `OECP_SIR2_IDP_ENTITY_ID`, `OECP_SIR2_IDP_SSO_URL`, `OECP_SIR2_IDP_SLO_URL` (both HTTP-Redirect) and `OECP_SIR2_IDP_SIGNING_CERT` (base64 DER, pinned: the hub's metadata are unsigned) in `.env` from the hub's metadata, and apply as above; the multi-ACS metadata of this step already covers the alias `sir2`. The metadata refresh of the next sub-step ignores `sir2` (its certificate is pinned). If the hub does not encrypt its assertions yet (the SIR2 test gateway did not on 2026-10-28), add `OECP_SIR2_IDP_WANT_ASSERTIONS_ENCRYPTED=false` to `.env` instead of editing the realm file: the assertions stay signed, the default is `true`, and the line is removed as soon as the hub encrypts. The username of a `sir2` user is set to the e-mail by a realm mapper, so that the hub's identifier (a national ID number at some universities) does not appear in the Keycloak console, events or tokens. Production later changes only these variables. Details, attribute check at the first login and how to switch an organization to `sir2`: [identity/keycloak/README.md, "SIR2 hub"](../../identity/keycloak/README.md#sir2-hub-sir2).
3. **Configure the metadata refresh** (Guide A step 3, "IdP metadata refresh": aggregate URL, signing certificate checked against a second source and mounted into the worker, dry run).
4. **Hand over:** to an alliance admin, who sets the organization's *Identity provider alias* and invites one administrator of that university (Guide A [step 8](alliance.md#8-invite-partner-admins)).

   ![Sign-in prompt of the administration panel at /en/admin: the Sign in button and the Sign in through your university box with the Choose your university select and the Continue to your university button](../images/manual-admin-signin.png)

   ![SimpleSAMLphp "Enter your username and password" form of the development test identity provider (Rovira i Virgili University), empty, as reached from the university chooser on the portal sign-in prompt](../images/onboarding-test-idp-login.png)

Check: `node tools/scripts/sp-metadata.mjs --auth-host "$AUTH" --check` prints `ok` (no new alias, file current); after the first start of the stack, `https://<auth host>/realms/oecp/broker/<alias>/endpoint/descriptor` of an enabled IdP lists the same entityID, ACS location and, first, the same certificates as `sp-metadata.xml`; the invitation is accepted through the university's login plus TOTP enrolment; the worker log shows the metadata refresh about a minute after the worker starts. No university's own IdP has been connected in 0.15: the brokered path is verified against the development test IdP and, for the SIR2 hub, with one real test sign-in through the RedIRIS test gateway (2026-10-28; decision 29 in progress).

![Invitation accepted, with the role and organization granted and the button to sign in again](../images/admin-invitation-accepted.png)

### 2.14 Hardening recap

The [Production checklist](../../deploy/compose/README.md#production-checklist) of the Compose README, mapped to the steps above:

| Checklist item | Done in |
|---|---|
| 1. DNS and TLS (ACME block or institution certificates, no insecure API, no dashboard port; socket proxy to consider) | 2.4, 2.4b, 2.5 |
| 2. Allowlists (`KEYCLOAK_ADMIN_ALLOWLIST`; `trustedips` and `ipStrategy` behind a load balancer) | 2.2, 2.4, 2.12 |
| 3. Permanent Keycloak master admin with MFA | 2.12 |
| 4. Secrets generated on the server, offline copy | 2.3 |
| 5. Mail: no `dev` profile, institutional relay, `OECP_MAIL_LOG_LINKS=false` | 2.2, 2.7 |
| 6. Logs to Loki (or json-file sized for 90 / 30 days) | 2.10 |
| 7. Backups: `backup` profile, repo2, `OECP_WAL_ARCHIVE=on`, restore drill | 2.9 |
| 8. Alerting: receivers, test alert, portal certificate (ACME or institution-issued) as default; a node-exporter on the host for every filesystem | 2.4, 2.4b, 2.10 |
| 9. Images built in CI, signed, pinned by digest | Not available: images are built on the server from the tag until CI publishes them |
| 10. SAML: key pairs created, SP metadata registered | 2.3, 2.13 |

## 3. Go-live checklist (operator)

Tick these before the alliance ticks its own [go-live checklist](alliance.md#go-live-checklist) in Guide A, which covers legal, organizations, administrators and the dry runs.

- [ ] Release tag checked out; `.env` reviewed against step 2.2; no `dev` service in `docker compose config --services`
- [ ] Both hosts on the same registrable domain, valid certificates, the portal certificate (ACME or institution-issued) Traefik's default (TLS probe shows it)
- [ ] Inbound 443 open as decided; Traefik dashboard and `--api.insecure` removed
- [ ] Keycloak console allowlisted (403 from outside); permanent master admin with MFA; `keycloak-config` still exits 0
- [ ] SMTP relay delivers Keycloak and api mail; test alert received
- [ ] Every secret in the offline store, `pgbackrest_repo2_cipher_pass` included
- [ ] Backups: full backup taken, `OECP_WAL_ARCHIVE=on`, repo2 configured, uploads archives copied off the host, restore drill PASS (and from repo2)
- [ ] Logs in Loki for every service; json-file sizes recorded

  ![Grafana dashboard "OECP logs" (kiosk mode, light theme, last 3 hours): the Service and "Line contains (regex)" filters, the Volume row (log lines by service, by level, errors and warnings by service and level), the Logs panel with api JSON lines and Grafana's own lines, and the Traefik access log panel showing "No data" on the development stack](../images/ops-grafana-logs.png)

- [ ] Off-host availability probe running, or its absence accepted in writing
- [ ] Public outbound IP given to the alliance
- [ ] Runbook `[TO COMPLETE]` items filled ([section 4.4](#44-what-to-fill-in-the-runbook-before-go-live))
- [ ] Smoke test of step 2.8 passes on the final configuration

## 4. Day 2: operating

### 4.1 The schedule

The runbook's [§11 Housekeeping checklist](../production/runbook.md#11-housekeeping-checklist) is the schedule; the table points to where each task is explained.

| When | Task | Where |
|---|---|---|
| Continuously | Alerts by e-mail or webhook; the off-host probe (every 1–5 min) | Runbook [§7](../production/runbook.md#7-monitoring-and-alerts) |
| Daily | Nothing by hand: backups at 02:00 UTC, maintenance jobs 00:10–05:15 UTC, harvests at their schedule | Runbook §3; Guide A [step 9](alliance.md#9-operate) |
| Weekly | No alert firing or silenced without a reason; `pgbackrest info` shows the Sunday full; worker log errors; worker schedules (`/health`) | Runbook §11, §7 "Still manual" |
| Monthly | Test alert; uploads archives copied to the second site; certificate expiry (and the auth host from outside); monitoring itself (Grafana, *OECP logs*); log volumes against the rotation sizes; OS and image security updates; new OACC patch release. With the alliance: *Administrators* panels, the latest `account-cleanup` run | Runbook §11, §7, §10 |
| Quarterly | Restore drill, report filed; offline secrets copy current. With the alliance: dormancy dry run | Runbook [§4](../production/runbook.md#4-restore-drill) |
| Yearly | Renew the institution-issued TLS certificates (runbook §6, if not ACME); rotate database and client secrets; point-in-time drill, and the application part of the drill on staging; review the runbook, RoPA and DPIA; recertification of administrators with the Foundation | Runbook §2, §4, §11; [administrator lifecycle](administrator-lifecycle.md) |

Never run `docker compose down -v`: it deletes every volume, the local backup repository included.

### 4.2 When an alert fires

First actions for every alert are in the table of runbook [§7](../production/runbook.md#7-monitoring-and-alerts). Background and who else is involved:

| Alerts | Background | Involve |
|---|---|---|
| `OecpServiceDown`, `OecpServiceNotReady`, `OecpApiHigh5xxRate`, `OecpEdgeHigh5xxRate` | Compose README [Troubleshooting](../../deploy/compose/README.md#troubleshooting) | — |
| `OecpBackup*`, `OecpWalArchivingFailing` | Runbook §3; Compose README Troubleshooting (`backup`, `pg_wal`) | Owner of the second site, if repo2 is unreachable |
| `OecpDiskSpaceLow` | Runbook [§9](../production/runbook.md#9-capacity) | — |
| `OecpTlsCertificateExpiring`, `OecpTlsProbeFailing` | Runbook [§6](../production/runbook.md#6-identity-operations) "Certificate expiry" and, for institution certificates, "Certificate renewal (institution-issued)"; step 2.4 or 2.4b | Network team (port 443, DNS) |
| `OecpIdpCertificate*`, `OecpIdpMetadataRefresh*` | Runbook §6; [Keycloak README, metadata refresh](../../identity/keycloak/README.md#metadata-refresh-owned-by-the-api) | The partner's identity team, through the alliance |
| `OecpHarvestFailing`, `OecpHarvestStuck` | Guide A step 9; [Guide B](partner-with-oeapi.md) | Alliance admins and the partner |
| `OecpMaintenanceJobFailed`, `OecpMaintenanceJobStale` | Guide A step 9, *Maintenance* page | Alliance admins |
| `OecpMonitoringTargetDown` | Compose README [Alerting](../../deploy/compose/README.md#alerting) | — |

Security incidents: runbook [§8](../production/runbook.md#8-incident-response).

### 4.3 Upgrades and secrets

- **Upgrades:** runbook [§5](../production/runbook.md#5-upgrades) and [RELEASING.md, Migrations](../RELEASING.md#migrations). Only the latest minor is supported: upgrade to each new minor. Read the CHANGELOG entry first (`BREAKING` items, new variables, migration notes); take a backup and note its time (the rollback is a restore of it); stop the worker; build, migrate with the new image, start. The runbook passes `OECP_IMAGE_TAG=X.Y.Z` on the command line; since you set `OECP_IMAGE_TAG` in `.env` (step 2.2), change it there too, or later plain `docker compose` commands go back to the old images.
- **Competence frameworks after an upgrade.** A release can ship an updated framework file, but never applies it. When the CHANGELOG announces a new version of a framework the alliance uses, the *Competence frameworks* page shows *Version … available* to the alliance administrators; import it only when they ask, after a trial run (`--dry-run`) whose report of obsolete terms and affected courses they have seen; add `--confirm-obsolete` only when they agree (step 2.6). The migrations of the competence frameworks (`0011`, four new tables; `0012`, two columns, a function and an index for the term search) change no existing data, and the usual `docker compose run --rm api pnpm db:migrate` applies them.
- **Secrets rotation:** runbook [§2](../production/runbook.md#2-secrets-inventory-and-rotation) and [secrets/README.md, Rotation](../../deploy/compose/secrets/README.md#rotation). Never replace `oecp_master_key` or `pgbackrest_repo2_cipher_pass` in place.

### 4.4 What to fill in the runbook before go-live

The runbook marks the deployment's facts `[TO COMPLETE]`. The operator fills these (production README, "Order of work", step 1):

| Runbook section | Items |
|---|---|
| §1 Topology | Production hosts, staging (or "none"), server (host name, OS, CPU, RAM, disk), public outbound IP |
| §2 Secrets | Location of the offline copy; `postgres_superuser_password` rotation; SURFeduhub credential used or not |
| §3 Backups | repo2 (bucket or SFTP host, owner); tool for the daily copy of the uploads archives |
| §4 Restore drill | Location of the drill log |
| §7 Monitoring | Alert receivers; external availability monitoring; SMTP relay host and port |
| §8 Incidents | Incident register |
| §9 Capacity | Measured sizes after the first months |
| §10 Retention | Chosen json-file sizes and date; Traefik access log on or off and why; date `account-cleanup` was enabled (alliance decision) |
| §12 Contacts | Operator on call, security team, DPOs, Foundation, alliance admins, federation operator |

## 5. The pilot at URV (worked example)

The values below are those the sources and the decisions log give for the Aurora pilot hosted by URV. `[TO DECIDE]` marks what URV IT or the Foundation has not answered yet.

| Item | Value |
|---|---|
| `OECP_PORTAL_HOST` | `lspurv.urv.cat` |
| `OECP_AUTH_HOST` | `auth.lspurv.urv.cat` (same registrable domain `urv.cat`: the session restore works) |
| Issuer, SP entity ID | `https://auth.lspurv.urv.cat/realms/oecp` |
| URV IdP (alias `urv`) | assertion consumer service `https://auth.lspurv.urv.cat/realms/oecp/broker/urv/endpoint`; descriptor `…/broker/urv/endpoint/descriptor` |
| Admin console | `https://auth.lspurv.urv.cat/admin/`, allowlist `[TO DECIDE: URV operators' networks, e.g. the URV VPN range]` |
| Roles | Aurora Foundation controller, URV processor and hosting operator [DL 2]; partners independent controllers [DL 24] |
| `OECP_ALLIANCE_NAME` | `Aurora European Universities Alliance` (the `.env.example` value) |
| `OECP_REALM_DISPLAY_NAME` | `Aurora Course Catalogue` (decided 2026-10-22, with decision 30; applied on the pilot) |
| Organizations | `organizations.aurora.json`: alliance `aurora` and nine partners; aliases `null` until each IdP is connected |
| First alliance admin | `--org aurora`, a named Foundation person |
| Attributes | The default `attribute-definitions.json` (the Aurora list) |
| Publication rule, dry runs | `OECP_PUBLISH_RULE=warn`; dormancy and account clean-up in dry run during the pilot [DL 26] |
| Branding | Generated header images and the Aurora logo with the Foundation's permission [DL 25] |
| Federation | One SP in SIR (RedIRIS) with export to eduGAIN [DL 15]; multi-ACS generator not built |
| Host exposure | `[TO DECIDE: open to the Internet or URV networks only]`. With URV-only access Let's Encrypt cannot reach port 443, so the ACME path of step 2.4 does not apply; URV issues the certificates, [step 2.4b](#24b-tls-with-certificates-issued-by-the-institution) |
| TLS certificates | Issued by URV through GÉANT TCS (issuer `GEANT TLS RSA 1`, HARICA root) from a CSR generated on the host: one certificate, SAN `lspurv.urv.cat` and `auth.lspurv.urv.cat`, RSA 3072, valid 2026-11-16 to 2027-06-03 (198 days). Installed on 2026-11-16 as step 2.4b describes; the delivered `_bundle.pem` (leaf and intermediates, no root) is `portal.fullchain.pem` as is. Renewal to request in April 2027 |
| Hosts | One host (`dc4eu.cpd1.urv.cat`, AlmaLinux, Docker 26.1.3, Compose v2.27, OpenSSL 1.1.1k FIPS), staging to decide (a second host for upgrade rehearsals and restore drills, runbook §1) |
| Server size | 4 CPU cores, 15 GiB of memory, 8 GiB of swap, a 241 GB root filesystem (102 GB available), as read on the host on 2026-12-15 with release 0.13.0 running: 2.9 GiB of memory in use on the whole host, 6.9 GiB of file cache, no swap in use. Docker holds 71 GB (`docker system df`): 28.7 GB of images, of which 4.9 GB in use, 1.4 GB of volumes and 41 GB of build cache, the unused images and the cache being what the releases built on the host left behind; cleaning them up is pending. The recommendation is 4 vCPU, 8 GB of RAM, 60 GB of disk ([section 1.2](#12-the-host)) |
| SMTP relay | `mail.cpd1.urv.cat`, port 25, STARTTLS, no authentication (the relay authorises the server by source address; the From must be an `@urv.cat` address). URV IT, 2026-10-21. During the pilot `OECP_SMTP_FROM=lluisalfons.arino@urv.cat` (a real mailbox, so bounces and replies reach someone: OACC sets no Reply-To); a functional mailbox can replace it later |
| `ACME_EMAIL`, alert recipient | `[TO DECIDE]` |
| URV IdP metadata | URV answered on 2026-10-21: the SP will be registered in SIR2 and federate through the SIR2 proxy (single IdP), decision pending (candidate decision 29); until then `urv` administrators use local accounts |
| Second backup site, off-host probe | `[TO DECIDE]`: to ask URV IT (backlog "Off-host availability probe") |
| Public outbound IP | `84.88.193.55` (measured on 2026-10-21 from the host) |

## 6. What is not covered

- **Two OACC instances on one host.** Not a supported production set-up. The networks carry the Compose project name (`oecp-edge`, `oecp-backend`, `oecp-egress`, `oecp-docker-api` for the default project `oecp`) and Traefik routes only the containers of its own project, so a second project (a staging copy, or the throwaway stack of the end-to-end suite) shares no network with the first and cannot reach its database. A second instance still needs everything else of its own: a project name (`COMPOSE_PROJECT_NAME`), a checkout with its own `.env` and `secrets/`, host names, and published ports that do not collide (80, 443 and the ports bound to 127.0.0.1). Only short-lived local stacks have been run this way.
- **Helm and Kubernetes.** The chart is a v1 deliverable, not available ([deploy/helm/README.md](../../deploy/helm/README.md)).
- **Off-host availability probe.** Not built; the in-host monitoring cannot report its own host down (backlog, runbook §7 "Still manual").
- **Multi-host deployments.** The sources describe one Compose project on one host (runbook §1); separate database hosts, replicas and load-balanced application nodes are not documented.
- **Published and signed images**: not built in 0.7.0, as noted in the steps above. (Institution-issued TLS certificates, step 2.4b, and the multi-ACS SP metadata generator, step 2.13, exist since 0.10.0.)
