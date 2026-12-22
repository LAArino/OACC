// SPDX-License-Identifier: EUPL-1.2
// CSV template 1.4 (ADR-0019): the optional `competences` column of courses.csv, end to end.
import 'reflect-metadata';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { INestApplication } from '@nestjs/common';
import { Logger } from '@nestjs/common';
import { APP_FILTER } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import { adminCsvReference } from '@oecp/schemas';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { AdminJwtGuard } from '../../src/admin/auth/admin-jwt.guard.js';
import { AdminTokenVerifier } from '../../src/admin/auth/admin-token-verifier.js';
import {
  KyselyOrganizationDirectory,
  ORGANIZATION_DIRECTORY,
} from '../../src/admin/auth/organization-directory.js';
import { OrganizationAccess } from '../../src/admin/integrations/organization-access.js';
import { CsvUploadInterceptor } from '../../src/admin/uploads/csv-upload.interceptor.js';
import { UploadsController } from '../../src/admin/uploads/uploads.controller.js';
import { UploadsService } from '../../src/admin/uploads/uploads.service.js';
import { ProblemDetailsFilter } from '../../src/common/problem-details.filter.js';
import { KYSELY } from '../../src/db/db.module.js';
import { CanonicalWriter } from '../../src/ingestion/canonical-writer.service.js';
import { CsvIngestionService } from '../../src/ingestion/csv/csv-ingestion.service.js';
import { CsvRetentionService } from '../../src/ingestion/csv/csv-retention.service.js';
import { CsvAdapter } from '../../src/ingestion/csv/csv.adapter.js';
import { CsvQueue } from '../../src/ingestion/csv/csv.queue.js';
import { UploadStorage } from '../../src/ingestion/csv/upload-storage.js';
import { SyncRunsRepository } from '../../src/ingestion/sync-runs.repository.js';
import { BASE_CLAIMS, createTestTokens } from '../support/admin-tokens.js';
import { seedAttributeDefinitions } from '../support/attribute-definitions.js';
import {
  seedCompetenceFramework,
  storedCompetences,
  tagCourse,
} from '../support/competence-fixture.js';
import { configStub } from '../support/config-stub.js';
import {
  createTestDatabase,
  describeWithDatabase,
  ORG,
  type TestDatabase,
} from '../support/test-database.js';

const ALLIANCE_SUB = '22222222-2222-4222-8222-222222222222';
const HEADER = 'template_version,course_code,status,ects,isced_codes,title_en';
const WITH = `${HEADER},competences`;
const TERM_URI = 'https://example.org/testcomp/2.1';

