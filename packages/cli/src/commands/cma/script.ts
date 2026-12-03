import { readFileSync } from 'node:fs';
import { dirname, relative, resolve } from 'node:path';
import { CmaClientCommand, oclif } from '@datocms/cli-utils';
import { require as tsxRequire } from 'tsx/cjs/api';
import {
  DEFAULT_ALLOWED_PACKAGES,
  type ScriptFormat,
  validateScriptStructure,
} from '../../utils/script-workspace/validation';
import { ScriptWorkspace } from '../../utils/script-workspace/workspace';

type ParsedFlags = {
  environment?: string;
  file?: string;
  timeout?: number;
  'rebuild-workspace': boolean;
  'skip-validation': boolean;
};

export default class Command extends CmaClientCommand {
  static description =
    'Run a one-off TypeScript script against the Content Management API.\n' +
    '\n' +
    'Two modes of invocation, different ergonomics:\n' +
    '\n' +
    '  File-mode  — Pass a .ts file path. The script must export a default\n' +
    '               async function `(client: Client) => Promise<void>`.\n' +
    '               It is loaded from its original location (via tsx), which\n' +
    "               means imports resolve against your project's node_modules\n" +
    '               and your editor LSP gives you full type feedback. No\n' +
    '               typecheck is performed before execution — same behavior as\n' +
    '               `migrations:run`. Use it for scripts that are long enough\n' +
    '               that a shell heredoc becomes awkward, use local helper\n' +
    '               modules, or need to be rerunnable by filename.\n' +
    '\n' +
    '  Stdin-mode — Pipe plain top-level-await code via stdin. `client` (a\n' +
    '               pre-authenticated CMA client) and, on-demand, `Schema`\n' +
    '               (project-specific ItemTypeDefinition types) are available\n' +
    '               as ambient globals. `export default` is not supported here.\n' +
    '               Ideal for throwaway one-liners and pipes.\n' +
    '\n' +
    'These are *both* for one-off, throwaway work. If you need to commit and\n' +
    'replay a script across environments, use `migrations:new` /\n' +
    '`migrations:run` instead.\n' +
    '\n' +
    'Source validation (both modes):\n' +
    '  - Explicit `any` / `unknown` types are rejected. Use specific types.\n' +
    '  - Casts to `never` (e.g. `x as never`, `<never>x`) are rejected.\n' +
    '  - `@ts-ignore`, `@ts-expect-error`, and `@ts-nocheck` directives are\n' +
    '    rejected — fix the underlying type error instead.\n' +
    '  - File-mode: script must have a default export; top-level is rejected.\n' +
    '  - Stdin-mode: script must be top-level; default export is rejected.\n' +
    '\n' +
    'Stdin-mode — pre-installed packages (importable only here):\n' +
    '  - @datocms/cma-client-node\n' +
    '  - datocms-structured-text-utils\n' +
    '  - datocms-structured-text-dastdown\n' +
    'In file-mode you have your own `node_modules` — install whatever you\n' +
    'need there.\n' +
    '\n' +
    'Stdin-mode — ambient globals (no import needed):\n' +
    '  - `client` (pre-authenticated CMA client)\n' +
    '  - `Schema.*` (project-specific ItemTypeDefinition types, on demand)\n' +
    '  - All named exports of `@datocms/cma-client-node`,\n' +
    '    `datocms-structured-text-utils`, and\n' +
    '    `datocms-structured-text-dastdown` are exposed as globals — e.g.\n' +
    '    `buildBlockRecord(...)`, `mapNodes(...)`, `parse(...)`,\n' +
    '    `ApiTypes.Item`, `SchemaRepository`.' +
    '\n' +
    'Use `console.log()` for output. stdout is piped through cleanly so the\n' +
    'command composes with `| jq` and similar.';

  static examples = [
    {
      description: 'File-mode — run a script from a file',
      command: '<%= config.bin %> <%= command.id %> ./my-script.ts',
    },
    {
      description: 'Same as above, using the --file flag',
      command: '<%= config.bin %> <%= command.id %> --file ./my-script.ts',
    },
    {
      description:
        "File-mode — typical script shape (requires `datocms` installed in the script's project)",
      command:
        "<%= config.bin %> <%= command.id %> <<'EOF' > ./my-script.ts && <%= config.bin %> <%= command.id %> ./my-script.ts\n" +
        "import type { Client } from 'datocms/lib/cma-client-node';\n" +
        'export default async function(client: Client) {\n' +
        '  const itemTypes = await client.itemTypes.list();\n' +
        '  console.log(itemTypes.map((t) => t.api_key));\n' +
        '}\n' +
        'EOF',
    },
    {
      description: 'Stdin-mode — one-liner via pipe',
      command:
        "echo 'console.log((await client.itemTypes.list()).map(t => t.api_key))' | <%= config.bin %> <%= command.id %>",
    },
    {
      description:
        'Stdin-mode — type-safe record creation using the ambient Schema',
      command:
        "<%= config.bin %> <%= command.id %> <<'EOF'\n" +
        'await client.items.create<Schema.Article>({\n' +
        "  item_type: { id: 'ABC123', type: 'item_type' },\n" +
        "  title: 'Hello world',\n" +
        '});\n' +
        'EOF',
    },
    {
      description: 'Stdin-mode — pipe output into jq',
      command:
        "echo 'console.log(JSON.stringify(await client.itemTypes.list()))' | <%= config.bin %> <%= command.id %> 2>/dev/null | jq '.[].api_key'",
    },
  ];

