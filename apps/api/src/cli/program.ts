// SPDX-License-Identifier: EUPL-1.2
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  email as emailSchema,
  ESCO_COLLECTIONS,
  ESCO_LANGUAGES,
  type EscoCollection,
  INVITATION_MAX_TTL_HOURS,
  isIdpAlias,
  slug as slugSchema,
} from '@oecp/schemas';
import { Command, CommanderError, InvalidArgumentError } from 'commander';

/** Process exit codes of `oecp` commands. */
export const EXIT = {
  OK: 0,
  /** Runtime error (database, Keycloak, invalid seed file...). */
  FAILURE: 1,
  /** A precondition refused the operation (e.g. an alliance_admin already exists). */
  REFUSED: 2,
  /** Invalid command line (sysexits EX_USAGE). */
  USAGE: 64,
} as const;
export type ExitCode = (typeof EXIT)[keyof typeof EXIT];

/** `apps/api/db/seed/organizations.json`, from both `src/cli` and `dist/cli`. */
export const DEFAULT_SEED_FILE = fileURLToPath(
  new URL('../../db/seed/organizations.json', import.meta.url),
);
/** `apps/api/db/seed/attribute-definitions.json`, from both `src/cli` and `dist/cli`. */
export const DEFAULT_ATTRIBUTE_SEED_FILE = fileURLToPath(
  new URL('../../db/seed/attribute-definitions.json', import.meta.url),
);
export const BOOTSTRAP_TTL_HOURS = 24;

export interface SeedOrganizationsOptions {
  /** Absolute path. */
  file: string;
  dryRun: boolean;
}

export interface SeedAttributeDefinitionsOptions {
  /** Absolute path. */
  file: string;
  dryRun: boolean;
}

export interface ImportCompetenceFrameworkOptions {
  /** Absolute path of a framework file. */
  file: string;
  dryRun: boolean;
  /** Allow terms that courses are tagged with to become obsolete. */
  confirmObsolete: boolean;
}

export interface ImportEscoOptions {
  /** Absolute path of the folder with the unzipped CSV packages. */
  dir: string;
  /** `1.2.1`, without the `v`: the files do not say it. */
  escoVersion: string;
  collections: EscoCollection[];
  /** English always included. */
  languages: string[];
  dryRun: boolean;
  /** Allow terms that courses are tagged with to become obsolete. */
  confirmObsolete: boolean;
}

export interface ImportCourseImagesOptions {
  /** Slug of the organization whose courses get the images. */
  org: string;
  /** Absolute path of the folder with `images.csv` and the image files. */
  dir: string;
  dryRun: boolean;
}

export interface BootstrapAllianceAdminOptions {
  email: string;
  org: string;
  ttlHours: number;
}

export interface StoreSecretOptions {
  /** Free label stored with the ciphertext, e.g. `surfeduhub`. */
  purpose: string;
}

export interface IdpMetadataRefreshCliOptions {
  dryRun: boolean;
  alias?: string;
  /** Absolute path of a local aggregate, instead of OECP_IDP_METADATA_URL. */
  file?: string;
  /** False only with `file` (`--no-verify`, unsigned development metadata). */
  verify: boolean;
}

export interface CliHandlers {
  seedOrganizations(options: SeedOrganizationsOptions): Promise<ExitCode>;
  seedAttributeDefinitions(options: SeedAttributeDefinitionsOptions): Promise<ExitCode>;
  importCompetenceFramework(options: ImportCompetenceFrameworkOptions): Promise<ExitCode>;
  importEsco(options: ImportEscoOptions): Promise<ExitCode>;
  importCourseImages(options: ImportCourseImagesOptions): Promise<ExitCode>;
  bootstrapAllianceAdmin(options: BootstrapAllianceAdminOptions): Promise<ExitCode>;
  storeSecret(options: StoreSecretOptions): Promise<ExitCode>;
  idpMetadataRefresh(options: IdpMetadataRefreshCliOptions): Promise<ExitCode>;
}

export interface CliOutput {
  writeOut(text: string): void;
  writeErr(text: string): void;
}

function parseEmail(value: string): string {
  const result = emailSchema.safeParse(value.trim());
  if (!result.success) throw new InvalidArgumentError('Not a valid e-mail address.');
  return result.data.toLowerCase();
}

function parseSlug(value: string): string {
  if (!slugSchema.safeParse(value).success) {
    throw new InvalidArgumentError('Expected an organization slug ([a-z0-9-]{2,40}).');
  }
  return value;
}

function parsePurpose(value: string): string {
  if (!/^[a-z0-9][a-z0-9:._-]{0,99}$/.test(value)) {
    throw new InvalidArgumentError(
      'Expected a purpose label ([a-z0-9:._-], up to 100 characters).',
    );
  }
  return value;
}

