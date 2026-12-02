<!-- SPDX-FileCopyrightText: 2026 Lluís Alfons Ariño -->
<!-- SPDX-License-Identifier: EUPL-1.2 -->

# The EUPL-1.2 in practice: questions from adopters

- OACC is licensed under the European Union Public Licence v. 1.2 (EUPL-1.2).
- You may use, modify, host and distribute it, provided you follow the obligations of Article 5.

> **Notice.** This page is the maintainer's reading of the licence text for practical purposes. It
> is not legal advice. The licence text in [LICENSE](../LICENSE) prevails. Ask a lawyer for any
> decision that depends on it. Where the text does not answer a question, this page says so.

Article numbers refer to the EUPL-1.2 text in [LICENSE](../LICENSE). Capitalised terms are used as
Article 1 defines them.

## 1. What may I do with OACC?

Article 2 grants "a worldwide, royalty-free, non-exclusive, sublicensable licence" to use the Work
"in any circumstance and for all usage", reproduce it, modify it and make Derivative Works,
communicate it to the public, distribute it, lend and rent it, and sublicense rights in it. The
grant lasts "for the duration of copyright vested in the Original Work". These rights are subject
to the obligations of Article 5, and they "terminate automatically upon any breach by the Licensee
of the terms of the Licence" (Article 12). (Article 2, 'Scope of the rights granted by the
Licence'; Article 5; Article 12, 'Termination of the Licence')

## 2. May a company charge for hosting, support, installation or custom development?

The text contains no provision that requires or forbids a fee for services. The royalty-free
grant in Article 2 describes what the Licensor grants to You. Article 1 lists "selling" among the
acts of Distribution. Article 9 allows an "additional agreement, defining obligations or services
consistent with this Licence" while distributing the Work. Under Article 9 you may accept
obligations only "on your own behalf and on your sole responsibility", not on behalf of the
original Licensor or any other Contributor, and "only if You agree to indemnify, defend, and hold
each Contributor harmless" for liability arising from the warranty or additional liability you
accepted. The copyleft clause forbids additional terms "that alter or restrict the terms of the
Licence". (Article 9; Article 5, 'Copyleft clause')

## 3. I run an unmodified OACC for an alliance. What must I do?

Article 5 ('Attribution right') requires you to "keep intact all copyright, patent or trademarks
notices and all notices that refer to the Licence and to the disclaimer of warranties", and to
"include a copy of such notices and a copy of the Licence with every copy of the Work he/she
distributes or communicates". Article 5 ('Provision of Source Code') requires, "when
distributing or communicating copies of the Work", a machine-readable copy of the Source Code or an
indication of "a repository where this Source will be easily and freely available for as long as
the Licensee continues to distribute or communicate the Work". The text does not say whose
repository that must be. Whether running the service for an alliance is a Distribution or
Communication is covered in question 4. **Practical reading, not legal advice:** for an unmodified
version it is enough to keep the notices in place and to point to the public repository and to
the release you run. (Article 5, 'Attribution right' and 'Provision of Source Code')

## 4. I modify OACC and run it as a web service for others, without giving them a copy. Must I publish my changes?

Article 1 defines "Distribution" or "Communication" as any act of "selling, giving, lending,
renting, distributing, communicating, transmitting, or otherwise making available, online or
offline, copies of the Work or providing access to its essential functionalities at the disposal
of any other natural or legal person". The copyleft clause applies "if the Licensee distributes or
communicates copies" of the Work. The source-code provision applies "when distributing or
communicating copies of the Work". The maintainer reads the
definition, which includes "providing access to its essential functionalities", as covering the
operation of OACC as a service for others. This is what the README and
[GOVERNANCE.md](../GOVERNANCE.md) call the network clause: whoever runs a modified version for an
alliance or for the public communicates it "under the terms of this Licence" and makes the Source
Code of that version available. The text does not use the words "network" or "web service" and
does not define "essential functionalities", so for a borderline case, such as purely internal
use, ask a lawyer. (Article 1, 'Distribution or Communication'; Article 5, 'Copyleft clause' and
'Provision of Source Code')

## 5. Where and how do I have to make the source code available?

