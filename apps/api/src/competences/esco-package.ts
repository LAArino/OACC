// SPDX-License-Identifier: EUPL-1.2
/**
 * The official CSV package of ESCO (ADR-0019 phase 2) → a competence framework.
 * No I/O: `import-esco` hands over the text of the files, one language at a time.
 *
 * Files used, of the 19 of a package (one package per language):
 *
 *   skills_<lang>.csv                    concepts; `inScheme` says their collections
 *   skillGroups_<lang>.csv               groups of the hierarchy, with a `code` (`S1.8.4`, `0613`)
 *   broaderRelationsSkillPillar_<lang>.csv  narrower → broader URIs, the same in every language
 *
 * A concept has one or more broader terms: a group of the hierarchy and, often,
 * broader concepts. Broader concepts outside the collections loaded are dropped;
 * the groups above a loaded concept always come with it.
 */
import {
  type CompetenceFrameworkFile,
  type CompetenceTermKind,
  competenceFrameworkFile,
  type CompetenceFrameworkFileInput,
  ESCO_COLLECTION_SCHEMES,
  ESCO_FRAMEWORK_KEY,
  type EscoCollection,
  parseCsvText,
} from '@oecp/schemas';

/** Limits well above the package's (13,939 concepts; the longest cells are lists of names). */
const PARSE_LIMITS = { maxRows: 100_000, maxCols: 50, maxCell: 500_000 };
/** `broaderType` of a group of the hierarchy. */
const GROUP_TYPE = 'SkillGroup';

export const ESCO_FILES = {
  skills: (lang: string) => `skills_${lang}.csv`,
  groups: (lang: string) => `skillGroups_${lang}.csv`,
  broader: (lang: string) => `broaderRelationsSkillPillar_${lang}.csv`,
} as const;

const COLUMNS = {
  skills: ['conceptUri', 'skillType', 'preferredLabel', 'altLabels', 'inScheme', 'description'],
  groups: ['conceptUri', 'preferredLabel', 'altLabels', 'description', 'code'],
  broader: ['conceptUri', 'broaderType', 'broaderUri'],
} as const;

/** The package is not what `import-esco` expects; the message is for the operator. */
export class EscoPackageError extends Error {}

type Row<K extends keyof typeof COLUMNS> = Record<(typeof COLUMNS)[K][number], string>;

/**
 * Rows of one file by column name, once the columns used are known to be there. A
 * concept or relation comes once: v1.2.1 repeats 21 concepts of `skills_<lang>.csv`
 * with another `modifiedDate`, the later one last, which is the row kept.
 */
export function readEscoFile<K extends keyof typeof COLUMNS>(
  kind: K,
  name: string,
  text: string,
): Row<K>[] {
  const parsed = parseCsvText(text, PARSE_LIMITS);
  const [error] = parsed.errors;
  if (error) {
    const where = error.row === undefined ? '' : ` at record ${error.row}`;
    throw new EscoPackageError(`${name} cannot be read${where}: ${error.message}`);
  }
  const missing = COLUMNS[kind].filter((c) => !parsed.header.includes(c));
  if (missing.length > 0) {
    throw new EscoPackageError(
      `${name} has no column ${missing.join(', ')}: it is not a file of the ESCO CSV package, ` +
        'or the package has changed its layout.',
    );
  }
  if (parsed.rows.length === 0) throw new EscoPackageError(`${name} has no rows.`);
  const rows = new Map(
    parsed.rows.map((r) => [`${r['conceptUri'] ?? ''} ${r['broaderUri'] ?? ''}`, r]),
  );
  return [...rows.values()] as Row<K>[];
}

/** URIs of a cell: the package separates them with commas, line breaks or ` | `. */
const uris = (cell: string): string[] => cell.split(/[\s,|]+/).filter(Boolean);
/** Names of a cell: one per line, or separated by ` | ` in the collection files. */
const names = (cell: string): string[] => [
  ...new Set(
    cell
      .split(/\n|\s\|\s/)
      .map(clean)
      .filter(Boolean),
  ),
];
/** Spaces (no-break ones too) collapsed, ends trimmed. */
const clean = (text: string): string => text.replace(/\s+/g, ' ').trim();
const lastSegment = (uri: string): string => uri.slice(uri.lastIndexOf('/') + 1);

