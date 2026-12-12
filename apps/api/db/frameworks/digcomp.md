<!-- SPDX-FileCopyrightText: 2026 Lluís Alfons Ariño -->
<!-- SPDX-License-Identifier: EUPL-1.2 -->

# DigComp 3.0 (`digcomp.json`)

DigComp 3.0, the fifth edition of the European Digital Competence Framework:
5 competence areas and 21 competences, published in 2025 by the Joint Research
Centre of the European Commission. It defines four proficiency levels, which
OACC does not store (ADR-0019).

## Source

- Cosgrove, J. and Cachia, R., *DigComp 3.0: European Digital Competence
  Framework – Fifth Edition*, EUR 40491, Publications Office of the European
  Union, 2025, [doi:10.2760/0001149](https://doi.org/10.2760/0001149),
  JRC144121.
- Data: the "DigComp 3.0 data collection" of the JRC Data Catalogue,
  <https://data.jrc.ec.europa.eu/collection/id-00414>, which offers the
  framework as a spreadsheet and as linked open data in JSON. The file used is
  `DigComp_3.0_data_supplement_24_nov_2025.jsonld` (451,746 bytes), downloaded
  on 2026-12-12 with a browser (the catalogue rejects command-line clients).
- SHA-256 of that file:
  `f282a4f76891e1a0f5371cd2f2b13dd0ca3c36ead430980ca4114aa0dec84390`.
- Licence: the DigComp 3.0 resources page of the Joint Research Centre states
  that the published JRC DigComp materials are under the CC BY 4.0 licence and
  can be reused; adapted versions must not carry the European Commission logo.

The official file is not kept in this repository.

## How the file is generated

```sh
node tools/frameworks/digcomp.mjs --in <path>/DigComp_3.0_data_supplement_24_nov_2025.jsonld \
  --out apps/api/db/frameworks/digcomp.json
```

The script takes the `CompetenceArea` and `Competence` nodes of the JSON-LD
and writes, for each, its code (the number in the node's identifier: `1` to
`5`, `1.1` to `5.4`), its `name` as label and its `description`, unchanged
apart from white space. The proficiency levels, the competence statements, the
learning outcomes and the glossary of the collection are left out. The file is
never edited by hand: `node --test "tools/frameworks/**/*.test.mjs"` checks
that the committed file is what the script writes.

The official identifiers are relative (`Competence/1.1`) and the file declares
no base, so the terms carry no URI.

The names come from the data collection, which is the publisher's
machine-readable release; where a web page of the publisher words a competence
differently, the data collection is followed.

## Languages

English only. A language is added from the publisher's official translation
when the portal gains that language.

## Updating

When the publisher releases a new edition, download its JSON-LD, update the
header in `tools/frameworks/digcomp.mjs` (version, title, citation), run the
script and update this page with the new file name and checksum. If the layout
of the official file has changed, the script stops with an error instead of
guessing. Errata that keep the edition keep `"version": "3.0"` as long as only
texts change.