function parseIdpAlias(value: string): string {
  if (!isIdpAlias(value)) throw new InvalidArgumentError('Expected a Keycloak IdP alias.');
  return value;
}

function parseEscoVersion(value: string): string {
  const match = /^v?(\d+\.\d+\.\d+)$/.exec(value.trim());
  if (!match) throw new InvalidArgumentError('Expected an ESCO version such as 1.2.1.');
  return match[1] as string;
}

function parseNames(value: string, allowed: readonly string[], what: string): string[] {
  const names = [...new Set(value.split(',').map((v) => v.trim().toLowerCase()))].filter(Boolean);
  const unknown = names.filter((n) => !allowed.includes(n));
  if (names.length === 0 || unknown.length > 0) {
    throw new InvalidArgumentError(
      `Expected ${what} separated by commas, of: ${allowed.join(', ')}.`,
    );
  }
  return names;
}

function parseEscoCollections(value: string): EscoCollection[] {
  const names = parseNames(value, ESCO_COLLECTIONS, 'collections') as EscoCollection[];
  // `all` holds every other collection.
  return names.includes('all') ? ['all'] : names;
}

function parseEscoLanguages(value: string): string[] {
  return [...new Set(['en', ...parseNames(value, ESCO_LANGUAGES, 'languages')])];
}

function parseTtlHours(value: string): number {
  const hours = Number(value);
  if (!/^\d+$/.test(value) || hours < 1 || hours > INVITATION_MAX_TTL_HOURS) {
    throw new InvalidArgumentError(`Expected an integer from 1 to ${INVITATION_MAX_TTL_HOURS}.`);
  }
  return hours;
}

/**
 * Command-line grammar of `oecp` (spec §2.1 bootstrap). Handlers do the work, so
 * parsing can be tested without a database or Keycloak.
 */