function kindOf(skillType: string): CompetenceTermKind {
  // The five areas of the DigComp collection are concepts without a type.
  if (skillType === '') return 'area';
  return skillType === 'knowledge' ? 'knowledge' : 'skill';
}

interface Draft {
  uri: string;
  code: string;
  kind: CompetenceTermKind;
  parents: string[];
  label: Record<string, string>;
  description: Record<string, string>;
  alt_labels: Record<string, string[]>;
}

export interface EscoBuildOptions {
  /** `1.2.1`. */
  version: string;
  collections: readonly EscoCollection[];
}

export interface EscoCounts {
  /** Members of each collection asked for (a concept may be in several). */
  collections: Record<string, number>;
  concepts: number;
  groups: number;
  /** Broader concepts outside the collections, not loaded. */
  droppedBroader: number;
}

/** Builds the framework from the English files, then adds the other languages one by one. */
export class EscoFrameworkBuilder {
  private readonly drafts = new Map<string, Draft>();
  private readonly languages = ['en'];
  readonly counts: EscoCounts;

  constructor(
    private readonly options: EscoBuildOptions,
    english: { skills: string; groups: string; broader: string },
  ) {
    const skills = readEscoFile('skills', ESCO_FILES.skills('en'), english.skills);
    const groups = readEscoFile('groups', ESCO_FILES.groups('en'), english.groups);
    const broader = readEscoFile('broader', ESCO_FILES.broader('en'), english.broader);

    const wanted = new Map(options.collections.map((c) => [ESCO_COLLECTION_SCHEMES[c], c]));
    const members: Record<string, number> = Object.fromEntries(
      options.collections.map((c) => [c, 0]),
    );
    const concepts = skills.filter((s) => {
      let loaded = false;
      for (const scheme of new Set(uris(s.inScheme).map(lastSegment))) {
        const collection = wanted.get(scheme as never);
        if (collection === undefined) continue;
        members[collection] = (members[collection] ?? 0) + 1;
        loaded = true;
      }
      return loaded;
    });
    const empty = options.collections.filter((c) => members[c] === 0);
    if (empty.length > 0) {
      throw new EscoPackageError(
        `No concept of ${ESCO_FILES.skills('en')} belongs to the collection ${empty.join(', ')}: ` +
          'the package has changed how it marks collections (column inScheme).',
      );
    }

    const conceptUris = new Set(concepts.map((c) => c.conceptUri));
    const groupByUri = new Map(groups.map((g) => [g.conceptUri, g]));
    const parentsOf = new Map<string, string[]>();
    let droppedBroader = 0;
    const neededGroups = new Set<string>();
    for (const b of broader) {
      const isGroup = groupByUri.has(b.broaderUri);
      if (isGroup !== (b.broaderType === GROUP_TYPE)) {
        throw new EscoPackageError(
          `${ESCO_FILES.broader('en')} names ${b.broaderUri} as a broader term of type ` +
            `${b.broaderType}, which ${ESCO_FILES.groups('en')} does not confirm.`,
        );
      }
      const fromConcept = conceptUris.has(b.conceptUri);
      if (!fromConcept && !groupByUri.has(b.conceptUri)) continue;
      if (fromConcept && !isGroup && !conceptUris.has(b.broaderUri)) {
        droppedBroader += 1;
        continue;
      }
      parentsOf.set(b.conceptUri, [...(parentsOf.get(b.conceptUri) ?? []), b.broaderUri]);
    }
    const need = (uri: string) => {
      for (const p of parentsOf.get(uri) ?? []) {
        if (!groupByUri.has(p) || neededGroups.has(p)) continue;
        neededGroups.add(p);
        need(p);
      }
    };
    for (const c of concepts) need(c.conceptUri);

    const byCode = [...neededGroups]
      .map((uri) => groupByUri.get(uri)!)
      .map((g) => ({ g, code: clean(g.code) || lastSegment(g.conceptUri) }))
      .sort((a, b) => (a.code < b.code ? -1 : 1));
    for (const { g, code } of byCode) {
      this.add(g.conceptUri, code, 'group', parentsOf.get(g.conceptUri) ?? []);
    }
    const collator = new Intl.Collator('en');
    for (const c of [...concepts].sort((a, b) =>
      collator.compare(clean(a.preferredLabel), clean(b.preferredLabel)),
    )) {
      this.add(
        c.conceptUri,
        lastSegment(c.conceptUri),
        kindOf(c.skillType.trim()),
        parentsOf.get(c.conceptUri) ?? [],
      );
    }
    this.counts = {
      collections: members,
      concepts: concepts.length,
      groups: byCode.length,
      droppedBroader,
    };
    this.texts('en', groups);
    this.texts('en', skills);
  }

