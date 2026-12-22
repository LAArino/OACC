// SPDX-License-Identifier: EUPL-1.2
// CSV template 1.4 (ADR-0019): the optional `competences` column of courses.csv.
import { describe, expect, it } from 'vitest';
import {
  type AdminCsvReference,
  type CompetenceIndexFramework,
  CSV_SCHEMA_VERSION,
  CSV_TEMPLATE_VERSION,
  CSV_TEMPLATE_VERSIONS,
  csvColumnVersion,
  csvReferenceDataFromAdminCsvReference,
  csvTemplate,
  parseCsvText,
  validateCsvText,
} from '../src/index.js';

const HEADER = 'template_version,course_code,status,ects,isced_codes,title_en';
const WITH = `${HEADER},competences`;
const ID = '0c000000-0000-4000-8000-000000000001';

const term = (
  code: string,
  extra: Partial<CompetenceIndexFramework['terms'][number]> = {},
): CompetenceIndexFramework['terms'][number] => ({
  code,
  uri: null,
  assignable: true,
  status: 'active',
  ...extra,
});

const FRAMEWORKS: CompetenceIndexFramework[] = [
  {
    key: 'testcomp',
    enabled: true,
    terms: [
      term('1', { assignable: false }),
      term('1.1'),
      term('1.2'),
      term('2.1', { uri: 'https://example.org/terms/2.1' }),
      term('2.9', { status: 'obsolete' }),
    ],
  },
  { key: 'offcomp', enabled: false, terms: [term('9.1')] },
];

const run = (cell: string, frameworks?: CompetenceIndexFramework[], version = '1.4') =>
  validateCsvText('courses', `${WITH}\n${version},C1,draft,5,0613,T,${cell}\n`, {
    referenceData: frameworks ? { competenceFrameworks: frameworks } : {},
  });
const codes = (r: ReturnType<typeof run>) => r.errors.map((e) => [e.code, e.column]);

describe('template 1.4 versions', () => {
  it('is current, keeps 1.0 to 1.3 accepted and names the schema csv-1.4', () => {
    expect(CSV_TEMPLATE_VERSION).toBe('1.4');
    expect(CSV_TEMPLATE_VERSIONS).toEqual(['1.0', '1.1', '1.2', '1.3', '1.4']);
    expect(CSV_SCHEMA_VERSION).toBe('csv-1.4');
    expect(csvColumnVersion('courses', 'competences')).toBe('1.4');
    expect(csvColumnVersion('offerings', 'competences')).toBe('1.0');
  });

  it('accepts rows of 1.0 to 1.3 without the column', () => {
    for (const version of ['1.0', '1.1', '1.2', '1.3', '1.4']) {
      expect(
        validateCsvText('courses', `${HEADER}\n${version},C1,draft,5,0613,T\n`).errors,
      ).toEqual([]);
    }
  });

  it('refuses the column in rows of 1.0 to 1.3, as for image_url in a 1.2 row', () => {
    for (const version of ['1.0', '1.1', '1.2', '1.3']) {
      expect(codes(run('', undefined, version))).toEqual([
        ['oecp.csv.invalid_template_version', 'template_version'],
      ]);
    }
    expect(codes(run('', undefined, '1.4'))).toEqual([]);
  });
});