  static args = {
    file: oclif.Args.string({
      description:
        'Path to a TypeScript file to run (file-mode). Alternative to --file. If omitted and --file is not set, the script is read from stdin (stdin-mode).',
      required: false,
      // Prevent oclif from auto-filling this from piped stdin. We read stdin
      // ourselves in stdin-mode; letting oclif consume it would swallow the
      // script and misroute the run into a "file not found" error.
      ignoreStdin: true,
    }),
  };

  static flags = {
    ...CmaClientCommand.flags,
    environment: oclif.Flags.string({
      char: 'e',
      description: 'Environment to execute the script against',
      required: false,
    }),
    file: oclif.Flags.string({
      char: 'f',
      description:
        'Path to a TypeScript file to run (file-mode). If omitted, the script is read from stdin (stdin-mode).',
      required: false,
    }),
    timeout: oclif.Flags.integer({
      description:
        'Kill the script if it runs longer than this many seconds. Default: no timeout.',
      required: false,
    }),
    'rebuild-workspace': oclif.Flags.boolean({
      description:
        'Wipe and rebuild the internal workspace used by stdin-mode (node_modules, tsconfig), then exit without running any script. Use after a CLI upgrade if stdin scripts fail with module resolution errors.',
      required: false,
      default: false,
    }),
    'skip-validation': oclif.Flags.boolean({
      description:
        'Skip source validation and (stdin-mode only) TypeScript type-checking before execution',
      required: false,
      default: false,
    }),
  };

  async run(): Promise<void> {
    const { args, flags } = await this.parse(Command);

    if (flags['rebuild-workspace']) {
      const workspace = new ScriptWorkspace();
      this.log(`Rebuilding script workspace at: ${workspace.rootPath}`);
      this.log('Reinstalling dependencies (this may take a minute)...');
      await workspace.ensure({ rebuild: true });
      this.log('Done.');
      return;
    }

    if (flags.file && args.file && flags.file !== args.file) {
      this.error(
        `Conflicting file paths: --file "${flags.file}" vs positional "${args.file}"`,
        {
          code: 'CONFLICTING_FILE_PATHS',
          suggestions: [
            'Pass the file path once, either as --file or as a positional argument',
          ],
        },
      );
    }

    const filePath = flags.file ?? args.file;

    if (filePath) {
      await this.runFileMode(filePath, flags);
    } else {
      await this.runStdinMode(flags);
    }
  }

  private async runFileMode(
    filePath: string,
    flags: ParsedFlags,
  ): Promise<void> {
    const absolutePath = resolve(process.cwd(), filePath);

    let content: string;
    try {
      content = readFileSync(absolutePath, 'utf-8');
    } catch (err) {
      this.error(
        `Could not read script from "${filePath}": ${
          err instanceof Error ? err.message : String(err)
        }`,
        { code: 'SCRIPT_NOT_READABLE' },
      );
    }

    if (!flags['skip-validation']) {
      this.validateSource(content, {
        allowedPackages: null,
        requiredFormat: 'default-export',
      });
    }

    const client = await this.buildClient({ environment: flags.environment });

    const timeoutHandle = this.scheduleTimeout(flags.timeout);

    let exported: unknown;
    try {
      exported = tsxRequire(absolutePath, __filename);
    } catch (err) {
      if (timeoutHandle) clearTimeout(timeoutHandle);
      this.handleFileModeLoadError(err, absolutePath);
    }

    const defaultExport = this.extractDefaultExport(exported);
    if (!defaultExport) {
      if (timeoutHandle) clearTimeout(timeoutHandle);
      this.error('Script does not export a valid default function', {
        code: 'NO_DEFAULT_EXPORT',
        suggestions: [
          'Add `export default async function(client) { ... }` to the script',
          'For top-level-await scripts, pipe the source via stdin instead of passing a file path',
        ],
      });
    }

    try {
      await defaultExport(client);
    } catch (err) {
      if (err instanceof Error) {
        this.log();
        this.log('----');
        this.log(err.stack ?? err.message);
        this.log('----');
        this.log();
      }
      this.error(`Script "${relative(process.cwd(), absolutePath)}" failed`, {
        code: 'SCRIPT_FAILED',
      });
    } finally {
      if (timeoutHandle) clearTimeout(timeoutHandle);
    }
  }