  private add(uri: string, code: string, kind: CompetenceTermKind, parents: string[]): void {
    this.drafts.set(uri, { uri, code, kind, parents, label: {}, description: {}, alt_labels: {} });
  }

  private texts(
    lang: string,
    rows: readonly {
      conceptUri: string;
      preferredLabel: string;
      altLabels: string;
      description: string;
    }[],
  ): number {
    let found = 0;
    for (const r of rows) {
      const draft = this.drafts.get(r.conceptUri);
      if (!draft) continue;
      found += 1;
      const label = clean(r.preferredLabel);
      if (label) draft.label[lang] = label;
      const description = clean(r.description);
      // `description.en` is required wherever there is a description.
      if (description && (lang === 'en' || draft.description['en'])) {
        draft.description[lang] = description;
      }
      const other = names(r.altLabels).filter((n) => n !== label);
      if (other.length > 0) draft.alt_labels[lang] = other;
    }
    return found;
  }

  /** Adds the names and descriptions of another language to the terms of the English files. */
  addLanguage(lang: string, files: { skills: string; groups: string }): void {
    const found =
      this.texts(lang, readEscoFile('groups', ESCO_FILES.groups(lang), files.groups)) +
      this.texts(lang, readEscoFile('skills', ESCO_FILES.skills(lang), files.skills));
    if (found !== this.drafts.size) {
      throw new EscoPackageError(
        `The ${lang} files have ${found} of the ${this.drafts.size} terms to load: ` +
          'are the packages of the same ESCO version?',
      );
    }
    this.languages.push(lang);
  }

  build(): CompetenceFrameworkFile {
    const { version, collections } = this.options;
    const all = collections.includes('all');
    const input: CompetenceFrameworkFileInput = {
      framework: {
        key: ESCO_FRAMEWORK_KEY,
        version,
        title: { en: 'ESCO skills and competences' },
        source_url: 'https://esco.ec.europa.eu/',
        licence: 'LicenseRef-EC-reuse',
        attribution: {
          // Wording required by the reuse terms (https://esco.ec.europa.eu/en/about-esco/faq).
          text: { en: 'This service uses the ESCO classification of the European Commission.' },
          licence_url: 'https://eur-lex.europa.eu/eli/dec/2011/833/oj',
          changes: all
            ? { en: `The skills pillar of ESCO ${version}, without changes to its terms.` }
            : {
                en:
                  `Only part of the skills pillar of ESCO ${version} is used ` +
                  `(collections: ${[...collections].sort().join(', ')}), with the groups its ` +
                  'concepts belong to; links to concepts outside it are left out.',
              },
        },
      },
      terms: [...this.drafts.values()].map((d) => ({
        code: d.code,
        parents: d.parents.map((p) => this.drafts.get(p)!.code),
        kind: d.kind,
        uri: d.uri,
        label: d.label as { en: string },
        description: d.description['en'] ? (d.description as { en: string }) : null,
        alt_labels: Object.keys(d.alt_labels).length > 0 ? d.alt_labels : null,
      })),
    };
    const parsed = competenceFrameworkFile.safeParse(input);
    if (!parsed.success) {
      const issue = parsed.error.issues[0]!;
      const code = typeof issue.path[1] === 'number' ? input.terms[issue.path[1]]?.code : undefined;
      throw new EscoPackageError(
        `The package does not make a valid framework: ${code ? `term ${code}: ` : ''}` +
          `${issue.message} (${parsed.error.issues.length} in all).`,
      );
    }
    return {
      ...parsed.data,
      scope: { collections: [...collections].sort(), languages: [...this.languages].sort() },
    };
  }
}