Article 5 ('Provision of Source Code') allows either a "machine-readable copy of the Source Code"
or an indication of "a repository where this Source will be easily and freely available for as
long as the Licensee continues to distribute or communicate the Work". Article 3 says the same for
the Licensor, with a notice "following the copyright notice attached to the Work". "Source Code" means "the
human-readable form of the Work which is the most convenient for people to study and modify"
(Article 1). The text does not name a platform or a format. (Article 3; Article 5, 'Provision of Source Code')

## 6. Does configuration count as modification?

Article 1 states that the Licence "does not define the extent of modification or dependence on
the Original Work required in order to classify a work as a Derivative Work", and that this "is
determined by copyright law applicable in the country mentioned in Article 15". The text therefore
gives no list of what counts. **Practical reading, not legal advice:** changes to the source files
of OACC are modifications of the Work. Values and files that belong to a deployment are not part
of the Work: the `.env` file, the Keycloak realm settings, the alliance's course attributes and
seed file, its branding files (header images, logos) and the course data. [GOVERNANCE.md](../GOVERNANCE.md) describes this configuration as the deployment's own. A modified Work must carry "prominent notices
stating that the Work has been modified and the date of modification" (Article 5, 'Attribution
right'). (Article 1, 'Derivative Works'; Article 15)

## 7. May I combine OACC with software under other licences, or relicense my derivative?

