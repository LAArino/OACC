<!-- SPDX-FileCopyrightText: 2026 Lluís Alfons Ariño -->
<!-- SPDX-License-Identifier: EUPL-1.2 -->

# LifeComp (`lifecomp.json`)

LifeComp, the European Framework for Personal, Social and Learning to Learn
Key Competence: 3 competence areas and 9 competences, published in 2020 by the
Joint Research Centre of the European Commission. It has no proficiency levels:
the report calls a discussion of learning outcomes and progression levels
premature.

## Source

- Sala, A., Punie, Y., Garkov, V. and Cabrera Giraldez, M., *LifeComp: The
  European Framework for Personal, Social and Learning to Learn Key
  Competence*, EUR 30246 EN, Publications Office of the European Union,
  Luxembourg, 2020, ISBN 978-92-76-19418-7,
  [doi:10.2760/302967](https://doi.org/10.2760/302967), JRC120911.
- English PDF, downloaded on 2026-12-17 from the Publications Office:
  <https://op.europa.eu/en/publication-detail/-/publication/7d9c9dcd-bf31-11ea-901b-01aa75ed71a1/language-en>
  (`lifecomp-KJNA30246ENN.pdf`, 84 pages, 8,398,069 bytes).
- SHA-256 of the PDF:
  `67921fbdfdba82364a21303c789de73adce6930d3b6d77383f8a7a3500abf608`.
- Licence: the imprint of the report authorises its reuse under the Creative
  Commons Attribution 4.0 International licence (CC BY 4.0), provided credit is
  given and changes are indicated; photos and other material that the European
  Union does not own are excluded. None of that material is used here.
  ADR-0019 expected the Commission's earlier reuse wording for this report; the
  report itself states CC BY 4.0, and the file follows the report
  ([decisions log](../../../../docs/decisions-log.md), decision 32).

The publisher offers LifeComp as a report only; no machine-readable release was
found (the LifeComp pages of the Joint Research Centre and the entry of the
Publications Office, checked on 2026-12-17). The file is therefore a
transcription, kept by this project until the publisher releases data.

## What was transcribed

From Table 2 of the report ("The LifeComp framework", page 20):

- the name of each area;
- the code and the name of each competence (`P1` to `L3`);
- the definition the table prints under the name of each competence, as its
  `description`, with the line breaks removed and nothing else changed.

The table prints the names of the areas in capitals (PERSONAL, SOCIAL, LEARNING
TO LEARN); the file writes them as the summary of the report does: Personal,
Social, Learning to Learn. The areas have no definition in the table and carry
no `description`.

The three descriptors of each competence (`P1.1` to `L3.3`, 27 in all) are not
reproduced: ADR-0019 loads the nine competences, and courses are tagged with
them. A later version of the file could add the descriptors as terms under
their competence. The rest of the report and its figures are not reproduced
either.

Table 2 is the single source: other tables and headings of the report write
some names with other capitals (Self-Regulation, Growth Mindset, Critical
Thinking, Managing Learning).

## Codes

The codes of the competences are the report's. The report gives the areas no
code; the file uses the letter the report puts before the codes of each area's
competences: `P` (Personal), `S` (Social), `L` (Learning to Learn).

## Mechanical check

On 2026-12-17 every term of the file was compared with the text of the PDF
(checksum above) extracted with two tools (PyMuPDF and `pdftotext -raw`); the
file was typed by hand, not built from either. On the page of Table 2: for each
competence, its code followed by its name, and its definition as a whole
paragraph; for each area, its name in capitals, and its name between quotation
marks as the summary of the report writes it. 24 checks per extraction, no
difference. The comparison ignores white space and the hyphens that break a
word at the end of a line, and nothing else. It reads the text layer of the
PDF: it does not replace the review below.

## Review

Pending. The maintainer reviews the transcription against Table 2 of the PDF
with the checksum above (3 area names, 9 competence codes and names, 9
definitions) and records the date and the result here.

## Languages

English only. The Publications Office lists the report in English only; a
language is added from the publisher's translation when the portal gains that
language.

## Updating

A correction of this transcription keeps `"version": "2020"` (only labels,
descriptions and order may change within a version). A new edition by the
publisher is transcribed, or generated if it comes as data, under a new
version, and this page is updated with the new source and checksum. Adding the
27 descriptors as terms also needs a new version string, because it adds terms.
