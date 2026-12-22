// SPDX-License-Identifier: EUPL-1.2
/**
 * Kysely table types for db/migrations (hand-written; tables not listed here are
 * not queried yet). `date` columns are strings (see db.module.ts), `numeric`
 * columns come back from pg as strings, `bigint` identities as strings.
 */
import type {
  AdminRole,
  AttributeOption,
  AttributeValueType,
  CompetenceAltLabels,
  CompetenceAttribution,
  CompetenceFrameworkScope,
  CompetenceImportReport,
  CompetenceTermKind,
  CompetenceTermStatus,
  CourseAttributes,
  CourseKind,
  LifecycleStatus,
  LocalizedLabel,
  MaintenanceRunStatus,
  MaintenanceTrigger,
  SourceChannel,
  SyncRunFiles,
  SyncRunStatus,
} from '@oecp/schemas';
import type { ColumnType, Generated } from 'kysely';

type Timestamp = ColumnType<Date, Date | string | undefined, Date | string>;
type Numeric = ColumnType<string, number | string, number | string>;
type Json<T> = ColumnType<T, T, T>;
/** See ingestion/overrides.ts; `source` is the last source value of the field. */
export type OverrideMap = Record<
  string,
  { value: unknown; by: string; at: string; source?: unknown }
>;
/** `overrides` jsonb (spec §5 "Overrides"); DEFAULT '{}' makes it optional on insert. */
type Overrides = ColumnType<OverrideMap, OverrideMap | undefined, OverrideMap>;
/** jsonb object with DEFAULT '{}' (optional on insert). */
type JsonObject<T> = ColumnType<T, T | undefined, T>;

export interface OrganizationsTable {
  id: Generated<string>;
  parent_id: string | null;
  partner_id: string | null;
  org_type: 'alliance' | 'institution' | 'faculty' | 'department' | 'campus' | 'other';
  is_partner: Generated<boolean>;
  slug: string;
  name: Json<LocalizedLabel>;
  schac_home_organization: string | null;
  erasmus_code: string | null;
  pic: string | null;
  country_code: string | null;
  website_url: string | null;
  logo_url: string | null;
  contact_email: string | null;
  default_timezone: Generated<string>;
  ui_languages: Generated<string[]>;
  ext_id: string | null;
  keycloak_idp_alias: string | null;
  created_at: Timestamp;
  updated_at: Timestamp;
  deleted_at: Timestamp | null;
}

export interface DeliveryModesTable {
  code: string;
  label: Json<LocalizedLabel>;
  schema_org: 'Onsite' | 'Online' | 'Blended';
  sort_order: Generated<number>;
  active: Generated<boolean>;
}

export interface IscedBroadFieldsTable {
  code: string;
  label: Json<LocalizedLabel>;
}

export interface AcademicSessionsTable {
  id: Generated<string>;
  organization_id: string;
  ext_id: string;
  parent_id: string | null;
  session_type: string;
  name: Json<LocalizedLabel>;
  start_date: string;
  end_date: string;
  source_channel: SourceChannel;
  created_at: Timestamp;
  updated_at: Timestamp;
  deleted_at: Timestamp | null;
}

export interface CoursesTable {
  id: Generated<string>;
  organization_id: string;
  teaching_unit_id: string | null;
  ext_id: string;
  source_ref: string | null;
  source_channel: SourceChannel;
  status: Generated<LifecycleStatus>;
  kind: Generated<CourseKind>;
  ects: Numeric;
  /** Primary level, `levels[1]` (kept consistent by CanonicalWriter). */
  level: string | null;
  levels: Generated<string[]>;
  attributes: JsonObject<CourseAttributes>;
  eqf_level: number | null;
  teaching_hours: Numeric | null;
  info_url: string | null;
  contact_email: string | null;
  /** Migration 0007: teaching staff as published by the university (decision 21a). */
  instructors: Generated<string[]>;
  /**
   * Migration 0008 (decision 27): the course image. Written only by the media
   * module (form `…/image`, CSV `image_url` fetch); never by CanonicalWriter.
   */
  image_key: string | null;
  /** `{lang: text}`; DEFAULT '{}'. */
  image_alt: JsonObject<Record<string, string>>;
  image_decorative: Generated<boolean>;
  image_credit: string | null;
  image_width: number | null;
  image_height: number | null;
  image_source_url: string | null;
  image_updated_at: Timestamp | null;
  overrides: Overrides;
  content_hash: Buffer | null;
  absent_count: Generated<number>;
  last_seen_at: Timestamp | null;
  created_at: Timestamp;
  updated_at: Timestamp;
  deleted_at: Timestamp | null;
}

export interface CourseTextsTable {
  course_id: string;
  lang: string;
  title: string;
  abstract: string | null;
  description: string | null;
  learning_outcomes: string | null;
  prerequisites: string | null;
  assessment: string | null;
  /** Migration 0007: optional texts of the IT Handbook (decision 21b). */
  mode_of_repetition: string | null;
  methods: string | null;
  literature: string | null;
  privacy_notice: string | null;
  remarks: string | null;
  keywords: Generated<string[]>;
  is_machine_translated: Generated<boolean>;
  overrides: Overrides;
  updated_at: Timestamp;
  search_vector: ColumnType<string, never, never>;
}

