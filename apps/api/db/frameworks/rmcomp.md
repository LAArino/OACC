<!-- SPDX-FileCopyrightText: 2026 Lluís Alfons Ariño -->
<!-- SPDX-License-Identifier: EUPL-1.2 -->

# RM Comp (`rmcomp.json`)

RM Comp, the European Competence Framework for Research Managers: 7 competence
areas and 50 competences, published by the European Commission in January
2025. It defines four proficiency levels (foundational, intermediate,
advanced, expert), which OACC does not store (ADR-0019).

The publisher writes the name in two words, "RM Comp"; the key of the file is
`rmcomp`.

## Source

- European Commission, *The European Competence Framework for Research
  Managers* (RM Comp), 2025. The document has no imprint, no authors, no ISBN
  and no DOI; its cover carries "© European Union, 2025." The page of the
  publisher says the framework was developed by two projects funded by the
  European Union, in consultation with the Commission and stakeholders.
- English PDF, downloaded on 2026-12-17 from the RM Comp page of the
  Commission's Directorate-General for Research and Innovation
  (<https://research-and-innovation.ec.europa.eu/jobs-research/rm-comp-european-competence-framework-research-managers_en>,
  publication of 27 January 2025):
  `ec_rtd_research-competence-managers-presentation.pdf` (29 pages,
  892,452 bytes).
- SHA-256 of the PDF:
  `12fa3eff156ad90d80e864e0cc8a2073c33654a52c7a752ab0d79f3dfa32e070`.
- Licence: the document states no licence of its own. It is published on a
  website of the European Commission, whose
  [legal notice](https://commission.europa.eu/legal-notice_en) (linked from the
  page above; read on 2026-12-17) licenses the content the European Union owns
  on its websites under the Creative Commons Attribution 4.0 International
  licence (CC BY 4.0) unless otherwise indicated: reuse is allowed provided
  credit is given and changes are indicated.

The publisher offers the framework as a PDF only; no machine-readable release
was found (the page above, checked on 2026-12-17). The file is therefore a
transcription, kept by this project until the publisher releases data.

## What was transcribed

From the competence sheets of the document (pages 2 to 29 of the PDF), one per
competence:

- the name of each competence, as the heading of its sheet writes it;
- the descriptor under the heading, as its `description`, with nothing changed
  but the line breaks (no word is broken at the end of a line).

The wording is the document's throughout, including what may be slips of the
original (for example "Facilitate and facilitate the development" in
`SME.11`, or "facilitation the research team/organisation in adapting" in
`LMTD.3`): nothing was corrected.

The names of the areas come from the headings of the pages, which the document
prints in capitals; they are written here with the capitals the page of the
publisher gives them. The areas have no descriptor and carry no `description`.
The proficiency levels and their learning outcomes are not reproduced.

Where the cover and the sheets differ, the sheets are followed:

| Cover (page 1) | Sheets (in the file) |
|---|---|
| Problem solving | Problem Solving |
| Research Data collection and Collation | Research Data Collection and Collation |
| Establishing Research Projects Plans | Establishing Research Project Plans |
| Research Talent Indentification and Development | Research Talent Identification and Development |
| HR for Research – Employment, Training etc of research staff | HR Research – Employment, Training and Terms & Conditions |
| Managing the Research Grant/Support Office | Managing the Grant/Research Support Office |

The cover also lists *Research Infrastructure Management* before *Clinical
Research Management* and *Research Ethics and Integrity*; the sheets number
them 10, 8 and 9, and the file follows the sheets.

## Codes

The document does not number its areas, and numbers the competences from 1
within each area. The code of a competence is therefore made of letters chosen
by OACC for its area, a full stop and the number the document gives it:
`TP.5` is competence 5 of *Technical Proficiency*. The letters are OACC's, not
the publisher's:

| Code | Area | Competences |
|---|---|---|
| `CA` | Cognitive Abilities/Personal Attributes | `CA.1` to `CA.11` |
| `TP` | Technical Proficiency | `TP.1` to `TP.5` |
| `RPO` | Research Project Oversight | `RPO.1` to `RPO.4` |
| `SE` | Stakeholder Engagement | `SE.1` to `SE.8` |
| `LMTD` | Line Management and Talent Development | `LMTD.1` to `LMTD.5` |
| `COM` | Communication | `COM.1` to `COM.5` |
| `SME` | Subject Matter Expertise/Specialised Knowledge | `SME.1` to `SME.12` |

The areas are in the order of the pages of the PDF, which is also the order in
which the page of the publisher lists them.

## Mechanical check

On 2026-12-17 every term of the file was compared with the text of the PDF
(checksum above) extracted in three ways with two tools (PyMuPDF; `pdftotext -layout`,
from which the file was built; `pdftotext -raw`): for each competence, its number, its name and its descriptor in that
order, on a page of its area; for each area, its page heading. 57 checks per
extraction, no difference. The comparison ignores white space and the hyphens
that break a word at the end of a line, and nothing else. It reads the text
layer of the PDF: it does not replace the review below.

## Review

Pending. The maintainer reviews the transcription against the PDF with the
checksum above (7 area names, 50 competence names with their numbers, 50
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
