<!-- SPDX-FileCopyrightText: 2026 Lluís Alfons Ariño -->
<!-- SPDX-License-Identifier: EUPL-1.2 -->

# ADR-0019: Competence frameworks as versioned vocabularies in PostgreSQL, loaded from files

- Status: Proposed (draft, not yet discussed)
- Date: 2026-12-10
- Deciders: Lluís Alfons Ariño
- Consulted: [Discussion #30](https://github.com/LAArino/OACC/discussions/30),
  [ADR-0010](0010-overrides-on-harvested-records.md),
  [ADR-0011](0011-csv-uploads-all-or-nothing-shared-validator.md),
  [ADR-0012](0012-alliance-course-attributes-as-validated-jsonb.md),
  `docs/research/elm-mapping.md`, `docs/spec-v4.1.md` §5, §6, §7, §9

## Context and problem statement

Representatives of a European University alliance asked whether an alliance
could switch on European competence frameworks (ESCO, DigComp, GreenComp,
RMComp) so that courses are tagged with the competences they develop and
visitors filter the public catalogue by them (Discussion #30). ResearchComp,
EntreComp and LifeComp were added to the scope while this ADR was drafted.

The frameworks differ by three orders of magnitude: GreenComp has 12
competences in 4 areas, DigComp 3.0 has 21 in 5 areas with 4 proficiency
levels, RMComp has 50 competences in 7 areas with 4 levels, ResearchComp
39 in 7 areas with 4 levels, EntreComp 15 in 3 areas with 8 levels,
LifeComp 9 in 3 areas, and the ESCO skills pillar has about 13,900
hierarchical concepts in 28 languages. Only DigComp and ESCO are published
as data; the others exist as PDF only. All of them change by version.

Alliance attributes ([ADR-0012](0012-alliance-course-attributes-as-validated-jsonb.md))
are flat lists of up to 200 options with no hierarchy, no version, no URI
and no enable switch, and removing an option leaves orphan values on courses.
How does OACC store, load, update and switch competence frameworks, and how
do courses refer to their terms?

## Decision drivers

- Hierarchy: choosing an area selects its competences.
- Versions: a new edition is loaded without losing or orphaning existing tags.
- Stable identifiers and URIs, for the public API, the OEAPI read API and a
  future European Learning Model export (`docs/research/elm-mapping.md`).
- Labels per language, English required, as everywhere in OACC.
- Per-deployment switches: enabled, usable as a filter, shown as a tag.
- Validation on every channel (form, CSV, harvest), as for attributes.
- Filters and facet counts computed in PostgreSQL with indexes (spec §7).
- No runtime dependency on an external service.
- Licence compliance: each framework's licence and attribution travel with it.
- Room for the provenance of a tag (entered by hand or suggested by a tool),
  without deciding on assisted tagging here.

## Considered options

1. **Frameworks in PostgreSQL, loaded from versioned files by a command**:
   tables for frameworks, terms, broader relations and course links.
2. **One alliance attribute per framework** (`multi_enum`, ADR-0012).
3. **Frameworks read from files at runtime**, courses storing term codes in
   JSONB, with no term tables.
4. **Live lookup in the publisher's service** (the ESCO API) when tagging and
   rendering.

## Decision outcome

Chosen option: **1, frameworks in PostgreSQL loaded from versioned files**,
because it is the only one that gives hierarchy, versions without orphans,
URIs and SQL facets together, and it follows the pattern OACC already uses
for attribute definitions and organizations (data in the database, loaded
from files by an explicit command).

### Frameworks covered

The seven frameworks are in scope; they differ only in how they reach the
database. Frameworks other than ESCO are small (at most 50 competences) and
hierarchical (areas, then competences).

| Framework | Source data | Loaded from | Licence |
|---|---|---|---|
| DigComp 3.0 (JRC, 2025) | XLSX and JSON-LD | A JSON file generated from the official JSON-LD, in the repository | CC BY 4.0 |
| GreenComp (JRC, 2022) | PDF only | A JSON file transcribed once from the PDF, in the repository | CC BY 4.0 |
| RMComp (DG R&I, 2025) | PDF only | A JSON file transcribed once from the PDF, in the repository | CC BY 4.0 (Commission legal notice) |
| ResearchComp (DG R&I, 2025) | PDF (also HTML) | A JSON file transcribed once from the PDF, in the repository | CC BY 4.0 (Commission legal notice) |
| EntreComp (JRC, 2016) | PDF only | A JSON file transcribed once from the PDF, in the repository | Commission reuse policy: reproduction authorised with acknowledgement of the source |
| LifeComp (JRC, 2020) | PDF only | A JSON file transcribed once from the PDF, in the repository | Commission reuse policy: reproduction authorised with acknowledgement of the source |
| ESCO skills pillar (DG EMPL, v1.2.1) | CSV, RDF and an API | The official CSV package, downloaded by the operator; not in the repository | Free reuse with a required attribution sentence |

Sources: [DigComp](https://joint-research-centre.ec.europa.eu/digcomp/digcomp-framework_en),
[GreenComp](https://joint-research-centre.ec.europa.eu/greencomp-european-sustainability-competence-framework_en),
[RMComp](https://research-and-innovation.ec.europa.eu/jobs-research/rm-comp-european-competence-framework-research-managers_en),
[ResearchComp](https://research-and-innovation.ec.europa.eu/jobs-research/researchcomp-european-competence-framework-researchers_en),
[EntreComp](https://publications.jrc.ec.europa.eu/repository/handle/JRC101581),
[LifeComp](https://publications.jrc.ec.europa.eu/repository/handle/JRC120911),
the [Commission's legal notice](https://commission.europa.eu/legal-notice_en)
(EU-owned content on its websites is CC BY 4.0 unless otherwise indicated;
the RMComp and ResearchComp documents carry "© European Union, 2025" and no
other licence),
[ESCO download](https://esco.ec.europa.eu/en/use-esco/download) and
[ESCO reuse terms](https://esco.ec.europa.eu/en/about-esco/faq).

ESCO overlaps two of them: it contains DigComp's competences as a
collection, and ResearchComp is aligned with ESCO's research skills
collection. An alliance that enables both a framework and the matching ESCO
collection gets two sets of tags for similar competences; the admin page
warns about it.

### Data model

Migration `00NN_competence_frameworks`. Frameworks belong to the alliance:
one deployment serves one alliance, so there is no `organization_id` and a
university cannot load a framework of its own (as for attributes,
ADR-0012). Each framework key has one live version; a new edition replaces
it in place and its retired terms become obsolete. Two editions that must
coexist are loaded under different keys.

- `competence_frameworks`: `key` (`digcomp`, `greencomp`, `rmcomp`,
  `researchcomp`, `entrecomp`, `lifecomp`, `esco`, or an alliance's own key; `^[a-z][a-z0-9_]{1,39}$`), `version`, `title`
  jsonb, `source_url`, `licence` (SPDX identifier or `LicenseRef-…`),
  `attribution` jsonb (shown in the portal for every enabled framework),
  `scope` jsonb (for ESCO: the collections and languages loaded),
  `enabled`, `filterable`, `show_as_tag` (all `false` after the first
  import), `sort_order`, `imported_at`, `last_import_report` jsonb.
- `competence_terms`: `id` uuid, `framework_key`, `code` (stable within the
  framework: `1.1` for GreenComp, the concept identifier for ESCO), `uri`
  (nullable; unique when present), `kind` (a closed list checked by the
  file schema: `area`, `competence`, `skill`, `knowledge`, `group`;
  extended only when a framework needs it), `assignable` (whether a course may be tagged with
  it; areas and ESCO hierarchy groups are not), `label` and `description`
  jsonb `{lang: text}` with `en` required, `status` (`active`, `obsolete`),
  `since_version`, `obsolete_since_version`, `sort_order`, and
  `ancestor_ids` uuid[] materialized by the importer (GIN index). Unique on
  (`framework_key`, `code`).
- `competence_term_broader`: (`term_id`, `broader_id`). An edge table
  rather than a `parent` column, because ESCO concepts can have more than
  one broader concept (to be confirmed against the v1.2.1 data); the small
  frameworks have one parent each.
- `course_competences`: (`course_id`, `term_id`) primary key, `origin`
  (`manual` only for now), `created_at`, `created_by`. The term foreign key
  is `ON DELETE RESTRICT` (terms are never deleted while courses use them);
  the course foreign key is `ON DELETE CASCADE` (a course removed from the
  database takes its tags with it).

Tags belong to the course, not to the offering: every offering of a course
inherits them, as it inherits the course image [DL 27]. No proficiency
level is stored per link: it would make every tag a second judgement for
whoever tags. DigComp, RMComp and ResearchComp define four levels and
EntreComp eight; GreenComp and LifeComp define none; a
nullable `level` column can be added if an alliance asks for it.

Course tags live in a relation table, not in `courses.attributes`, because
each link needs a foreign key to a term that can become obsolete, and may
later carry its provenance.

### Framework files

- One JSON file per framework, holding its current version, validated by a
  Zod schema in `packages/schemas` (browser-safe, so the CSV console can use
  it): `{"$comment", "framework": {key, version, title, source_url,
  licence, attribution}, "terms": [{code, parent | parents, kind,
  assignable, uri, label, description, replaced_by}]}`. `replaced_by` lets a
  new version say which codes take over from an obsolete one. Earlier
  versions stay in the git history; the database keeps their retired terms
  as obsolete.
- The files for public frameworks live in `apps/api/db/frameworks/`
  (`digcomp.json`, `greencomp.json`, `rmcomp.json`, `researchcomp.json`,
  `entrecomp.json`, `lifecomp.json`), with a README per framework stating
  the source, how the file was produced and the languages included.
  `REUSE.toml` annotates each one with the publisher's copyright and
  licence: `CC-BY-4.0` for DigComp, GreenComp, RMComp and ResearchComp;
  `LicenseRef-EC-reuse` for EntreComp and LifeComp, whose publications use
  the Commission's earlier reuse wording rather than an explicit CC BY 4.0,
  with the text of Commission Decision 2011/833/EU in
  `LICENSES/LicenseRef-EC-reuse.txt`.
- **Content.** Each term carries its label and a short description (the
  official definition, one or two sentences), used as help for whoever
  tags. Long descriptors, examples and proficiency levels are not
  transcribed.
- **Languages.** English only in the first version, since the portal's
  interface is in English only. Other languages are added from the
  publisher's official translations when the portal gains them; OACC never
  writes its own translations of framework terms, and a missing language
  falls back to English.
- **Provenance.** DigComp is generated from the official JSON-LD by a
  script in `tools/frameworks/`, so a new version is regenerated, not edited
  by hand. The other frameworks are transcribed once from the official PDF;
  their README records the PDF's URL, SHA-256 and the transcription date,
  and the transcription is reviewed in its pull request.
- **Attribution in the portal.** Every enabled framework's attribution is
  shown next to the competence filters (or on a page about them that the
  filters link to): source, licence with its link, and for transcribed
  frameworks the note that OACC transcribed the labels from the official
  PDF, as CC BY 4.0 and the Commission's reuse policy require. ESCO's required sentence is shown the same way.
- An alliance's own framework is a file in its private deployment material,
  never in the repository, loaded with the same command.
- **ESCO is not stored in the repository.** The operator downloads the
  official CSV package of the version wanted and a dedicated importer reads
  only the collections (digital, green, research, transversal…) and the
  languages the deployment needs, English always included.

### Loading (operator) and switching (alliance administrator)

Loading a framework or a new version is an operator task, because it reads
files on the host. Switching a loaded framework on and off is the alliance
administrator's, in the admin panel.

- `oecp import-competence-framework --file <path> [--dry-run]
  [--confirm-obsolete]` and `oecp import-esco --dir <path> --collections
  <list> --languages <list> [--dry-run] [--confirm-obsolete]`. Both run in
  one transaction:
  1. validate the input, refuse a file whose key or term codes clash;
  2. upsert the framework row with the new version, source and licence;
  3. create new terms, update labels, kinds, broader relations and order
     of existing ones, reactivate any that come back;
  4. mark terms absent from the input `obsolete` with
     `obsolete_since_version`; never delete;
  5. recompute `ancestor_ids`;
  6. report created, updated, unchanged, obsoleted and reactivated terms,
     the courses tagged with each obsoleted term and its `replaced_by`
     codes; write one audit row.
  Re-importing the same file is idempotent. Courses are never re-tagged
  automatically: replacements are reported for the alliance to review; a
  bulk "apply replacement" action is left for later, since it would change
  courses of every partner (as overrides where the channel is OEAPI).
- **Safeguards.**
  - An import that would make obsolete a term still used by courses is
    refused unless `--confirm-obsolete` is given, so the operator has seen
    the `--dry-run` report first. Terms nobody uses become obsolete
    without it.
  - Within the same version string, only labels, descriptions and order
    may change (transcription fixes). Adding or removing terms, or
    changing broader relations, requires a new version in the file.
  - Narrowing the ESCO scope (dropping a collection) makes its terms
    obsolete, with the same `--confirm-obsolete` rule; widening it is a
    plain re-import.
  - There is no command to delete a framework: the alliance disables it
    and keeps its tags. Removing one is a deliberate SQL operation, as for
    attribute definitions (ADR-0012).
- The framework files ship inside the api image, so the operator runs, for
  example, `docker compose -f <full path>/compose.yaml exec api node
  dist/cli.js import-competence-framework --file db/frameworks/greencomp.json`.
  The upgrade notes of a release say when it brings a new framework version.
- A **Competence frameworks** page of the admin panel, for the
  `alliance_admin` role only, lists the loaded frameworks with their
  version, licence, term count and coverage (tagged published courses
  out of all published courses, and the percentage), and sets
  `enabled`, `filterable`, `show_as_tag` and the order
  (`GET /api/admin/v1/competence-frameworks`,
  `PATCH /api/admin/v1/competence-frameworks/{key}`). Every change writes an
  audit row. Turning `filterable` or `show_as_tag` on implies `enabled`.
  The public portal reflects a change once its reference data expire from
  caches (`PAGE_CACHE`, 5 minutes).
- The panel also shows the report of the last import (obsoleted terms, the
  courses that still use them, suggested replacements) so the alliance can
  review them, and warns when the installed release ships a newer version
  of a loaded framework than the one in the database.
- New versions are never applied at start-up or by a migration: a release
  may ship an updated file, and the operator imports it when the alliance is
  ready to review the affected courses.

### Writing tags (all channels)

- Tags are written by whoever edits the course: `partner_admin` for the
  courses of their organization and sub-units, `alliance_admin` for all.
- The canonical course gains `competences`: a list of term references
  `<framework>:<code>` (for example `greencomp:1.1`). Input also accepts a
  term's URI, which is stored in the canonical form. `CanonicalWriter`
  validates the list and, in the same transaction as the rest of the course,
  replaces the course's links **of enabled frameworks only**: links of a
  disabled framework are neither shown nor touched, so disabling a
  framework and uploading a CSV never removes them.
- New links must point to an existing, assignable, active term of an
  enabled framework; a link the course already has to a term that became
  obsolete is kept. Error codes (Appendix A): `oecp.content.unknown_competence`,
  `oecp.content.competence_not_assignable`,
  `oecp.content.obsolete_competence`,
  `oecp.content.competence_framework_disabled`.
- **Form.** Only enabled frameworks appear: checkboxes grouped by area,
  with each term's short description as help, for small frameworks; a
  search box with suggestions for ESCO. A link to an obsolete term is shown
  marked as obsolete and can be removed, not added again.
- `competences` is an overridable field
  ([ADR-0010](0010-overrides-on-harvested-records.md)): standard OEAPI v5
  carries no competences, so on organizations whose authoritative channel
  is OEAPI the form sets them as a lasting override.
- CSV template 1.4 adds an optional `competences` column, pipe-separated
  like `levels`, offered in generated templates when at least one framework
  is enabled; a missing column leaves the tags untouched and an empty cell
  removes them, as for `attr_<key>`
  ([ADR-0011](0011-csv-uploads-all-or-nothing-shared-validator.md));
  templates 1.0 to 1.3 stay valid.
- Competences are never part of the Handbook publish rule [DL 21 c]: a
  course without tags is published as before.
- Tags enter the content hash only when the source sent them.
- Not in the first version: reading `ext.oecp.competences` from harvested
  endpoints, like the other `ext.oecp` extensions of spec §6. No partner
  sends it today, and it can be added without changing the model.

### Reading

- `GET /api/public/v1/reference` lists the enabled frameworks with their
  attribution and, for frameworks of at most 200 terms (all but ESCO), all
  their terms; ESCO's are never listed whole.
- `GET /api/public/v1/competences?framework=&q=&lang=` searches the terms
  of enabled frameworks within the loaded scope, under the public API's
  rate limit; the portal's ESCO filter and the admin form both use it.
- `GET /api/public/v1/courses` accepts `competence=<framework>:<code>`
  (repeatable, at most 50 values): values OR-ed within a framework,
  frameworks AND-ed, and a non-assignable term (an area) matches every
  course tagged with one of its descendants through `ancestor_ids`,
  obsolete descendants included. Obsolete terms are never offered as
  filters.
- Facets per enabled, filterable framework, with counts: per area and per
  competence for small frameworks; for ESCO, the 20 terms most used in the
  current results plus the selected ones, the rest reached through search.
- Free-text search (`q`) does not match competence labels in the first
  version: it would mean re-indexing courses whenever tags or term labels
  change, and the filter already serves the purpose.
- Tags of frameworks with `show_as_tag`: at most three on a course card,
  followed by "+n"; all of them on the course page, grouped by framework,
  each linking to the catalogue filtered by it.
- Course responses of the public API carry
  `competences: [{framework, code, uri, label, status}]`, for enabled
  frameworks only, obsolete terms included with their status. `/oeapi/v5`
  adds the same as `ext.oecp.competences`, with the framework version.
- The portal shows the attribution of every enabled framework (see
  *Framework files*; ESCO: "This service uses the ESCO classification of
  the European Commission.").

### Relation to ADR-0012

This ADR does not supersede ADR-0012. Alliance attributes stay for flat,
alliance-specific facts. An attribute that names which framework a course
follows (like the `competence_framework` attribute of the default seed,
whose options are the alliance's own frameworks) is unaffected: it says
which framework a course refers to, not which competences it develops. If
those frameworks have a published structure, the alliance may load them as
frameworks of its own and retire the attribute. Until then the admin panel
keeps attributes and competence frameworks on separate pages, and the
documentation explains the difference.

### Delivery

- **Phase 1:** the tables, `import-competence-framework`, GreenComp as
  the first framework, the admin page, the form, CSV template 1.4, the catalogue
  filter and facets, tags, and the public and OEAPI read API fields.
- **Phase 2:** `import-esco`, the term search endpoint and ESCO's facets,
  once the open points about the ESCO package are verified.
- **Outside this ADR:** assisted tagging, tagging at learning-outcome
  level and reading `ext.oecp.competences` from harvested endpoints.

### Consequences

- Good, because one model serves a 12-term framework and ESCO collections
  alike, with hierarchy, versions and URIs.
- Good, because an update never deletes a term or a tag: obsolete terms stay
  visible on the courses that use them, and the import reports what to
  review.
- Good, because the alliance administrator switches frameworks in the
  panel without the operator, and disabling one hides it without losing
  the tags.
- Good, because the stored URIs make an ELM or Europass export possible
  later without re-tagging.
- Good, because an alliance can load a framework of its own without any
  code change.
- Bad, because it adds four tables, a migration, two import commands, a
  CSV template version, form widgets (grouped checkboxes for small
  frameworks, a search box for ESCO), an admin page with its endpoints and
  new public API parameters.
- Bad, because the files of every framework but DigComp are transcriptions
  that the project maintains until their publishers release data.
- Bad, because tagging remains manual work at the partners; this ADR makes
  it possible, not cheap. A filter with few tagged courses misleads.
- Bad, because the specification (§5 to §9, Appendices A and C), the
  partner administrator manual and the CSV and web form guides need new
  sections.
- Bad, because attribution is a licence condition: a deployment whose own
  design hides it breaches CC BY 4.0 or ESCO's terms. Keeping it visible
  is the deployment's responsibility, and the deployment documentation
  says so.
- Neutral, because ESCO needs an operator step (download and import) at
  every version the alliance wants.
- Neutral, because the catalogue runs one more facet query per filterable
  framework; with the indexes above the cost should be small, and it is
  measured on the test data before release.

### Confirmation

Unit tests of the framework file schema and of the import diff (create,
update, obsolete, reactivate, idempotence, `replaced_by` report); api
integration tests for the migration, `CanonicalWriter` (validation codes,
overrides, obsolete terms kept), CSV template 1.4, catalogue filters and
facets by area, `/reference`, the admin endpoints (only `alliance_admin`,
audited, switches reflected in `/reference`), and `ext.oecp.competences` in
the read API; end-to-end tests of the admin page and of tagging in the
form; an ESCO import test on a small fixture of the official CSV layout; `reuse lint` for the framework files.

## Pros and cons of the options

### 1. PostgreSQL, loaded from versioned files

- Good, because it meets every driver and reuses the seed-by-command pattern.
- Bad, because it is the largest change of the four.

### 2. One alliance attribute per framework

- Good, because it needs no code: a seed file per framework.
- Bad, because there is no hierarchy, version or URI, ESCO does not fit in
  200 options, and retiring a term leaves orphan values (ADR-0012).
- Useful only as a demand test; values chosen equal to the term codes would
  make a later migration to option 1 mechanical.

### 3. Files read at runtime

- Good, because a framework update is a file change.
- Bad, because nothing guarantees that stored codes still exist, facets and
  area filters need the hierarchy in SQL anyway, and ESCO is too large to
  hold in each process.

### 4. Live lookup in the publisher's service

- Good, because ESCO is always current.
- Bad, because catalogue availability would depend on an external API,
  facets cannot be computed, and the frameworks other than ESCO have no
  service.

## More information

Settled during the review of this draft (2026-12-10):

1. **First framework: GreenComp.** It is the smallest (12 competences),
   so phase 1 mainly tests whether partners tag; it fits themes the
   catalogue already uses (sustainability hub, SDGs) and does not overlap
   ESCO. DigComp 3.0 follows and exercises the generation script.
   ResearchComp, RMComp, EntreComp and LifeComp follow when an alliance
   asks for them or its courses justify them (ResearchComp and RMComp
   mostly concern training for researchers and research staff).
2. **No automatic coverage threshold.** The admin page shows each
   framework's coverage (tagged published courses out of all published
   courses, and the percentage) next to its switches, and the alliance
   administrator decides when to turn `filterable` on. An automatic
   threshold would make a filter appear and disappear as courses are
   published or withdrawn.
3. **Course level.** Tagging at learning-outcome level needs structured
   learning outcomes first, a decision of its own tied to the ELM and
   Europass alignment (Discussion #5); `course_competences` can later gain
   a reference to a learning outcome.
4. **Assisted tagging needs its own decision**, covering the service, the
   data sent, the legal basis, human confirmation and how suggested tags
   are marked in the portal. The `origin` column leaves room for it. The
   European aggregator QualityLink already attaches ESCO skills to
   learning outcomes with an AI service, marked as enriched.

Checked on 2026-12-10 for phase 1 (GreenComp):

- No machine-readable release was found: the
  [JRC GreenComp page](https://joint-research-centre.ec.europa.eu/greencomp-european-sustainability-competence-framework_en)
  and the [JRC Publications Repository entry](https://publications.jrc.ec.europa.eu/repository/handle/JRC128040)
  offer the report only, with no supporting data files, and web searches of
  the JRC Data Catalogue, data.europa.eu, EU Vocabularies and ESCO returned
  nothing (a search, not proof of absence). No edition newer than 2022 was
  found. The file is therefore transcribed.
- Source to transcribe: the English PDF of EUR 30955 EN, DOI
  [10.2760/13286](https://doi.org/10.2760/13286), downloaded from the
  Publications Office (Cellar identifier
  `bc83061d-74ec-11ec-9136-01aa75ed71a1`). Its imprint authorises reuse
  under CC BY 4.0; third-party material in it is excluded.
- Structure: 4 areas and 12 competences, codes 1.1 to 4.3, taken from the
  PDF (the JRC web page gives titles without codes). The order of 4.2 and
  4.3 is checked against the PDF's figure during transcription.

Still to verify:

- Before phase 2: the file layout of the ESCO v1.2.1 CSV package and how
  it is obtained, whether a concept can have several broader concepts, and
  which DigComp version the ESCO DigComp collection follows.
- Before each of ResearchComp, RMComp, EntreComp and LifeComp is
  loaded: its official languages, and whether a machine-readable release
  has appeared. Checked on 2026-12-10: none of them has one. The RMComp
  and ResearchComp pages of the Commission offer the full framework as a
  PDF ("© European Union, 2025"; ResearchComp also as HTML); the official
  ResearchComp page gives both 38 and 39 competences, and the 2025 PDF
  lists 39, so the count is taken from the PDF; LifeComp's absence of
  proficiency levels is to be confirmed in its report.

Revisit if a framework publisher offers a maintained machine-readable
release with URIs, or if alliances ask for frameworks
whose size or structure this model does not fit.