export interface CourseIscedCodesTable {
  course_id: string;
  isced_code: string;
  broad_code: string;
  is_primary: Generated<boolean>;
}

export interface CourseOfferingsTable {
  id: Generated<string>;
  course_id: string;
  ext_offering_id: string;
  source_ref: string | null;
  source_channel: SourceChannel;
  status: Generated<LifecycleStatus>;
  academic_session_id: string | null;
  start_date: string;
  end_date: string;
  enrol_start_date: string | null;
  application_deadline: string | null;
  timezone: string;
  teaching_languages: string[];
  campus: string | null;
  max_students: number | null;
  alliance_seats: number | null;
  seats_available: number | null;
  seats_updated_at: Timestamp | null;
  application_url: string | null;
  /** `{lang: text}` (primary subtags). */
  application_instructions: JsonObject<Record<string, string>>;
  overrides: Overrides;
  content_hash: Buffer | null;
  absent_count: Generated<number>;
  last_seen_at: Timestamp | null;
  created_at: Timestamp;
  updated_at: Timestamp;
  deleted_at: Timestamp | null;
}

export interface AttributeDefinitionsTable {
  key: string;
  value_type: AttributeValueType;
  label: Json<LocalizedLabel>;
  description: Json<LocalizedLabel> | null;
  options: Json<AttributeOption[]> | null;
  filterable: Generated<boolean>;
  show_as_tag: Generated<boolean>;
  sort_order: Generated<number>;
  created_at: Timestamp;
  updated_at: Timestamp;
}

/** ADR-0019; written by `import-competence-framework` and the admin switches. */
export interface CompetenceFrameworksTable {
  key: string;
  version: string;
  title: Json<LocalizedLabel>;
  source_url: string;
  /** SPDX identifier or `LicenseRef-…`. */
  licence: string;
  attribution: Json<CompetenceAttribution>;
  /** ESCO: the collections and languages loaded (`import-esco`). */
  scope: Json<CompetenceFrameworkScope> | null;
  enabled: Generated<boolean>;
  filterable: Generated<boolean>;
  show_as_tag: Generated<boolean>;
  sort_order: Generated<number>;
  imported_at: Timestamp;
  last_import_report: Json<CompetenceImportReport> | null;
  created_at: Timestamp;
  updated_at: Timestamp;
}

export interface CompetenceTermsTable {
  id: Generated<string>;
  framework_key: string;
  code: string;
  uri: string | null;
  kind: CompetenceTermKind;
  assignable: boolean;
  label: Json<LocalizedLabel>;
  description: Json<LocalizedLabel> | null;
  /** Other names, `{lang: [text]}`; for the term search only. */
  alt_labels: Json<CompetenceAltLabels> | null;
  /** Generated: every name in every language, folded, one per line. */
  search_text: ColumnType<string, never, never>;
  status: Generated<CompetenceTermStatus>;
  since_version: string;
  obsolete_since_version: string | null;
  /** Codes of the same framework that take over from an obsolete term. */
  replaced_by: Generated<string[]>;
  sort_order: Generated<number>;
  /** Materialized by the importer from `competence_term_broader`. */
  ancestor_ids: Generated<string[]>;
  created_at: Timestamp;
  updated_at: Timestamp;
}

export interface CompetenceTermBroaderTable {
  term_id: string;
  broader_id: string;
}

export interface CourseCompetencesTable {
  course_id: string;
  term_id: string;
  origin: Generated<'manual'>;
  created_at: Timestamp;
  /** JWT `sub` or `system:<job>`. */
  created_by: string | null;
}

export interface CourseOfferingDeliveryModesTable {
  offering_id: string;
  mode_code: string;
}

export interface SyncRunsTable {
  id: Generated<string>;
  organization_id: string;
  channel: SourceChannel;
  trigger_kind: 'schedule' | 'manual' | 'upload' | 'form';
  triggered_by: string | null;
  schema_version: string;
  upload_object_key: string | null;
  status: Generated<SyncRunStatus>;
  is_complete: Generated<boolean>;
  started_at: Timestamp | null;
  finished_at: Timestamp | null;
  n_created: Generated<number>;
  n_updated: Generated<number>;
  n_unchanged: Generated<number>;
  n_rejected: Generated<number>;
  n_withdrawn: Generated<number>;
  error_summary: string | null;
  /** Original CSV file names (migration 0010); NULL for other runs. */
  files: ColumnType<SyncRunFiles | null, SyncRunFiles | null | undefined, SyncRunFiles | null>;
  created_at: Timestamp;
}

export interface SyncErrorsTable {
  id: Generated<string>;
  sync_run_id: string;
  severity: 'error' | 'warning';
  code: string;
  message: string;
  entity_type: string | null;
  ext_id: string | null;
  file: 'courses' | 'offerings' | null;
  row_number: number | null;
  column_name: string | null;
  json_pointer: string | null;
  created_at: Timestamp;
}

