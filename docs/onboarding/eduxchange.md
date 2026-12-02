<!-- SPDX-FileCopyrightText: 2026 Lluís Alfons Ariño -->
<!-- SPDX-License-Identifier: EUPL-1.2 -->

# OACC and eduXchange

For alliance managers and IT teams who know eduXchange (SURF's platform that shows courses harvested from universities' Open Education API endpoints) and want to know how OACC relates to it. Overview of all guides: [onboarding README](README.md).

## In short

OACC does not replace eduXchange and does not plug into it. Both are **consumers of the same thing**: the Open Education API (OEAPI) v5 endpoint of each university. OACC pulls from those endpoints on a schedule, with `consumer=eduxchange` by default. An alliance can run OACC next to eduXchange, instead of it, or for the partners that are not in eduXchange.

eduXchange keeps harvesting each partner on its own route, not through OACC ([decisions log](../decisions-log.md), decision 19). OACC adds a second, independent reader of each endpoint; it sits between neither the university and eduXchange nor eduXchange and the public. OACC holds its own copy of the data in its own database.

## How the pieces connect

```mermaid
flowchart LR
  subgraph univ["University with an OEAPI v5 endpoint"]
    ep["OEAPI v5 endpoint"]
  end
  hub["SURFeduhub gateway<br/>(SURF)"]
  edux["eduXchange"]
  subgraph oacc["OACC deployment (one alliance)"]
    worker["worker<br/>harvester"]
    db[("canonical model<br/>+ overrides")]
    catalogue["public catalogue"]
    readapi["own OEAPI read API<br/>/oeapi/v5"]
  end
  nonep["University without endpoint"]

  edux -->|"requests via the gateway"| hub
  hub -->|"relays"| ep
  worker -->|"direct, default"| ep
  worker -.->|"through the gateway, fallback"| hub
  nonep -->|"CSV upload or web form"| db
  worker --> db
  db --> catalogue
  db --> readapi
```

Solid arrows are the default routes. The dashed arrow is the fallback. Per the research, eduXchange reaches institutions through the SURFeduhub gateway ([research file](../research/partner-oeapi-endpoints.md)).

## If a university already serves eduXchange

The university does not need a new endpoint. It needs to let OACC read the one it has, in one of two access modes. The alliance chooses the mode per university; **direct** is the decision taken for the first deployment (decisions log, decision 14).

|                             | Direct (default)                                                                                          | Through SURFeduhub (fallback)                                                                                                  |
| --------------------------- | --------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| Who issues the credential   | The university: a read-only credential for OACC (Basic, bearer token or API-key header)                   | SURF: the alliance's own Basic client credential for the gateway                                                               |
| Where OACC stores it        | In OACC's database, encrypted (AES-256-GCM, write-only)                                                   | Deployment secret referenced by `SURFEDUHUB_SECRET_REF`                                                                        |
| What the university changes | Issues the credential, opens its firewall to the deployment's outbound address, signs an access agreement | Nothing for OACC: its endpoint stores no OACC credential                                                                       |
| What the alliance needs     | URL, credential and agreement per university; the host approved by an `alliance_admin`                    | A gateway client credential, the gateway URL and one SURFeduhub endpoint id per university                                     |
| Dependency on SURF          | None                                                                                                      | SURF's registry, access lists and pilot agreements ([ADR-0009](../adr/0009-direct-partner-oeapi-access-with-host-approval.md)) |
| Status in OACC              | Built, verified only against the simulated partner                                                        | Built, unavailable unless the deployment sets the secret reference; not exercised by any partner                               |

Details of the direct route, step by step: [Guide B](partner-with-oeapi.md). Requests, headers and settings: [API integration guide](../guides/api-integration.md).

**Direct mode, what the university does.**

- Publishes the endpoint over `https` on port 443 at a public address.
- Gives the alliance the base URL and a read-only credential, and allows the outbound address of the OACC worker. OACC publishes no fixed address list in 0.12; the hosting operator supplies it.
- Signs a bilateral access agreement that includes **consent to republish** the data it tags for eduXchange in the public catalogue and through OACC's read API (spec §10; guide B, step 2).

**Through SURFeduhub, what the alliance needs from SURF.** The research describes one Basic credential for the gateway, an `X-Route: endpoint=<id>` header to choose the institution, and per-institution authorisation in SURFeduhub's registry. The sources do not say who requests that authorisation or what SURF requires of a new consumer. Reuse of data tagged for eduXchange needs partner and SURF consent (research file).

**The `consumer` value.** OACC sends `consumer=eduxchange` on every request unless the alliance sets another profile for that university. So the university's endpoint answers with what it tags for eduXchange. OACC does **not** send `alliances.name`, so it publishes everything the endpoint returns for that profile. Make sure the profile holds only the courses meant for the alliance catalogue.

**What stays the same.** The university keeps one endpoint, one source of truth and its own eduXchange arrangement. Its data is edited at the source, not in OACC.

## What the endpoint does not carry

OEAPI v5 has no member for these, so a harvest never fills them (spec §6.2.4, guide B):