The copyleft clause requires that Distribution or Communication of the Original Work or Derivative
Works be "under the terms of this Licence or of a later version of this Licence", unless the
Original Work is "expressly distributed only under this version" (for example "EUPL v. 1.2
only"). The repository notice reads "Licensed under the EUPL" and the SPDX identifier is
EUPL-1.2; it does not use the words "only". You cannot "impose any additional terms or
conditions" that alter or restrict the Licence. The compatibility clause applies when you distribute "Derivative Works ... based
upon both the Work and another work licensed under a Compatible Licence": then the Distribution
"can be done under the terms of this Compatible Licence", and if the obligations conflict "the
obligations of the Compatible Licence shall prevail". The Appendix lists as Compatible Licences:

- GNU General Public License (GPL) v. 2, v. 3
- GNU Affero General Public License (AGPL) v. 3
- Open Software License (OSL) v. 2.1, v. 3.0
- Eclipse Public License (EPL) v. 1.0
- CeCILL v. 2.0, v. 2.1
- Mozilla Public Licence (MPL) v. 2
- GNU Lesser General Public Licence (LGPL) v. 2.1, v. 3
- Creative Commons Attribution-ShareAlike v. 3.0 Unported (CC BY-SA 3.0) for works other than software
- European Union Public Licence (EUPL) v. 1.1, v. 1.2
- Québec Free and Open-Source Licence — Reciprocity (LiLiQ-R) or Strong Reciprocity (LiLiQ-R+)

The text does not address linking or aggregation; whether a combination is a Derivative Work
depends on Article 1 and the law in Article 15. (Article 5, 'Copyleft clause' and
'Compatibility clause'; Appendix)

## 8. Which licences do OACC's own dependencies use, and does that affect me?

The EUPL text does not address third-party dependencies. [REUSE.toml](../REUSE.toml) declares the
licence of each file or group of files; the texts are in [LICENSES/](../LICENSES/).
[ADR-0006](adr/0006-tooling-pnpm-node-pg-migrate-kysely.md) records the rule for dependency
licences. Third-party components keep their own licences, which you must also follow. Check them
for the version you deploy. (No article applies; for combined works see Article 5, 'Compatibility
clause'.)

## 9. Who holds the copyright, and what about my contributions?

[REUSE.toml](../REUSE.toml), [publiccode.yml](../publiccode.yml) and the README name Lluís Alfons
Ariño as copyright holder. The [decisions log](decisions-log.md) (decision 2) records the code as
released by its author with no co-authors. [CONTRIBUTING.md](../CONTRIBUTING.md) states that contributions
are accepted under the same licence ("inbound = outbound"), that there is no CLA and no copyright
assignment, that "You keep the copyright of your contribution", and that commits carry a
Developer Certificate of Origin sign-off. In the Licence, each Contributor "warrants that the
copyright in the modifications he/she brings to the Work are owned by him/her or licensed to
him/her", and each Contributor grants a licence to their contributions "under the terms of this
Licence" (Article 6). (Article 6, 'Chain of Authorship')

## 10. Is there any warranty or liability?

The Work is provided "on an 'as is' basis and without warranties of any kind", including
"merchantability, fitness for a particular purpose, absence of defects or errors, accuracy,
non-infringement of intellectual property rights other than copyright as stated in Article 6".
The disclaimer "is an essential part of the Licence and a condition for the grant of any rights"
(Article 7). The Licensor is not liable for direct or indirect damages "arising out of the Licence
or of the use of the Work", except "in the cases of wilful misconduct or damages directly caused
to natural persons", and remains "liable under statutory product liability laws as far such laws
apply to the Work" (Article 8). (Article 7, 'Disclaimer of Warranty'; Article 8, 'Disclaimer of Liability')

## 11. Which law applies and where would a dispute be heard?

Both articles begin "Without prejudice to specific agreement between parties". On jurisdiction,
litigation "resulting from the interpretation of this License" between European Union
institutions, bodies, offices or agencies as Licensor and a Licensee is subject to the Court of
Justice of the European Union (Article 272 TFEU). Litigation between other parties is subject to
"the exclusive jurisdiction of the competent court where the Licensor resides or conducts its
primary business". On applicable law, the Licence "shall be governed by the law of the European
Union Member State where the Licensor has his seat, resides or has his registered office", and by
Belgian law "if the Licensor has no seat, residence or registered office inside a European Union
Member State". Article 1 defines the Licensor as whoever distributes or communicates the Work
under the Licence; Article 5 says "Licensee (becoming Licensor)". This page does not determine
which Member State applies to a given case. (Article 14,
'Jurisdiction'; Article 15, 'Applicable Law')

## 12. In which languages is the licence valid, and can the licence change?

"All linguistic versions of this Licence, approved by the European Commission, have identical
value. Parties can take advantage of the linguistic version of their choice." The Commission "may
publish other linguistic versions or new versions of this Licence or updated versions of the
Appendix, so far this is required and reasonable, without reducing the scope of the rights granted
by the Licence", and new versions "will be published with a unique version number". This
repository ships the English version. For later versions, see question 7. (Article 13, 'Miscellaneous')

## 13. What happens if the maintainer stops?

The grant in Article 2 is made "for the duration of copyright vested in the Original Work" and is
not tied to the maintainer's activity. Article 2 allows anyone to copy, modify and distribute
the Work, and Article 5 requires any Distribution to be under the Licence. Anyone may therefore
continue from a public copy under the same Licence. The text does not state that the grant is irrevocable, and does not say that a repository must stay online: the repository duty lasts
"for as long as the Licensor continues to distribute or communicate the Work" (Article 3). (Article 2; Article 3; Article 5)

## 14. What the licence does not cover

- **Name and logos.** Article 5 ('Legal Protection') states: "This Licence does not grant
  permission to use the trade names, trademarks, service marks, or names of the Licensor, except as
  required for reasonable and customary use in describing the origin of the Work and reproducing
  the content of the copyright notice." Article 5 ('Attribution right') separately requires you to keep
  trademark notices intact. The licence text does not address whether "OACC" or any logo is a registered mark, and
  this page does not decide that.
- **Personal data.** The licence text does not address personal data or data protection. In a
  deployment, the roles of controller and processor are matters for the alliance and its partners;
  see [GOVERNANCE.md](../GOVERNANCE.md), "How an alliance adopts and deploys OACC".
- **The alliance's own course data.** The Licence grants rights in the Work (Article 2). The text
  does not address who owns data entered into a deployment. Under the practical reading in
  question 6, that data is not part of the Work.

## Sources

- [LICENSE](../LICENSE): the full text of the EUPL-1.2 (English), identical to
  [LICENSES/EUPL-1.2.txt](../LICENSES/EUPL-1.2.txt).
- Repository documents cited above: README "Licence", REUSE.toml, CONTRIBUTING.md, GOVERNANCE.md,
  the decisions log and ADR-0006.