export interface SecretsTable {
  id: string;
  purpose: string;
  key_version: number;
  nonce: Buffer;
  /** AES-256-GCM ciphertext followed by the 16-byte authentication tag. */
  ciphertext: Buffer;
  created_at: Timestamp;
  updated_at: Timestamp;
}

export interface PartnerIntegrationsTable {
  id: Generated<string>;
  organization_id: string;
  authoritative_channel: Generated<SourceChannel>;
  access_mode: 'direct' | 'surfeduhub' | null;
  oeapi_version: Generated<'5' | '6'>;
  consumer_profile: Generated<string>;
  base_url: string | null;
  auth_scheme: Generated<'none' | 'basic' | 'bearer' | 'api_key_header'>;
  api_key_header_name: string | null;
  secret_ref: string | null;
  surfeduhub_endpoint_id: string | null;
  approved_host: string | null;
  approved_by: string | null;
  approved_at: Timestamp | null;
  schedule_cron: Generated<string>;
  schedule_timezone: Generated<string>;
  page_size: Generated<number>;
  max_requests_per_second: ColumnType<string, number | string | undefined, number | string>;
  withdraw_after_absences: Generated<number>;
  enabled: Generated<boolean>;
  created_at: Timestamp;
  updated_at: Timestamp;
}

export type HistoryEntityType = 'organization' | 'academic_session' | 'course' | 'course_offering';

export interface ExtMetadataHistoryTable {
  id: Generated<string>;
  received_at: Timestamp;
  sync_run_id: string;
  organization_id: string;
  entity_type: HistoryEntityType;
  entity_id: string | null;
  ext_id: string;
  channel: SourceChannel;
  schema_version: string;
  payload_sha256: Buffer;
  validation_result: 'accepted' | 'rejected';
  raw_payload: Json<unknown>;
}

export interface AdminInvitationsTable {
  id: Generated<string>;
  /** Stored lower-case; compared case-insensitively with the `email` claim. */
  email: string;
  role: AdminRole;
  organization_id: string;
  /** SHA-256 of the 256-bit token; the token itself is never stored. */
  token_sha256: Buffer;
  /** JWT `sub` of the inviting administrator, or `system:<job>`. */
  invited_by: string;
  expires_at: Timestamp;
  accepted_at: Timestamp | null;
  accepted_sub: string | null;
  revoked_at: Timestamp | null;
  /** Timestamp already makes the column optional on insert (DEFAULT now()). */
  created_at: Timestamp;
}

export interface AuditLogTable {
  /** bigint identity; pg returns int8 as string. */
  id: Generated<string>;
  occurred_at: Timestamp;
  /** JWT `sub` or `system:<job>`. */
  actor_sub: string;
  actor_org_id: string | null;
  action: string;
  entity_type: string;
  entity_id: string | null;
  changes: ColumnType<
    Record<string, unknown> | null,
    Record<string, unknown> | null | undefined,
    Record<string, unknown> | null
  >;
}

/** Migration 0006: one row per run of a worker maintenance job. */
export interface MaintenanceRunsTable {
  id: Generated<string>;
  job: string;
  trigger_kind: MaintenanceTrigger;
  triggered_by: string | null;
  status: Generated<MaintenanceRunStatus>;
  started_at: Timestamp;
  finished_at: Timestamp | null;
  counters: JsonObject<Record<string, number>>;
  details: ColumnType<
    Record<string, unknown> | null,
    Record<string, unknown> | null | undefined,
    Record<string, unknown> | null
  >;
  error: string | null;
}

/** Migration 0006: last use of the admin API per administrator (no IP, no user agent). */
export interface AdminActivityTable {
  sub: string;
  organization_id: string | null;
  last_seen_at: Timestamp;
  updated_at: Timestamp;
}

export interface Database {
  organizations: OrganizationsTable;
  delivery_modes: DeliveryModesTable;
  isced_broad_fields: IscedBroadFieldsTable;
  academic_sessions: AcademicSessionsTable;
  courses: CoursesTable;
  course_texts: CourseTextsTable;
  course_isced_codes: CourseIscedCodesTable;
  course_offerings: CourseOfferingsTable;
  course_offering_delivery_modes: CourseOfferingDeliveryModesTable;
  attribute_definitions: AttributeDefinitionsTable;
  competence_frameworks: CompetenceFrameworksTable;
  competence_terms: CompetenceTermsTable;
  competence_term_broader: CompetenceTermBroaderTable;
  course_competences: CourseCompetencesTable;
  secrets: SecretsTable;
  partner_integrations: PartnerIntegrationsTable;
  sync_runs: SyncRunsTable;
  sync_errors: SyncErrorsTable;
  ext_metadata_history: ExtMetadataHistoryTable;
  admin_invitations: AdminInvitationsTable;
  audit_log: AuditLogTable;
  maintenance_runs: MaintenanceRunsTable;
  admin_activity: AdminActivityTable;
}