  private async runStdinMode(flags: ParsedFlags): Promise<void> {
    const content = await this.readStdin();

    if (!flags['skip-validation']) {
      this.validateSource(content, {
        allowedPackages: undefined,
        requiredFormat: 'top-level',
      });
    }

    const client = await this.buildClient({ environment: flags.environment });

    const workspace = new ScriptWorkspace();

    await workspace.ensure();

    const needsSchema = /\bSchema\./.test(content);

    const { runDir, scriptPath } = await workspace.writeScriptAndSchema(
      client,
      content,
      { generateSchema: needsSchema },
    );

    try {
      if (!flags['skip-validation']) {
        const validation = await workspace.validate(runDir);
        if (!validation.passed) {
          this.log();
          this.log(validation.output);
          this.printAgentBanner('Script failed TypeScript validation.');
          this.error('Script failed TypeScript validation', {
            code: 'SCRIPT_TYPE_ERRORS',
            suggestions: [
              'Fix the errors above and try again',
              'Browse the API reference with `datocms cma:docs` (list resources), `datocms cma:docs <resource>` (e.g. `items`), or `datocms cma:docs <resource> <action>` (e.g. `items create`) to learn how to use the client',
            ],
          });
        }
      }

      const timeoutMs =
        typeof flags.timeout === 'number' ? flags.timeout * 1000 : undefined;

      const apiInit = await this.buildBaseClientInitializationOptions();

      const result = await workspace.execute(scriptPath, {
        apiToken: apiInit.apiToken,
        environment: flags.environment,
        baseUrl: apiInit.baseUrl,
        timeoutMs,
      });

      if (!result.success) {
        if (result.cause === 'timeout') {
          this.error(
            `Script exceeded the timeout of ${flags.timeout} seconds and was terminated`,
            { code: 'SCRIPT_TIMEOUT' },
          );
        }
        if (result.cause === 'error') {
          this.error(`Failed to spawn script runner: ${result.error}`, {
            code: 'SCRIPT_RUNNER_NOT_STARTED',
          });
        }
        this.exit(result.exitCode || 1);
      }
    } finally {
      await workspace.cleanupRun(runDir);
    }
  }

  private validateSource(
    content: string,
    options: {
      allowedPackages: string[] | null | undefined;
      requiredFormat: ScriptFormat;
    },
  ): void {
    const result = validateScriptStructure(content, {
      allowedPackages: options.allowedPackages,
      requiredFormat: options.requiredFormat,
    });
    if (result.valid) return;

    const header =
      result.errors.length === 1
        ? result.errors[0]!
        : `Script has structural issues:\n${result.errors
            .map((e) => `  • ${e}`)
            .join('\n')}`;

    const blocked = this.formatBlockedPatterns(options);
    const message = `${header}\n\n${blocked}`;

    this.printAgentBanner('Script failed structural validation.');
    this.error(message, { code: 'SCRIPT_STRUCTURE_INVALID' });
  }

  private printAgentBanner(context: string): void {
    if (process.stderr.isTTY) return;
    const banner = [
      '',
      '===== AGENT INSTRUCTION =====',
      `${context} Before retrying, you MUST read the`,
      '`editing-records` reference of the `datocms-cma` skill. It',
      'contains the patterns and type-safety rules required to',
      'write a valid script.',
      '',
      'If the skill is not installed, fetch the reference with:',
      '  datocms agents:reference datocms-cma editing-records',
      '=============================',
      '',
    ].join('\n');
    process.stderr.write(`${banner}\n`);
  }