- **Alliance attributes** (for example educational hub or SDGs): always empty.
- **Course kind**: every harvested course is `course`. BIPs and lecture series are set by override.
- **Application instructions**, unless the university adds the optional extension `ext.oecp.applicationInstructions` on the offering.
- Teaching hours, campus, alliance seats and teaching unit.
- Course `consumers` data (including eduXchange `enrollmentUrl`, `theme`, `selection`), offering `name` and `description`, and person data other than the names of expanded coordinators. The full list is in [What is not read](../guides/api-integration.md#what-is-not-read).

OACC fills the gaps in two ways. Administrators set **overrides** in the web form; ticked overrides survive every harvest [ADR-0010](../adr/0010-overrides-on-harvested-records.md). Partners without an endpoint use **CSV upload or the web form** instead and land in the same canonical model, with alliance attributes as columns [Guide C](partner-with-integration-capacity.md), [Guide D](partner-manual.md). A university can start with CSV and move to an endpoint later: matching codes mean the first harvest takes over the existing records.

## Can eduXchange or another platform harvest OACC?

OACC publishes the alliance catalogue as an anonymous, read-only, OEAPI v5-compatible API under `/oeapi/v5` (spec §9). Any platform can read it, but eduXchange gets an empty page by design [ADR-0014](../adr/0014-strict-consumer-semantics-on-oeapi-read-api.md):

- With no `consumer` parameter, or `consumer=oecp`, the endpoints return the published catalogue.
- With any other value, `eduxchange` included, they return a valid empty v5 page (HTTP 200, `items: []`).
- Every course and offering carries `consumers: [{consumerKey: "oecp", alliances: [{name: <alliance slug>}]}]`.

The reason: eduXchange already harvests the partners, so it could ingest the same courses twice, and OACC would hand data tagged for eduXchange back to it without an agreement. The spec already requires partner and SURF consent for such reuse. The behaviour is reversible in one condition of `OeapiService` if the alliance, the partners and SURF agree to offer the aggregated catalogue to eduXchange (decisions log, decision 19). Also, `aurora` is not an allowed alliance name in the eduXchange profile today, and the OACC slug is OACC's own value (research file).

## Versions

- OACC reads and publishes **OEAPI v5.0 only** (`oeapi_version` accepts only `5`). v6 is not supported in 0.12 [Guide B](partner-with-oeapi.md).
- The spec marks v6 as deferred to v1, for harvesting and for the read API (`/oeapi/v6`) (spec §6.2.3, §9). The sources give no date.
- The research reads v6 as unsettled and notes renames that affect field mapping (for example `consumers` becomes `consumer`).

## What has and has not been verified

| Item                                                                                                                      | State                                                                                                                 |
| ------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| Harvester against the bundled simulated partner (a synthetic University of Innsbruck slice with the `eduxchange` profile) | Verified: create, change, withdraw by absence, republish                                                              |
| Harvest of a real university endpoint, direct mode                                                                        | **Not done**                                                                                                          |
| Harvest through the SURFeduhub gateway                                                                                    | **Not done**; not exercised by any partner                                                                            |
| Public partner endpoint URLs                                                                                              | None of the four partners publishes one; they were searched for and not found                                         |
| The gateway                                                                                                               | A live call to it returned `401` with a Basic challenge; no partner data was fetched                                  |
| Which universities are connected to eduXchange for the alliance                                                           | Not confirmed in the sources; the alliance catalogue on eduXchange was not publicly live when researched (2026-10-14) |
| Statement that the four endpoints "are the same ones eduXchange harvests"                                                 | An owner confirmation (decisions log, decision 13); the research found no public evidence of the endpoints themselves |
| OEAPI v6                                                                                                                  | Not supported                                                                                                         |

The simulated partner is a dependency-free OEAPI v5.0 server with invented data ([README](../../tools/oeapi-mock/README.md)). Real endpoints may differ in payload details, authentication and paging. The harvest of a real endpoint stays in the [backlog](../backlog.md), to be done when a partner grants access.

## Where to read more

- [Guide B: a university with an OEAPI v5 endpoint](partner-with-oeapi.md) and [Guide C: integration capacity but no endpoint](partner-with-integration-capacity.md)
- [API integration guide](../guides/api-integration.md): requests, access modes, mapping and what is not read
- [Partner OEAPI endpoints research](../research/partner-oeapi-endpoints.md): how eduXchange consumes OEAPI, the gateway, versions
- [Decisions log](../decisions-log.md), decisions 4, 13, 14 and 19
- [ADR-0005](../adr/0005-pull-only-oeapi-harvesting-canonical-model.md): pull-only harvesting; [ADR-0009](../adr/0009-direct-partner-oeapi-access-with-host-approval.md): direct access with host approval; [ADR-0010](../adr/0010-overrides-on-harvested-records.md): overrides; [ADR-0014](../adr/0014-strict-consumer-semantics-on-oeapi-read-api.md): `consumer` on the read API
- [Specification v4.1](../spec-v4.1.md), sections 6.2, 9 and 10
