// SPDX-License-Identifier: EUPL-1.2
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { Inject, Injectable } from '@nestjs/common';
import { type CompetenceFrameworkFile, decodeCsvBytes } from '@oecp/schemas';
import {
  ESCO_FILES,
  type EscoCounts,
  EscoFrameworkBuilder,
  EscoPackageError,
} from '../competences/esco-package.js';
import { type Db, KYSELY } from '../db/db.module.js';
import { FrameworkImporter } from './framework-importer.js';
import { type CliOutput, EXIT, type ExitCode, type ImportEscoOptions } from './program.js';

/**
 * `oecp import-esco` (ADR-0019 phase 2): loads the chosen collections and languages
 * of the official ESCO CSV package, which the operator downloads, as the framework
 * `esco`. Same transaction, safeguards and report as `import-competence-framework`;
 * with the same ESCO version, loading other collections is allowed.
 */
@Injectable()
export class ImportEscoCommand {
  constructor(@Inject(KYSELY) private readonly db: Db) {}

  async run(options: ImportEscoOptions, output: CliOutput): Promise<ExitCode> {
    let loaded: { file: CompetenceFrameworkFile; counts: EscoCounts };
    try {
      loaded = await readEscoPackage(options);
    } catch (error) {
      if (!(error instanceof EscoPackageError)) throw error;
      output.writeErr(`Cannot load ESCO from ${options.dir}: ${error.message}\n`);
      return EXIT.FAILURE;
    }
    const { file, counts } = loaded;
    output.writeOut(
      `ESCO ${options.escoVersion}: ${counts.concepts} concepts and ${counts.groups} groups in ` +
        `${file.scope!.languages.join(', ')} (${Object.entries(counts.collections)
          .map(([name, n]) => `${name} ${n}`)
          .join(
            ', ',
          )}); ${counts.droppedBroader} links to concepts outside the collections left out\n`,
    );
    return new FrameworkImporter(this.db).run(file, options, output);
  }
}

/** Paths of the package files by name: in `dir` itself or in a folder directly under it. */
async function packageFiles(dir: string): Promise<Map<string, string[]>> {
  const found = new Map<string, string[]>();
  const add = (name: string, path: string) => found.set(name, [...(found.get(name) ?? []), path]);
  try {
    for (const entry of await readdir(dir, { withFileTypes: true })) {
      if (entry.isDirectory()) {
        for (const name of await readdir(join(dir, entry.name))) {
          add(name, join(dir, entry.name, name));
        }
      } else {
        add(entry.name, join(dir, entry.name));
      }
    }
  } catch (error) {
    throw new EscoPackageError((error as Error).message);
  }
  return found;
}

export async function readEscoPackage(
  options: Pick<ImportEscoOptions, 'dir' | 'escoVersion' | 'collections' | 'languages'>,
): Promise<{ file: CompetenceFrameworkFile; counts: EscoCounts }> {
  const paths = await packageFiles(options.dir);
  const read = async (name: string): Promise<string> => {
    const [path, second] = paths.get(name) ?? [];
    if (path === undefined) {
      throw new EscoPackageError(
        `${name} is not there. Download the package "Classification", file type csv, of each ` +
          'language from https://esco.ec.europa.eu/en/use-esco/download and unzip it.',
      );
    }
    if (second !== undefined) {
      throw new EscoPackageError(`${name} is there twice (${path} and ${second}); keep one.`);
    }
    let bytes: Buffer;
    try {
      bytes = await readFile(path);
    } catch (error) {
      throw new EscoPackageError((error as Error).message);
    }
    const decoded = decodeCsvBytes(bytes);
    if (decoded.errors.length > 0) throw new EscoPackageError(`${name} is not UTF-8.`);
    return decoded.text;
  };
  const builder = new EscoFrameworkBuilder(
    { version: options.escoVersion, collections: options.collections },
    {
      skills: await read(ESCO_FILES.skills('en')),
      groups: await read(ESCO_FILES.groups('en')),
      broader: await read(ESCO_FILES.broader('en')),
    },
  );
  for (const lang of options.languages) {
    if (lang === 'en') continue;
    builder.addLanguage(lang, {
      skills: await read(ESCO_FILES.skills(lang)),
      groups: await read(ESCO_FILES.groups(lang)),
    });
  }
  return { file: builder.build(), counts: builder.counts };
}