describe.runIf(describeWithDatabase === 'run')('CSV competences column (PostgreSQL)', () => {
  let tdb: TestDatabase;
  let app: INestApplication;
  let uploadsDir: string;
  let token = '';
  const queue = { enqueue: vi.fn(async (_id: string) => undefined) };
  const http = () => request(app.getHttpServer());
  const upload = (courses: string) =>
    http()
      .post(`/api/admin/v1/organizations/${ORG.urv}/uploads`)
      .set('Authorization', token)
      .attach('courses', Buffer.from(courses, 'utf8'), 'courses.csv');
  const courseId = async (extId: string) =>
    (
      await tdb.db
        .selectFrom('courses')
        .select('id')
        .where('ext_id', '=', extId)
        .where('organization_id', '=', ORG.urv)
        .executeTakeFirstOrThrow()
    ).id;
  const tags = async (extId: string) => storedCompetences(tdb.db, await courseId(extId));
  const column = (body: { errors: Record<string, unknown>[] }) =>
    body.errors.map((e) => [e.row, e.column, e.code]);

  beforeAll(async () => {
    Logger.overrideLogger(['error']);
    tdb = await createTestDatabase();
    uploadsDir = mkdtempSync(join(tmpdir(), 'oecp-uploads-'));
    const tokens = await createTestTokens();
    const moduleRef = await Test.createTestingModule({
      controllers: [UploadsController],
      providers: [
        { provide: KYSELY, useValue: tdb.db },
        { provide: AdminTokenVerifier, useValue: tokens.verifier },
        { provide: ORGANIZATION_DIRECTORY, useClass: KyselyOrganizationDirectory },
        AdminJwtGuard,
        OrganizationAccess,
        UploadsService,
        CsvUploadInterceptor,
        CsvIngestionService,
        CsvRetentionService,
        CsvAdapter,
        CanonicalWriter,
        SyncRunsRepository,
        {
          provide: UploadStorage,
          useValue: new UploadStorage(configStub({ OECP_UPLOADS_DIR: uploadsDir })),
        },
        { provide: CsvQueue, useValue: queue },
        { provide: APP_FILTER, useClass: ProblemDetailsFilter },
      ],
    }).compile();
    app = moduleRef.createNestApplication();
    await app.init();
    token = `Bearer ${await tokens.sign(
      { ...BASE_CLAIMS, roles: ['alliance_admin'], org_id: ORG.aurora },
      ALLIANCE_SUB,
    )}`;
    await seedAttributeDefinitions(tdb.db);
  }, 60_000);

  afterAll(async () => {
    await app?.close();
    await tdb?.drop();
    if (uploadsDir) rmSync(uploadsDir, { recursive: true, force: true });
  });

  it('offers no competences column, and no frameworks, while none is enabled', async () => {
    const template = await http()
      .get('/api/admin/v1/csv-template/courses.csv')
      .set('Authorization', token)
      .expect(200);
    expect(template.text.slice(1).split('\r\n')[0]!.split(',')).not.toContain('competences');
    const reference = await http()
      .get(`/api/admin/v1/reference?org=${ORG.urv}`)
      .set('Authorization', token)
      .expect(200);
    expect(reference.body.competence_frameworks).toEqual([]);
    // A framework that is loaded but not enabled does not add the column either.
    await seedCompetenceFramework(tdb.db, { key: 'offcomp', enabled: false });
    const still = await http()
      .get('/api/admin/v1/csv-template/courses.csv')
      .set('Authorization', token)
      .expect(200);
    expect(still.text.slice(1).split('\r\n')[0]!.split(',')).not.toContain('competences');
  });

  it('serves the frameworks in the reference and the column in the template once one is enabled', async () => {
    await seedCompetenceFramework(tdb.db);
    const reference = await http()
      .get(`/api/admin/v1/reference?org=${ORG.urv}`)
      .set('Authorization', token)
      .expect(200);
    expect(adminCsvReference.parse(reference.body)).toEqual(reference.body);
    expect(
      reference.body.competence_frameworks.map((f: { key: string; enabled: boolean }) => [
        f.key,
        f.enabled,
      ]),
    ).toEqual([
      ['offcomp', false],
      ['testcomp', true],
    ]);
    expect(reference.body.competence_frameworks[1].terms).toHaveLength(7);

    const template = await http()
      .get('/api/admin/v1/csv-template/courses.csv')
      .set('Authorization', token)
      .expect(200);
    const [header, example] = template.text.slice(1).split('\r\n') as [string, string];
    const names = header.split(',');
    expect(names).toContain('competences');
    expect(example.split(',')[0]).toBe('1.4');
    expect(example).toContain('testcomp:1.1|testcomp:1.2');
    const offerings = await http()
      .get('/api/admin/v1/csv-template/offerings.csv')
      .set('Authorization', token)
      .expect(200);
    expect(offerings.text).not.toContain('competences');
  });

  it('tags the courses of an upload with the column and records csv-1.4', async () => {
    const response = await upload(
      `${WITH}\n1.4,CMP-1,draft,5,0613,One,"testcomp:1.1 | testcomp:1.2"\n` +
        `1.4,CMP-2,draft,5,0613,Two,${TERM_URI}\n`,
    ).expect(201);
    expect(response.body.run).toMatchObject({ schema_version: 'csv-1.4', n_created: 2 });
    expect(await tags('CMP-1')).toEqual(['testcomp:1.1', 'testcomp:1.2']);
    expect(await tags('CMP-2')).toEqual(['testcomp:2.1']);
  });

  it('leaves the tags alone without the column, replaces them with a list, clears them when empty', async () => {
    const untouched = await upload(`${HEADER}\n1.4,CMP-1,draft,5,0613,One renamed\n`).expect(201);
    expect(untouched.body.run).toMatchObject({ n_updated: 1 });
    expect(await tags('CMP-1')).toEqual(['testcomp:1.1', 'testcomp:1.2']);

    await upload(`${WITH}\n1.4,CMP-1,draft,5,0613,One renamed,testcomp:2.2\n`).expect(201);
    expect(await tags('CMP-1')).toEqual(['testcomp:2.2']);

    await upload(`${WITH}\n1.4,CMP-1,draft,5,0613,One renamed,\n`).expect(201);
    expect(await tags('CMP-1')).toEqual([]);
    expect(await tags('CMP-2')).toEqual(['testcomp:2.1']);
  });

  it('still accepts a template 1.3 file, which leaves the tags', async () => {
    const response = await upload(`${HEADER}\n1.3,CMP-2,draft,5,0613,Two renamed\n`).expect(201);
    expect(response.body.run).toMatchObject({ schema_version: 'csv-1.4', n_updated: 1 });
    expect(await tags('CMP-2')).toEqual(['testcomp:2.1']);
  });

  it('refuses the column in a row that declares 1.3', async () => {
    const response = await upload(`${WITH}\n1.3,CMP-2,draft,5,0613,Two,testcomp:1.1\n`).expect(422);
    expect(column(response.body)).toEqual([
      [2, 'template_version', 'oecp.csv.invalid_template_version'],
    ]);
  });

  it('fails the whole upload on an unknown reference, a disabled framework or an area', async () => {
    const before = await tags('CMP-2');
    const cases = [
      ['testcomp:9.9', 'oecp.content.unknown_competence'],
      ['nothing', 'oecp.content.unknown_competence'],
      ['offcomp:1.1', 'oecp.content.competence_framework_disabled'],
      ['testcomp:1', 'oecp.content.competence_not_assignable'],
    ] as const;
    const rows = cases.map(([cell], i) => `1.4,CMP-BAD-${i},draft,5,0613,Bad,${cell}`);
    const response = await upload(
      `${WITH}\n1.4,CMP-NEW,draft,5,0613,New,testcomp:1.1\n1.4,CMP-2,draft,5,0613,Two,testcomp:1.1\n${rows.join('\n')}\n`,
    ).expect(422);
    expect(column(response.body)).toEqual(cases.map(([, code], i) => [i + 4, 'competences', code]));
    cases.forEach(([cell], i) => expect(response.body.errors[i].message).toContain(cell));
    expect(await tags('CMP-2')).toEqual(before);
    expect(
      await tdb.db.selectFrom('courses').select('id').where('ext_id', '=', 'CMP-NEW').execute(),
    ).toEqual([]);
  });

  it('keeps an obsolete term the course already has and rejects one it does not have', async () => {
    await tagCourse(tdb.db, await courseId('CMP-1'), ['2.9']);
    const kept = await upload(
      `${WITH}\n1.4,CMP-1,draft,5,0613,One renamed,testcomp:1.1|testcomp:2.9\n`,
    ).expect(201);
    expect(kept.body.status).toBe('succeeded');
    expect(await tags('CMP-1')).toEqual(['testcomp:1.1', 'testcomp:2.9']);

    const rejected = await upload(`${WITH}\n1.4,CMP-2,draft,5,0613,Two,testcomp:2.9\n`).expect(422);
    expect(column(rejected.body)).toEqual([[2, 'competences', 'oecp.content.obsolete_competence']]);
    expect(await tags('CMP-2')).toEqual(['testcomp:2.1']);
  });

  it('checks on the server the references of a framework that is searched (ESCO)', async () => {
    const setScope = (scope: { collections: string[]; languages: string[] } | null) =>
      tdb.db
        .updateTable('competence_frameworks')
        .set({ scope })
        .where('key', '=', 'testcomp')
        .execute();
    // The uploads of the tests above count towards the hourly limit of the organization.
    await tdb.db
      .updateTable('sync_runs')
      .set({ created_at: new Date(Date.now() - 2 * 3_600_000) })
      .execute();
    await setScope({ collections: ['digital'], languages: ['en'] });
    const reference = await http()
      .get(`/api/admin/v1/reference?org=${ORG.urv}`)
      .set('Authorization', token)
      .expect(200);
    // The browser does not get the terms, and is told so.
    expect(reference.body.competence_frameworks[1]).toMatchObject({
      key: 'testcomp',
      searched: true,
      terms: [],
    });
    const bad = await upload(
      `${WITH}\n1.4,CMP-2,draft,5,0613,Two,testcomp:9.9\n1.4,CMP-3,draft,5,0613,Three,testcomp:1\n`,
    ).expect(422);
    expect(column(bad.body)).toEqual([
      [2, 'competences', 'oecp.content.unknown_competence'],
      [3, 'competences', 'oecp.content.competence_not_assignable'],
    ]);
    await upload(`${WITH}\n1.4,CMP-2,draft,5,0613,Two,testcomp:1.1|${TERM_URI}\n`).expect(201);
    expect(await tags('CMP-2')).toEqual(['testcomp:1.1', 'testcomp:2.1']);
    await setScope(null);
  });
});
