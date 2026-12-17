<!-- SPDX-FileCopyrightText: 2026 Lluís Alfons Ariño -->
<!-- SPDX-License-Identifier: EUPL-1.2 -->

# ResearchComp (`researchcomp.json`)

ResearchComp, the European Competence Framework for Researchers: 7 competence
areas and 39 competences, in the edition the European Commission published in
2025. It defines four proficiency levels (foundational, intermediate, advanced,
expert), which OACC does not store (ADR-0019).

## Source

- European Commission, *The European Competence Framework for Researchers*
  (ResearchComp), 2025. The document has no imprint, no authors, no ISBN and no
  DOI; its cover carries "2025" and "© European Union, 2025".
- English PDF, downloaded on 2026-12-17 from the ResearchComp page of the
  Commission's Directorate-General for Research and Innovation
  (<https://research-and-innovation.ec.europa.eu/jobs-research/researchcomp-european-competence-framework-researchers_en>,
  link "See ResearchComp"): `ec_rtd_research-competence-presentation.pdf`
  (17 pages, 577,678 bytes).
- SHA-256 of the PDF:
  `836c92f29f4cb265637b7982244b95c2c0f4b8727b53be8199aca006a611b80f`.
- Licence: the document states no licence of its own. It is published on a
  website of the European Commission, whose
  [legal notice](https://commission.europa.eu/legal-notice_en) (linked from the
  page above; read on 2026-12-17) licenses the content the European Union owns
  on its websites under the Creative Commons Attribution 4.0 International
  licence (CC BY 4.0) unless otherwise indicated: reuse is allowed provided
  credit is given and changes are indicated. The image of the cover is credited
  to a third party; it is not reproduced here.

The publisher offers this edition as a PDF only; no machine-readable release
was found (the page above, checked on 2026-12-17). The file is therefore a
transcription, kept by this project until the publisher releases data.

The page of the publisher gives both 39 and 38 competences. The PDF has 39: the
2025 edition adds *Leverage Artificial Intelligence* to the area *Doing
research*.

## What was transcribed

From the competence sheets of the document (pages 2 to 17 of the PDF), one per
competence:

- the name of each competence, as the heading of its sheet writes it;
- the descriptor under the heading, as its `description`, with nothing changed
  but the line breaks: `self-` + `improvement` is written `self-improvement`
  and `indi-` + `vidual` is written `individual`.

The names of the areas come from the headings of the pages, which the document
prints in capitals; they are written here in lower case with an initial
capital, as the page of the publisher lists them. The areas have no descriptor
and carry no `description`. The proficiency levels and their learning outcomes
are not reproduced.

Where the cover and the sheets differ, the sheets are followed:

| Cover (page 1) | Sheets | In the file |
|---|---|---|
| Working with others | Work with others (page headings) | Working with others, as the cover and the publisher's page |
| Self management | Self-management (page headings) | Self-management |
| Increase impact of science on policy & society | Increase the impact of Science on Policy and Society | the sheet |
| Operate open source software | Operate open-source software | the sheet |

Page 17 has no heading; it continues the sheets of *Doing research* with
competence 6.

## Codes

The document does not number its areas, and numbers the competences from 1
within each area. The code of a competence is therefore made of letters chosen
by OACC for its area, a full stop and the number the document gives it:
`DR.6` is competence 6 of *Doing research*. The letters are OACC's, not the
publisher's:

| Code | Area | Competences |
|---|---|---|
| `MR` | Managing research | `MR.1` to `MR.5` |
| `MI` | Making an impact | `MI.1` to `MI.7` |
| `SM` | Self-management | `SM.1` to `SM.4` |
| `CA` | Cognitive abilities | `CA.1` to `CA.7` |
| `WO` | Working with others | `WO.1` to `WO.6` |
| `MRT` | Managing research tools | `MRT.1` to `MRT.4` |
| `DR` | Doing research | `DR.1` to `DR.6` |

The areas are in the order of the pages of the PDF, which is the order of the
figure on its cover read clockwise from the top; the page of the publisher
lists them in another order (cognitive abilities first).

## Mechanical check

On 2026-12-17 every term of the file was compared with the text of the PDF
(checksum above) extracted in three ways with two tools (PyMuPDF; `pdftotext -layout`,
from which the file was built; `pdftotext -raw`): for each competence, its number, its name and its descriptor in that
order, on a page of its area; for each area, its page heading. 46 checks per
extraction, no difference. The comparison ignores white space and the hyphens
that break a word at the end of a line, and nothing else. It reads the text
layer of the PDF: it does not replace the review below.

## Review

Pending. The maintainer reviews the transcription against the PDF with the
checksum above (7 area names, 39 competence names with their numbers, 39
descriptors) and records the date and the result here.

## Languages

English only. The publisher's page offers the document in English only; a
language is added from the publisher's translation when the portal gains that
language.

## Updating

A correction of this transcription keeps `"version": "2025"` (only labels,
descriptions and order may change within a version). A new edition by the
publisher is transcribed, or generated if it comes as data, under a new
version, and this page is updated with the new source and checksum. The codes
keep their letters; a competence that a new edition renumbers within its area
is a new term, and the old one becomes obsolete (with `replaced_by` in the file
when the edition says which competence takes over).
