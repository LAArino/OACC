#!/usr/bin/env node
// SPDX-FileCopyrightText: 2026 Lluís Alfons Ariño
// SPDX-License-Identifier: EUPL-1.2
//
// Generates the DigComp framework file of OACC (ADR-0019) from the official
// JSON-LD of the DigComp 3.0 data collection of the JRC Data Catalogue: the
// competence areas and the competences, with their names and descriptions.
// Proficiency levels, competence statements, learning outcomes and the glossary
// are left out. User documentation: apps/api/db/frameworks/digcomp.md.
// No dependencies (Node 22).
//
//   node tools/frameworks/digcomp.mjs --in <downloaded .jsonld> \
//     --out apps/api/db/frameworks/digcomp.json
//
// The official file is not kept in the repository; the output records its name
// and SHA-256. A new edition is regenerated, never edited by hand: when the
// layout of the official file changes, this script fails rather than guess.

import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { basename, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

/** Header of the generated file; a new edition changes `version` and the texts. */
export const DIGCOMP_FRAMEWORK = {
  key: 'digcomp',
  version: '3.0',
  title: { en: 'DigComp 3.0: European Digital Competence Framework' },
  source_url: 'https://doi.org/10.2760/0001149',
  licence: 'CC-BY-4.0',
  attribution: {
    text: {
      en: 'Cosgrove, J. and Cachia, R., DigComp 3.0: European Digital Competence Framework – Fifth Edition, EUR 40491, Publications Office of the European Union, 2025, doi:10.2760/0001149, JRC144121. Names and descriptions from the DigComp 3.0 data collection of the JRC Data Catalogue. European Union, 2025.',
    },
    licence_url: 'https://creativecommons.org/licenses/by/4.0/',
    changes: {
      en: 'Only the competence areas and the competences are used, with their names and descriptions; proficiency levels, competence statements, learning outcomes and the glossary are left out.',
    },
  },
};

const AREA_ID = /^CompetenceArea\/([1-9][0-9]?)$/;
const COMPETENCE_ID = /^Competence\/([1-9][0-9]?\.[1-9][0-9]?)$/;

export class UsageError extends Error {}
export class LayoutError extends Error {}

function text(node, member) {
  const value = node[member];
  if (typeof value !== 'string' || value.trim() === '') {
    throw new LayoutError(`${node['@id']}: "${member}" is missing or empty`);
  }
  return value.replace(/\s+/g, ' ').trim();
}

/** Numeric order of dotted codes: 2.10 after 2.9. */
function byCode(a, b) {
  const pa = a.code.split('.').map(Number);
  const pb = b.code.split('.').map(Number);
  for (let i = 0; i < Math.max(pa.length, pb.length); i += 1) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d !== 0) return d;
  }
  return 0;
}

/**
 * The terms of the framework file from the parsed JSON-LD document: each area
 * followed by its competences, in numeric order of their codes.
 */
