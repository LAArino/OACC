-- SPDX-License-Identifier: EUPL-1.2
-- 0011_competence_frameworks: competence frameworks as versioned vocabularies
-- (ADR-0019, decision 32; spec §5.1). Additive: four new tables, nothing changes
-- in the existing ones.
--
--   * competence_frameworks: one row per loaded framework (GreenComp, DigComp, an
--     alliance's own…), one live version each. Written by the operator's
--     `import-competence-framework`; the alliance administrator sets enabled,
--     filterable, show_as_tag and sort_order in the admin panel. All three
--     switches are false after the first import. A framework that is not
--     enabled is neither filterable nor shown as tag.
--   * competence_terms: the terms of a framework, with a code that is stable
--     within it. A term the current version no longer has stays as `obsolete`
--     (never deleted: courses may still be tagged with it). `replaced_by` holds
--     the codes the framework file names as taking over. `ancestor_ids` is
--     materialized by the importer from competence_term_broader, so that a
--     filter by an area finds the courses tagged with its competences.
--   * competence_term_broader: (term, broader term). An edge table because an
--     ESCO concept may have more than one broader concept.
--   * course_competences: the tags of a course. Tags belong to the course and
--     every offering inherits them. A term in use cannot be deleted (RESTRICT);
--     a course removed from the database takes its tags with it (CASCADE).
--     `origin` is `manual` only, for now.
--
-- Down drops the four tables: the loaded frameworks and every course tag are
-- lost, and `competences` overrides are removed from courses.

-- Up Migration
CREATE TABLE competence_frameworks (
  key                 text PRIMARY KEY CHECK (key ~ '^[a-z][a-z0-9_]{1,39}$'),
  version             text NOT NULL CHECK (length(version) BETWEEN 1 AND 40),
  title               jsonb NOT NULL CHECK (jsonb_typeof(title) = 'object' AND title ? 'en'),
  source_url          text NOT NULL CHECK (source_url ~ '^https://'),
  -- SPDX identifier or LicenseRef-…
  licence             text NOT NULL CHECK (licence ~ '^[A-Za-z0-9][A-Za-z0-9.+-]{0,79}$'),
  -- {"text": {lang: text}, "licence_url": url|null, "changes": {lang: text}|null}
  attribution         jsonb NOT NULL
                        CHECK (jsonb_typeof(attribution) = 'object'
                               AND attribution ? 'text'
                               AND jsonb_typeof(attribution -> 'text') = 'object'
                               AND attribution -> 'text' ? 'en'),
  -- What was loaded when the source is larger than the framework (ESCO: collections, languages).
  scope               jsonb CHECK (jsonb_typeof(scope) = 'object'),
  enabled             boolean NOT NULL DEFAULT false,
  filterable          boolean NOT NULL DEFAULT false,
  show_as_tag         boolean NOT NULL DEFAULT false,
  sort_order          smallint NOT NULL DEFAULT 0,
  imported_at         timestamptz NOT NULL DEFAULT now(),
  last_import_report  jsonb CHECK (jsonb_typeof(last_import_report) = 'object'),
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT competence_frameworks_switches_check
    CHECK (enabled OR NOT (filterable OR show_as_tag))
);
CREATE TRIGGER competence_frameworks_set_updated_at BEFORE UPDATE ON competence_frameworks
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE competence_terms (
  id                      uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  framework_key           text NOT NULL REFERENCES competence_frameworks(key) ON DELETE RESTRICT,
  code                    text NOT NULL CHECK (code ~ '^[A-Za-z0-9][A-Za-z0-9._-]{0,99}$'),
  uri                     text CHECK (uri ~ '^https?://' AND length(uri) <= 500),
  kind                    text NOT NULL
                            CHECK (kind IN ('area', 'competence', 'skill', 'knowledge', 'group')),
  -- Whether a course may be tagged with it (areas and groups are not).
  assignable              boolean NOT NULL,
  label                   jsonb NOT NULL CHECK (jsonb_typeof(label) = 'object' AND label ? 'en'),
  description             jsonb
                            CHECK (jsonb_typeof(description) = 'object' AND description ? 'en'),
  status                  text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'obsolete')),
  since_version           text NOT NULL,
  obsolete_since_version  text,
  replaced_by             text[] NOT NULL DEFAULT '{}',
  sort_order              integer NOT NULL DEFAULT 0,
  ancestor_ids            uuid[] NOT NULL DEFAULT '{}',
  created_at              timestamptz NOT NULL DEFAULT now(),
  updated_at              timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT competence_terms_framework_code UNIQUE (framework_key, code),
  CONSTRAINT competence_terms_obsolete_check
    CHECK ((status = 'obsolete') = (obsolete_since_version IS NOT NULL))
);
CREATE UNIQUE INDEX competence_terms_uri ON competence_terms (uri) WHERE uri IS NOT NULL;
CREATE INDEX competence_terms_ancestors ON competence_terms USING gin (ancestor_ids);
CREATE TRIGGER competence_terms_set_updated_at BEFORE UPDATE ON competence_terms
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE competence_term_broader (
  term_id     uuid NOT NULL REFERENCES competence_terms(id) ON DELETE CASCADE,
  broader_id  uuid NOT NULL REFERENCES competence_terms(id) ON DELETE CASCADE,
  PRIMARY KEY (term_id, broader_id),
  CONSTRAINT competence_term_broader_check CHECK (term_id <> broader_id)
);
CREATE INDEX competence_term_broader_broader ON competence_term_broader (broader_id);

CREATE TABLE course_competences (
  course_id   uuid NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  term_id     uuid NOT NULL REFERENCES competence_terms(id) ON DELETE RESTRICT,
  origin      text NOT NULL DEFAULT 'manual' CHECK (origin IN ('manual')),
  created_at  timestamptz NOT NULL DEFAULT now(),
  -- JWT sub of the administrator, or 'system:<job>'; NULL when unknown.
  created_by  text,
  PRIMARY KEY (course_id, term_id)
);
CREATE INDEX course_competences_term ON course_competences (term_id);

-- Down Migration
DROP TABLE IF EXISTS course_competences;
DROP TABLE IF EXISTS competence_term_broader;
DROP TABLE IF EXISTS competence_terms;
DROP TABLE IF EXISTS competence_frameworks;

-- Overrides of the tags go with them.
SET CONSTRAINTS courses_publishable IMMEDIATE;
ALTER TABLE courses DISABLE TRIGGER courses_set_updated_at;
UPDATE courses SET overrides = overrides - 'competences' WHERE overrides ? 'competences';
ALTER TABLE courses ENABLE TRIGGER courses_set_updated_at;
SET CONSTRAINTS courses_publishable DEFERRED;