  private formatBlockedPatterns(options: {
    allowedPackages: string[] | null | undefined;
    requiredFormat: ScriptFormat;
  }): string {
    const lines: string[] = ['The following patterns are blocked:'];

    lines.push(
      "  • Explicit 'any' type annotations — use a specific type instead",
    );
    lines.push(
      "  • Explicit 'unknown' type annotations — use a specific type instead",
    );
    lines.push(
      "  • Casts to 'never' (e.g. `x as never`, `<never>x`) — they bypass type safety",
    );
    lines.push(
      '  • `@ts-ignore`, `@ts-expect-error`, and `@ts-nocheck` directive comments — fix the underlying type error instead',
    );

    const resolvedAllowed =
      options.allowedPackages === undefined
        ? DEFAULT_ALLOWED_PACKAGES
        : options.allowedPackages;

    if (resolvedAllowed && resolvedAllowed.length > 0) {
      lines.push(
        `  • Imports outside the allowlist. Allowed patterns: ${resolvedAllowed.join(
          ', ',
        )}`,
      );
    }

    if (options.requiredFormat === 'default-export') {
      lines.push(
        '  • Top-level code without a default export (file-mode requires `export default async function(client: Client) { ... }`)',
      );
    } else if (options.requiredFormat === 'top-level') {
      lines.push(
        '  • `export default` statements (stdin-mode requires plain top-level code)',
      );
    }

    return lines.join('\n');
  }

  private scheduleTimeout(
    timeoutSeconds: number | undefined,
  ): NodeJS.Timeout | undefined {
    if (typeof timeoutSeconds !== 'number' || timeoutSeconds <= 0) {
      return undefined;
    }
    return setTimeout(() => {
      this.error(
        `Script exceeded the timeout of ${timeoutSeconds} seconds and was terminated`,
        { code: 'SCRIPT_TIMEOUT' },
      );
    }, timeoutSeconds * 1000);
  }

  private extractDefaultExport(
    exported: unknown,
  ): ((client: unknown) => Promise<void> | void) | undefined {
    if (typeof exported === 'function') {
      return exported as (client: unknown) => Promise<void> | void;
    }
    if (exported && typeof exported === 'object' && 'default' in exported) {
      const fn = (exported as { default?: unknown }).default;
      if (typeof fn === 'function') {
        return fn as (client: unknown) => Promise<void> | void;
      }
    }
    return undefined;
  }

  private handleFileModeLoadError(err: unknown, absolutePath: string): never {
    const message = err instanceof Error ? err.message : String(err);
    const code = (err as { code?: string } | null)?.code;

    if (code === 'MODULE_NOT_FOUND' || code === 'ERR_MODULE_NOT_FOUND') {
      const match = message.match(/[Cc]annot find module ['"]([^'"]+)['"]/);
      const missingModule = match?.[1];
      const scriptDir = dirname(absolutePath);

      if (
        missingModule === 'datocms' ||
        missingModule === 'datocms/lib/cma-client-node' ||
        missingModule === '@datocms/cli' ||
        missingModule === '@datocms/cli/lib/cma-client-node'
      ) {
        this.error(`Cannot resolve "${missingModule}" from the script`, {
          code: 'MODULE_NOT_FOUND',
          suggestions: [
            `Install it in the script's project: cd "${scriptDir}" && npm i datocms`,
          ],
        });
      }

      if (
        missingModule &&
        (missingModule.startsWith('./') || missingModule.startsWith('../'))
      ) {
        const isSchemaLike =
          /schema/i.test(missingModule) ||
          /datocms-schema/i.test(missingModule);
        if (isSchemaLike) {
          this.error(
            `Cannot resolve local module "${missingModule}" imported by the script`,
            {
              code: 'LOCAL_MODULE_NOT_FOUND',
              suggestions: [
                `Generate schema types with: datocms schema:generate ${missingModule}.ts`,
                'Or remove `Schema.*` usages from the script if you do not need typed records',
              ],
            },
          );
        }
        this.error(
          `Cannot resolve local module "${missingModule}" imported by the script`,
          {
            code: 'LOCAL_MODULE_NOT_FOUND',
            suggestions: [
              `Check the path is correct relative to ${absolutePath}`,
            ],
          },
        );
      }

      this.error(`Cannot resolve "${missingModule ?? 'a module'}"`, {
        code: 'MODULE_NOT_FOUND',
        suggestions: [
          "Install the missing package in your script's project",
          'Make sure the script is inside a directory that resolves to a valid node_modules',
        ],
      });
    }

    throw err;
  }

  private async readStdin(): Promise<string> {
    if (process.stdin.isTTY) {
      this.error('No script provided', {
        code: 'NO_SCRIPT',
        suggestions: [
          'Pass a file path as a positional argument: `datocms cma:script <path>`',
          'Or use the --file flag: `datocms cma:script --file <path>`',
          'Pipe the script via stdin: `cat my-script.ts | datocms cma:script`',
        ],
      });
    }

    return new Promise<string>((resolveFn, rejectFn) => {
      const chunks: Buffer[] = [];
      process.stdin.on('data', (chunk) => chunks.push(chunk));
      process.stdin.on('end', () =>
        resolveFn(Buffer.concat(chunks).toString('utf-8')),
      );
      process.stdin.on('error', rejectFn);
    });
  }
}