describe('the competences cell', () => {
  it('leaves competences undefined when the column is absent', () => {
    const r = validateCsvText('courses', `${HEADER}\n1.4,C1,draft,5,0613,T\n`, {
      referenceData: { competenceFrameworks: FRAMEWORKS },
    });
    expect(r.errors).toEqual([]);
    expect(r.normalized[0]).not.toHaveProperty('competences');
  });

  it('reads an empty cell as an empty list', () => {
    const r = run('', FRAMEWORKS);
    expect(r.errors).toEqual([]);
    expect(r.normalized[0]?.competences).toEqual([]);
  });

  it('reads one, several, spaced and repeated references', () => {
    expect(run('testcomp:1.1', FRAMEWORKS).normalized[0]?.competences).toEqual(['testcomp:1.1']);
    expect(run('testcomp:1.2|testcomp:1.1', FRAMEWORKS).normalized[0]?.competences).toEqual([
      'testcomp:1.1',
      'testcomp:1.2',
    ]);
    expect(
      run('"testcomp:1.1 | testcomp:1.2 | testcomp:1.1"', FRAMEWORKS).normalized[0]?.competences,
    ).toEqual(['testcomp:1.1', 'testcomp:1.2']);
  });

  it('resolves a term URI to its reference', () => {
    expect(run('https://example.org/terms/2.1', FRAMEWORKS).normalized[0]?.competences).toEqual([
      'testcomp:2.1',
    ]);
  });

  it.each([
    ['testcomp:7.7', 'oecp.content.unknown_competence'],
    ['nofw:1.1', 'oecp.content.unknown_competence'],
    ['not a reference', 'oecp.content.unknown_competence'],
    ['https://example.org/terms/none', 'oecp.content.unknown_competence'],
    ['offcomp:9.1', 'oecp.content.competence_framework_disabled'],
    ['testcomp:1', 'oecp.content.competence_not_assignable'],
  ])('reports %s with its code on the column', (cell, code) => {
    const r = run(cell, FRAMEWORKS);
    expect(codes(r)).toEqual([[code, 'competences']]);
    expect(r.errors[0]?.message).toContain(cell);
    expect(r.errors[0]?.row).toBe(2);
  });

  it('reports every offending reference of a cell', () => {
    const r = run('testcomp:7.7|testcomp:1.1|offcomp:9.1', FRAMEWORKS);
    expect(codes(r)).toEqual([
      ['oecp.content.unknown_competence', 'competences'],
      ['oecp.content.competence_framework_disabled', 'competences'],
    ]);
  });

  it('leaves obsolete terms to the server (the course tags are not known here)', () => {
    expect(run('testcomp:2.9', FRAMEWORKS).errors).toEqual([]);
  });

  it('checks only the shape without reference data', () => {
    expect(run('foo:1.1|https://example.org/x').errors).toEqual([]);
    expect(run('foo:1.1|https://example.org/x').normalized[0]?.competences).toEqual([
      'foo:1.1',
      'https://example.org/x',
    ]);
    expect(codes(run('nonsense|foo:1.1'))).toEqual([
      ['oecp.content.unknown_competence', 'competences'],
    ]);
    expect(codes(run('ftp://example.org/x'))).toEqual([
      ['oecp.content.unknown_competence', 'competences'],
    ]);
  });

  it('refuses more than 200 references', () => {
    const cell = Array.from({ length: 201 }, (_, i) => `a_b:${i}`).join('|');
    expect(codes(run(cell))).toEqual([['oecp.content.invalid_value', 'competences']]);
  });
});

describe('browser reference data', () => {
  it('maps competence_frameworks of the admin reference', () => {
    const reference = {
      organization_id: ID,
      language_tags: null,
      delivery_modes: [],
      isced_broad_fields: [],
      teaching_unit_codes: [],
      course_codes: [],
      competence_frameworks: [
        {
          key: 'testcomp',
          version: '1',
          title: { en: 'Test' },
          enabled: true,
          sort_order: 0,
          searched: false,
          terms: [
            {
              code: '1.1',
              kind: 'competence',
              assignable: true,
              parents: [],
              uri: null,
              label: { en: 'One' },
              description: null,
              status: 'active',
            },
          ],
        },
      ],
    } satisfies AdminCsvReference;
    const data = csvReferenceDataFromAdminCsvReference(reference);
    expect(data.competenceFrameworks).toEqual([
      {
        key: 'testcomp',
        enabled: true,
        terms: [{ code: '1.1', uri: null, assignable: true, status: 'active' }],
      },
    ]);
  });
});

describe('the generated template', () => {
  const header = (frameworks?: CompetenceIndexFramework[]) =>
    parseCsvText(
      csvTemplate('courses', frameworks ? { competenceFrameworks: frameworks } : {}).slice(1),
    );
  it('has no competences column without an enabled framework', () => {
    expect(header().header).not.toContain('competences');
    expect(header([]).header).not.toContain('competences');
    expect(header([FRAMEWORKS[1] as CompetenceIndexFramework]).header).not.toContain('competences');
  });

  it('adds it with the first two assignable active terms of the first enabled framework', () => {
    const parsed = header([FRAMEWORKS[1] as CompetenceIndexFramework, ...FRAMEWORKS]);
    expect(parsed.header).toContain('competences');
    expect(parsed.rows[0]?.['template_version']).toBe('1.4');
    expect(parsed.rows[0]?.['competences']).toBe('testcomp:1.1|testcomp:1.2');
  });

  it('takes the example from a framework whose terms it has, not from a searched one', () => {
    const esco: CompetenceIndexFramework = {
      key: 'esco',
      enabled: true,
      complete: false,
      terms: [],
    };
    expect(header([esco, ...FRAMEWORKS]).rows[0]?.['competences']).toBe(
      'testcomp:1.1|testcomp:1.2',
    );
    expect(header([esco]).header).toContain('competences');
  });

  it('validates against its own frameworks', () => {
    const text = csvTemplate('courses', { competenceFrameworks: FRAMEWORKS });
    const r = validateCsvText('courses', text, {
      referenceData: { competenceFrameworks: FRAMEWORKS },
    });
    expect(r.errors.filter((e) => e.column === 'competences')).toEqual([]);
  });

  it('leaves offerings.csv unchanged', () => {
    expect(csvTemplate('offerings', { competenceFrameworks: FRAMEWORKS })).toBe(
      csvTemplate('offerings'),
    );
  });
});
