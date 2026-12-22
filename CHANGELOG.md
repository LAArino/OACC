<!-- SPDX-FileCopyrightText: 2026 Lluís Alfons Ariño -->
<!-- SPDX-License-Identifier: EUPL-1.2 -->

# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [0.15.0] - 2026-12-22

ESCO, the European classification of skills, as a competence framework: imported from the Commission's package by collections and languages, and searched instead of listed ([ADR-0019](docs/adr/0019-competence-frameworks-as-versioned-vocabularies.md) phase 2, decision 32 (k)).

### Upgrade notes

- **Migration `0012_competence_search`** (additive: two columns, a function and an index on `competence_terms`; no existing data changes). Run `docker compose run --rm api pnpm db:migrate` as in every upgrade. It rewrites `competence_terms` and locks that table meanwhile, which is immediate with the frameworks shipped so far (under 200 terms in all). Its down section drops the two columns; only ESCO's alternative names are lost, until the next import.
- **Images must be rebuilt** (set `OECP_IMAGE_TAG=0.15.0` in `.env`, then `docker compose up -d --build --wait`; there are no published images yet): `api`, `web` and `postgres` change, and Traefik takes one new router, `api-competences`, from the labels of `api`, which the same command applies. No new environment variable or secret, no `BREAKING` change.
- **pgBackRest 2.60.2** in the `postgres` image, in place of 2.59.3; the existing backups stay valid. Since 2.60.0 a restore stops when it finds a page with a wrong checksum, and old backups are not expired while the oldest one kept has such errors; to be only warned, set `checksum-page-error=n` in `postgres/pgbackrest.conf`. PostgreSQL stays at 16.15 and restarts once with the new image.
- **Nothing is loaded automatically**, and ESCO is not in the repository: the operator downloads the package and runs `import-esco` ([guide](docs/guides/competence-frameworks.md#example-3-esco-imported-from-the-official-package)).

### Added

- **`import-esco`:** loads the chosen collections (`digital`, `digcomp`, `green`, `language`, `research`, `transversal` or `all`) and languages of the official ESCO CSV package as the framework `esco`, with the transaction, trial run, report and safeguards of `import-competence-framework`. With the same ESCO version other collections may be loaded later. The groups of ESCO's hierarchy come with their skills, to filter by. Tested with the official packages of versions 1.2.0 and 1.2.1 (the latter repeats 21 skills, which are loaded once).
- **Search of competence terms,** `GET /api/public/v1/competences`: by text (`q`, in every loaded language and in the alternative names, without accents or case) or by reference (`ref`), for the enabled frameworks. Traefik limits it to 10 requests per second and address.
- **Search box in the course form and in the portal's filter** for ESCO and any framework of more than 200 terms. The filter lists the 20 terms most used in the results and those selected.
- **Overlap warning** on the *Competence frameworks* page when ESCO and a framework that one of its collections repeats (DigComp, ResearchComp) are both enabled; the page also shows the collections and languages loaded, and `GET /api/admin/v1/competence-frameworks` has `scope`.
- **Tests:** a small sample of the ESCO package (13 skills, English and Spanish, annotated in `REUSE.toml`), unit and integration tests of the import, the migration and the search, and the end-to-end test `07-esco`.

### Changed

- **Frameworks that are searched are not listed:** `GET /api/admin/v1/reference` and `…/organizations/{orgId}/reference` have `searched` for each framework, and no `terms` when it is true. The public reference already left out the terms of a framework of more than 200. In the browser, the CSV check accepts references to such a framework as written; the server checks them all.
- **Large frameworks no longer slow requests down:** saving a course, an upload and the catalogue read only the terms they need.
- **CSV template:** the example in `competences` comes from the first enabled framework whose terms are listed.
- **Documentation:** the guide to loading a competence framework has ESCO as its third example; the web form, CSV, manuals, alliance and hosting operator guides, architecture, Compose README and specification describe it.

### Fixed

- **The `postgres` image builds again:** pgBackRest is pinned to 2.60.2, because the PostgreSQL package repository no longer has 2.59.3 for amd64 and arm64. Checked on a throwaway stack: a backup made with 2.59.3 restored with 2.60.2, new full and differential backups, three restore drills and a restore in place.

## [0.14.2] - 2026-12-17

Security patch: the `api` image carries a corrected `semver`, and the platform overview PDF is the edition for release 0.14. No functional change.

### Upgrade notes

- **No migration**, no new environment variable or secret, no `BREAKING` change, no functional change.
- **Images:** set `OECP_IMAGE_TAG=0.14.2` in `.env` and rebuild (`docker compose up -d --build --wait`; there are no published images yet). The `api` image changes in one package, `semver` 7.8.6 under `sharp`; the other images change only in their version label (`semver` is not in the built output of `web`).
- **Developers:** run `pnpm install` after pulling, so that the local `node_modules` follows the lockfile.

### Changed

- **Platform overview:** [`docs/overview/oacc-overview.pdf`](docs/overview/oacc-overview.pdf) regenerated as the edition for release 0.14 (cover and status page; the alliance office page says that six European competence frameworks ship, naming GreenComp and DigComp). The README, the documentation index and the overview page state the new edition.

### Security

- **Dependencies (Dependabot alerts 70 and 71, GHSA-rfgr-cjwv-66j6):** `semver` 7.8.5 to 7.8.6 for `sharp`, which processes course images in the `api`, and 6.3.1 to 6.3.2 for the Babel packages of the Nuxt build. The advisory is a slow parse of a very long, crafted version range; neither use takes a range from outside (`sharp` compares versions with values of its own package when it loads, Babel with those of its packages at build time), and `semver` is not in the `web` output. The same lockfile refresh drops `rolldown` 1.2.16, left without its main user when `vite` 8.3.6 went in 0.14.1: `unplugin-swc`, used by the `api` tests, now takes the `rolldown` 1.4.0 that `vite` uses.

## [0.14.1] - 2026-12-17

Security patch: the development server of the web application no longer resolves a vulnerable `vite`. Nothing changes in a deployment.

### Upgrade notes

- **No migration**, no new environment variable or secret, no `BREAKING` change, no functional change.
- **Images:** set `OECP_IMAGE_TAG=0.14.1` in `.env` and rebuild (`docker compose up -d --build --wait`; there are no published images yet). The images change only in their version label: the updated package is a development dependency and is not in the built output of `web`.
- **Developers:** run `pnpm install` after pulling, so that the local `node_modules` follows the lockfile.

### Changed

- **Documentation:** the [onboarding index](docs/onboarding/README.md) names the six competence frameworks that ship with the release where it introduces them; it still named GreenComp and DigComp only.

### Security

- **Dependencies (Dependabot alert 69, GHSA-p4f5-76q4-ffq7):** `vite` 8.3.6 to 8.4.2 for `vite-node`, the part of Nuxt that serves `apps/web` in development. The advisory allows remote code execution through a Vite development server that is exposed to the network (`--host`); it concerns whoever runs `pnpm dev` that way, not a deployment: the `web` image runs the built output, which contains no `vite`. The rest of the workspace already used 8.4.2, so only that one resolution of the lockfile changes.

## [0.14.0] - 2026-12-17

Four more European competence frameworks ship as loadable files: ResearchComp, RM Comp, EntreComp and LifeComp ([ADR-0019](docs/adr/0019-competence-frameworks-as-versioned-vocabularies.md), decision 32 (j)).

### Upgrade notes

- **No migration**, no schema or API change, no new environment variable or secret, no `BREAKING` change.
- **Images must be rebuilt** (set `OECP_IMAGE_TAG=0.14.0` in `.env`, then `docker compose up -d --build --wait`; there are no published images yet): the new framework files ship inside the `api` image, in `db/frameworks/`. The other images change only in their version label.
- **Nothing is loaded automatically.** A deployment that wants one of the new frameworks loads it once, trial run first: `docker compose run --rm -T api node dist/cli.js import-competence-framework --file db/frameworks/researchcomp.json --dry-run`, then the same command without `--dry-run` (the other files are `rmcomp.json`, `entrecomp.json` and `lifecomp.json`). The framework is then switched off until the alliance administrator enables it in *Competence frameworks*. A deployment that loads none of them behaves as before.
- The versions of GreenComp and DigComp do not change: nothing to import again for them.

### Added

- **ResearchComp, RM Comp, EntreComp and LifeComp as framework files** in [`apps/api/db/frameworks/`](apps/api/db/frameworks/README.md), each transcribed from the official PDF, with the names and descriptions of the source and nothing else of it:
  - `researchcomp.json`: ResearchComp, the European Competence Framework for Researchers, 2025 edition (7 areas, 39 competences, including *Leverage Artificial Intelligence*). CC BY 4.0.
  - `rmcomp.json`: RM Comp, the European Competence Framework for Research Managers, 2025 (7 areas, 50 competences). CC BY 4.0.
  - `entrecomp.json`: EntreComp, the Entrepreneurship Competence Framework, 2016 (3 areas, 15 competences). Reused under the notice of the report, "Reproduction is authorised provided the source is acknowledged" (`LicenseRef-EC-reuse`).
  - `lifecomp.json`: LifeComp, the European Framework for Personal, Social and Learning to Learn Key Competence, 2020 (3 areas, 9 competences). CC BY 4.0.

  Proficiency levels and learning outcomes are not loaded, nor the 27 descriptors of LifeComp. EntreComp and LifeComp keep the publisher's codes (`entrecomp:3.4`, `lifecomp:L2`). ResearchComp and RM Comp do not number their areas, so their codes are letters chosen by OACC for the area followed by the publisher's number of the competence (`researchcomp:DR.6`, `rmcomp:TP.5`). Each file has a page recording its source, the SHA-256 of the PDF, what was transcribed, every difference from the source and a mechanical comparison with the text of the PDF. The maintainer reviewed each transcription against its PDF on 2026-12-17, with no difference.
- **`LICENSES/LicenseRef-EC-reuse.txt`:** the reuse notice of EntreComp and the text of Commission Decision 2011/833/EU on the reuse of Commission documents; the four files are annotated in `REUSE.toml`.

### Changed

- **LifeComp is reused under CC BY 4.0**, as the imprint of its report states. ADR-0019 and decision 32 (c) expected the Commission's earlier reuse wording for it (`LicenseRef-EC-reuse`), which applies to EntreComp only; decision 32 (j) records it.
- **Documentation:** the [guide to loading a competence framework](docs/guides/competence-frameworks.md) lists the six shipped frameworks with an example reference and the licence of each; the alliance administrator manual, the alliance and hosting operator guides, the Compose README, the specification (Appendix C and glossary), the backlog and decision 32 name the new files.
- **Tests:** the unit test of the shipped framework files covers the six (version, licence, number of areas and competences, parents, descriptions, provenance page), and a new integration test, `shipped-competence-frameworks`, loads every file of `db/frameworks/` into PostgreSQL with the import command: the trial run writes nothing, the import creates every term with the switches off, and a second import changes none.

## [0.13.1] - 2026-12-15

Patch release: the admin panel no longer shows the sign-in options after five minutes on a page, and the documentation states what a server needs.

### Upgrade notes

- **No migration**, no new environment variable or secret, no `BREAKING` change.
- **Images must be rebuilt** (set `OECP_IMAGE_TAG=0.13.1` in `.env`, then `docker compose up -d --build --wait`; there are no published images yet). Only `web` changes in content; the other images change only in their version label.
- Nothing changes in Keycloak: the renewal uses the refresh tokens that the realm already issues to the admin client.

### Fixed

- **Admin panel: the session no longer seems to end after five minutes.** The access token lives 300 seconds and was never renewed while a page stayed open, so after five minutes a link such as *Back to the dashboard* led to a page showing the sign-in options (a reload brought the content back), and a request made from a page kept open that long was sent with the expired token. The panel now renews the token on demand with the refresh token it already keeps in memory: before each admin API request and before each navigation between admin pages; when Keycloak refuses the refresh token, the hidden iframe of the session restore is tried once. Nothing new is stored, there is still no background renewal, and the limits of the login session (30 minutes without activity, 8 hours at most) and the removal of an administrator work as before ([spec §4](docs/spec-v4.1.md#4-identity), [ADR-0013](docs/adr/0013-admin-tokens-in-memory-only.md) update of 2026-12-15). New end-to-end test `06-session-renewal` against Keycloak.
- **Documentation:** the link from the [service-provider page](docs/onboarding/service-provider.md) to "What 0.13 does not have yet" in the onboarding index pointed to the heading as it was named in 0.12.

### Changed

- **Server requirements:** the [Compose README](deploy/compose/README.md#requirements) now states what a host needs: CPU, memory and disk to try it out (2 vCPU, 4 GB, 20 GB) and for a pilot or production (4 vCPU, 8 GB, 60 GB), and the network requirements (two DNS names on one domain, port 443, outbound HTTPS, a fixed outbound address, an SMTP relay), with the measurements they are based on. Measured again on 2026-12-15 with release 0.13.0: 3.8 GiB of memory at rest with the profiles `backup` and `observability` (core services 1.7 GiB), which supersedes the 1.7 GiB for the whole stack measured in October on 0.7.0; the 2 vCPU and 4 GB host has not been tried. As a running reference, the pilot host (4 cores, 15 GiB) had 2.9 GiB of memory in use on the same day. Its disk showed what building each release on the server leaves behind (41 GB of build cache and 24 GB of images no longer in use), so the requirements, the runbook's capacity section and its monthly checklist now ask for that clean-up. The README, [Guide E §1.2](docs/onboarding/hosting-operator.md#12-the-host), the [service-provider page](docs/onboarding/service-provider.md) and the [runbook](docs/production/runbook.md) (§1 and §9) point to it. Guide E §1.2 presents the sizes, the measurements and the operating-system requirements as tables.
- **Platform overview:** [`docs/overview/oacc-overview.pdf`](docs/overview/oacc-overview.pdf) regenerated as the edition for release 0.13 (cover and status page; the alliance office page and the Discussions example now mention competence frameworks). The README, the documentation index and the overview page state the new edition.
- **Architecture overview:** [`docs/architecture.md`](docs/architecture.md) shows the competence frameworks of 0.13.0: the `competence-frameworks` part of the admin module, the four tables of migration 0011 and who writes them (diagrams 3 and 4 and their notes), and the `competences` and `attributes` directories in the list of modules.

## [0.13.0] - 2026-12-12

Competence frameworks, phase 1 ([ADR-0019](docs/adr/0019-competence-frameworks-as-versioned-vocabularies.md), accepted on 2026-12-12; decision 32): the public catalogue can be filtered by European competence frameworks, with GreenComp and DigComp 3.0 shipped as loadable files, a new admin page for the alliance, tagging in the course form and in CSV template 1.4, and new members in the public API and in `/oeapi/v5`.

### Upgrade notes

- **Migration 0011** (`0011_competence_frameworks.sql`): four new tables (`competence_frameworks`, `competence_terms`, `competence_term_broader`, `course_competences`) and their indexes; nothing changes in the existing tables, so it is fast and takes only a brief lock on `courses` for the new foreign key. Reversible with its Down section, **with data loss**: the Down drops the loaded frameworks and every course tag, and removes `competences` overrides. Run `docker compose run --rm api pnpm db:migrate` after pulling the images.
- **Images must be rebuilt** (set `OECP_IMAGE_TAG=0.13.0` in `.env`, then `docker compose up -d --build --wait`; there are no published images yet): the framework files ship inside the `api` image, in `db/frameworks/`.
- **Nothing is loaded automatically.** A deployment that wants competence frameworks loads each one once, for example `docker compose run --rm -T api node dist/cli.js import-competence-framework --file db/frameworks/greencomp.json` (try it first with `--dry-run`); the framework is then switched off until the alliance administrator enables it in *Competence frameworks*. A deployment that loads none behaves as before: no new filter, form step or CSV column is offered.
- **CSV template 1.4** is current (1.0 to 1.3 still accepted); the admin console offers the 1.4 schema, and `oecp-csv-1.3.schema.json` is now frozen. Uploads record `csv-1.4` as their schema version.
- **Content hashes do not change**: a source that sends no `competences` produces the same hash as before, so the first harvest or upload after the upgrade does not report every course as `updated`.
- **Compose network names follow the project name.** Nothing changes for the default project (`name: oecp`: `oecp-edge`, `oecp-backend`, `oecp-egress`, `oecp-docker-api`). A deployment started with another project name (`COMPOSE_PROJECT_NAME` or `-p`) gets networks named after it at the next `docker compose up -d`, which recreates the containers on them; the old `oecp-*` networks can then be removed with `docker network rm`.
- No `BREAKING` change, no new environment variable or secret.

### Added

- **Competence frameworks as versioned vocabularies:** a framework (its terms with a stable code, an optional URI, broader terms, English labels and descriptions, and a status) lives in PostgreSQL and is loaded from a JSON file by the operator. Each framework has one live version; a new version never deletes a term: the ones it no longer has become obsolete and stay on the courses that use them. Courses are tagged with terms, referred to as `<framework>:<code>` (`greencomp:1.1`); tags belong to the course and every offering inherits them; they are never part of the Handbook publish rule.
- **GreenComp and DigComp 3.0 as framework files** in [`apps/api/db/frameworks/`](apps/api/db/frameworks/README.md): `greencomp.json` (4 areas, 12 competences), transcribed from Table 1 of the official report, and `digcomp.json` (5 areas, 21 competences), generated from the official JSON-LD by `tools/frameworks/digcomp.mjs`. Both are reused under CC BY 4.0, annotated in `REUSE.toml`, and each has a page recording its source, the checksum of the source file and how it was produced. An alliance loads a framework of its own from a file in the same format, kept in its private deployment material.
- **CLI `import-competence-framework --file <path> [--dry-run] [--confirm-obsolete]`:** validates the file, creates and updates terms, marks the terms the file no longer has as obsolete, recomputes the hierarchy and reports what it did, in one transaction and with an audit row. It refuses a file that reuses a URI of a term that stays in the database, a file with the same version whose structure changed (within a version only texts and order may change), and, unless `--confirm-obsolete` is given, an import that would make obsolete a term that courses are tagged with. Importing the same file again changes no term and no tag. `--dry-run` prints the full report without writing, including the terms in use that would become obsolete.
- **Admin page *Competence frameworks*** (alliance administrators): lists the loaded frameworks with version, licence, number of terms and coverage (tagged published courses out of all published courses), and sets *Enabled*, *Offered as filter*, *Shown as tag* and the order. It shows the report of the last import, the obsolete terms that courses still use with their suggested replacements, and a warning when the installed release ships a newer version than the one loaded. `GET /api/admin/v1/competence-frameworks` and `PATCH /api/admin/v1/competence-frameworks/{key}`, audited as `competence_framework.update`. Turning the filter or the tags on enables the framework; disabling it turns both off and keeps the tags.
- **Tagging in the course form:** when at least one framework is enabled, the wizard gains a *Competences* step with the competences of each framework grouped by area, each with its official description. A tag on an obsolete term is marked, and can be removed but not added. On organizations harvested by OEAPI the tags are an override of their own.
- **CSV template 1.4:** an optional `competences` column in `courses.csv` (references separated by `|`); a missing column leaves the tags untouched and an empty cell removes those of the enabled frameworks. The generated template offers the column when a framework is enabled. The browser validator checks it with the same rules as the server.
- **Public catalogue:** a filter group per filterable framework (areas with their competences, with counts; an area includes its competences), filter chips, up to three competence tags on a course card followed by "+n", and on the course page the tags grouped by framework, each linking to the catalogue filtered by it. The credit and licence of every enabled framework are shown next to the filters and on the course page, as their licences require.
- **Public API (additive):** `GET /api/public/v1/reference` lists the enabled frameworks with their attribution and terms (`competence_frameworks`); `GET /api/public/v1/courses` accepts `competence=<framework>:<code>` (repeatable; values OR-ed within a framework, frameworks AND-ed; a term matches the courses tagged with it or with any of its descendants) and returns `facets.competences`; course cards and course detail carry `competences`. `/oeapi/v5` adds `ext.oecp.competences` to courses, with the framework version.
- **Admin API:** `competences` in the course payloads and in `AdminCourse` (absent leaves the tags untouched), `competences` as an override key, and `competence_frameworks` in the two reference endpoints.
- **Error codes:** `oecp.content.unknown_competence`, `oecp.content.competence_not_assignable`, `oecp.content.obsolete_competence` and `oecp.content.competence_framework_disabled` (148 in all). OpenAPI documents regenerated.
- **Guide [Loading a competence framework](docs/guides/competence-frameworks.md)** for the alliance office and the hosting operator: the whole path with two worked examples, GreenComp (shipped) and a framework of the alliance's own, with the output of each step, later corrections and new versions, and what each refusal means. Linked from the documentation index, the guides index, the alliance and hosting operator guides, the alliance administrator manual and the README of the framework files.

### Changed

- **ADR-0019 accepted** (2026-12-12), with decision 32 and the backlog updated. Phase 2 (the ESCO skills pillar, `import-esco` and the term search endpoint) stays in the backlog. Decision 32 (i) records what the owner confirmed on the same day: the points where phase 1 completes or reads the ADR (the stored `replaced_by` of a term, a term retired in the file, the exit status of `--dry-run`, removing the `competences` override), the acceptance without the seven-day comment period, the review of the GreenComp transcription against the official PDF, and the release without a further measurement of the facet queries.
- **`oecp.csv.invalid_template_version`:** its message now lists template 1.4 and the `competences` column; the code and its meaning are unchanged.
- **CI:** the tool-script tests also run `tools/frameworks/**/*.test.mjs` (the DigComp generator).
- **End-to-end suite:** a fifth specification, `05-competence-frameworks`, loads GreenComp, switches it on in the admin page, tags a course in the form and checks the filter, the tags and the attribution as a visitor; it leaves the switches as it found them.
- **Documentation:** the specification (§5 to §9, Appendices A and C), the CSV and web form guides, the partner and alliance administrator manuals, the alliance and hosting operator guides, the runbook and `RELEASING.md` (current template 1.4) describe competence frameworks, and explain how they differ from the alliance attribute `competence_framework` of the default seed.

### Fixed

- **Two Compose projects on one Docker host no longer share networks.** `compose.yaml` named its networks `oecp-edge`, `oecp-backend`, `oecp-egress` and `oecp-docker-api` whatever the project, so a second project (a staging copy, the throwaway stack of the end-to-end suite) joined the networks of the first and the service names `postgres`, `valkey` or `api` resolved to the containers of both. The names now carry the project name (unchanged for the default project `oecp`), and Traefik's Docker provider is limited to the containers of its own project and to its own `edge` network. `scripts/restore-drill.sh` already expected `<project>-egress`.
- **End-to-end suite, stale alliance admin credentials:** the suite took `deploy/compose/secrets/dev_alliance_admin_{password,totp}` (or the credentials of a previous bootstrap in its state directory) as usable whenever the files existed, so on a stack with other volumes it refused to bootstrap, or tried to sign in to an account that was not there. Stored credentials are now used only when their account exists in the realm; when an alliance admin exists and none of them is its own, the error names the files found and their e-mail.

## [0.12.3] - 2026-12-11

### Added

- **Competence frameworks (design only, nothing built yet):** [ADR-0019](docs/adr/0019-competence-frameworks-as-versioned-vocabularies.md) (Proposed) and decision 32 of the [decisions log](docs/decisions-log.md) set out how the public catalogue could be filtered by European competence frameworks, following [Discussion #30](https://github.com/LAArino/OACC/discussions/30): DigComp, GreenComp, RMComp, ResearchComp, EntreComp, LifeComp and the ESCO skills pillar by collections, kept as versioned vocabularies in PostgreSQL and loaded from files that carry their licence and attribution; the alliance administrator switches each framework on or off; courses are tagged through every channel. The [backlog](docs/backlog.md) gains two phases (GreenComp first, once the ADR is accepted; ESCO on request).
- **Platform overview:** [docs/overview/oacc-overview.pdf](docs/overview/oacc-overview.pdf), an 11-page overview in slides for readers deciding whether OACC deserves a closer look (why it exists and why the EUPL-1.2, the three channels, what students, the alliance office, a partner university and the hosting operator each get, what is verified and what is not, the relation to eduXchange, QualityLink and Europass, how to take part). Linked from the README, the documentation index and the onboarding index; the release checklist gains a line to keep it current.
- **Documentation for adopters:** three new pages. [OACC and eduXchange](docs/onboarding/eduxchange.md) states in one place how the two relate (both read each university's OEAPI v5 endpoint; direct access or through the SURFeduhub gateway; what the endpoint does not carry; what the read API answers to eduXchange; what is and is not verified). [Evaluating OACC](docs/onboarding/service-provider.md) is the entry point for service providers and integrators: what is verified and where, known limitations in one list, hosting and support effort, a local trial, extension points and continuity. [The EUPL-1.2 in practice](docs/licence-faq.md) answers adopters' questions with article references (not legal advice).

### Changed

- **Dependencies:** in `apps/api`, `@nestjs/common`, `@nestjs/core` and `@nestjs/platform-express` 12.3.3 to 12.6.3, `@nestjs/bullmq` 12.0.0 to 12.0.2, `@nestjs/config` 12.1.0 to 12.1.1, `bullmq` 6.7.1 to 6.7.10, `nodemailer` 10.3.1 to 10.6.1, `jose` 6.2.15 to 6.2.18, `kysely` 0.29.8 to 0.29.9, `ioredis` 6.0.0 to 6.1.0, `nestjs-pino` 5.3.1 to 5.3.2, `node-pg-migrate` 9.0.0 to 9.0.1 and `commander` 15.0.0 to 15.1.0; in `apps/web`, `nuxt` 4.6.4 to 4.7.0, `vue` 3.5.44 to 3.5.46, `vue-router` 5.4.0 to 5.5.3 and `@nuxtjs/i18n` 10.6.0 to 10.7.0. Development tooling: `eslint` 10.12.0 to 10.16.0, `prettier` 3.9.10 to 3.10.2, `typescript-eslint` 8.71.2 to 8.74.0, `vitest` 5.0.5 to 5.1.2, `vue-tsc` 3.3.13 to 3.4.1, `@nestjs/cli` 12.0.11 to 12.0.15, `@nestjs/testing` 12.3.3 to 12.6.3, `@nuxt/test-utils` 4.3.3 to 4.4.0, `@vue/test-utils` 2.5.1 to 2.6.0 and smaller updates (`@swc/core`, `supertest`, `axe-core`, `@seriousme/openapi-schema-validator`, `eslint-plugin-vue`, `eslint-config-prettier`, `globals`, `vue-eslint-parser`). Formatting, lint and type check are unchanged.
- **Tests (web):** every unit test of `apps/web` gets a 15-second timeout, because the page tests mount whole administration pages and run axe-core over them and could pass the default 5 seconds on a busy machine. The invitation acceptance test checks its own storage keys, and that the token is stored nowhere, instead of an empty storage: `vue-router` 5.5 keeps scroll positions in `sessionStorage`.
- **CI:** `actions/setup-node` 7.1.0 to 7.2.0.
- **Documentation (upgrades):** the runbook says to restart Prometheus after an upgrade, because it mounts the alert rules as a single file and keeps the previous one otherwise.
- **Documentation (status and stale statements):** the README status line records the pilot instance with the first real course data and the federated sign-in tested end to end, and that no partner endpoint has been harvested yet; its screenshots are captioned as the fictional example alliance. The go-public checklist no longer says the repository is private, `SECURITY.md` drops the "once the repository is public" condition, `GOVERNANCE.md` and Guide C no longer cite old version numbers, and the documentation index counts ADR-0017 among those citing specification v4.0.
- **Documentation (TLS issued by the institution):** Guide E step 2.4b and the `deploy/compose/tls/` README explain how to generate the CSR and key on the host and what to send; the permissions commands name the files instead of a glob, which the operator's shell cannot expand once the directory is root's; the renewal paragraphs and the runbook no longer assume a one-year certificate (the pilot's GÉANT TCS certificate lasts 198 days); the pilot table records the certificate installed on 2026-11-16.
- **Documentation:** the specification now gives the real default of `SMTP_STARTTLS` (`true` since 0.11.0; it still said `false`); the runbook rotation table gains the `smtp_password` row; the hosting-operator and alliance guides say that the sender address must be in the hosting institution's domain so that SPF, DKIM and DMARC remain the institution's; the 0.12.2 entry records that the `node-forge` alert 6 was closed by the same lockfile refresh.

### Fixed

- **Alerts and dashboard for maintenance jobs:** the two metrics of the maintenance jobs carried a label called `job`, which collides with the `job` label Prometheus sets on every scraped series (`worker`); Prometheus renamed it to `exported_job`, and the bundled rules and dashboard kept reading `job`. As a result `OecpMaintenanceJobFailed` and `OecpMaintenanceJobStale` named the job "worker" in their notifications and did not exclude `idp-metadata-refresh` as intended, `OecpIdpMetadataRefreshFailed` could never fire (a failed refresh was still reported, through the general rule), and the Grafana panels showed "worker" for every job. The label is now `maintenance_job` in `oecp_maintenance_runs_total` and `oecp_maintenance_run_last_success_timestamp_seconds`; `alert-rules.yml` and the *OECP overview* dashboard use it, and `alert-rules.test.yml` gains tests for the three alerts with the labels as Prometheus stores them. **For operators:** deploy the new rules and dashboard together with the new `worker` image (older rules do not match the new label, and the reverse); queries of your own on these two metrics change from `exported_job` to `maintenance_job`. The last-success gauge is rebuilt from the database when the worker starts, so no history is needed for the alert to work after the upgrade. Found on the pilot, where the notifications read "Maintenance job worker has not succeeded".
- **E2E tooling:** the `test:invitations` script of `tools/e2e-identity` matched no spec file (`invitations` against `04-invitation-idp-not-enabled.spec.ts`) and ran nothing; it now runs that spec.
- **Documentation:** the repository layout in the README describes `docs/data/` as the fictional example alliance; it still said Aurora Virtual Campus data, which left the repository in 0.11.0.

### Security

- **Dependencies (Dependabot alerts of December 2026):** 39 alerts closed (29 to 50 and 52 to 68).
  - `vue-i18n` and `@intlify/core`, `@intlify/core-base` and `@intlify/shared` 11.4.14 to 11.4.27 (alerts 40 to 47; GHSA-9qc3-h48f-7h96 and GHSA-786j-gfwp-vhm5): part of the `web` application, but the affected `escapeParameter` path is not enabled in `apps/web`.
  - `glob` 13.0.6 to 14.0.9 (alert 29, open since 0.12.2): `node-pg-migrate` 9.0.1, which runs `db:migrate` in the `api` image, and `@vercel/nft` 1.11.22 in the Nuxt build now ask for glob 14.
  - `tar` 7.5.22 to 8.1.7 (alerts 30 to 39, 53 to 62 and 65 to 67): reached only through `@mapbox/node-pre-gyp` in the Nuxt build, which loads it in commands the build never runs; it is not part of the `web` output.
  - `terser` 5.51.2 to 5.51.4 (alert 48) and `node-forge` 1.4.3 to 1.4.4 (alert 49): build tools of Nuxt, not in the `web` output.
  - `cross-spawn` 7.1.2 (alerts 50, 63 and 64; the advisories affect Windows only) and `ws` 8.23.1 (alert 52; `@nuxt/devtools` and `happy-dom`): development only.
  - `minimatch` 11.0.9 to 11.0.12 for `@nestjs/cli` (alert 68): used only to build the `api`.
- **First `overrides`:** three of these fixes need an entry under `overrides` in `pnpm-workspace.yaml`, because the dependent has no release that accepts the fixed version: `js-beautify>glob` (tests only), `@mapbox/node-pre-gyp>tar` and `@nestjs/cli>minimatch`. Each carries a comment saying why it is safe and when to drop it; `tar@8.1.7` is also exempt from the minimum release age.
- **Still open:** `minimatch` 10.2.6 (alerts 28 and 51): the fix is the major release 11, which its remaining dependents do not accept yet; it is left in the lint tooling and the Nuxt build only, at development or build time. The `api` image now resolves `minimatch` 11.0.12.

### Upgrade notes

- **No new migration, no `BREAKING` change, no new environment variable or secret.** The database schema is unchanged since 0010 (0.9.0); `db:migrate` has nothing to run and the `worker` need not be stopped.
- **Rebuild and restart.** There are no published images yet. From `deploy/compose`: set `OECP_IMAGE_TAG=0.12.3` in `.env`, `docker compose build` (all images), then `docker compose up -d --wait`. The content of the `api`, `worker` and `web` images changes.
- **Restart Prometheus after the checkout.** The alert rules must match the new `worker`: the maintenance alerts of 0.12.2 do not match the label of 0.12.3, nor the reverse. Prometheus mounts `observability/alert-rules.yml` as a single file and keeps reading the old one after `git checkout` replaces it, and `docker compose up -d` does not recreate a container whose definition is unchanged, so run `docker compose restart prometheus` once the new images are up. Grafana re-reads the dashboard directory by itself within a minute. Queries of your own on `oecp_maintenance_runs_total` or `oecp_maintenance_run_last_success_timestamp_seconds` change from `exported_job` to `maintenance_job`.
- **A protected `deploy/compose/tls/` directory blocks the checkout.** This release changes `deploy/compose/tls/README.md`. Where the directory belongs to root with mode 700, as Guide E step 2.4b leaves it, `git checkout v0.12.3` fails with "Permission denied" on that file. From `deploy/compose`, hand the directory to the operator account for the checkout and return it at once: `sudo chown -R "$(id -un)" tls && git checkout v0.12.3 && sudo chown -R root:root tls`. The modes do not change; check with `sudo ls -l tls` that the directory is still 700 and the key files 600.
- **Clones older than mid-November 2026** need `git fetch --tags --force origin` before the checkout: the tags `v0.10.0` to `v0.12.2` were re-created then, and a plain `git fetch --tags` keeps the old ones.

## [0.12.2] - 2026-11-09

### Security

- **Transitive dependencies:** the lockfile was refreshed inside the version ranges the dependents declare (no `pnpm.overrides`), which closes the Dependabot alerts of 2026-11-09:
  - `body-parser` 2.3.0 to 2.4.0 (alert 7) and `multer` 2.4.0 to 2.5.0 (alert 12), both pulled by `@nestjs/platform-express` and **running in production** in the `api` and `worker` images.
  - `node-forge` 1.4.0 to 1.4.3 (alerts 16 to 26) and `serialize-javascript` 7.1.2 to 7.1.4 (alert 13), both pulled by `nitropack`; they run at build time and are not in the server bundle of `web`.
  - `qs` 6.16.0 to 6.17.1 (alert 14, `supertest`) and `fast-uri` 3.1.8 to 3.1.9 (alerts 8 to 11, NestJS CLI and `@seriousme/openapi-schema-validator`): development only, in no image.
- **Still open**, because upstream has no release that fits:
  - `glob` 13.0.6 (alert 27): the fix is a new major release (14), awaited from `node-pg-migrate` and `nitropack`.
  - `deepmerge` 4.3.1 (alert 15): no fixed version exists.
  - `node-forge` (alert 6): listed as open when this release was prepared; GitHub closed it the same day, once the 1.4.3 refresh above was on `main` (build time only).
  - `minimatch` 10.2.6 (alert 28): the fix is the major release 11, which its dependents do not accept yet (`eslint`, `typescript-eslint`, the NestJS CLI, `js-beautify`, `archiver` and `glob` 13 through `node-pg-migrate`); all of them run at development or build time, none in an image.

### Changed

- **Dependencies:** `@nestjs/common`, `@nestjs/core` and `@nestjs/platform-express` 12.1.3 to 12.3.3, `@nestjs/config` 12.0.1 to 12.1.0, `bullmq` 6.3.15 to 6.7.1, `jose` 6.2.12 to 6.2.15 and `kysely` 0.29.6 to 0.29.8 in `apps/api`; `nuxt` 4.6.3 to 4.6.4 in `apps/web`; development dependencies `@nestjs/testing` 12.1.3 to 12.3.3 and `@nestjs/cli` 12.0.8 to 12.0.11 in `apps/api`. No `pnpm.overrides` were added.

### Upgrade notes

- No migration, no `BREAKING` change, no new environment variable or secret.
- From `deploy/compose`: `OECP_IMAGE_TAG=0.12.2 docker compose build` (all images), then `OECP_IMAGE_TAG=0.12.2 docker compose up -d --wait`. The content of the `api`, `worker` and `web` images changes.

## [0.12.1] - 2026-11-09

### Added

- **Docs:** `docs/onboarding/federation-hub.md`, a page with Mermaid diagrams on federating through a national hub: the parties and their agreements, the sign-in flow with the rule each party applies, which identifier reaches OACC, who defines, implements or uses what, a checklist before production and the known limits (decision 29, in progress). Linked from the sign-in paths guide, Guide A, the Keycloak README and the onboarding and docs indexes.

### Changed

- **Docs:** the known limits in `federation-hub.md`, `identity-paths.md` and the onboarding README no longer say that no real IdP has been connected: the host institution's real IdP, a member of its national federation, signs in end to end through the hub's test gateway; what remains untested is a partner IdP connected **directly**. The identifier policy agreed with the hub operator and the host IdP on 2026-11-03 is recorded (decision 29).

### Security

- **Dependencies:** `nodemailer` 10.1.1 to 10.3.1 in `apps/api` (GHSA-m943-m63m-w62w and GHSA-8c8m-p3m8-cjg8, address parser fixes), `nuxt` 4.6.2 to 4.6.3 in `apps/web`, and `happy-dom` 21.0.3 to 21.0.4 in `apps/web` (GHSA-834v-8h66-3h79). `happy-dom` is a development dependency used by the web tests and is not shipped in any image. OACC only mails addresses that administrators entered and that were validated, so the exposure to the `nodemailer` issues is low; the update closes the Dependabot alerts all the same.

### Upgrade notes

- **No new migration, no `BREAKING` change, no new variable.** The database schema is unchanged since 0010 (0.9.0); `db:migrate` has nothing to run and the `worker` need not be stopped.
- **Rebuild and restart.** There are no published images yet: `OECP_IMAGE_TAG=0.12.1 docker compose build` (all images), then `docker compose up -d --wait`. Only `api` and `worker` (`nodemailer`) and `web` (`nuxt`) change in content; the other images change only in their version label.

## [0.12.0] - 2026-10-28

### Upgrade notes

- **No new migration, no `BREAKING` change.** The database schema is unchanged
  since 0010 (0.9.0); `db:migrate` has nothing to run, the `worker` need not be
  stopped, and no hashed field changes (the first harvest or upload after the
  upgrade does not report unchanged records as `updated`). No error code is
  renamed.
- **Rebuild and restart.** There are no published images yet:
  `OECP_IMAGE_TAG=0.12.0 docker compose build` (all images: `oecp/postgres`,
  also used by `backup`, carries the release tag too), then
  `docker compose up -d --wait`. The `web` image carries the Nuxt security
  update; the other images change only in their version. `keycloak-config`
  re-applies `realm-oecp.yaml` on that `up` (the realm file is mounted, not
  built into an image), which adds the mapper described below.
- **New optional variable `OECP_SIR2_IDP_WANT_ASSERTIONS_ENCRYPTED`**, default
  `true` (what the realm file always required), passed to `keycloak-config` by
  Compose. Leave it out unless the hub does not encrypt its assertions yet; then
  set it to `false` in `.env` and re-apply (`docker compose run --rm
  keycloak-config`). The assertions stay signed. Remove it when the hub encrypts.
- **New mapper `username-from-mail` on the IdP `sir2`** (sync mode `IMPORT`).
  Users of `sir2` created **after** this upgrade get their e-mail as Keycloak
  username instead of the hub's `uid@schacHomeOrganization`. Users that already
  exist are **not** renamed: rename them by hand if their username is a personal
  identifier (admin console: *Realm settings*, *Login*, *Edit username* on;
  *Users*, the user, *Username*; switch *Edit username* off again; do not delete
  the user, it would lose its roles). The federated identity link, which stores
  the hub's value, is unchanged. Skip this if `sir2` is disabled (the default)
  or has never been used. See the Keycloak README, "SIR2 hub".
- **Pilot server with a local edit of `realm-oecp.yaml`** (for example the
  encryption line set to `"false"` for the SIR2 test gateway): drop the edit with
  `git checkout -- identity/keycloak/realm-oecp.yaml` before updating, add
  `OECP_SIR2_IDP_WANT_ASSERTIONS_ENCRYPTED=false` to `.env`, and re-apply. The
  effective configuration is the same, and `git pull`/`git checkout` of this or a
  later tag no longer conflicts with a dirty file.
- **Moving an organization from local to federated** now needs one more step
  (documented in Guide A, the sign-in paths guide, the manual and the runbook):
  *Remove* the old local administrators, then have the operator **delete their
  old Keycloak users** (or change both e-mail and username), then invite. A
  person whose old local account is still there cannot sign in through the
  university ("User with email/username ... already exists"). Check any move that
  is under way.

### Added

- Keycloak: `OECP_SIR2_IDP_WANT_ASSERTIONS_ENCRYPTED` (see the upgrade notes)
  for the `sir2` block, documented in `.env.example`, the Keycloak README and
  Guide E step 2.13.
- Keycloak: IdP mapper `username-from-mail` (`saml-username-idp-mapper`,
  template `${ATTRIBUTE.urn:oid:0.9.2342.19200300.100.1.3}`, target `LOCAL`,
  sync mode `IMPORT`) on `sir2`. The README records why `IMPORT` and not
  `FORCE` (an assertion without the attribute would blank the username of
  existing users), what it hides (admin console, Keycloak events and logs,
  `preferred_username`) and what it does not (the federated identity link,
  Keycloak's database and backups), and that the real fix is a non-personal
  identifier from the hub.
- Docs: troubleshooting entry for "Sign-in could not be started" with a
  self-signed certificate on the auth host (Compose README, runbook section 6):
  accept the auth host in each browser, again after Traefik restarts.

### Changed

- Docs: decision 29 records the first real federated sign-in (2026-10-28, through
  the SIR2 test gateway) and its findings: unencrypted assertions, the hub's
  identifier shown as username, and a local account blocking the first sign-in;
  spec section 4 describes the `sir2` IdP (still in progress).
- Docs: statements that called 0.10.0 the current release (manuals, guides,
  onboarding, production index, acceptance test plan) now refer to 0.12, and the
  checkout and image-tag examples to `v0.12.0`; the legal pages are described as
  existing since 0.11.0. The specification (section 12) lists 0.12.0.

### Fixed

- **Docs: the order for moving an organization from local to federated.** The
  guides said to set the alias, invite, and only then remove the old local
  accounts. *Remove* keeps the Keycloak user (with the e-mail as username and
  e-mail) until the account clean-up deletes it 12 months later, and
  first-broker-login never links by e-mail, so the first university sign-in of
  every person who had a local account failed. Corrected everywhere it
  appears, with the symptom and the fix.

### Security

- Web: `nuxt` 4.6.1 to 4.6.2 ([GHSA-vjh5-4x84-xrqp](https://github.com/advisories/GHSA-vjh5-4x84-xrqp)),
  with `pnpm-lock.yaml` regenerated (Dependabot's PR #8 changed `package.json`
  only and failed CI with `ERR_PNPM_OUTDATED_LOCKFILE`).

## [0.11.0] - 2026-10-28

### Upgrade notes

- **No new migration.** The database schema is unchanged since 0010 (0.9.0);
  `db:migrate` has nothing to run, the `worker` need not be stopped, and no
  hashed field changes (the first harvest or upload after the upgrade does not
  report unchanged records as `updated`). No `BREAKING` change; no error code
  is renamed (the message of `oecp.auth.no_role` now says "OACC role").
- **Rebuild and restart.** There are no published images yet:
  `OECP_IMAGE_TAG=0.11.0 docker compose build api web keycloak`, then
  `docker compose up -d --wait`. `keycloak-config` re-applies `realm-oecp.yaml`
  on that `up`: the realm gains the identity provider `sir2`, **disabled**, with
  `.invalid` placeholder URLs while the variables below are empty. Existing
  identity providers, SP certificates and tokens are not touched.
- **New environment variables (all optional).** `OECP_SIR2_IDP_ENABLED`
  (default `false`), `OECP_SIR2_IDP_ENTITY_ID`, `OECP_SIR2_IDP_SSO_URL`,
  `OECP_SIR2_IDP_SLO_URL` and `OECP_SIR2_IDP_SIGNING_CERT` are passed to
  `keycloak-config`; empty in `.env.example`. Leave them alone unless the
  alliance federates through the RedIRIS SIR2 hub (decision 29, still in
  progress); the procedure is in the Keycloak README ("SIR2 hub") and Guide E
  step 2.13. `OECP_REALM_DISPLAY_NAME` keeps the value of an existing `.env`;
  only the default changed to the new product name.
- **Alertmanager is now published on the server's loopback.** New
  `ALERTMANAGER_PORT` (default `9093`, add it to your `.env` or keep the
  default): port 9093 on `127.0.0.1` must be free, and `alertmanager` is
  recreated with `--web.external-url` on the next
  `docker compose --profile observability up -d`. Nothing is exposed beyond
  the loopback; the mail link opens through an SSH tunnel (Compose README,
  Guide E step 2.10).
- **SMTP STARTTLS in the API.** `SMTP_STARTTLS` defaults to `true` (it was
  `false`), as `OECP_SMTP_STARTTLS` always did in Compose. Compose
  deployments are unaffected; an api run outside Compose against a relay without
  STARTTLS must set `SMTP_STARTTLS=false`.
- **Optional: legal pages.** To publish the privacy notice and the accessibility
  statement, copy `privacy.en.md` and `accessibility.en.md` to the branding
  directory and run `docker compose up -d web`; until then both pages answer
  404 and the footer shows no link.
- **Optional: course images from a folder.** The new CLI command
  `docker compose run --rm -T api node dist/cli.js import-course-images --org <slug> --dir <dir> [--dry-run]`
  needs no configuration.

### Added

- Keycloak: realm identity provider `sir2` for the RedIRIS SIR2 hub (decision
  29), disabled unless `OECP_SIR2_IDP_ENABLED=true`; entity ID, SSO and SLO URLs
  and the pinned signing certificate come from `OECP_SIR2_IDP_ENTITY_ID`,
  `OECP_SIR2_IDP_SSO_URL`, `OECP_SIR2_IDP_SLO_URL` and
  `OECP_SIR2_IDP_SIGNING_CERT` (passed to `keycloak-config` by Compose, empty in
  `.env.example`, `.invalid` placeholders while empty). HTTP-Redirect binding for
  the signed AuthnRequest and the logout, principal `pairwise-id`, importers for
  `mail`, `schacHomeOrganization` and `displayName`. Documented in the Keycloak
  README ("SIR2 hub") and Guide E step 2.13, with the switch of an organization
  to `sir2`, the attribute check at the first login and the production change.
- API: an IdP with the config key `oecp.metadataRefresh: "false"` is skipped by
  `idp-metadata-refresh` (status `skipped`, no alert), also when the aggregate is
  configured; the `sir2` block uses it because the hub's unsigned metadata are not
  in the eduGAIN aggregate.
- Docs: agreements for federating through a national hub
  (`docs/onboarding/identity-paths.md`, "Federating through a national hub: what
  must be agreed", with the new row in "Which mode" and "Known limits in
  0.11.0"): what the alliance, the universities, the federations and the hub
  operator must settle, linked from Guide A step 3 and from the decisions log
  (decision 29, item f).
- Docs: generated illustrations for five of the ten example-alliance courses
  (`docs/data/example-alliance-2026-27/images/<organization>/`, one
  `images.csv` per organization, loaded with `import-course-images`); one
  course also carries `image_url` to exercise the URL fetch. The images are
  drawn by `images/generate.py`, so they carry no third-party rights.
- CLI: `import-course-images` sets course images from a local folder (`images.csv`
  with course code, file, English alt text, credit), reusing the image pipeline
  of the web form; idempotent, with `--dry-run`.
- Portal: public legal pages `/{locale}/privacy` and `/{locale}/accessibility`,
  server-rendered from `privacy.<lang>.md` and `accessibility.<lang>.md` in the
  branding directory (English fallback; HTTP 404 and `noindex` until the
  English text exists), with a safe built-in Markdown renderer (headings,
  paragraphs, emphasis, lists, http/https/mailto links, rules; raw HTML is
  escaped) and footer links shown once the English file is published. The
  privacy URL is the one declared in the SP metadata (Data Protection Code
  of Conduct v2).
- Branding directory: the two Markdown names are served
  (`text/markdown; charset=utf-8`, same caching, listed in
  `/branding/index.json`); `deploy/compose/branding/README.md` documents the
  files, the language fallback and the Markdown subset.
- Docs: privacy notice draft for the Aurora pilot
  (`docs/production/privacy-notice-draft.md`), built from the RoPA for the
  Foundation's review; the accessibility statement template says where to
  publish.
- Docs: acceptance test plan for the pilot (`docs/production/acceptance-test-plan.md`),
  nine scenario groups in local-account mode with result and sign-off tables.
- Docs: a fictional example alliance (`apps/api/db/seed/organizations.example.json`,
  four universities) and its courses (`docs/data/example-alliance-2026-27`, CSV
  template 1.3, ten courses) to try a deployment with realistic data.

### Fixed

- **Alertmanager link in alert mails.** The "View In Alertmanager" button
  pointed at `http://<container id>:9093/...`, which resolves nowhere.
  `alertmanager` now starts with `--web.external-url=http://127.0.0.1:${ALERTMANAGER_PORT:-9093}`
  and `--web.route-prefix=/`, and publishes that port on the server's loopback
  only (new `ALERTMANAGER_PORT=9093` in `.env.example`; before, Alertmanager had no
  published port). The link opens through an SSH tunnel next to Grafana:
  `ssh -N -L 3001:127.0.0.1:3001 -L 9093:127.0.0.1:9093 <operator>@<host>`
  (Compose README, Guide E step 2.10, runbook section 7).
- **`deploy/compose/secrets/README.md`: SAML key commands.** The "equivalent openssl
  commands" and the inspection one-liner still used `openssl pkey -outform DER`
  and `openssl base64 -A`; they now match `tools/scripts/gen-saml-keys.sh`
  (`openssl pkcs8 -topk8 -nocrypt -outform DER | base64 | tr -d '\n'`,
  `base64 --decode`), since OpenSSL 3.0 writes PKCS#1 with `pkey -outform DER`.
- **Check of the realm import.** `docker compose wait keycloak-config` fails
  with "no containers for project" (exit 1) on Compose v2.27 once the one-shot
  container has exited. The Compose README, `compose.yaml`, Guide A step 2 and
  Guide E step 2.5 now check `docker compose ps -a keycloak-config --format '{{.Status}}'`
  (`Exited (0)`) and `docker compose logs keycloak-config | grep -i import`.
- The invitation acceptance page shows the organization by name and slug
  (for example "University of Iceland (uice)") instead of its id; the id
  remains as a fallback while the public reference loads or when it does
  not contain the organization.
- `SMTP_STARTTLS` now defaults to `true` in the API, matching
  `OECP_SMTP_STARTTLS` in `deploy/compose/compose.yaml` and `.env.example`
  (STARTTLS required unless set to `false`).
- The invitation create and resend endpoints derived the returned `status`
  with the wall clock instead of the service clock, so the response could
  say `expired` for an invitation the service had just created with a
  shorter test clock; `InvitationsService.toApi` now maps rows with its own
  clock (the controllers no longer import the mapper).

### Changed

- **Product name**: Open Alliance Course Catalogue (OACC), subtitle 'the open
  course catalogue for European University alliances' (decision 30). The visible
  name changes in the documentation, the portal and login texts and
  `publiccode.yml`; the technical identifiers (`OECP_*` variables, realm `oecp`,
  packages `@oecp/*`, images `oecp/*`, error codes `oecp.*`, `ext.oecp`) are
  unchanged and `oecp` is the internal code name. No action for operators; a
  deployment's `OECP_REALM_DISPLAY_NAME` keeps its own value.
- **Docs from the first production deployment (Aurora pilot at URV).**
  `secrets/README.md`: rotation of `grafana_admin_password` (read only at
  Grafana's first start; `grafana cli admin reset-admin-password`, verified
  with `/api/user`) and a warning never to `cat` a secret into a shared terminal.
  Guide E: step 2.12 states that the console sign-in is the `master` realm's
  service account (`KEYCLOAK_ADMIN_USER`, `secrets/keycloak_admin_password`), not
  an OECP administrator account; step 2.13 notes the SIR2 proxy-IdP option
  (decision pending); section 5 records the pilot's public outbound IP, host
  and the URV answer on IdP metadata.

### Removed

- Docs: the course data of the first alliance (`docs/data/aurora-virtual-campus-2026-27`)
  leaves the repository before it goes public; it is kept in the alliance's
  private deployment material. A fictional example dataset replaces it (see
  Added).
- Tests: the CSV fixtures derived from the first alliance's courses are replaced by
  fictional ones (`example-alliance.*.csv`).

## [0.10.0] - 2026-10-21

### Upgrade notes

- **No new migration.** The database schema is unchanged since 0009 and
  0010 (0.9.0); `db:migrate` has nothing to run, and no hashed field
  changes.
- **Stable SAML keys (new Docker secrets).** `keycloak-config` now needs four
  more secret files in `deploy/compose/secrets/`: `keycloak_saml_sig_key`,
  `keycloak_saml_sig_cert`, `keycloak_saml_enc_key`, `keycloak_saml_enc_cert`.
  Create them **before the next `docker compose up`** with
  `bash tools/scripts/gen-saml-keys.sh --dir deploy/compose/secrets` (RSA 3072,
  self-signed, 10 years). Without them the import fails with a missing-file
  error: it does not fall back to the generated keys. New installations get
  them in the secrets step of the guides. The first import adds two key
  providers to the realm (`oecp-saml-signing`, `oecp-saml-encryption`,
  priority 200 over the generated keys, which stay enabled), so on an
  **existing deployment the SP
  certificates change once**: send the new metadata
  (`tools/scripts/sp-metadata.mjs`, or the per-alias descriptors) to the
  federation and to every partner IdP that holds the old certificates before
  or right after the upgrade. The imported RS256 key also signs the realm's
  tokens (Keycloak selects the active key by use and algorithm); tokens issued
  before stay valid until they expire. Keep an offline copy of the four files.
- **Realm**: `keycloak-config` re-applies `realm-oecp.yaml` on the next
  `docker compose up` (it now holds the two `rsa` key providers; `docker
  compose wait keycloak-config` exits 0).
- **Institution-issued TLS (optional).** Deployments that keep ACME need
  nothing. To serve a certificate issued by the hosting institution, put the
  PEM chain and key in the new git-ignored `deploy/compose/tls/` (or the
  directory named by `OECP_TLS_DIR`) and copy
  `traefik/dynamic/tls.yaml.example` to `traefik/dynamic/tls.yaml` (Guide E,
  step 2.4b).
- **Images must be rebuilt** (`@xmldom/xmldom`, `sharp`, `bullmq`,
  `nodemailer` and `xml-crypto` change): `docker compose up -d --build --wait`
  recreates `api`, `worker` and `web`.
- No renamed or removed variable or secret; the four SAML secrets above are
  the only new required files.

### Added

- Identity: the realm imports its SAML signing and encryption key pairs from
  Docker secrets (`components` of `realm-oecp.yaml`, `rsa` key providers), so
  the SP certificates exist before the server and survive a database
  reinstall; `tools/scripts/gen-saml-keys.sh` creates them (shellcheck-clean,
  `--force` required to replace), documented in `deploy/compose/secrets/README.md`,
  the Keycloak README, Guide E (steps 2.3 and 2.13) and the runbook (secrets
  inventory). Verified against Keycloak 26.8.1 and keycloak-config-cli 6.5.1
  (fresh import, idempotent re-run). The script converts the key with
  `openssl pkcs8 -topk8` (`openssl pkey -outform DER` writes PKCS#1 on
  OpenSSL 3.0) and encodes with `base64 | tr -d '\n'`, so it behaves the same
  on macOS and Linux.
- Identity: `tools/scripts/sp-metadata.mjs`, the multi-ACS SP metadata
  generator (Node, no dependencies): one `EntityDescriptor` with an HTTP-POST
  ACS per IdP alias (enabled in the realm file or listed in `reserveAliases`),
  stable append-only ACS indexes in `identity/keycloak/sp-metadata.indexes.json`,
  REFEDS Personalized Access, CoCo v2 and Sirtfi, MDUI, organization and
  contacts from `identity/keycloak/sp-metadata.config.example.yaml`, signed
  requests and encrypted assertions required. Certificates come from the secret
  files (so it works before deployment) or from the Admin API; `--check`,
  `xmllint` well-formedness, optional XSD validation; tests in
  `tools/scripts/sp-metadata.test.mjs` (`node --test`, run by CI). The design
  note `identity/keycloak/scripts/sp-metadata.md` is now the user guide.
- Deployment: TLS with certificates issued by the hosting institution, next to
  ACME. `traefik/dynamic/tls.yaml.example` (copied to the git-ignored
  `tls.yaml`) loads one or two PEM chains and keys from the new git-ignored
  `deploy/compose/tls/` (mounted read-only at `/etc/traefik/tls`, directory
  override `OECP_TLS_DIR`) and makes the portal certificate Traefik's default,
  so the in-host TLS probe and `OecpTlsCertificateExpiring` watch it. Guide E
  step 2.4b, the Compose README production checklist and a new runbook section
  "Certificate renewal (institution-issued)" document the files, the
  `openssl` checks, the annual renewal and rollback. Traefik's file provider
  does not watch the PEM files: `touch traefik/dynamic/tls.yaml` after
  replacing them; a key that does not match the certificate makes Traefik
  serve no certificate, so check before reloading. The expiry alert texts
  mention the institution-issued path.
- Docs: `docs/architecture.md`, four Mermaid diagrams (solution context with
  the three channels, Compose deployment, API modules and queues, course data
  flow), linked from the docs index, the spec and the README.
- Docs: `docs/onboarding/identity-paths.md`, the federated (eduGAIN) and
  local-account onboarding paths side by side with a decision table and what
  a partner's identity team must provide; Guides B and C branch on the mode;
  local accounts are documented as the permanent mode for universities
  outside eduGAIN.
- Docs: Guide E (hosting operator) steps 2.7, 2.10, 2.11 and 2.12 show the
  screens their checks describe: the Keycloak set-up e-mail, the Alertmanager
  delivery test, the Grafana overview, the branded home page and the Keycloak
  admin console with its "temporary admin" banner; three new screenshots in
  `docs/images/ops-*.png`, catalogued in `docs/images/README.md`.
- Docs: Guides A to D, Guide E 2.13 and 3, and the sign-in paths page show the
  screens their steps describe; ten new screenshots
  (`docs/images/onboarding-*.png` and `ops-grafana-logs.png`), catalogued in
  `docs/images/README.md`; Guide C now says template 1.3.
- Docs: the repository README shows the public catalogue and the home page
  (two unbranded screenshots, `docs/images/readme-*.png`), and
  `publiccode.yml` lists them as `screenshots`.
- Docs: the web form guide and the production runbook show the screens they
  describe (course wizard, status override box, course history; Grafana
  overview with the Certificates row, Prometheus rule health with the 26
  rules, Alertmanager, the IdP certificate field in Keycloak); four new and
  two retaken screenshots; the runbook names the Keycloak field "Validating
  X509 certificates".
- Docs: `docs/production/go-public-checklist.md` (GitHub settings and checks
  before making the repository public), SECURITY.md prefers private
  vulnerability reporting, `tools/scripts/github-releases.sh` creates the
  GitHub releases from the CHANGELOG.

### Changed

- API: `@xmldom/xmldom` 0.9 (new `onError` parser API; every parse
  diagnostic still aborts the metadata verification), `sharp` 0.35 (typed
  imports), `bullmq` 6.3.15, `nodemailer` 10.1.1, `xml-crypto` 6.4.0.

## [0.9.0] - 2026-10-16

### Upgrade notes

- **Migrations 0009 and 0010** (`0009_course_level_trigger.sql`,
  `0010_sync_run_files.sql`): a trigger that keeps `courses.level` equal to
  `levels[1]` (with a backfill that does not touch `updated_at`) and a
  `sync_runs.files` column backfilled from the `upload.create` audit rows.
  Both additive and fast (no table rewrite; brief locks). 0009 is
  reversible (its Down drops the trigger and function, the data stay); 0010
  is reversible with data loss (its Down drops the stored file names). No
  hashed field changes, so the first harvest or upload after the upgrade
  reports unchanged records as unchanged. Run
  `docker compose run --rm api pnpm db:migrate` after pulling the images.
- **Realm**: the client scope `oecp` gains the `schac_home_organization`
  mapper; `keycloak-config` re-applies `realm-oecp.yaml` on the next
  `docker compose up` (`docker compose wait keycloak-config` exits 0).
- **Images must be rebuilt**: `docker compose up -d --build --wait` recreates
  `api`, `worker` and `web`.
- No new secret or variable.

### Added

- Identity: the access token carries `schac_home_organization` (a protocol
  mapper on the client scope `oecp`, from the Keycloak user attribute
  `schacHomeOrganization`, always an array); invitation acceptance reads the
  claim first and falls back to the Admin API lookup only when it is absent.
- Public API: `texts.<lang>.updated_at` and `offerings[].updated_at`
  (ISO 8601, never null) on the course page response; a language's texts are
  now written only when they change, so the date is the language's last
  change and not the course's. The portal shows the date of the shown
  language under its texts and a *Last updated* row on each offering, as
  `<time>` elements with the machine-readable value.
- Admin API: `SyncRun.files` with the original file names of a CSV upload
  (`{courses?, offerings?}`, null for harvests and form saves, kept after the
  files are purged, backfilled by migration 0010; non-ASCII file names are
  decoded as UTF-8); `GET /api/admin/v1/reference?org=` returning the lists
  the server validates uploads against (delivery modes, ISCED broad fields,
  sub-unit codes, course codes; `language_tags` null while no list is
  enforced), scoped to the caller's organization and sub-units with a
  60-second private cache; the inline upload 201 response has a schema
  (`csvUploadInlineResponse`) and `adminCsvReference` has a helper that
  turns it into the browser validator's reference data. The admin run
  summary shows the stored file names.
- Database: migration 0009 enforces `courses.level = levels[1]` with the
  trigger `courses_level_from_levels` (a write of `level` alone is replaced
  by `levels[1]`); migration 0010 adds `sync_runs.files` with a CHECK on its
  shape.
- Ingestion: a CSV write to a course or offering that still carries
  overrides from an `oeapi` period drops them (the course's text overrides
  included), resets the content hash so the row applies, and audits
  `course.overrides_drop` / `course_offering.overrides_drop` with the keys
  dropped; harvests keep overrides. The spec states the intended rule for
  rejected entities: counted as seen (`absent_count` reset) but not
  republished.

- CI: the identity path is an end-to-end suite (`tools/e2e-identity`,
  Playwright Test 1.59, four specs: bootstrap and local account, brokered
  acceptance through the test SAML IdP, the e-mail / IdP / schacHomeOrganization
  mismatches and the no-linking rule, invitation refused when the IdP is not
  enabled) run by the new workflow `E2E` (`.github/workflows/e2e.yml`) on
  pushes to `main`, on pull requests that touch the stack and on demand: it
  builds and starts the Compose stack with the `dev` profile in the runner,
  migrates, seeds, maps the two hosts, runs the suite and uploads traces and
  logs on failure. The manual scripts are replaced by the suite (`npx
  playwright test`).
- API: a self-hosted OpenAPI viewer at `GET /api/public/v1/docs` and
  `GET /api/admin/v1/docs` (Redoc 2.5.4 standalone bundle vendored under
  `apps/api/static/openapi/`, MIT with ISC, BSD-3-Clause and Apache-2.0
  parts recorded in `REUSE.toml`; SHA-256 checked at start-up; the Redocly
  logo request to a CDN patched to a data URL) served with its own Traefik
  router and Content-Security-Policy (`script-src 'self'`, no inline script,
  styles `'unsafe-inline'` because Redoc injects them), the bundle at
  `/api/docs-assets/<version>/redoc.standalone.js` with immutable caching and
  a 10 r/s rate limit; no request leaves the portal origin.
- Docs: user manuals for the partner administrator
  (`docs/manuals/partner-admin.md`) and the alliance administrator
  (`docs/manuals/alliance-admin.md`), task by task with 23 new annotated
  screenshots in `docs/images/` (`manual-*.png`), linked from the onboarding
  guides and the docs index.
- Docs: decision 28, the Aurora Foundation permits the nine partner
  universities' logos in the catalogue (`partner-<slug>` files in the
  branding directory); the administrator lifecycle page documents what to do
  when a local account's password or authenticator is lost.
- Admin panel: the dashboard shows the administrator's organization by name
  and slug instead of its identifier; the Invitations tile tells partner
  administrators the module is read-only for them; sync run and upload
  reports show a *Record* column with the course or offering code of each
  finding (harvest findings had no file or row to identify the course).

### Changed

- CSV JSON Schema (`/api/admin/v1/csv/schema`): single-value cells
  (`status`, `kind`, `level` and the date columns) now `$ref` the canonical
  schema, which the document bundles under `$defs["oecp-canonical-1"]` with
  its own `$id` (`urn:oecp:schema:canonical:1`), so the served document stays
  self-contained; the canonical schema gains the `$defs` `lifecycleStatus`,
  `courseKind`, `courseLevel`, `isoDate` and `deliveryModeCode`. Dates now
  reject non-calendar values such as 2027-02-30. The authoring guide
  explains how to load the document with Ajv.
- Portal: partner logos are rendered 32 pixels high on the cards and 48 on
  the course page (24 and 40 before), since official logos come on 2:1
  canvases; the branding README asks for logos trimmed to the mark.
- Docs: Guide D and the docs index say CSV template 1.3; the spec lists
  Invitations as an organization module (read-only for partner admins).
- Admin console: the CSV console checks course codes, sub-unit codes and
  attribute values in the browser against `GET /api/admin/v1/reference`
  (fetched past the HTTP cache, and again after every upload); when the
  call fails it falls back to the public lists and says so.

## [0.8.0] - 2026-10-16

Content release: images per course (decision 27) stored and served by OECP with CSV template 1.3, favicon and partner logos from the branding directory, the hosting operator guide verified on a clean install, the public screenshots retaken, every document in English, decisions 27 and the repository renamed to LAArino/OACC.

### Upgrade notes

- **Migration 0008** (`0008_course_images.sql`): `ALTER TABLE courses ADD COLUMN …` with defaults and CHECK constraints, additive and fast (no table rewrite in PostgreSQL 16; a brief ACCESS EXCLUSIVE lock); reversible with its Down section. Run `docker compose run --rm api pnpm db:migrate` after pulling the images.
- **Images must be rebuilt**: the `api` image gains `sharp`; `docker compose up -d --build --wait` recreates `api`, `worker` and `web`. The `api` router of Traefik now also matches `/media` (label change, applied when `api` is recreated).
- **CSV template 1.3** is current (1.0–1.2 still accepted); the admin console offers the 1.3 schema.
- No new secret or required variable; `OECP_FAVICON_IMAGE` is optional.

### Added

- API: course images (decision 27). Migration `0008_course_images` adds
  `image_key`, `image_alt` (per language), `image_decorative`, `image_credit`,
  `image_width`, `image_height`, `image_source_url` and `image_updated_at` to
  `courses` (an image is decorative or has an English alt, CHECK). New media
  module with `sharp` 0.34.5 (Apache-2.0; its prebuilt libvips binaries are
  LGPL-3.0-or-later, dynamically linked and unmodified, an EUPL-compatible
  licence recorded in ADR 0006; no Dockerfile change): JPEG, PNG or WebP sniffed from the bytes, ≤ 5 MiB and 40
  megapixels, re-encoded without metadata to WebP `lg` (inside 1600×1600) and
  `sm` (inside 640×640), stored under `OECP_UPLOADS_DIR/media/courses/<id>/`
  with a content-hash key, written atomically; the retention job deletes the
  directory of hard-deleted courses. Admin `PUT` (multipart), `PATCH` and
  `DELETE /api/admin/v1/courses/{id}/image` (also on harvested courses),
  audited `course.image_set` / `course.image_removed`; `AdminCourse.image`.
  Anonymous `GET /media/courses/{id}/{key}.{lg|sm}.webp` (immutable caching,
  weak `ETag`, `HEAD`), routed by Traefik with `PathPrefix(/media)`. Public
  cards and course page carry `image` (`url`, `thumbnail_url`, `alt`,
  `decorative`, `credit`, `width`, `height`), `/oeapi/v5` courses
  `ext.oecp_image` with absolute URLs. CSV template 1.3 (1.0–1.2 accepted):
  `image_url`, `image_alt_en`, `image_credit`; after a successful run each new
  URL is fetched by the worker (queue `media`) with the harvester's SSRF rules
  (https:443 only, public addresses pinned, ≤ 3 https redirects, 20 s,
  5 MiB); failures are warnings `oecp.media.fetch_failed` on the run. Six new
  error codes `oecp.media.*` (144 in all); OpenAPI documents regenerated; the
  harvester never writes the image columns (unit and integration tests).
  Admin panel: an **Image** card in the course wizard's Review step (existing
  courses, write and overrides modes; a new course is asked to save first)
  with preview, file picker checked in the browser (JPEG, PNG or WebP,
  ≤ 5 MiB), English alternative text or "decorative", credit, and Upload or
  Replace (`PUT` multipart), Save text (`PATCH`) and Remove (`DELETE`, after
  a confirmation); messages for the five `oecp.media.*` errors it can meet;
  unsaved wizard edits are kept when the image changes. The CSV console
  offers template 1.3 (`oecp-csv-1.3.schema.json`) and explains its image
  columns; the course page's schema.org JSON-LD carries `image` (the absolute
  `lg` URL, as `og:image`).

- Web: a favicon of the portal's own (`apps/web/public/favicon.svg`, an open
  book in a portal arch), replaceable per deployment with
  `NUXT_PUBLIC_FAVICON_IMAGE` (Compose `OECP_FAVICON_IMAGE`, e.g.
  `/branding/favicon.svg`); `app.vue` and `error.vue` link it with its type.
- Web: partner logos by file convention, without a data-model change: a
  branding file `partner-<slug>.svg` (or `.png`, `.webp`) is shown next to the
  university name on the course cards (1.5rem high) and the course page
  (2.5rem), decorative (`alt=""`). The branding middleware answers
  `/branding/index.json` with the servable file names (`{"files": [...]}`,
  directory re-read at most once a minute, `max-age=60`, 404 when no branding
  directory is configured); `useBrandingIndex()` reads it once per app and
  lists no files on any failure.
- Web: the course list's own header image is framed at 12:5 (2.4:1) on wide
  screens; the home image stays 3:1. `branding/README.md` gives the
  recommended size of every branding image.

- Docs: Guide E for the hosting operator, `docs/onboarding/hosting-operator.md`:
  the ordered path from an empty server to the pilot (day 0 requests to the
  institution, host requirements, installation steps each with a check,
  hardening recap, operator go-live checklist), the day-2 schedule mapped to
  the runbook, the alert-to-section map, upgrades, secrets and the runbook
  items to complete, and the URV pilot (`lspurv.urv.cat`) as worked example
  with its open questions. Linked from the onboarding index (decision tree and
  table), the documentation index, the root README and Guide A step 2.

- Docs: the four public-portal screenshots in `docs/images/` retaken on
  release 0.7.0 with the deployment branding and the real Aurora Virtual
  Campus courses.

- Docs: decision 27 (images per course, taken as recommended on 2026-10-16:
  one image per course stored in OECP, no external links, no identifiable
  people, mandatory alt text, partner logo as fallback; the current website's
  photographs are not migrated) and its backlog row.

### Changed

- Docs: every document is now in English. The owner decisions log
  (`docs/decisions-log.md`) is translated in place; the Spanish original is
  frozen at row 26 in `docs/archive/decisions-log.es.md`. The four reviews
  [R00]–[R03] are translated and renamed (`docs/review/00-consolidated-pending-decisions.md`,
  `01-identity.md`, `02-data-model-and-ingestion.md`,
  `03-architecture-stack-licences.md`). The original specification v3.0 moves
  untranslated to `docs/archive/spec-v3.0-original.es.md`; archived documents
  are never updated. References in the ADRs, the specifications and the
  documentation index follow the new paths; the index drops its "Language"
  column, and CONTRIBUTING states the rule.

## [0.7.0] - 2026-10-15

Operations and content release: container logs shipped to Loki through Grafana Alloy with time-based retention; certificate expiry metrics and alerts for the partner identity providers and the portal's TLS; the 13 courses of the Aurora Virtual Campus 2026-27 as the first real CSV upload; an accessibility audit (WCAG 2.1 AA) with fixes and the statement filled; the administrator lifecycle page and decision 26; shellcheck in CI; every README and document aligned with the implementation.

### Added

- Accessibility audit (WCAG 2.1 AA), `docs/production/accessibility-audit-2026-10.md`:
  axe-core 4.14 on 39 page states of the portal and the admin panel in
  Chromium, desktop and mobile (2 serious issues before, none after),
  scripted keyboard checks, an accessibility-tree review and reflow at 320 px
  and 200 % zoom; findings with fixes, the open items, and a 10-step
  screen-reader script for the session still to run (backlog). The
  accessibility statement template lists what was checked and the known
  limitations. `SkipLink` component; `apps/web/test/a11y-css.test.ts` guards
  the stylesheet rules found in the audit.
- Data: `docs/data/aurora-virtual-campus-2026-27/`, the 13 courses of the
  Aurora Virtual Campus website (2026-10-15) transcribed into CSV template
  1.2, one `courses.csv` and `offerings.csv` per offering university, with a
  README listing what the website does not state (instructors, several
  assessments and prerequisites, functional contact addresses). Uploaded to
  the development stack as the first real test of the template: 5 uploads,
  26 records created, Handbook warnings only.
- Docs: `docs/onboarding/administrator-lifecycle.md`, the administrator
  lifecycle on one page (invitation, sign-in mode, removal, dormancy, account
  clean-up, recertification) with the defaults as shipped and the choices;
  decision 26: both jobs stay in dry run during the pilot, recertification is
  a manual yearly review.
- CI: shellcheck (`koalaman/shellcheck` 0.11, `-S style`) over every shell
  script of `deploy/` and `tools/` (entrypoints, pgBackRest wrappers, restore
  drill, OEAPI mock scripts) in the job "Validate Docker Compose file"; the
  mock smoke test quotes its curl arguments. Closes the last CI row of the
  backlog.
- Docs: every README and documentation page audited against the code,
  Compose and seeds after 0.6.0 and the unreleased work (32 files): module
  and service tables, environment variables, alert tables, counts (138 error
  codes, 26 alert rules), release references, the production templates
  (RoPA, DPIA, art. 28 checklist) and the spec's status tags; stale
  "not yet" statements removed; the attribute seed comment and the Compose
  header now cite the confirmed list and spec v4.1.
- Certificate expiry alerts (spec §10). The worker exports
  `oecp_idp_certificate_expiry_timestamp_seconds{alias,enabled}` (latest
  `notAfter` among each Keycloak IdP's SAML signing certificates; read at
  start, after every IdP metadata refresh and hourly) and
  `oecp_idp_certificate_check_last_success_timestamp_seconds`. The blackbox
  exporter probes Traefik's certificate on `https://traefik:443/` (module
  `http_tls`, job `tls`; `blackbox-exporter` joins the `edge` network). New
  alert group `oecp-certificates`: `OecpIdpCertificateExpiring` (30 d
  warning, 7 d critical), `OecpIdpCertificateExpired`,
  `OecpIdpCertificateCheckStale` (24 h), `OecpTlsCertificateExpiring` (21 d
  warning, 7 d critical), `OecpTlsProbeFailing`. Grafana row *Certificates*.
  Alertmanager's critical-over-warning inhibition also matches `alias` and
  `instance`. In production the ACME certificate must be Traefik's default
  certificate for the probe to watch it (Compose README, Alerting).
- Deployment: container logs shipped to Loki (spec §10), so log retention is
  time-based. Profile `observability` gains Grafana Alloy 1.20.1
  (`observability/alloy.alloy`: every container of the Compose project,
  labelled `service`, `container`, `project`; Traefik lines `log_type` `access`
  or `app`; pino levels named) and a read-only Docker socket proxy
  (`tecnativa/docker-socket-proxy` 0.5.0: GET containers, events and networks
  only, on the internal network `docker-api`). Loki keeps the Traefik access
  log 30 days (`retention_stream`) and everything else 90 days. New Grafana
  dashboard *OECP logs* (volume by service and level, logs by service, Traefik
  access log). The json-file rotation stays as the local fallback.

### Fixed

- Accessibility defects found in the audit (`apps/web`): danger-text buttons
  (*Delete organization*, *Remove*, *Revoke*, *Delete course*, *Delete
  offering*) were dark red on the primary blue (1.05:1); error pages had no
  `<html lang>` and no skip link; admin tables, the course review step, the
  CSV file input and the course page's offerings scrolled the whole page
  sideways at 320 px (visually hidden cell texts positioned against the page,
  fact lists and the apply button not wrapping); pagination links, filter
  chips and *Clear all* were all announced as the current page (router
  `aria-current` ignores the query); *Refresh* buttons on the network,
  organizations, maintenance and invitations pages dropped the keyboard focus
  while loading (`disabled` replaced by `aria-disabled`); date fields lost
  the focus outline on their calendar button.

## [0.6.0] - 2026-10-15

Deployment branding (header images and alliance logo served from a branding directory), invitations refused when the organization's identity provider is not enabled, the sign-in mode per organization recorded as decision 22, the Aurora attribute seed aligned with the Aurora website, guides and index synchronised with the implementation, a developer guide in CONTRIBUTING.md.

### Added

- API and admin panel: invitations to an organization whose identity provider
  (`keycloak_idp_alias`) is missing or disabled in the Keycloak realm are
  refused with 409 `oecp.invitation.idp_not_enabled` (extension member
  `idp_alias`), since Keycloak would ignore the `idp` hint and the invitee could
  not sign in; when Keycloak does not answer the check is skipped and logged.
  The invitations panel warns beforehand when the organization has an alias
  that the public reference does not publish, with a link to the organization.
- Web: deployment branding. The home page and the course list show an optional header image
  (`NUXT_PUBLIC_HERO_IMAGE`, with `NUXT_PUBLIC_HERO_IMAGE_ALT`; decorative
  `alt=""` by default; the course list may have its own,
  `NUXT_PUBLIC_HERO_IMAGE_COURSES` and `_ALT`; also the `og:image` link preview) and the site header an
  optional alliance logo instead of the text brand (`NUXT_PUBLIC_LOGO_IMAGE`,
  alt text = alliance name). The images are deployment configuration, never
  repository content: the web app serves the directory `NUXT_BRANDING_DIR` at
  `/branding/<file>` (lower-case names, image extensions only, GET/HEAD, weak
  `ETag`, one-day cache, no cookies). Compose mounts
  `deploy/compose/branding/` (or `OECP_BRANDING_DIR`) read-only and passes
  `OECP_HERO_IMAGE`, `OECP_HERO_IMAGE_ALT` and `OECP_LOGO_IMAGE`; see
  `deploy/compose/branding/README.md`. The CSP is unchanged.
- Docs: decision 22 in the decisions log: the sign-in mode is chosen per
  organization by `keycloak_idp_alias` (local Keycloak accounts with password
  and TOTP for the alliance organization and for universities outside eduGAIN
  or not yet connected; the university's IdP plus TOTP otherwise), with the
  migration path from local to federated; a mixed mode within one
  organization is not supported (backlog row, revisited only on a real case).
- Docs: decisions 23 to 25 in the decisions log: administrators' e-mail
  addresses stay in the audit log for 36 months as implemented; partner
  universities and the Aurora Foundation are independent controllers (art. 28
  checklist, section B); the portal's branding images are the deployment's own
  (own generated photographs, the Aurora logo with the Foundation's permission).
- Docs: "Development environment" section in `CONTRIBUTING.md`: prerequisites,
  the `dev` Compose stack, lint, type check and tests (including the database
  suites with `DATABASE_URL_TEST`), OpenAPI generation, the identity E2E
  scripts, the Compose and alerting checks CI runs, REUSE, and where the
  development credentials live.
- Docs: three operations screenshots in `docs/images/` (Grafana dashboard
  "OECP overview", Prometheus alert rules, public API OpenAPI document in
  Redoc).

### Changed

- Seed: the Aurora attribute definitions follow the filters of the Aurora
  Virtual Campus website (confirmed by the owner on 2026-10-15): educational
  hubs keep their six values with the website's labels plus `other`;
  `target_audience` is now `students`, `academics`, `administrative_staff`,
  `other` (was `students`, `phd_candidates`, `staff`); `competence_framework`
  lists the three Aurora frameworks `louis`, `seizmic`, `bevi` and `none`; the
  17 SDGs are unchanged. The CSV guide and the Virtual Campus sample follow.
  Deployments that already loaded the old definitions re-run
  `oecp seed-attribute-definitions` and replace `phd_candidates` with
  `academics` (and `staff` with `administrative_staff`) on existing courses.
- Docs: onboarding guides, data-provider guides, documentation index and
  production README synchronised with release 0.5.0: backups (profile
  `backup`, restore drill) and alerting (profile `observability`) replace the
  interim `pg_dump` advice, release references read 0.5.0, the login model
  per organization is explained in Guide A step 3; backlog cleaned of the
  items already done (onboarding and data-provider guides, GDPR set, spec
  v4.1, ADRs 0007–0017, developer guide and release process; the CI item is
  reduced to shellcheck).
- Docs: `docs/RELEASING.md` and the Compose README no longer say that CI
  skips the database suites and the promtool/amtool checks (it runs both since
  0.5.0); the RoPA backup entry describes the 35-day pgBackRest window as
  built and notes that the secret files are not in the backups.
- Observability: the Grafana panel "5xx ratio" pins its axis to 0–100 %
  (`min` 0, `max` 1), so an all-zero series no longer autoscales to 10 000 %.
- Seed: Paris-East Créteil University (`upec`) has `keycloak_idp_alias: null`
  in `apps/api/db/seed/organizations.aurora.json` (and the default seed), so
  its administrators get local Keycloak accounts (decision 22) instead of a
  federated login that no realm IdP serves.

## [0.5.0] - 2026-10-15

Operations release: pgBackRest backups with WAL archiving, 35-day retention and a restore drill script; Prometheus metrics on the api and the worker with Alertmanager, alert rules and a Grafana dashboard in the observability profile; a strict nonce-based Content-Security-Policy on the portal; OpenAPI 3.1 documents for the public and administration APIs; README rewrite.

### Added

- API: OpenAPI 3.1 documents of the public catalogue API and the admin API,
  generated from the Zod contracts of `@oecp/schemas` with Zod 4's native
  `z.toJSONSchema` and an operation table per route
  (`apps/api/src/openapi/`). Served anonymously, built once at start-up, at
  `GET /api/public/v1/openapi.json` and `GET /api/admin/v1/openapi.json`
  (`Cache-Control: public, max-age=3600`, weak `ETag`); committed as
  `docs/api/oecp-public-api.openapi.json` (6 operations) and
  `docs/api/oecp-admin-api.openapi.json` (47 operations) with a README (how to
  regenerate, view and version them). Every error is `application/problem+json`
  with a shared `ProblemDetails` whose `errors[].code` lists the 137 stable
  codes; the admin document has the `bearerAuth` scheme with the required
  claims and the roles of each operation in `x-oecp-roles`. No HTML viewer:
  the `/api` Content-Security-Policy forbids it (backlog).
- Tooling: `pnpm openapi:generate` (writes `docs/api/*.json`) and
  `pnpm openapi:check` (validates them and fails when the committed files are
  out of date), run in the CI job "Lint, type check, test". A unit test checks
  that the documents are valid OpenAPI 3.1 (`@seriousme/openapi-schema-validator`
  2.11.0, MIT, development dependency) and cover exactly the routes the Nest
  application registers under `/api/public/v1` and `/api/admin/v1`, with the
  roles of the guards and the success status of each handler.
- API and worker: Prometheus metrics (spec §10) with `@prometheus-io/client`
  0.16.1, the successor of the deprecated `prom-client` (Apache-2.0, a
  permissive licence compatible with EUPL-1.2 as ADR 0001 and ADR 0006
  require). `GET /metrics` (text format, no authentication) on the api
  (port 3000) and on the worker's internal health server (port 3001), for the
  internal network only (Traefik routes neither); `OECP_METRICS_ENABLED`
  (default `true`) turns both off (404). Both processes export the Node.js and
  process defaults with the `oecp_` prefix and
  `oecp_build_info{version,commit}` (`OECP_GIT_COMMIT`, else `unknown`). The
  api adds `oecp_http_requests_total{method,route,status}` and
  `oecp_http_request_duration_seconds{method,route}`, labelled with the route
  template (`unmatched` for 404s; `/metrics`, `/health`, `/ready` not
  measured). The worker adds `oecp_sync_runs_total{channel,status}`,
  `oecp_sync_run_last_success_timestamp_seconds{organization_slug,channel}`,
  `oecp_sync_runs_consecutive_failures{organization_slug}`,
  `oecp_harvest_in_progress`, `oecp_maintenance_runs_total{job,status}`,
  `oecp_maintenance_run_last_success_timestamp_seconds{job}` and
  `oecp_idp_metadata_refresh_last_success_timestamp_seconds`; the gauges
  derived from `sync_runs` and `maintenance_runs` are loaded at worker start
  (a restart does not blank them), after every sync run and every 5 minutes.
- Web: strict, nonce-based Content-Security-Policy on every HTML response of
  the portal (spec §10; backlog item closed), set by a Nitro plugin
  (`apps/web/server/plugins/csp.ts`) because only the application knows the
  nonce; Traefik keeps the other headers. Each rendered page (SSR catalogue,
  client-rendered `/admin` shell, silent-callback, error pages) gets a fresh
  128-bit nonce on the script, style and link tags Nuxt and unhead generate
  (never on the rendered body) and `default-src 'self'; script-src
  'nonce-…' 'strict-dynamic'; style-src 'self' 'nonce-…'; img-src 'self'
  data: https:; font-src 'self'; connect-src 'self' {auth}; frame-src 'self'
  {auth}; worker-src 'self'; form-action 'self' {auth}; frame-ancestors
  'self'; base-uri 'self'; object-src 'none'` (+ `upgrade-insecure-requests`
  over HTTPS in production builds), `{auth}` being the origin of
  `NUXT_PUBLIC_OIDC_AUTHORITY` (the silent-restore iframe is first pointed at
  the authorize endpoint, so `frame-src` needs it). No `'unsafe-inline'`,
  `'unsafe-eval'` or `blob:`. `NUXT_CSP_MODE` = `enforce` | `report-only` |
  `off` and optional `NUXT_CSP_REPORT_URI` (`report-uri`, `report-to`,
  `Reporting-Endpoints`). Zod runs `jitless` in the browser (client plugin;
  `zod` 4.6.7 is now a direct dependency of `@oecp/web`), because its eval
  probe was reported as a violation. Tests: policy builder and tag rewriting
  (21), and a production build rendering `/en`, the catalogue, a course page
  (JSON-LD), `/en/admin` and the silent-callback page with the nonce on every
  tag (5, `test/csp.render.test.ts`, run after the unit tests by `pnpm test`).
  Verified with Playwright on the dev stack: public pages, filters and
  suggestions, course page, sign-in, silent restore after reload, CSV console
  (worker validation, template and report downloads) and course editor save,
  without a single violation.
- Deploy: pgBackRest backups (spec §10). The `postgres` service now runs
  `oecp/postgres`, built from `postgres:16.15` plus pgBackRest 2.59.3 and jq
  (`deploy/compose/dockerfiles/postgres.Dockerfile`, non-root uid 999, same
  PostgreSQL minor and data volume), with continuous WAL archiving
  (`archive_mode=on`, `archive_command` → `pgbackrest archive-push`,
  `archive_timeout=300`; `OECP_WAL_ARCHIVE` = `auto`, `on`, `off`). New service
  `backup` (profile `backup`, `postgres/bin/oecp-backup`): one stanza for the
  whole cluster (`oecp` and `keycloak`), full backup on Sundays and
  differential on the other days at 02:00 UTC, catch-up at start, 35-day
  time-based retention, daily `uploads-YYYY-MM-DD.tar.gz` of the uploads volume
  (35 days), repository repo1 on the new volume `pgbackrest-repo`, optional
  encrypted repo2 (second site, S3/MinIO or SFTP) from `.env.pgbackrest`
  (`postgres/pgbackrest-repo2.env.example`) and Docker secrets
  `pgbackrest_repo2_*`. Backup metrics for alerting through node-exporter's
  textfile collector (`oecp_backup_last_success_timestamp_seconds{type}`,
  `oecp_backup_last_duration_seconds{type}`, `oecp_wal_archive_*`, …).
- Deploy: restore drill `deploy/compose/scripts/restore-drill.sh`: restores
  the latest backup, a point in time (`--target-time`) or one set into a
  scratch container (no network, read-only repository, no archiving), waits
  for recovery, checks both databases and prints a report with the restore
  and recovery times; quarterly (runbook §4).
- Deploy: alerting in the `observability` profile. Prometheus scrapes the api
  and worker `/metrics`, their `/ready` (new `blackbox-exporter`
  v0.29.0) and the new `node-exporter` v1.12.1 (disk of the data volumes,
  backup metrics); rules `observability/alert-rules.yml` with promtool unit
  tests (`alert-rules.test.yml`) for the alerts of spec §10 (two consecutive
  failed harvests, backup older than 26 h, disk > 80 %, IdP metadata refresh
  failure, 5xx > 1 %) plus service down or not ready, WAL archiving, maintenance
  jobs and backup health; new `alertmanager` v0.34.1 with e-mail
  (`OECP_ALERT_EMAIL_TO`, `OECP_ALERT_EMAIL_FROM`, `OECP_ALERT_SMTP_HOST`,
  `_PORT`, `_REQUIRE_TLS`, `_USER`, `_PASSWORD_FILE`, defaulting to the
  application relay) and webhook (`OECP_ALERT_WEBHOOK_URL`) receivers and
  inhibition rules; Grafana dashboard "OECP overview" and an Alertmanager data
  source, provisioned. Compose passes `OECP_METRICS_ENABLED` and
  `OECP_GIT_COMMIT` to api and worker.

### Changed

- Deploy: the `postgres` service is built locally (`docker compose build
  postgres`, or `docker compose up -d --build`); an existing data volume is
  used as is. `docker compose down -v` now also deletes the local backup
  repository (`pgbackrest-repo`). Runbook §3, §4 and §7 describe the backups,
  the restore drill and the alerts that now exist (no more interim
  `pg_dump`).

## [0.4.0] - 2026-10-15

Maintenance page in the administration panel, account clean-up job (dry run), scheduled IdP metadata refresh recorded, log retention and privacy hardening (no client addresses in application logs, invitation links never logged in production, SMTP authentication, raw payload minimisation, soft-delete purge), the consistency fixes from the guides review (severity rule, 422 for content rules, revive of soft-deleted codes, delete rule, invitation mismatch reasons, missing-field counts, tri-state attributes, status revert), and the production document set (RoPA, DPIA, art. 28 checklist, accessibility statement, runbook).

### Added

- Web: Maintenance page (`/admin/maintenance`, alliance administrators; new
  dashboard module "Maintenance"). A card per worker job (history partitions,
  retention, dormancy, account clean-up, CSV upload retention, IdP metadata
  refresh) with its description, schedule, latest run and "Run now"
  (`POST /api/admin/v1/maintenance/jobs/{name}/run`; queued or already queued
  announced in a live region). A runs table (`GET …/maintenance/runs`, filter by
  job, latest 50 or 200, refresh) with start, job, trigger, status badge,
  duration, counters as chips and an error excerpt; each row expands
  (`aria-expanded`) into the run's details as a definition list and, for the
  dormancy and account clean-up runs, a table of the listed accounts (account,
  roles or when they were removed, organization, last activity, days inactive,
  action) to review dry runs. A notice explains dry-run mode, the state read
  from the latest run's `details.dry_run` and the switches
  `OECP_DORMANCY_DRY_RUN` and `OECP_ACCOUNT_CLEANUP_DRY_RUN`.

- API: worker job `account-cleanup` (daily 05:15 UTC, maintenance queue,
  advisory lock, `maintenance_runs`, on demand
  `POST /api/admin/v1/maintenance/jobs/account-cleanup/run`): Keycloak accounts
  whose OECP roles were removed (`admin.revoke`, `admin.dormant_revoke`) more
  than `OECP_ACCOUNT_DELETE_MONTHS` (12) months ago are deleted through the
  Admin API, never accounts with a role, service accounts, accounts younger
  than the period or with later activity, sign-in, re-grant or pending
  invitation; audit `admin.account_deleted` by `system:account-cleanup`, the
  `admin_activity` row removed. Dry run by default
  (`OECP_ACCOUNT_CLEANUP_DRY_RUN=true`) with candidates and kept accounts in
  `details`. Also removes idle `admin_activity` rows of role-less subs.
- API: the `retention` job purges records soft-deleted more than
  `OECP_RETENTION_SOFT_DELETED_MONTHS` (12) months ago: offerings, courses
  (texts, ISCED codes, offerings) and organizations nothing refers to any more
  (counters `soft_deleted_*` in `maintenance_runs`).
- API: optional SMTP authentication (`SMTP_USER`, `SMTP_PASSWORD_FILE`) and
  `SMTP_STARTTLS` (require STARTTLS); Compose passes `OECP_SMTP_USER`,
  `OECP_SMTP_PASSWORD_FILE` (secret `smtp_password`) and `OECP_SMTP_STARTTLS`.
- API: `oecp.invitation.mismatch` problems carry the extension member `reason`
  (`email`, `idp`, `home_organization`, `organization`); admin course list
  items carry `missing_count`; `CONTENT_RULE_CODES`,
  `invitationMismatchReason`, `ErrorSeverityCode` and `WarningSeverityCode` in
  `@oecp/schemas`.
- API: error codes `oecp.oeapi.english_missing`, `oecp.oeapi.unknown_isced_field`,
  `oecp.oeapi.delivery_mode_dropped`, `oecp.oeapi.multiple_roots`,
  `oecp.oeapi.invalid_coordinators` and `oecp.content.session_ignored` (warnings;
  137 codes).
- Compose: log retention. Every service rotates its json-file logs
  (`OECP_LOG_MAX_SIZE` × `OECP_LOG_MAX_FILE`, Traefik
  `OECP_TRAEFIK_LOG_MAX_SIZE` × `OECP_TRAEFIK_LOG_MAX_FILE`); Loki of the
  `observability` profile keeps 90 days (`observability/loki.yaml`); README
  section "Log retention" on sizing for 90 / 30 days.

### Changed

- API: `idp-metadata-refresh` runs on the `maintenance` queue at 04:15 UTC and
  after worker start, like the other jobs: every run holds the advisory lock
  and is recorded in `maintenance_runs` (counters per IdP status, aggregate and
  per-IdP details). The 0.3.0 queue `idp-metadata-refresh` is removed at worker
  start. The maintenance queue's lock lasts 10 minutes.
- API: one severity per error code. The harvester reports with the catalogue's
  severity and uses its own warning codes where it is lenient (no English
  name: `oecp.oeapi.english_missing`, course stored as draft; unknown ISCED
  broad field; some unmapped delivery modes; several roots; malformed
  coordinators; unknown or invalid academic session:
  `oecp.content.session_ignored`); `page_cap_reached` stays a warning; a natural
  key repeated in a run is ignored with the warning `duplicate_entity` instead
  of being counted as rejected.
- API: CSV uploads revive soft-deleted course and offering codes as the form
  does (old overrides dropped, audit `course.revive` / `course_offering.revive`),
  for every channel through `CanonicalWriter`.
- API: course and offering bodies that break only content rules (English to
  publish, dates, seats, ISCED list) answer 422 instead of 400.
- API: a published course cannot be deleted (409
  `oecp.content.published_not_deletable`), as in the console.
- API: upload responses that have a run carry `Location` also on 503 (queue
  unavailable).
- API: `PUT …/integration` with a credential and `POST …/test-connection` answer
  503 `oecp.secrets.unavailable` when the master key is missing or invalid.
- API: a `title_en` over 500 characters in `courses.csv` reports
  `oecp.content.invalid_value` (was `english_missing`); the message of
  `oecp.csv.invalid_template_version` names template 1.2.
- Compose: the Traefik access log is off by default
  (`OECP_TRAEFIK_ACCESS_LOG=true` enables it; request headers dropped).
- Web: boolean course attributes are tri-state in the course editor (Not set,
  Yes, No), so `false` can be stored from the wizard; the CSV console is
  unchanged.
- Web: on harvested courses and offerings with a status override, "Revert status
  to the partner's value" shows the partner's status and sends
  `PATCH …/overrides {clear: ["status"]}` after confirmation.
- Web: the Delete course and Delete offering buttons follow the API rule: hidden
  for harvested records, organizations in overrides mode, published records and
  courses with published offerings, with the reason shown instead.
- Web: the invitation acceptance page explains the causes of
  `oecp.invitation.mismatch` from the problem's `reason` (e-mail address; not
  signed in through the organization's IdP, with "Sign in through your
  university", which signs out first and keeps the invitation; home
  organization; and, for the 409, an account that already administers another
  organization), and keeps the generic text when `reason` is absent.
- Web: the courses list shows "n missing" in the Completeness column when the
  API sends `missing_count`, else the "Incomplete" badge.

### Removed

- `oecp.csv.english_delete` (never raised: `title_en` is required).

### Security

- API: the api refuses to start with `NODE_ENV=production` and an empty
  `SMTP_HOST` unless `OECP_MAIL_LOG_LINKS=true`; without SMTP the invitation
  text and link are logged at debug level only (one warning line otherwise).
- API: request logs no longer contain headers, the client address, port or
  User-Agent; `OECP_LOG_CLIENT_ADDRESSES=true` adds a salted SHA-256 of the
  address. Admin requests log the JWT `sub`.
- API: harvested raw payloads are stored without person data
  (`coordinators`, `persons`, `ext` members about persons).

## [0.3.0] - 2026-10-14

Maintenance jobs (history partitions, retention, dormancy dry run, worker health), IdP metadata refresh from a pinned-signature aggregate, test SAML IdP in the dev profile with the brokered sign-in verified, and the IT Handbook data-model alignment (instructors, five optional texts, CSV template 1.2, publish rule warn/enforce, completeness in the admin panel).

### Added

- Web: Aurora IT Handbook alignment (decision 21). The public course page shows
  an "Instructors" fact (hidden when empty), the optional texts Methods, Mode of
  repetition, Literature and Remarks after Assessment, and the Privacy notice
  last in small muted print, all as plain text with line breaks in the selected
  text language; the JSON-LD names the instructors as schema.org `Person` on each
  `CourseInstance`. The course editor gains an "Instructors" field on Basics (one
  per line, at most 50 names of 200 characters, overridable on harvested
  courses), a collapsed "More texts" group per language on Texts, and a
  Completeness card on Review listing the obligatory fields the saved course
  lacks; the courses list shows a Completeness column. The CSV console offers
  template 1.2 (`oecp-csv-1.2.schema.json`) and mentions its new columns. All of
  it degrades gracefully when the API does not send the new members.
- API: Aurora IT Handbook alignment (decision 21, spec §5–§9). Migration
  `0007_handbook_alignment`: `courses.instructors text[]` (names or role
  descriptions as the university publishes them; ≤ 50 entries of 1–200
  characters) and five optional multilingual texts in `course_texts`
  (`mode_of_repetition`, `methods`, `literature`, `privacy_notice`, `remarks`);
  methods, literature and remarks are searchable (weight C). Canonical model,
  admin course API (`instructors`, the texts, overrides `instructors` and
  `texts.<lang>.<field>`), public course page (`instructors`, texts) and the
  OEAPI read API (`ext.oecp.instructors`, `ext.oecp.texts.*`; v5 `coordinators`
  are not emitted) carry them; the content hash includes them, so the first
  harvest or upload after the upgrade reports every course as updated once.
  The harvester maps v5 `coordinators` to instructors only when the endpoint
  returns them expanded with a name (no extra request, no person lookup), and
  reads the OECP extensions `ext.oecp.instructors` and `ext.oecp.texts`.
- CSV template 1.2 (`json/csv/oecp-csv-1.2.schema.json`; 1.0 and 1.1 stay
  accepted and their schemas frozen): optional `instructors` (`|`-separated)
  and `mode_of_repetition_<lang>`, `methods_<lang>`, `literature_<lang>`,
  `privacy_notice_<lang>`, `remarks_<lang>` in `courses.csv`; a column newer
  than the row's `template_version` fails the row. Runs record
  `schema_version` `csv-1.2`.
- Handbook publication rule (decision 21c): `completeness(course, offerings)` in
  `@oecp/schemas` (`{complete, missing}`), applied by the writer on harvests, CSV
  uploads and form saves once a course's offerings are written.
  `OECP_PUBLISH_RULE=warn` (default) publishes an incomplete course as before
  with the warning `oecp.content.handbook_incomplete` (missing fields in the
  message); `enforce` stores it as `draft` with the same warning; neither
  rejects anything. `AdminCourse.completeness`, `complete` on admin list items,
  `handbook_incomplete` (courses with the warning) on the sync run detail.
- Test SAML IdP for local development (compose profile `dev`, service
  `test-saml-idp`, SimpleSAMLphp 1.19.9) playing partner URV, and realm IdP
  `urv` pointing at it, enabled only with `OECP_DEV_IDP_ENABLED=true`
  (spec §2.1, §4). `tools/e2e-identity/brokered-accept.js` and
  `brokered-negative.js` verify the brokered partner-admin path end to end:
  invitation link with `idp=urv`, `kc_idp_hint`, first-broker-login without
  account linking, post-broker TOTP (`acr=mfa`), acceptance, re-login through
  the university chooser, administrators list with `idp: "urv"`, and the
  e-mail, IdP and schacHomeOrganization mismatches (403
  `oecp.invitation.mismatch`).
- Daily `idp-metadata-refresh` job (spec §4): downloads the federation
  aggregate (`OECP_IDP_METADATA_URL`, 50 MiB / 60 s limits), verifies its
  signature against a pinned certificate (`OECP_IDP_METADATA_SIGNING_CERT_FILE`;
  exclusive c14n, RSA-SHA256, xml-crypto) and `validUntil`, keeps the last good
  copy (`OECP_IDP_METADATA_CACHE_DIR`, usable for 7 days), and updates each
  partner IdP's signing certificates (expired ones dropped, 30-day expiry
  warning), SSO/SLO endpoints and binding flags through the Keycloak Admin API,
  writing only changed keys and one `idp.metadata_refresh` audit row per
  updated IdP. BullMQ queue and scheduler `idp-metadata-refresh` (04:15 UTC,
  plus a start-up run), and CLI `oecp idp-metadata-refresh [--dry-run]
  [--alias <a>] [--file <xml> [--no-verify]]`.
- Maintenance jobs in the worker (queue `maintenance`, spec §5.4, §10), each
  run recorded in the new `maintenance_runs` table under a PostgreSQL advisory
  lock:
  - `history-partitions` (at worker start and daily 00:10 UTC): monthly
    partitions `ext_metadata_history_YYYY_MM` for the current month and the next
    three; rows that fell into the default partition are moved into their month
    (batched, in one transaction); partitions older than
    `OECP_RETENTION_HISTORY_MONTHS` (12) are detached and dropped.
  - `retention` (daily 04:45 UTC, batched deletes): `sync_errors` 12 months,
    `sync_runs` 24 months, `audit_log` 36 months
    (`OECP_RETENTION_SYNC_ERRORS_MONTHS`, `_SYNC_RUNS_MONTHS`, `_AUDIT_MONTHS`),
    settled `admin_invitations`, `maintenance_runs` and idle `admin_activity`
    12 months.
  - `dormancy` (daily 05:00 UTC, spec §2.2): administrators without activity
    for `OECP_DORMANCY_DAYS` (180) days lose their OECP roles and
    `oecp_org_id` and are logged out (audit `admin.dormant_revoke`,
    `system:dormancy`); never the last alliance_admin, never accounts younger
    than the threshold, never inactivity before the upgrade. **Dry run by
    default** (`OECP_DORMANCY_DRY_RUN=true`): the run lists the candidates.
  - The daily `csv-retention` is now recorded in `maintenance_runs` too.
- Admin activity tracking: the admin guard upserts `admin_activity (sub,
  organization_id, last_seen_at)` at most once an hour per administrator (no
  IP address, no user agent).
- Admin API (alliance_admin): `GET /api/admin/v1/maintenance/runs?limit=&job=`
  and `POST /api/admin/v1/maintenance/jobs/{name}/run` (202 `queued` /
  `already_queued`, 404 for unknown jobs, audited
  `maintenance.run_requested`); contracts in `@oecp/schemas`
  (`admin-maintenance.ts`).
- Worker health endpoints on `WORKER_HEALTH_PORT` (3001, internal):
  `GET /health` with the registered repeatable jobs, `GET /ready` (PostgreSQL
  and Valkey); Compose healthcheck for `worker`.
- Migration `0006_maintenance`: `maintenance_runs`, `admin_activity`, indexes
  for the retention deletes and for `ext_metadata_history.sync_run_id`.

## [0.2.0] - 2026-10-14

Administration panel completed: invitations, integration settings with host approval, test connection and sync now, organizations and administrators management, network status, federated sign-in chooser, silent session restore on reload. Realm: backend service account gains `view-events`; Traefik frame options SAMEORIGIN.

### Added

- Organizations admin API (spec §2, §8; alliance_admin writes, partner_admin
  reads its organization and sub-units): `GET /api/admin/v1/organizations`
  (`include_deleted`), `GET`/`PUT`/`DELETE /organizations/{id}`,
  `POST /organizations` (201 + `Location`) and `POST /organizations/{id}/restore`.
  Same derived rules as `oecp seed-organizations` (`partner_id = id` for
  partners, inherited by sub-units and recomputed below an organization whose
  partner changes); parent checks (exists, not deleted, no cycle, depth ≤ 32);
  immutable slug; soft delete only without courses, sub-units, administrators,
  pending invitations or an enabled harvest. Every write is audited
  (`organization.create|update|delete|restore`); an IdP alias change carries a note.
- Administrators: `GET /organizations/{orgId}/admins` (Keycloak users with
  `oecp_org_id`, found with the Admin API attribute search `q=oecp_org_id:<id>`,
  re-filtered, with a scan fallback), `DELETE /organizations/{orgId}/admins/{sub}`
  (removes the OECP realm roles and `oecp_org_id`, ends the sessions, audits
  `admin.revoke`; refuses yourself and the last alliance_admin) and
  `POST …/admins/{sub}/resend-setup` (execute-actions e-mail for pending local
  setup, audits `admin.resend_setup`).
- Invitations: `POST /api/admin/v1/invitations/{id}/resend` (revokes and re-sends
  in one transaction, audits `invitation.revoke` + `invitation.resend`),
  `POST /organizations/{orgId}/invitations` (org-scoped alias of
  `POST /invitations`, alliance_admin) and `GET /organizations/{orgId}/invitations`
  with the derived `status`. Links of
  brokered organizations carry the IdP alias: `#token=<t>&idp=<alias>` (also in
  the `bootstrap-alliance-admin` output when the organization has an alias).
- `GET /api/admin/v1/network-status` (alliance_admin): integration, latest run,
  last success, course/offering counts, administrators, pending invitations and
  a documented health verdict (`ok`, `warning`, `error`, `unconfigured`) per
  organization.
- `KeycloakAdminService`: attribute search, realm role names, federated
  identities and latest LOGIN event (null without `view-events`).
- `@oecp/schemas`: `admin-organizations.ts` (`organizationInput`,
  `adminOrganization`, `organizationAdmin`, …), network status in
  `integrations.ts`, `resendInvitationRequest`; error codes
  `oecp.content.duplicate_slug`, `duplicate_identifier`, `slug_immutable`,
  `invalid_parent`, `organization_in_use`, `oecp.admin.cannot_remove_self`,
  `last_alliance_admin`, `not_local_account`, `setup_complete`.

- Admin UI completion (web, backlog "Admin UI completion (v0.2)"): the
  administration tasks of the onboarding guides no longer need curl.
  - Federated sign-in: on `/{locale}/admin` a "Sign in through your university"
    chooser lists the partner organizations of the public reference that have an
    `idp_alias` and signs in with `kc_idp_hint`; the last choice is preselected
    from `localStorage` (convenience only, alias only). The acceptance page reads
    `#token=…&idp=…`, validates the alias (`IDP_ALIAS_PATTERN` of
    `@oecp/schemas`, `local` refused), parks it in `sessionStorage` with the
    token and sends it as `kc_idp_hint`.
  - Session restore on reload: the admin layout tries once per page load to
    restore the Keycloak session in a hidden iframe (`prompt=none`,
    `silent_redirect_uri` `/en/admin/silent-callback`, 60-second limit),
    holding the page back for at most 3 seconds and re-mounting it on a later
    success; tokens stay in memory. Requires the auth host on the same site as
    the portal and portal pages frameable by themselves; the reference Traefik
    middleware now sends `X-Frame-Options: SAMEORIGIN` (see
    `apps/web/app/composables/useAuth.ts`).
  - `/admin/invitations`: create (role limited to the caller's role, validity
    1–7 days), list with status badges, revoke and resend with confirmation
    (alliance administrators); linked from the dashboard and the organization
    page.
  - `/admin/integration` replaces the read-only placeholder: the full settings
    form (channel, access mode and endpoint, write-only credential with keep /
    replace / delete and a "stored" indicator, schedule presets or cron with
    time zone, limits, enabled), inline validation with an error summary, host
    approval card, "Test connection" and "Sync now" with result cards (202,
    409, 429), last run and sync history links.
  - `/admin/organizations` (list with filters), `/admin/organizations/new` and
    `/admin/organizations/{id}` (details form, delete and restore, administrators
    with removal rules and set-up e-mails, invitations, integration and courses
    links), for alliance administrators.
  - `/admin/network`: network status with health badges, channel, harvesting,
    host approval, last run, courses, upcoming offerings, administrators and
    pending invitations; dashboard modules "Network status", "Organizations"
    and "Invitations".

### Changed

- `/api/public/v1/reference`: organizations carry `idp_alias` for "sign in
  through your university": the organization's alias only while Keycloak has an
  enabled identity provider with it (`GET /identity-provider/instances`, cached
  5 minutes, null when Keycloak does not answer and nothing is cached).
- One IdP alias pattern for API, invitation links and the public reference:
  `IDP_ALIAS_PATTERN` = `^[a-z0-9][a-z0-9._-]{1,99}$`, `local` reserved.
- Web: the organizations placeholder page moved to
  `pages/(admin)/admin/organizations/index.vue`; the integration page is no
  longer read-only.

## [0.1.0] - 2026-10-14

First pre-production release: identity (Keycloak, eduGAIN-ready, MFA, invitations), the three ingestion channels (OEAPI v5 harvester, CSV upload, web form with overrides), the public catalogue with full-text search and alliance attributes, the OEAPI v5 read API, the reference Docker Compose deployment and the developer tooling. Verified against a simulated partner; no real partner data yet.

### Added

- Specification v4.0 as the implementation baseline (`docs/spec-v4.0.md`).
- Licensing under EUPL-1.2 with REUSE 3.2 metadata (`REUSE.toml`, `LICENSES/`).
- Governance and contribution documents: `README.md`, `CONTRIBUTING.md`
  (DCO sign-off, no CLA), `DCO`, `CODE_OF_CONDUCT.md` (Contributor Covenant 2.1),
  `SECURITY.md`, `GOVERNANCE.md` and `publiccode.yml`.
- Architecture decision records 0001–0006 in `docs/adr/`.
- Admin onboarding (spec §2.1): Keycloak Admin API client for the confidential
  client `oecp-backend`; admin invitations (`POST`/`GET /api/admin/v1/invitations`,
  `DELETE /api/admin/v1/invitations/{id}`, `POST /api/admin/v1/invitations/accept`)
  with SHA-256-only token storage, fragment links, e-mail via SMTP (log fallback)
  and audit log rows; `GET /api/admin/v1/me` for role-less tokens.
- `oecp` CLI (`node dist/cli.js`): `seed-organizations` (upsert by slug; Aurora
  seed in `apps/api/db/seed/`) and `bootstrap-alliance-admin`.
- Docker Compose profile `dev` with Mailpit (`axllent/mailpit:v1.31.5`) as
  SMTP sink for Keycloak and the api (UI on `http://127.0.0.1:8025`), and
  `OECP_SMTP_STARTTLS` for relays without TLS.
- Traefik middleware `security-headers-api`: `Content-Security-Policy:
  default-src 'none'; frame-ancestors 'none'` on `/api` and `/oeapi`.
- Channel A, scheduled OEAPI v5 harvester (spec §6.2), in `apps/api`:
  - `packages/schemas`: Zod schemas of the OEAPI v5.0 resources the harvester
    reads (`oeapi-v5.ts`: page envelope, Organization, Course, CourseOffering,
    AcademicSession, Service), admin contracts of integrations and sync runs
    (`integrations.ts`) and their stable error codes (`oecp.oeapi.*`,
    `oecp.integration.*`, `oecp.secrets.unavailable`).
  - `SecretsService` (`secret_ref` `db:<uuid>`): AES-256-GCM in the `secrets`
    table with the master key from `OECP_MASTER_KEY_FILE`, `key_version` 1, AAD
    bound to row and purpose; CLI `oecp store-secret --purpose <label>` (secret
    on stdin, prints the reference, e.g. for `SURFEDUHUB_SECRET_REF`).
  - OEAPI v5 client: `direct` (none/basic/bearer/API-key header) and
    `surfeduhub` (`X-Route`) access, `consumer` on every request, `pageNumber`
    paging until `hasNextPage = false` (1,000-page cap), 30 s timeout, 5 retries
    with exponential backoff and jitter honouring `Retry-After`, token bucket at
    `max_requests_per_second`, 20 MB bodies, SSRF protection (https:443 only,
    approved host, DNS resolved, checked and pinned per request, no loopback,
    private, link-local, CGNAT, ULA or multicast addresses, same-origin
    redirects only, at most 3).
  - Mapping v5 → canonical (spec §6.2.4) with JSON-Pointer warnings and
    rejections, ISO 639-2/B and /T → ISO 639-1 normalisation, `CanonicalWriter`
    (RFC 8785 + SHA-256 `content_hash`, overrides, `ext_metadata_history`,
    `sync_errors`, withdrawal by absence with the 30% mass-absence guard) and
    `HarvestService` (run status, completeness, counters, 2 h limit).
  - Worker: BullMQ job scheduler per enabled partner (`schedule_cron` in
    `schedule_timezone`, re-registered at start and every 15 minutes) feeding
    deduplicated `harvest-{organization_id}` jobs.
  - Admin API: `GET`/`PUT /api/admin/v1/organizations/{orgId}/integration`,
    `POST …/integration/approve-host` (alliance_admin), `…/test-connection`,
    `…/sync-now` (once per 15 minutes), `GET …/sync-runs?limit=` and
    `GET /api/admin/v1/sync-runs/{id}` with paginated errors; audited.
  - Environment: `SURFEDUHUB_GATEWAY_URL`, `SURFEDUHUB_SECRET_REF`,
    `OECP_ALLOW_INSECURE_PARTNER_HTTP` (development only: http, other ports and
    private addresses for partner endpoints such as the OEAPI mock).
  - Integration tests against a throwaway PostgreSQL (`DATABASE_URL_TEST`; the
    suites are skipped without it).
- Channel B, CSV upload (spec §6.3, §6.5, §6.6, §10):
  - `packages/schemas`: browser-safe shared validator `csv-validate.ts`
    (`decodeCsvBytes`, `parseCsvText` RFC 4180 reader with BOM stripping,
    comma/semicolon detection and limits, `validateCsvRows`/`validateCsvText`/
    `validateCsvFiles` with header, cross-row and reference checks and
    normalized rows, `formatCsv`/`neutralizeCsvCell` CSV-injection-safe output,
    `csvTemplate`, `csvIssuesReport`); row schemas now also enforce the row-local
    DDL rules (calendar dates, date order, seats, IANA time zone, BCP 47 tags,
    duplicate ISCED codes) and report one issue per cell; limits and column
    lists exported; new codes `oecp.csv.duplicate_column`, `field_count`,
    `empty_file`, `text_without_title`, `language_deleted`, `no_data_rows`,
    `no_files`, `unexpected_file`, `write_failed`.
  - `POST /api/admin/v1/organizations/{orgId}/uploads` (multipart `courses`
    and/or `offerings`; partner_admin of the organization or alliance_admin):
    refused (409 `oecp.sync.channel_disabled`) for organizations whose
    authoritative channel is `oeapi`; 5 MB per file, 10 uploads per hour (429
    with `Retry-After`); files kept under `OECP_UPLOADS_DIR/<orgId>/<uploadId>/`;
    one `sync_runs` row (`csv`/`upload`, `csv-1.0`); up to 500 rows processed in
    the request (201, or 422 problem+json with file/row/column errors), larger
    uploads queued as BullMQ job `csv-{syncRunId}` (202). Processing revalidates
    with database reference data and is all-or-nothing: any error writes only
    `sync_errors`; otherwise sessions, courses then offerings are upserted
    through `CanonicalWriter` in one transaction. Audit rows `upload.create`,
    `upload.processed`.
  - `GET /api/admin/v1/csv-template/{courses,offerings}.csv` and
    `…/csv-template/schema.json`.
  - Worker: daily retention job deleting upload files older than 90 days
    (`upload_object_key` cleared, `upload.purge` audit row), unreferenced upload
    directories, and failing CSV runs stuck in `running` for 2 hours.
  - Environment: `OECP_UPLOADS_DIR` (default `/data/uploads`).
  - Test fixture `apps/api/test/fixtures/csv/aurora-virtual-campus.*.csv`: eight
    courses of the public Aurora Virtual Campus listing as a first real upload.
- Public catalogue in `apps/web` (spec §7, §10), server-rendered, no cookies,
  English UI with every string in `i18n/locales/en.json`:
  - Home `/{locale}`: intro with `NUXT_PUBLIC_ALLIANCE_NAME` (default "the
    alliance"), search with title suggestions (APG combobox/listbox, debounced,
    ≥ 2 characters, aborted when stale, nothing stored), quick links by ISCED
    broad field and by partner from `/reference` with facet counts, and the
    number of courses with upcoming offerings. It answers 200 even when the API
    is down (it is the web container's health probe).
  - Catalogue `/{locale}/courses`: GET form that works without JavaScript
    (filters: partner, delivery mode, teaching language, ISCED broad field,
    level, ECTS range, "include past offerings" = `upcoming=false`; sort;
    pagination links), all state in the URL using the API parameter names;
    with JavaScript, checkbox and sort changes apply in place, the result count
    is announced in a live region and focus moves to the results after chip
    removal or paging. Result cards, removable filter chips, empty state.
  - Course page `/{locale}/courses/{id}`: breadcrumb, back link to the previous
    results (same-origin `history.state.back` or referrer), key facts, course
    texts per language as tabs (`?text_lang=` links without JavaScript, `lang`
    on the panel), offerings with enrolment window, deadline (flagged when
    passed in the offering time zone), seats [DL 8], "Apply at {partner}" in a
    new tab showing the host, or a contact note; `<title>`, meta description,
    canonical URL and schema.org `Course`/`CourseInstance` JSON-LD.
  - `useCatalogueApi()` (typed, defensive normalisation, `locale` sent only for
    non-English UIs), `app/types/catalogue.ts`, error page `app/error.vue`
    (API 404 → 404; 501, 5xx and network errors → 503 "catalogue temporarily
    unavailable"), self-hosted base styles `app/assets/css/main.css` (AA
    contrast tokens, 16 px gutters, forced-colours and reduced-motion support).
  - `/robots.txt` (catalogue allowed; `/admin`, `/*/admin`, `/api/admin`
    disallowed; absolute `Sitemap:`) and `/sitemap.xml` proxied from
    `/api/public/v1/sitemap.xml`.
  - Tests: utilities, composable, components and pages with fixture-backed
    `useApi()`, axe-core checks of rendered markup (new dev dependency
    `axe-core` 4.14.0), colour-token contrast, and a contract test of the
    fixtures against `@oecp/schemas` response schemas. Development fixture
    server `apps/web/test/fixtures/server.mjs`.
- Public read APIs (spec §5 "Search", §7, §9, §10), in `apps/api`:
  - Migration `0004_search`: `course_texts.search_vector` regenerated per
    language configuration (`oecp_ts_config`: en, de, nl, it, fr, da, es, ca
    Snowball stemmers with `unaccent`; cs, is and others `oecp_simple`) with
    weights A title, B keywords and abstract, C description, learning outcomes,
    prerequisites and assessment; IMMUTABLE `oecp_search_fold(text)` =
    `lower(unaccent(text))` and the `pg_trgm` title index rebuilt on it; partial
    indexes for published courses and visible offerings; asserts the Snowball
    `catalan` configuration. Down migration restores 0001.
  - Catalogue API `/api/public/v1` (anonymous, no cookies, weak `ETag`;
    `Cache-Control: public, max-age=60` on `courses` and `suggest`, `300` on
    course pages, `reference` and `sitemap.xml`, none on errors):
    `GET /courses` (cards, `total`, disjunctive facet counts per partner, mode,
    teaching language, ISCED broad field and level; full-text search across all
    languages ranked by `ts_rank_cd` + 0.3 × title trigram similarity, word prefix
    and trigram typo tolerance for single words; filters `partner`, `mode`,
    `lang`, `isced`, `level`, `ectsMin`/`ectsMax`, `upcoming`; sort `relevance`,
    `title`, `start_date`; display language `locale`), `GET /courses/{id}`
    (all texts by language, offerings with sessions and seats, 404
    problem+json for unknown, unpublished or deleted courses), `GET /suggest`
    (up to 10 accent- and case-insensitive title matches), `GET /reference`,
    `GET /sitemap.xml`.
  - `packages/schemas`: additive query parameters in `public-api.ts` (`level`,
    `upcoming`, `locale`, `pageSize`, aliases `ects_min`/`ects_max`/`page_size`,
    `normalizeCourseSearch`; suggest `limit`/`locale`; OEAPI query schemas) and
    the response contracts in `public-responses.ts`.
  - OEAPI v5 read API `/oeapi/v5` replacing the 501 stubs: service document,
    organizations (alliance as `root`, partners and sub-units below),
    organization courses, courses (filters `consumer`, `teachingLanguage` in ISO
    639-2 B or T, `level`, `modeOfDelivery`, `q`; `sort`), course offerings (v5
    `since`/`until`), offerings (`expand=academicSession,course`) and academic
    sessions; reverse vocabularies of spec §9, values v5 cannot express in
    `ext.oecp` (seats, cancelled status, time zone, all teaching languages);
    v5 `Problem` errors; responses contract-tested with Ajv against the vendored
    v5.0 OpenAPI document (`ajv`, `ajv-formats` as dev dependencies).
- Admin dashboard modules for partner and alliance administrators (spec §8.1),
  client-only under `/{locale}/admin`:
  - Dashboard: module navigation by role for the token's `org_id`; alliance
    administrators choose the organization (public `GET /api/public/v1/reference`)
    and the choice travels as `?org=` (`useAdminOrg()`, `AdminOrgPicker`).
  - CSV console `/admin/csv`: bearer-authenticated template and JSON Schema
    downloads (Blob + object URL); keyboard-operable drop zone with a native file
    input fallback (`AdminDropZone`); kind detection from the header columns or
    file name with a per-file selector; 5 MB check; browser validation with the
    shared `@oecp/schemas` validator in a Web Worker
    (`app/workers/csv-validate.worker.ts`, main-thread fallback) against the
    public ISCED broad fields and delivery modes; report with counts, a severity
    filter and an injection-safe CSV download (`AdminIssuesTable`,
    `csvIssuesReport`); upload enabled only without browser-side errors; results
    for 201 (counters, warnings), 202 (run polled every 3 s until it ends), 422
    (server error table with the run link) and 409/413/429 problems.
  - Sync history `/admin/sync-runs` (latest 50 runs) and run page
    `/admin/sync-runs/{id}` with summary (`AdminRunSummary`, `AdminStatusBadge`)
    and server-paginated errors filtered by severity.
  - Placeholders `/admin/integration` (current settings summary when configured)
    and `/admin/organizations`.
  - `useAdminApi()`: `FormData` bodies, `query`, Blob responses and `.raw()` with
    the HTTP status; `AdminApiError` keeps the problem body (extension members)
    and `Retry-After`; messages for `oecp.sync.channel_disabled`,
    `oecp.csv.file_too_large`, `oecp.csv.rate_limited`, `oecp.csv.no_files`,
    `oecp.csv.unexpected_file`, `oecp.request.not_found` and
    `oecp.integration.not_configured`.
- Alliance attributes and Aurora Virtual Campus parity [DL 18], in `apps/api`
  and `packages/schemas`:
  - Migration `0005_alliance_attributes`: `courses.kind` (`course`, `bip`,
    `lecture_series`, `other`), `courses.levels` (every study cycle, primary
    first, backfilled from `level`, which stays the primary level), `courses.attributes`
    (jsonb object keyed by attribute key, shape-checked, GIN `jsonb_path_ops`),
    `course_offerings.application_instructions` (`{lang: text}`) and the table
    `attribute_definitions` (key, value type `enum`/`multi_enum`/`boolean`/`text`,
    labels, options, `filterable`, `show_as_tag`, `sort_order`). The down
    migration restores the 0004 schema exactly.
  - `oecp seed-attribute-definitions [--file] [--dry-run]` (upsert by key,
    definitions missing from the file are kept) with Aurora's set in
    `apps/api/db/seed/attribute-definitions.aurora.json` (educational hub, SDGs,
    competence framework, micro-credential, free course, enrolled only, open to
    the alliance, target audience), to be confirmed by the Aurora Foundation.
  - `packages/schemas`: `attributes.ts` (`attributeDefinition`,
    `buildAttributesSchema()`, `parseAttributeCell()`, `attributeValueLabels()`;
    codes `oecp.content.unknown_attribute`, `oecp.content.invalid_attribute_value`,
    `oecp.content.unknown_attribute_option`); canonical course `kind`, `levels`,
    `attributes`; offering `application_instructions`; `resolveLevels()`.
  - CSV template 1.1 (1.0 files stay valid): `courses.csv` `kind`, `levels`
    (pipe-separated; `level` still accepted, not both: `oecp.csv.conflicting_columns`),
    `attr_<key>` per definition (booleans `true/false/yes/no/1/0`);
    `offerings.csv` `application_instructions_<lang>`; JSON Schema
    `json/csv/oecp-csv-1.1.schema.json` (`attr_*` via `patternProperties`);
    the courses template download lists the deployment's `attr_*` columns;
    reference data gains `attributeDefinitions`; codes `oecp.csv.invalid_kind`.
  - `CanonicalWriter` stores the new fields (overridable per field; level kept
    equal to `levels[0]`), checks attributes against `attribute_definitions`
    before writing (`CanonicalContentRejected`); the OEAPI harvester maps
    `kind = course`, `levels = [level]`, no attributes, and
    `ext.oecp.applicationInstructions` when a partner sends it
    (`oecp.oeapi.invalid_extension` warning otherwise).
  - `/api/public/v1`: cards and course pages gain `kind`, `levels` and resolved
    `attributes` (`[{key, label, values: [{value, label}]}]`; cards only tags),
    offerings `application_instructions`, the card's `next_offering`
    `application_instructions` for `locale`; filters `kind`, `attr_<key>`,
    `level` matching any of `levels`; `sort=deadline`; facets `kind` and
    `attributes`; `/reference` `kinds` and `attribute_definitions`.
  - `/oeapi/v5`: `ext.oecp.kind`, `ext.oecp.levels`, `ext.oecp.attributes` on
    courses, `ext.oecp.applicationInstructions` on offerings.
- Public catalogue parity with the Aurora Virtual Campus [DL 18], in `apps/web`
  (works with the previous API too: absent members render as before):
  - Result cards: badge for non-course kinds ("BIP", "Lecture series",
    "Other"), every level ("Levels: Bachelor, Master"; falls back to `level`),
    tags of the attributes whose definition has `show_as_tag` (booleans show
    the definition label, enums the option labels), at most four plus "+N".
  - Filters: "Type of course" (`kind`), one checkbox group per `filterable`
    `enum`/`multi_enum` definition (`attr_<key>=<value>`, facet counts,
    description as hint) and a "Course features" group with one checkbox per
    boolean (`attr_<key>=true`); without facets the options come from
    `/reference`. All in the GET form and the URL (`utils/catalogue.ts`:
    `kind`, `attrs` in `SearchState`, `attr_*` keys sorted after the list
    filters, `restrictAttributes()` drops keys and values the alliance schema
    does not offer before calling the API); removable chips with labels.
  - Sort "Application deadline" (`sort=deadline`), with the deadline
    emphasised on each card.
  - Course page: "Type" and "Levels" facts, a "Course attributes" list with
    every attribute (booleans as Yes/No), and "How to apply" per offering with
    `application_instructions` in the selected text language (English, then
    any language, as fallback) as plain text with line breaks, above the
    apply link or contact note. JSON-LD `educationalLevel` lists every level.
  - Fixtures extended with kinds, attribute definitions, attributes, levels,
    instructions and the new facets; the fixture server filters by `kind`,
    `level` and `attr_*` and sorts by deadline; the contract test validates the
    full fixtures once `@oecp/schemas` declares the new members.

- Channel C, the web form (spec §6.4, §6.5, §8.1 "Course wizard"), in
  `apps/api` and `packages/schemas`:
  - `packages/schemas` `admin-courses.ts`: `courseInput`, `offeringInput`,
    `statusChangeRequest`, `overridesPatch` (`courseOverridesPatch`,
    `offeringOverridesPatch`, key helpers `parseCourseOverrideKey`,
    `COURSE_OVERRIDE_FIELDS`, `TEXT_OVERRIDE_FIELDS`, `OFFERING_OVERRIDE_FIELDS`),
    responses `adminCourse`, `adminOffering`, `adminCourseList(Item)`,
    `adminCourseHistory`, `adminReference`, the form language list
    `FORM_LANGUAGES` (29 EU/EEA primary subtags) and
    `csvReferenceDataFromAdminReference()` for the CSV console; new codes
    `oecp.content.invalid_code`, `unsupported_language`, `duplicate_ext_id`,
    `ext_id_immutable`, `override_not_allowed`, `has_published_offerings`,
    `published_not_deletable`, `harvested_not_deletable`.
  - `GET /api/admin/v1/organizations/{orgId}/reference` (levels, kinds, delivery
    modes, ISCED broad fields, languages, attribute definitions, academic
    sessions, teaching units, default time zone, authoritative channel and
    `form_mode` `write`/`overrides`).
  - `GET …/organizations/{orgId}/courses` (search, status/kind/channel filters,
    pagination ≤ 100), `POST …/organizations/{orgId}/courses`,
    `GET`/`PUT`/`DELETE /api/admin/v1/courses/{id}`,
    `PATCH …/courses/{id}/overrides`, `POST …/courses/{id}/status`,
    `GET …/courses/{id}/history`, `POST …/courses/{id}/offerings`,
    `GET`/`PUT`/`DELETE /api/admin/v1/offerings/{id}`,
    `PATCH …/offerings/{id}/overrides`, `POST …/offerings/{id}/status`;
    partner_admin of the organization (and sub-units) or alliance_admin.
    Organizations whose authoritative channel is `oeapi` get overrides only
    (409 `oecp.sync.channel_disabled` for record writes); the others create,
    replace and soft-delete records (409 `oecp.content.override_not_allowed` for
    overrides). Every save goes through `CanonicalWriter` in one transaction
    with a single-entity `sync_runs` row (`form`/`form`, `form-1`, triggered by
    the `sub`, counters), `ext_metadata_history` (the request body as raw
    payload) and an audit row; refused saves write nothing.
  - Unknown academic session codes of offerings create a minimal session (as
    CSV uploads do); `seats_available` sets `seats_updated_at` to the save time.
  - JSON request bodies up to 1 MB.

- Course wizard in the admin dashboard (spec §6.4, §8.1), in `apps/web`
  (client-only, bearer token, `@oecp/schemas` admin-courses contracts):
  - `/admin/courses`: courses of the organization with search, status, kind and
    source filters (native checkbox groups, state in the URL), pagination, status
    badge, override indicator and "New course" (hidden, with an explanation,
    when the organization is harvested through OEAPI); "Courses" module on the
    dashboard.
  - `/admin/courses/new` and `/admin/courses/{id}`: stepped wizard (Basics,
    Texts per language with English required, alliance Attributes, Review and
    status) with step navigation (`aria-current="step"`), focus moved to each
    step heading, client validation mirroring the contract and an error summary
    linked to the fields, server `errors[]` mapped to fields by JSON pointer;
    `POST`/`PUT`, status actions (Publish, Withdraw, Cancel, Back to draft) and
    delete confirmed in an accessible `<dialog>`, change history. Harvested
    records (`form_mode` `overrides`) show each field's source value with an
    "Override" toggle and save only toggled fields as `PATCH …/overrides`
    `set`/`clear` (unticking a saved override reverts it).
  - Offerings on the course page and `/admin/courses/{id}/offerings/new|{offeringId}`:
    session select or typed code, dates, IANA time zone (organization default
    first), teaching languages and delivery modes, seats (alliance seats ≤
    maximum), application URL and per-language application instructions; same
    overrides mode, status actions and delete.
  - Components `AdminWizardSteps`, `AdminOverrideField`, `AdminFieldError`,
    `AdminErrorSummary`, `AdminConfirm`, `AdminInputField`, `AdminCheckboxGroup`,
    `AdminLanguageTabs`, `AdminLifecycleBadge`, `AdminStatusActions`,
    `AdminCourseEditor`, `AdminOfferingForm`, `AdminCourseHistory`; composable
    `useAdminCoursesApi()`; form logic in `utils/adminCourseForm.ts`; tests with
    axe checks on every page and a contract test of the request bodies against
    `@oecp/schemas`.

### Changed

- Migration `0003_partner_base_url_http`: `partner_integrations.base_url` may
  hold an `http` URL; https on port 443 is enforced by the API and the
  harvester unless `OECP_ALLOW_INSECURE_PARTNER_HTTP=true`.
- api: arrays of the `language_tag` domain (`teaching_languages`,
  `ui_languages`) are parsed as string arrays instead of PostgreSQL literals.
- Channel B runs record `schema_version` `csv-1.1`; the template downloads are
  version 1.1 and `/api/admin/v1/csv-template/schema.json` serves the 1.1 JSON
  Schema (`oecp-csv-1.0.schema.json` stays as published). Content hashes now
  cover `kind`, `levels`, `attributes` and `application_instructions`, so the
  first harvest or upload after the upgrade reports existing records as updated.
- Overrides record the value they hide (`overrides.<field>.source`), refreshed
  by `CanonicalWriter` on every changed payload, so removing an override
  restores the last harvested value at once; a language the source drops but
  overrides keep becomes override-only (its title an override without source).
  New writer methods `applyCourseOverrides()` and `applyOfferingOverrides()`.
- `CanonicalWriter.transaction()` runs several upserts in one transaction
  (CSV all-or-nothing); CSV and form writes set `courses.teaching_unit_id` from
  `teaching_unit_ext_id` (descendant organizations with that `ext_id`).

- Compose quick start verified end to end on Docker Desktop (macOS): default
  hosts `oecp.localhost` and `auth.oecp.localhost`, `up --build --wait`,
  `docker compose wait keycloak-config`; `/health` and `/ready` stay internal
  (api healthcheck now probes `/ready`, web probes `/en`).
- keycloak-config-cli runs with `IMPORT_CACHE_ENABLED=false`, so every run
  enforces `realm-oecp.yaml`; `6.5.1-26.5.5` verified against Keycloak 26.8.1.
- web: the default layout has a site header (name, main navigation as a list
  with `aria-current`) and footer; the placeholder home, catalogue and course
  pages are replaced by the public catalogue (see Added).

### Fixed

- Realm `oecp`: the declarative user profile was never imported (missing
  `userProfileEnabled`), so `oecp_org_id` was dropped and `org_id` never
  reached tokens.
- Realm `oecp`: role-less invited users got tokens without `aud`, `name` and
  `idp` because the role scope was on client scope `oecp`; it is now on client
  `oecp-admin`.
- Realm `oecp`: the `oecp-backend` service account got 403 on every Admin API
  call (realm-management roles not in its role scope).
- api image: `pnpm db:migrate` hung (pnpm 12 downloading its native binary and
  verifying the whole lockfile at run time) and failed on workspace files
  copied with mode 0600.
- web: `NUXT_PUBLIC_API_BASE` is the origin (the app appends `/api/...`);
  `NUXT_PUBLIC_I18N_BASE_URL` set for absolute hreflang links.

[Unreleased]: https://github.com/LAArino/OACC/compare/v0.15.0...main
[0.15.0]: https://github.com/LAArino/OACC/releases/tag/v0.15.0
[0.14.2]: https://github.com/LAArino/OACC/releases/tag/v0.14.2
[0.14.1]: https://github.com/LAArino/OACC/releases/tag/v0.14.1
[0.14.0]: https://github.com/LAArino/OACC/releases/tag/v0.14.0
[0.13.1]: https://github.com/LAArino/OACC/releases/tag/v0.13.1
[0.13.0]: https://github.com/LAArino/OACC/releases/tag/v0.13.0
[0.12.3]: https://github.com/LAArino/OACC/releases/tag/v0.12.3
[0.12.2]: https://github.com/LAArino/OACC/releases/tag/v0.12.2
[0.12.1]: https://github.com/LAArino/OACC/releases/tag/v0.12.1
[0.12.0]: https://github.com/LAArino/OACC/releases/tag/v0.12.0
[0.11.0]: https://github.com/LAArino/OACC/releases/tag/v0.11.0
[0.10.0]: https://github.com/LAArino/OACC/releases/tag/v0.10.0
[0.9.0]: https://github.com/LAArino/OACC/releases/tag/v0.9.0
[0.8.0]: https://github.com/LAArino/OACC/releases/tag/v0.8.0
[0.7.0]: https://github.com/LAArino/OACC/releases/tag/v0.7.0
[0.6.0]: https://github.com/LAArino/OACC/releases/tag/v0.6.0
[0.5.0]: https://github.com/LAArino/OACC/releases/tag/v0.5.0
[0.4.0]: https://github.com/LAArino/OACC/releases/tag/v0.4.0
[0.3.0]: https://github.com/LAArino/OACC/releases/tag/v0.3.0
[0.2.0]: https://github.com/LAArino/OACC/releases/tag/v0.2.0
[0.1.0]: https://github.com/LAArino/OACC/releases/tag/v0.1.0