export function digcompTerms(document) {
  const graph = document?.['@graph'];
  if (!Array.isArray(graph)) throw new LayoutError('The document has no "@graph" array');
  const areas = [];
  const competences = [];
  const seen = new Set();
  for (const node of graph) {
    const type = node?.['@type'];
    if (type !== 'CompetenceArea' && type !== 'Competence') continue;
    const id = node['@id'];
    const match = (type === 'CompetenceArea' ? AREA_ID : COMPETENCE_ID).exec(String(id));
    if (!match) throw new LayoutError(`Unexpected "@id" of a ${type}: ${JSON.stringify(id)}`);
    if (seen.has(id)) throw new LayoutError(`Duplicate "@id": ${id}`);
    seen.add(id);
    const term = {
      code: match[1],
      label: text(node, 'name'),
      description: text(node, 'description'),
    };
    if (type === 'CompetenceArea') {
      areas.push(term);
    } else {
      const area = AREA_ID.exec(String(node['competence_area_id']));
      if (!area) {
        throw new LayoutError(
          `${id}: unexpected "competence_area_id" ${node['competence_area_id']}`,
        );
      }
      if (area[1] !== term.code.split('.')[0]) {
        throw new LayoutError(`${id}: belongs to area ${area[1]}, not to the area of its code`);
      }
      competences.push({ ...term, parent: area[1] });
    }
  }
  if (areas.length === 0 || competences.length === 0) {
    throw new LayoutError('The document has no CompetenceArea or no Competence nodes');
  }
  const areaCodes = new Set(areas.map((a) => a.code));
  for (const c of competences) {
    if (!areaCodes.has(c.parent))
      throw new LayoutError(`Competence ${c.code}: unknown area ${c.parent}`);
  }
  for (const a of areas) {
    if (!competences.some((c) => c.parent === a.code)) {
      throw new LayoutError(`Area ${a.code} has no competences`);
    }
  }
  const terms = [];
  for (const a of areas.sort(byCode)) {
    terms.push({
      code: a.code,
      kind: 'area',
      label: { en: a.label },
      description: { en: a.description },
    });
    for (const c of competences.filter((x) => x.parent === a.code).sort(byCode)) {
      terms.push({
        code: c.code,
        parent: c.parent,
        kind: 'competence',
        label: { en: c.label },
        description: { en: c.description },
      });
    }
  }
  return terms;
}

/** The framework file for the official JSON-LD `bytes` (a Buffer) named `name`. */
export function digcompFrameworkFile(bytes, name) {
  let document;
  try {
    document = JSON.parse(bytes.toString('utf8'));
  } catch (error) {
    throw new LayoutError(`Not a JSON document: ${error.message}`);
  }
  const terms = digcompTerms(document);
  const sha256 = createHash('sha256').update(bytes).digest('hex');
  return {
    $comment: [
      `${DIGCOMP_FRAMEWORK.title.en}. European Union, 2025; CC BY 4.0 (see REUSE.toml).`,
      'Generated by tools/frameworks/digcomp.mjs from the official JSON-LD of the DigComp 3.0 data collection; do not edit by hand. See digcomp.md.',
      `Source file: ${name} (SHA-256 ${sha256}).`,
      'Load with: oecp import-competence-framework --file db/frameworks/digcomp.json',
    ],
    framework: DIGCOMP_FRAMEWORK,
    terms,
  };
}

function parseArgs(argv) {
  const opts = {};
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--in' || arg === '--out') {
      const value = argv[i + 1];
      if (value === undefined) throw new UsageError(`${arg} needs a value`);
      opts[arg.slice(2)] = value;
      i += 1;
    } else if (arg === '--help' || arg === '-h') {
      opts.help = true;
    } else {
      throw new UsageError(`Unknown argument ${arg}`);
    }
  }
  return opts;
}

const USAGE =
  'Usage: node tools/frameworks/digcomp.mjs --in <DigComp .jsonld> [--out <framework .json>]';

export function run(argv, stdout = process.stdout) {
  const opts = parseArgs(argv);
  if (opts.help) {
    stdout.write(`${USAGE}\n`);
    return;
  }
  if (!opts.in) throw new UsageError('--in is required');
  const input = resolve(opts.in);
  const file = digcompFrameworkFile(readFileSync(input), basename(input));
  const json = `${JSON.stringify(file, null, 2)}\n`;
  if (opts.out) {
    writeFileSync(resolve(opts.out), json);
    const areas = file.terms.filter((t) => t.kind === 'area').length;
    stdout.write(`wrote ${opts.out}: ${areas} areas, ${file.terms.length - areas} competences\n`);
  } else {
    stdout.write(json);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    run(process.argv.slice(2));
  } catch (error) {
    if (error instanceof UsageError) {
      process.stderr.write(`${error.message}\n${USAGE}\n`);
      process.exit(64);
    }
    if (error instanceof LayoutError) {
      process.stderr.write(`digcomp: ${error.message}\n`);
      process.exit(1);
    }
    throw error;
  }
}