export function buildProgram(
  handlers: CliHandlers,
  output: CliOutput,
  onResult: (code: ExitCode) => void,
): Command {
  const program = new Command('oecp')
    .description('Open Alliance Course Catalogue operations (run inside the api container)')
    .exitOverride()
    .configureOutput({ writeOut: output.writeOut, writeErr: output.writeErr })
    .showHelpAfterError()
    .allowExcessArguments(false);

  program
    .command('seed-organizations')
    .description('Insert or update organizations from a JSON seed file, matched by slug')
    .option('--file <path>', 'seed file', DEFAULT_SEED_FILE)
    .option('--dry-run', 'validate the file and report the changes without writing', false)
    .action(async (opts: { file: string; dryRun: boolean }) => {
      onResult(await handlers.seedOrganizations({ file: resolve(opts.file), dryRun: opts.dryRun }));
    });

  program
    .command('seed-attribute-definitions')
    .description(
      "Insert or update the alliance's course attribute definitions from a JSON seed file, " +
        'matched by key (definitions missing from the file are kept)',
    )
    .option('--file <path>', 'seed file', DEFAULT_ATTRIBUTE_SEED_FILE)
    .option('--dry-run', 'validate the file and report the changes without writing', false)
    .action(async (opts: { file: string; dryRun: boolean }) => {
      onResult(
        await handlers.seedAttributeDefinitions({ file: resolve(opts.file), dryRun: opts.dryRun }),
      );
    });

  program
    .command('import-competence-framework')
    .description(
      'Load a competence framework (or a new version of one) from a JSON file in one ' +
        'transaction: new terms are created, terms the file no longer has become obsolete ' +
        '(never deleted); a real import is refused when a term courses are tagged with would ' +
        'become obsolete, unless --confirm-obsolete is given (read the --dry-run report first)',
    )
    .requiredOption('--file <path>', 'framework file, e.g. db/frameworks/greencomp.json')
    .option(
      '--dry-run',
      'validate the file and print the full report without writing; terms in use that would ' +
        'become obsolete are reported, not refused',
      false,
    )
    .option(
      '--confirm-obsolete',
      'accept that terms courses are tagged with become obsolete (run with --dry-run first to ' +
        'see which terms and courses)',
      false,
    )
    .action(async (opts: { file: string; dryRun: boolean; confirmObsolete: boolean }) => {
      onResult(
        await handlers.importCompetenceFramework({
          file: resolve(opts.file),
          dryRun: opts.dryRun,
          confirmObsolete: opts.confirmObsolete,
        }),
      );
    });

  program
    .command('import-esco')
    .description(
      'Load the skills of ESCO, by collections and languages, from the official CSV package ' +
        '(download it from https://esco.ec.europa.eu/en/use-esco/download and unzip it) as the ' +
        'competence framework "esco"; same rules and report as import-competence-framework, and ' +
        'with the same version other collections may be loaded',
    )
    .requiredOption(
      '--dir <path>',
      'folder with the unzipped package, or with one folder per language',
    )
    .requiredOption(
      '--esco-version <version>',
      'version of the package, e.g. 1.2.1 (its files do not say it)',
      parseEscoVersion,
    )
    .requiredOption(
      '--collections <list>',
      `collections to load, separated by commas: ${ESCO_COLLECTIONS.join(', ')}`,
      parseEscoCollections,
    )
    .option(
      '--languages <list>',
      'languages to load, separated by commas; English is always included',
      parseEscoLanguages,
      ['en'],
    )
    .option('--dry-run', 'read the package and print the full report without writing', false)
    .option(
      '--confirm-obsolete',
      'accept that terms courses are tagged with become obsolete (run with --dry-run first to ' +
        'see which terms and courses)',
      false,
    )
    .action(async (opts: ImportEscoOptions) => {
      onResult(await handlers.importEsco({ ...opts, dir: resolve(opts.dir) }));
    });

  program
    .command('import-course-images')
    .description(
      'Set course images from a local folder: images.csv (course_code,file,alt_en,decorative,credit) ' +
        'plus the image files, through the same pipeline as the web form; idempotent; ' +
        'exit 1 if any line failed',
    )
    .requiredOption(
      '--org <slug>',
      'slug of the organization whose courses get the images',
      parseSlug,
    )
    .requiredOption('--dir <path>', 'folder with images.csv and the image files')
    .option('--dry-run', 'validate everything and report the changes without writing', false)
    .action(async (opts: { org: string; dir: string; dryRun: boolean }) => {
      onResult(
        await handlers.importCourseImages({
          org: opts.org,
          dir: resolve(opts.dir),
          dryRun: opts.dryRun,
        }),
      );
    });

  program
    .command('bootstrap-alliance-admin')
    .description(
      'Invite the first alliance_admin and print the invitation link; ' +
        'refused once any alliance_admin or pending alliance_admin invitation exists',
    )
    .requiredOption('--email <email>', 'e-mail address of the invitee', parseEmail)
    .requiredOption('--org <slug>', 'slug of the alliance organization', parseSlug)
    .option(
      '--ttl-hours <hours>',
      'validity of the invitation link in hours',
      parseTtlHours,
      BOOTSTRAP_TTL_HOURS,
    )
    .action(async (opts: BootstrapAllianceAdminOptions) => {
      onResult(await handlers.bootstrapAllianceAdmin(opts));
    });

  program
    .command('store-secret')
    .description(
      'Encrypt a secret read from stdin into the secrets table and print its db:<uuid> ' +
        'reference (e.g. for SURFEDUHUB_SECRET_REF; Basic credentials as username:password)',
    )
    .requiredOption('--purpose <label>', 'label stored with the secret', parsePurpose)
    .action(async (opts: StoreSecretOptions) => {
      onResult(await handlers.storeSecret(opts));
    });

  program
    .command('idp-metadata-refresh')
    .description(
      'Refresh the partner SAML IdPs in Keycloak (signing certificates, SSO/SLO endpoints) ' +
        'from the verified federation aggregate (OECP_IDP_METADATA_URL) or a local file; ' +
        'exit 1 if any IdP failed',
    )
    .option('--dry-run', 'report the changes without writing to Keycloak', false)
    .option('--alias <alias>', 'refresh only this IdP alias', parseIdpAlias)
    .option('--file <path>', 'local aggregate or EntityDescriptor instead of the URL')
    .option(
      '--no-verify',
      'with --file only: skip the signature check (unsigned development metadata)',
    )
    .action(
      async (
        opts: { dryRun: boolean; alias?: string; file?: string; verify: boolean },
        command: Command,
      ) => {
        if (!opts.verify && !opts.file) {
          command.error('error: --no-verify is only allowed with --file', { exitCode: EXIT.USAGE });
        }
        onResult(
          await handlers.idpMetadataRefresh({
            dryRun: opts.dryRun,
            verify: opts.verify,
            ...(opts.alias ? { alias: opts.alias } : {}),
            ...(opts.file ? { file: resolve(opts.file) } : {}),
          }),
        );
      },
    );

  return program;
}

/** Parses `argv` (without node and script) and runs the selected command. */
export async function runProgram(
  argv: readonly string[],
  handlers: CliHandlers,
  output: CliOutput,
): Promise<ExitCode> {
  let code: ExitCode = EXIT.OK;
  const program = buildProgram(handlers, output, (result) => (code = result));
  try {
    if (argv.length === 0) {
      program.outputHelp({ error: true });
      return EXIT.USAGE;
    }
    await program.parseAsync([...argv], { from: 'user' });
    return code;
  } catch (error) {
    if (error instanceof CommanderError) {
      return error.exitCode === 0 ? EXIT.OK : EXIT.USAGE;
    }
    throw error;
  }
}
