<!-- SPDX-FileCopyrightText: 2026 Lluís Alfons Ariño -->
<!-- SPDX-License-Identifier: EUPL-1.2 -->

# EntreComp (`entrecomp.json`)

EntreComp, the Entrepreneurship Competence Framework: 3 competence areas and
15 competences, published in 2016 by the Joint Research Centre of the European
Commission. It defines a progression model of eight proficiency levels, which
OACC does not store (ADR-0019).

## Source

- Bacigalupo, M., Kampylis, P., Punie, Y. and Van den Brande, G., *EntreComp:
  The Entrepreneurship Competence Framework*, EUR 27939 EN, Publication Office
  of the European Union, Luxembourg, 2016, ISBN 978-92-79-58538-8,
  [doi:10.2791/593884](https://doi.org/10.2791/593884), JRC101581.
- English PDF, downloaded on 2026-12-17 from the Publications Office:
  <https://op.europa.eu/en/publication-detail/-/publication/5e633083-27c8-11e6-914b-01aa75ed71a1/language-en>
  (`entrecomp-LFNA27939ENN.pdf`, 39 pages, 1,387,724 bytes).
- SHA-256 of the PDF:
  `ce2162963100c505a78ec72eaf3538b6a5ca5cf23e003d83a87e7b2e4c021a77`.
- Licence: the imprint of the report reads "© European Union, 2016.
  Reproduction is authorised provided the source is acknowledged." It is not a
  Creative Commons licence: the report predates the Commission's use of CC BY
  4.0. The statement applies the Commission's reuse policy (Commission Decision
  2011/833/EU), and the
  [page of the Joint Research Centre on the reuse of EntreComp](https://joint-research-centre.ec.europa.eu/scientific-activities/key-competences-lifelong-learning/entrecomp-entrepreneurship-competence-framework/entrecomp-policy-reproduction-and-reuse_en)
  (read on 2026-12-17) spells it out: the report may be reproduced and reused,
  adapted included, for commercial and non-commercial purposes, provided the
  source is acknowledged as the report states it, its meaning is not distorted,
  the Commission is not held liable for the reuse and nothing suggests that the
  Commission endorses the reuser. In this repository the licence is
  `LicenseRef-EC-reuse`, with the notice and the text of the Decision in
  [`LICENSES/LicenseRef-EC-reuse.txt`](../../../../LICENSES/LicenseRef-EC-reuse.txt).
  The cover image of the report belongs to a third party; it is not used here.

The publisher offers EntreComp as a report only; no machine-readable release
was found (the EntreComp pages of the Joint Research Centre and the entry of
the Publications Office, checked on 2026-12-17). The file is therefore a
transcription, kept by this project until the publisher releases data.

## What was transcribed

From Table 1 of the report ("EntreComp conceptual model", printed pages 12 and
13, pages 14 and 15 of the PDF):

- the name of each area, with the number the table gives it (`1` to `3`);
- the name of each competence, with its number (`1.1` to `3.5`);
- the descriptors of each competence, as its `description`.

Three things differ from the table, and nothing else:

- **The descriptors are joined.** The table gives each competence two or three
  descriptors as a list. The file joins them into one text, in the order of the
  table, and ends each with a full stop, which the table does not have.
- **Line breaks.** The table breaks words at the end of its lines. The hyphen
  is dropped where it only breaks a word (`land-` + `scape` is `landscape`) and
  kept where the word has it: `Self-awareness and self-efficacy` (2.1) and
  `value-creating` (2.4), both written so elsewhere in the report.
- **Numbers.** The table writes three numbers with a full stop after them
  (`1.3.`, `2.5.`, `3.5.`); the codes are `1.3`, `2.5` and `3.5`.

The spelling is the table's (`Mobilizing resources`, `Mobilizing others`). The
hints of the table (a short exhortation per competence, such as "Go for it"),
the progression model, the learning outcomes of the appendix and the figures
are not reproduced. The areas have no descriptor and carry no `description`.

## Mechanical check

On 2026-12-17 every term of the file was compared with the text of the PDF
(checksum above) extracted with two tools (PyMuPDF and `pdftotext -raw`); the
file was typed by hand, not built from either. On the two pages of Table 1: for
each area and competence, its number followed by its name; for each competence,
each of its descriptors as a whole line of the list (44 descriptors). 62 checks
per extraction, no difference. The comparison ignores white space and the
hyphens that break a word at the end of a line, and nothing else, so it does
not settle the two hyphens kept above. It reads the text layer of the PDF: it
does not replace the review below.

## Review

Reviewed by the maintainer on 2026-12-17 against Table 1 of the PDF with the
checksum above: the 3 area names, the 15 competence names, their numbers and
the 44 descriptors match, with no difference other than the three listed
above.

## Languages

English only. The Publications Office lists the report in English only; a
language is added from the publisher's translation when the portal gains that
language.

## Updating

A correction of this transcription keeps `"version": "2016"` (only labels,
descriptions and order may change within a version). A new edition by the
publisher is transcribed, or generated if it comes as data, under a new
version, and this page is updated with the new source, checksum and licence.
