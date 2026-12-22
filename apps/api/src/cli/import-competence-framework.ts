// SPDX-License-Identifier: EUPL-1.2
import { readFile } from 'node:fs/promises';
import { Inject, Injectable } from '@nestjs/common';
import { competenceFrameworkFile, issuesToProblemErrors } from '@oecp/schemas';
import { type Db, KYSELY } from '../db/db.module.js';
import { FrameworkImporter } from './framework-importer.js';
import {
  type CliOutput,
  EXIT,
  type ExitCode,
  type ImportCompetenceFrameworkOptions,
} from './program.js';

/**
 * `oecp import-competence-framework` (ADR-0019): loads a framework file or a new
 * version of it. Reads and validates the file; {@link FrameworkImporter} does the rest.
 */
@Injectable()
export class ImportCompetenceFrameworkCommand {
  constructor(@Inject(KYSELY) private readonly db: Db) {}

  async run(options: ImportCompetenceFrameworkOptions, output: CliOutput): Promise<ExitCode> {
    let raw: unknown;
    try {
      raw = JSON.parse(await readFile(options.file, 'utf8'));
    } catch (error) {
      output.writeErr(`Cannot read framework file ${options.file}: ${(error as Error).message}\n`);
      return EXIT.FAILURE;
    }
    const parsed = competenceFrameworkFile.safeParse(raw);
    if (!parsed.success) {
      output.writeErr(`Invalid framework file ${options.file}:\n`);
      for (const e of issuesToProblemErrors(parsed.error.issues)) {
        output.writeErr(`  ${e.pointer ?? '/'}: ${e.message}\n`);
      }
      return EXIT.FAILURE;
    }
    return new FrameworkImporter(this.db).run(parsed.data, options, output);
  }
}
