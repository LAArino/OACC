<!-- SPDX-FileCopyrightText: 2026 Lluís Alfons Ariño -->
<!-- SPDX-License-Identifier: EUPL-1.2 -->

# Competence framework files

Each JSON file here holds one competence framework in its current version
([ADR-0019](../../../../docs/adr/0019-competence-frameworks-as-versioned-vocabularies.md)).
The files are only the input: the operator loads one into PostgreSQL with
`import-competence-framework`, and the alliance administrator then switches
the framework on in the admin panel. Nothing is loaded at start-up or by a
migration.

| File | Framework | Version | How it was produced | Licence |
|---|---|---|---|---|
| [`greencomp.json`](greencomp.json) | GreenComp, the European sustainability competence framework | 2022 | Transcribed once from the official PDF: [`greencomp.md`](greencomp.md) | CC BY 4.0 |
| [`digcomp.json`](digcomp.json) | DigComp 3.0, the European Digital Competence Framework | 3.0 | Generated from the official JSON-LD: [`digcomp.md`](digcomp.md) | CC BY 4.0 |
| [`researchcomp.json`](researchcomp.json) | ResearchComp, the European Competence Framework for Researchers | 2025 | Transcribed once from the official PDF: [`researchcomp.md`](researchcomp.md) | CC BY 4.0 |
| [`rmcomp.json`](rmcomp.json) | RM Comp, the European Competence Framework for Research Managers | 2025 | Transcribed once from the official PDF: [`rmcomp.md`](rmcomp.md) | CC BY 4.0 |
| [`entrecomp.json`](entrecomp.json) | EntreComp, the Entrepreneurship Competence Framework | 2016 | Transcribed once from the official PDF: [`entrecomp.md`](entrecomp.md) | Reuse notice of the European Commission (`LicenseRef-EC-reuse`) |
| [`lifecomp.json`](lifecomp.json) | LifeComp, the European Framework for Personal, Social and Learning to Learn Key Competence | 2020 | Transcribed once from the official PDF: [`lifecomp.md`](lifecomp.md) | CC BY 4.0 |

ESCO is not here, and never will be: `import-esco` reads the official CSV package,
which the operator downloads
([guide](../../../../docs/guides/competence-frameworks.md#example-3-esco-imported-from-the-official-package)).

The names and descriptions in these files belong to their publishers and are
reused under the licence stated; `REUSE.toml` records the copyright and the
licence of each file. The page of each transcribed file says what was taken
from the PDF, what differs from it, and whether the maintainer has reviewed
the transcription against the PDF.

Most of these frameworks number their areas and competences, and the codes are
theirs (`greencomp:1.1`, `entrecomp:3.4`, `lifecomp:L2`). ResearchComp and
RM Comp do not number their areas: the letters that stand for an area in their
codes (`researchcomp:DR.6`, `rmcomp:TP.5`) were chosen by OACC and are listed
in their pages. OACC never writes its own translations of framework
terms: a language is added only from the publisher's official translation.
English is the only language for now.

## Loading a framework

The step-by-step guide, with GreenComp and an alliance's own framework as worked
examples, is [Loading a competence framework](../../../../docs/guides/competence-frameworks.md).
In short, the files ship inside the api image, so on a deployment:

```sh
docker compose run --rm -T api node dist/cli.js import-competence-framework \
  --file db/frameworks/greencomp.json --dry-run
docker compose run --rm -T api node dist/cli.js import-competence-framework \
  --file db/frameworks/greencomp.json
```

`--dry-run` prints what the import would do and writes nothing. After the first
import the framework is loaded but switched off: the alliance administrator
enables it in *Competence frameworks*. A later import of a new version never
deletes a term: the ones the new version no longer has become obsolete and stay
on the courses that use them. If courses are tagged with a term that would
become obsolete, the import is refused until it is repeated with
`--confirm-obsolete`.

## File format

Validated by `competenceFrameworkFile` in `packages/schemas/src/competences.ts`:

```json
{
  "$comment": ["free text, ignored"],
  "framework": {
    "key": "greencomp",
    "version": "2022",
    "title": { "en": "…" },
    "source_url": "https://…",
    "licence": "CC-BY-4.0",
    "attribution": {
      "text": { "en": "how the work is credited" },
      "licence_url": "https://…",
      "changes": { "en": "what was changed with respect to the source" }
    }
  },
  "terms": [
    { "code": "1", "kind": "area", "label": { "en": "…" } },
    {
      "code": "1.1",
      "parent": "1",
      "kind": "competence",
      "label": { "en": "…" },
      "description": { "en": "the official definition" }
    }
  ]
}
```

- `key`: lower-case letters, digits and `_`, 2 to 40 characters. Courses refer
  to a term as `<key>:<code>` (`greencomp:1.1`).
- `version`: within one version only labels, descriptions, the order of the
  terms and the header texts may change (transcription fixes). Adding or
  removing terms, or changing their kind, parents or URI, needs a new version.
- `licence`: an SPDX identifier or `LicenseRef-…` (the text of
  `LicenseRef-EC-reuse` is in `LICENSES/` of the repository).
- `attribution`: shown in the portal wherever the framework's terms are shown;
  for the frameworks here it is a condition of their licence.
- `terms`, in display order. `code` is stable within the framework. `kind` is
  `area`, `competence`, `skill`, `knowledge` or `group`. `parent` (or `parents`,
  a list) names the broader term. `assignable` says whether courses can be
  tagged with the term; it defaults to `false` for areas and groups and to
  `true` otherwise. `uri` is optional and unique. `description` is optional.
  A term with `replaced_by` (a list of codes) is one that this version retires:
  it is loaded as obsolete and the import reports its replacements.

## An alliance's own framework

An alliance that has a framework of its own writes a file in this format, keeps
it with its private deployment material (not in this repository) and loads it
with the same command, giving the path of the file inside the container.
