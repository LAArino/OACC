<!-- SPDX-FileCopyrightText: 2026 Lluís Alfons Ariño -->
<!-- SPDX-License-Identifier: EUPL-1.2 -->

# Loading a competence framework

For the alliance office that decides which competence frameworks its catalogue uses, and for the hosting operator who loads them. It walks through the whole path twice: once with **GreenComp**, a European framework whose file ships with OACC, and once with **a framework of the alliance's own**, using Aurora's LOUIS as the example. Competence frameworks are part of OACC since release 0.13.0 (decision 32, [ADR-0019](../adr/0019-competence-frameworks-as-versioned-vocabularies.md)); the as-built rules are in [spec v4.1](../spec-v4.1.md).

What happens after loading is covered elsewhere: switching a framework on, in the [alliance administrator manual](../manuals/alliance-admin.md#12-competence-frameworks-switching-and-reviewing); tagging courses, in the [web form](web-form.md) and [CSV authoring](csv-authoring.md#competences-competences) guides.

## The path in one table

| Step | Who | Where |
|---|---|---|
| 1. Choose the framework and settle its licence and credit | Alliance office | — |
| 2. Have the file: shipped with OACC, or written by the alliance | Alliance office | `apps/api/db/frameworks/`, or the alliance's private deployment material |
| 3. Trial run, then load | Hosting operator | `import-competence-framework` on the server |
| 4. Switch it on: *Enabled*, later *Offered as filter* and *Shown as tag* | Alliance administrator | *Competence frameworks* page of the admin panel |
| 5. Tag the courses | Partner administrators | Course form, CSV template 1.4, or overrides on harvested courses |
| 6. Check the public catalogue | Anyone | Filters, tags and credit in the portal |

Three things hold for every framework:

- **Nothing is loaded automatically.** Not by a migration, at start-up or by an upgrade. A framework is in the database only after the operator has run the command.
- **A loaded framework is switched off.** Visitors and partners see nothing until an alliance administrator enables it.
- **Loading never deletes.** A term that a later version no longer has becomes *obsolete* and stays on the courses that have it. There is no command that removes a framework: the alliance switches it off and its tags are kept.

## Before you start

- The database has migration 0011 (`docker compose run --rm api pnpm db:migrate` after pulling a version that has competence frameworks).
- Commands are run in the Compose directory of the deployment (`deploy/compose`), as in the [hosting operator guide](../onboarding/hosting-operator.md#26-database-schema-and-seeds).
- The command is always the same; only the file changes:

```sh
docker compose run --rm -T api node dist/cli.js import-competence-framework \
  --file <path inside the container> [--dry-run] [--confirm-obsolete]
```

`--dry-run` validates the file, compares it with what is loaded, prints the report and writes nothing. Run it first, every time.

## Example 1: GreenComp, a framework that ships with OACC

GreenComp is the European sustainability competence framework (Joint Research Centre, 2022): 4 areas and 12 competences, CC BY 4.0. Its file, [`greencomp.json`](../../apps/api/db/frameworks/greencomp.json), is inside the api image, with a [provenance page](../../apps/api/db/frameworks/greencomp.md) that says how it was transcribed. Five more European frameworks ship the same way:

| File | Framework | Terms | A reference | Licence |
|---|---|---|---|---|
| `greencomp.json` | GreenComp (2022), sustainability | 4 areas, 12 competences | `greencomp:1.1` | CC BY 4.0 |
| `digcomp.json` | DigComp 3.0 (2025), digital competence | 5 areas, 21 competences | `digcomp:1.1` | CC BY 4.0 |
| `researchcomp.json` | ResearchComp (2025), researchers | 7 areas, 39 competences | `researchcomp:DR.6` | CC BY 4.0 |
| `rmcomp.json` | RM Comp (2025), research managers | 7 areas, 50 competences | `rmcomp:TP.5` | CC BY 4.0 |
| `entrecomp.json` | EntreComp (2016), entrepreneurship | 3 areas, 15 competences | `entrecomp:3.4` | reuse notice of the European Commission: reproduction authorised provided the source is acknowledged |
| `lifecomp.json` | LifeComp (2020), personal, social and learning to learn | 3 areas, 9 competences | `lifecomp:L2` | CC BY 4.0 |

Each has its provenance page next to it in [`apps/api/db/frameworks/`](../../apps/api/db/frameworks/README.md): the source and its checksum, what was transcribed, what differs from the source, and whether the transcription has been reviewed against the official PDF. ResearchComp and RM Comp do not number their areas, so the letters in their codes (`DR` for *Doing research*) are OACC's; their pages list them. The steps below are the same for the six; only the file name and the number of terms change.

**1. Trial run.**

```sh
docker compose run --rm -T api node dist/cli.js import-competence-framework \
  --file db/frameworks/greencomp.json --dry-run
```

```text
dry run: competence framework greencomp 2022 (first import): created 16, updated 0, unchanged 0, obsoleted 0, reactivated 0, nothing written
```

Sixteen terms: the four areas and the twelve competences.

**2. Load.** The same command without `--dry-run`:

```text
competence framework greencomp 2022 (first import): created 16, updated 0, unchanged 0, obsoleted 0, reactivated 0
```

The command runs in one transaction and writes one row in the audit log (`competence_framework.import`). Running it again changes no term and no tag (`created 0, updated 0, unchanged 16`), so it is safe to repeat.

**3. Tell the alliance administrator.** The framework now has a card in *Competence frameworks* (`/en/admin/competence-frameworks`), with every switch off. The suggested order is to switch on **Enabled** alone, ask the partners to tag, watch the coverage on the card, and only then switch on **Offered as filter** and **Shown as tag** ([manual, section 12](../manuals/alliance-admin.md#12-competence-frameworks-switching-and-reviewing)).

![Competence frameworks page of an alliance administrator: the GreenComp card with version, licence, terms, coverage of 6 of 10 published courses, the three switches on, display order and attribution, and the DigComp card with all switches off](../images/manual-competence-frameworks.png)

**4. Partners tag their courses.** A course is tagged with competences, never with areas. The reference of a term is the framework's key, a colon and the term's code: `greencomp:1.1` is *Valuing sustainability*, `greencomp:4.2` is *Collective action*. In the course form the terms are checkboxes in the *Competences* step; in `courses.csv` they go in the `competences` column, separated by `|`:

```csv
template_version,course_code,…,competences
1.4,SUST-101,…,greencomp:1.1|greencomp:2.1|greencomp:4.2
```

**5. Check.** Once the framework is enabled, the public reference lists it (the public API caches for up to five minutes):

```sh
curl -s https://<portal host>/api/public/v1/reference | jq '.competence_frameworks[].key'
curl -s 'https://<portal host>/api/public/v1/courses?competence=greencomp:4' | jq '.total'
```

Filtering by an area (`greencomp:4`) returns the courses tagged with any of its competences. With *Offered as filter* on, the portal shows the same as a filter group, with the framework's credit and licence under the filters:

![Public course list filtered by the GreenComp area Acting for sustainability: the filter group with counts per area and competence, the active filter chip, course cards with their competence tags and, under the filters, the opened About the competence frameworks note with the credit and licence](../images/public-catalogue-competences.png)

## Example 2: a framework of the alliance's own (LOUIS)

An alliance can load a framework that OACC does not ship: its own, or one it has agreed with its partners. The example is **LOUIS** (*Learning Outcomes in Universities for Impact on Society*), the framework of general competences of the Aurora alliance: sixteen competences, such as *Critical thinking*, *Ethical Reasoning* and *Teamwork*, published at <https://aurora-universities.eu/louis/>. The steps are the same as for GreenComp, plus two that come first: settling the rights and writing the file.

The file below is **an illustration, not an official file of that alliance**: the codes, the version label, the licence identifier and the credit are placeholders that the alliance replaces with what its own office confirms. No such file is in this repository, and an alliance's file never is: it belongs to the alliance's private deployment material.

### Framework or attribute?

Alliances already have [course attributes](../onboarding/alliance.md#5-define-the-course-attributes) for their own lists, so decide first which of the two fits.

| | Attribute | Competence framework |
|---|---|---|
| Shape | A flat list of options | Terms with codes, optionally in levels (areas, competences, and below) |
| Changes | Edit the seed file; a removed option leaves orphan values | Versions; a dropped term becomes obsolete and stays on its courses |
| Credit and licence | None | Shown in the portal with the framework |
| Switches | Defined or not | Enabled, offered as filter, shown as tag, each on its own |
| Filter | One list | By area or by competence, with counts |

The default attribute file has an attribute `competence_framework` with the option `louis`. It says **which framework** a course follows. Loading LOUIS as a framework is what lets a course say **which competences** of it the course develops. The two can coexist; an alliance that tags by competence may later retire the attribute.

### 1. Settle the rights and the credit

The portal publishes the names of the terms, and their descriptions when the file has them, to every visitor, and the public API hands them to anyone who asks. So before writing the file, the alliance office establishes:

- **Who owns the framework and under which terms it can be republished.** A European framework states its licence (GreenComp: CC BY 4.0). An alliance's own framework often does not, or builds on someone else's work: the LOUIS pages describe it as an adaptation of rubrics developed by another organization. That is a question for the alliance's own office, not for the operator.
- **What is loaded.** The names of the competences are enough for tagging and filtering. Descriptions are optional: add them only when the rights cover publishing them.
- **How the work is credited.** The text goes in `attribution.text` and is shown in the portal wherever the framework's terms are shown.

### 2. Write the file

One JSON file per framework. The format is the same as for the shipped files ([reference](../../apps/api/db/frameworks/README.md#file-format)):

```json
{
  "$comment": ["Kept with the alliance's private deployment material."],
  "framework": {
    "key": "louis",
    "version": "2022",
    "title": { "en": "LOUIS: Learning Outcomes in Universities for Impact on Society" },
    "source_url": "https://aurora-universities.eu/louis/",
    "licence": "LicenseRef-Alliance-LOUIS",
    "attribution": {
      "text": { "en": "<the credit, as the alliance's office words it>" },
      "licence_url": null,
      "changes": { "en": "Only the names of the competences are listed. The codes were assigned by the alliance." }
    }
  },
  "terms": [
    { "code": "civic-engagement", "kind": "competence", "label": { "en": "Civic Engagement" } },
    { "code": "creative-thinking", "kind": "competence", "label": { "en": "Creative thinking" } },
    { "code": "critical-thinking", "kind": "competence", "label": { "en": "Critical thinking" } },
    { "code": "ethical-reasoning", "kind": "competence", "label": { "en": "Ethical Reasoning" } }
  ]
}
```

The complete file has one line per competence, sixteen in all. Decisions the alliance takes while writing it:

- **`key`** (lower-case letters, digits and `_`, 2 to 40 characters) is permanent: it is the first half of every reference (`louis:critical-thinking`) that partners write in CSV files and that ends up in addresses of the public catalogue.
- **`code`** is permanent too. GreenComp has official codes (`1.1`); a framework without them needs codes of the alliance's making (the shipped ResearchComp and RM Comp files do the same for their areas, which the publisher does not number: `DR.6`). Letters, digits, `.`, `_` and `-` are allowed, no spaces and no colon. Choose codes that survive a rewording of the name: once courses are tagged, a changed code is a new term and the old one becomes obsolete.
- **`version`** is the edition of the framework, in the alliance's own words (`2022`, `v3`). It only has to change when terms are added, removed or moved.
- **`licence`** is an SPDX identifier (`CC-BY-4.0`) when the framework has a standard licence, and otherwise `LicenseRef-` followed by a name of the alliance's choosing; `licence_url` links the terms when there is a page for them.
- **`label`** always has English (`en`). Another language is added to the same object (`"es": "…"`) only from the framework's official translation.
- **Levels.** LOUIS is a flat list, so no term has a `parent`. A framework with levels lists the broader terms first, with `"kind": "area"`, and gives each competence the code of its area in `parent`, as `greencomp.json` does. A later edition can add a level below the competences (for instance their dimensions, as `"kind": "skill"`) with a new version.

### 3. Trial run and load

Keep the file next to the other files of the alliance in the Compose directory, outside version control, and mount it read-only when running the command. The path given to `--file` is the one inside the container:

```sh
docker compose run --rm -T -v "$PWD/louis.alliance.json:/seed/framework.json:ro" \
  api node dist/cli.js import-competence-framework --file /seed/framework.json --dry-run
```

```text
dry run: competence framework louis 2022 (first import): created 16, updated 0, unchanged 0, obsoleted 0, reactivated 0, nothing written
```

A file that is not valid is not loaded, and the command says where the problem is, by its position in the file:

```text
Invalid framework file /seed/framework.json:
  /framework/key: Invalid string: must match pattern /^[a-z][a-z0-9_]{1,39}$/
  /framework/source_url: Invalid string: must match pattern /^https:\/\/[^\s/?#]+[^\s]*$/
  /framework/licence: Invalid input: expected string, received undefined
```

When the trial run is clean, repeat the command without `--dry-run`. Send the alliance office the line the command printed: the number of terms created is the quickest check that the file is complete.

### 4. Switch on, tag, check

Exactly as for GreenComp. The framework appears in *Competence frameworks* with its own card, switched off; once enabled, partners tag with `louis:critical-thinking`, `louis:teamwork` and so on, in the form or in the `competences` column, and a course can carry tags of several frameworks at once:

```csv
template_version,course_code,…,competences
1.4,SUST-101,…,greencomp:1.1|greencomp:4.2|louis:critical-thinking|louis:civic-engagement
```

The portal shows one filter group per framework that is offered as a filter, in the display order set on the admin page, and the credit of each.

## Later: corrections and new versions

**Fixing a text.** A typing error in a label, a description, the title or the credit, or a different order of the terms: correct the file, keep the same `version` and load it again. The report counts the terms that changed under `updated`.

**A new edition.** When terms are added, removed or moved, change `version` and load the file. With the same version string the command refuses, and says why:

```text
Refused: nothing was written for framework louis.
  Version 2022 is already loaded and the file differs from it in more than texts and order (term digital-literacy is added; term reading is removed). Adding or removing terms, or changing kind, assignable, uri, parents or replaced_by, needs a new version string.
```

(The edition in these examples is invented to show the messages: it drops *Reading* and adds a term.)

**Terms that courses use.** A term missing from the new file becomes obsolete. If courses are tagged with it, the trial run lists the term and the first courses, and warns that the real import will need a confirmation:

```text
dry run: competence framework louis 2027 (from 2022): created 1, updated 2, unchanged 13, obsoleted 1, reactivated 0, nothing written
obsoleted    reading  Reading (3 courses, no replacement named)
               example-university COURSE-014
               example-university COURSE-027
               other-university HIST-210
notice: the real import will be refused unless --confirm-obsolete is given (1 term, 3 course tags)
```

(`updated 2` are the two terms listed after *Reading*, which move up one place.) Pass that report to the alliance office. When it agrees, load with `--confirm-obsolete`. The three courses keep the tag, shown as no longer current; nobody can add it to another course; and the admin page lists the obsolete terms still in use, so that the alliance can ask the partners to replace them. To tell partners what replaces a retired term, keep the term in the new file with `"replaced_by": ["<code>", …]`: it is loaded as obsolete and the report names the replacements.

**A new version of a shipped framework.** A release can bring an updated file of a shipped framework (`greencomp.json`, `digcomp.json` and the others), announced in the CHANGELOG, but never applies it: the admin page shows that a newer version is available and the operator loads it, trial run first, as above.

## When the command refuses or fails

| Exit code | Meaning | What to do |
|---|---|---|
| `0` | Loaded, or a trial run of a file that can be loaded | — |
| `1` | The file cannot be read, is not JSON or is not a valid framework file; or a database error | Fix what the message names. For "cannot read", check the mount and the path inside the container |
| `2` | Refused; nothing was written and every reason is printed | See below |
| `64` | Invalid command line | Check the options |

Reasons for a refusal:

- **Same version, different terms.** Use a new `version` string.
- **Terms in use would become obsolete.** Run the trial run, agree it with the alliance, repeat with `--confirm-obsolete`.
- **A term's URI already belongs to another term**, of another framework or an obsolete one of the same framework. URIs are optional and unique; give the term another URI, or none.

Other things that surprise:

- **The framework is loaded but the portal does not show it.** It is switched off, or the five-minute cache of the public API has not expired.
- **Partners get `oecp.content.competence_framework_disabled`.** The framework is loaded but not enabled; references to it are refused until an alliance administrator enables it.
- **A CSV file that worked is now refused.** The alliance switched a framework off and the file still names its terms. The tags stored on the courses are kept; the references have to leave the file.
- **Removing a framework.** There is no command. Switching it off hides its filter and its tags and keeps the data.
