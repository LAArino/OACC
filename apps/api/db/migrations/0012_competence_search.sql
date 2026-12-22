-- SPDX-License-Identifier: EUPL-1.2
-- 0012_competence_search: searching the terms of a competence framework
-- (ADR-0019 phase 2, decision 32; spec §5.1 and §7.1). Additive: two columns and
-- an index on competence_terms, nothing changes in the existing ones.
--
--   * alt_labels: other names of a term, {lang: [text, …]}. ESCO publishes several
--     per concept; they are matched by the term search and never shown.
--   * search_text: every name of the term in every loaded language, one per line,
--     folded as oecp_search_fold does (lower case, no accents), generated from
--     label and alt_labels so that no writer can forget it. Its trigram index
--     serves the substring search of `GET /api/public/v1/competences`.
--
-- Down drops both columns: the alternative names are lost until the next import.

-- Up Migration
ALTER TABLE competence_terms
  ADD COLUMN alt_labels jsonb CHECK (jsonb_typeof(alt_labels) = 'object');

-- Schema-qualified: a generated column is computed during pg_restore, whose
-- search_path is empty.
CREATE FUNCTION oecp_competence_search_text(label jsonb, alt_labels jsonb) RETURNS text
LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$
  SELECT public.oecp_search_fold(concat_ws(E'\n',
    (SELECT string_agg(l.value, E'\n' ORDER BY l.key) FROM jsonb_each_text(label) AS l),
    (SELECT string_agg(a.name, E'\n' ORDER BY g.key, a.pos)
       FROM jsonb_each(coalesce(alt_labels, '{}'::jsonb)) AS g,
            jsonb_array_elements_text(g.value) WITH ORDINALITY AS a(name, pos))))
$$;

ALTER TABLE competence_terms
  ADD COLUMN search_text text NOT NULL
    GENERATED ALWAYS AS (oecp_competence_search_text(label, alt_labels)) STORED;
CREATE INDEX competence_terms_search ON competence_terms USING gin (search_text gin_trgm_ops);

-- Down Migration
DROP INDEX IF EXISTS competence_terms_search;
ALTER TABLE competence_terms DROP COLUMN IF EXISTS search_text;
DROP FUNCTION IF EXISTS oecp_competence_search_text(jsonb, jsonb);
ALTER TABLE competence_terms DROP COLUMN IF EXISTS alt_labels;
