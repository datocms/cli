import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { existsSync, realpathSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join, sep } from 'node:path';
import { readCredentials } from '@datocms/cli-utils';
import type { Command, Interfaces } from '@oclif/core';

type Config = Interfaces.Config;
import envPaths from 'env-paths';

/**
 * Anonymous usage data of the CLI, sent to PostHog.
 *
 * The rules of this file:
 * - Telemetry must never change what a command does. Each function catches
 *   its own errors, and the CLI never waits for the network.
 * - An event contains no account, no project, no content, and no value that
 *   the user typed. Add a property only if it obeys this rule, and add it to
 *   the "Telemetry" section of the README at the same time.
 */

// This key can only write events. It is public by design: each copy of the
// CLI contains it.
const POSTHOG_KEY = 'phc_pTfREoGWPCiKhLUgKyPKW7mfmipMhjVoBUt6uUVpSeDh';
const POSTHOG_CAPTURE_URL = 'https://eu.i.posthog.com/i/v0/e/';

export const TELEMETRY_DOCS_URL = 'https://github.com/datocms/cli#telemetry';

// The package on npm contains `lib` but not `src`. Thus `src` is there only in
// a checkout of the repository. This file is in `src/utils` or `lib/utils`.
const RUNS_FROM_SOURCE = existsSync(join(__dirname, '..', '..', 'src'));

type TelemetryState = {
  /** A random identifier of this installation. It identifies no person. */
  anonymousId: string;
  enabled: boolean;
  /** True after the CLI printed the notice about telemetry. */
  noticeShown: boolean;
};

// Calculate the path at each call. The tests change the home directory after
// this module is loaded.
function statePath(): string {
  return join(envPaths('datocms-cli', { suffix: '' }).config, 'telemetry.json');
}

function isTruthy(value: string | undefined): boolean {
  return Boolean(value) && value !== '0' && value?.toLowerCase() !== 'false';
}

/**
 * Tells why the environment prevents telemetry, or returns undefined if it
 * does not. The environment has priority over `datocms telemetry:enable`.
 */
export function environmentOptOut(): string | undefined {
  if (isTruthy(process.env.DATOCMS_TELEMETRY_DISABLED)) {
    return 'DATOCMS_TELEMETRY_DISABLED is set';
  }

  // See https://consoledonottrack.com
  if (isTruthy(process.env.DO_NOT_TRACK)) {
    return 'DO_NOT_TRACK is set';
  }

  // Work on the CLI itself is not usage data: the tests of this repository,
  // `bin/dev`, and a command that a developer runs from a checkout. With
  // DATOCMS_TELEMETRY_DEBUG the CLI sends nothing, so a test can use it to
  // examine the events.
  if (RUNS_FROM_SOURCE && !isTruthy(process.env.DATOCMS_TELEMETRY_DEBUG)) {
    return 'the CLI runs from its source repository';
  }

  return undefined;
}

export async function readTelemetryState(): Promise<
  TelemetryState | undefined
> {
  try {
    const parsed = JSON.parse(await readFile(statePath(), 'utf-8'));

    if (typeof parsed?.anonymousId !== 'string') {
      return undefined;
    }

    return {
      anonymousId: parsed.anonymousId,
      enabled: parsed.enabled !== false,
      noticeShown: parsed.noticeShown === true,
    };
  } catch {
    return undefined;
  }
}

async function writeTelemetryState(state: TelemetryState): Promise<void> {
  await mkdir(dirname(statePath()), { recursive: true });
  await writeFile(statePath(), JSON.stringify(state, null, 2), 'utf-8');
}

/** Saves the choice of the user. The choice stays until the user changes it. */
export async function setTelemetryEnabled(enabled: boolean): Promise<void> {
  const state = await readTelemetryState();

  await writeTelemetryState({
    anonymousId: state?.anonymousId ?? randomUUID(),
    enabled,
    // The user who runs this command knows about telemetry.
    noticeShown: true,
  });
}

let startedAt = Date.now();

/**
 * Runs before each command. It starts the timer, and it prints the notice
 * about telemetry if this installation did not print it before.
 */
export async function beginTelemetry(
  commandId: string | undefined,
): Promise<void> {
  startedAt = Date.now();

  try {
    if (environmentOptOut()) {
      return;
    }

    const state = (await readTelemetryState()) ?? {
      anonymousId: randomUUID(),
      enabled: true,
      noticeShown: false,
    };

    // A `telemetry` command tells the user about telemetry by itself.
    if (
      !state.enabled ||
      state.noticeShown ||
      commandId?.startsWith('telemetry')
    ) {
      return;
    }

    // Save the state before the notice. If the CLI cannot save it, it cannot
    // remember a later opt-out, so the CLI prints nothing and sends nothing.
    await writeTelemetryState({ ...state, noticeShown: true });

    // Use stderr, because stdout can contain data for another program.
    process.stderr.write(
      [
        '',
        'The DatoCMS CLI collects anonymous usage data, to help us improve it.',
        'It contains no account, project or content data.',
        'To turn it off, run: datocms telemetry:disable',
        `Details: ${TELEMETRY_DOCS_URL}`,
        '',
        '',
      ].join('\n'),
    );
  } catch {
    // Telemetry must never break a command.
  }
}

/**
 * Finds the CI service and the AI coding agent that run the CLI. The
 * `std-env` package has the lists of environment variables, so a dependency
 * update adds new services and agents.
 */
async function detectContext(): Promise<{
  isCi: boolean;
  ciName: string | null;
  agent: string | null;
}> {
  // `std-env` is an ES module, and this file compiles to CommonJS.
  const { detectAgent, detectProvider } = await import('std-env');

  // A provider is not always a CI service: for example, `std-env` knows that
  // a function that runs on Vercel is not a build.
  const provider = detectProvider();
  const isCi =
    isTruthy(process.env.CI) || (provider.name !== '' && provider.ci !== false);

  return {
    isCi,
    ciName: isCi && provider.name ? provider.name : null,
    agent: declaredAgent() ?? detectAgent().name ?? null,
  };
}

// The values of AI_AGENT that are known, and the name that `std-env` gives to
// the same agent.
const AI_AGENT_VALUES: Record<string, string> = {
  claude: 'claude',
  'claude-code': 'claude',
  cowork: 'cowork',
  cursor: 'cursor',
  'cursor-cli': 'cursor',
  gemini: 'gemini',
  'gemini-cli': 'gemini',
  codex: 'codex',
  antigravity: 'antigravity',
  'augment-cli': 'auggie',
  auggie: 'auggie',
  opencode: 'opencode',
  junie: 'junie',
  pi: 'pi',
  kiro: 'kiro',
  goose: 'goose',
  devin: 'devin',
  replit: 'replit',
  v0: 'v0',
  copilot: 'copilot',
  'github-copilot': 'copilot',
  'github-copilot-cli': 'copilot',
  github_copilot_vscode_agent: 'copilot',
  github_copilot_cloud_agent: 'copilot',
};

/**
 * An agent can give its name in AI_AGENT. `std-env` returns that value as it
 * is, but the value is free text, and it can contain a version (Claude Code
 * sets `claude-code_2-1-335_agent`). The event gets a name only if the value
 * is a known name, or starts with one.
 */
function declaredAgent(): string | undefined {
  const declared = process.env.AI_AGENT?.trim().toLowerCase();

  if (!declared) {
    return undefined;
  }

  // Try the longest names first: `claude-code` must win over `claude`.
  const known = Object.keys(AI_AGENT_VALUES)
    .sort((a, b) => b.length - a.length)
    .find((name) => new RegExp(`^${name}($|[^a-z0-9])`).test(declared));

  return known ? AI_AGENT_VALUES[known] : 'other';
}

function isOfficialPlugin(name: string | undefined): boolean {
  return name === 'datocms' || Boolean(name?.startsWith('@datocms/'));
}

/**
 * The name of the command, if it is safe to send. The text of an unknown
 * command is something that the user typed. The command of a plugin from a
 * third party can have a private name.
 */
const HELP_IDS = ['--help', '-h'];
const VERSION_IDS = ['--version', '-v', 'version'];

function safeCommandName(
  config: Config,
  id: string | undefined,
  Command: Command.Loadable | undefined,
): string {
  if (!id) {
    return '(none)';
  }

  // For these, oclif gives the flag as the identifier of the command. `-h` and
  // `-v` are not valid, but they show what the user wanted, and they are not a
  // typing error in the name of a command.
  if (HELP_IDS.includes(id)) {
    return '(help)';
  }

  if (VERSION_IDS.includes(id)) {
    return '(version)';
  }

  const command = Command ?? config.findCommand(id);

  if (command) {
    const official =
      isOfficialPlugin(command.pluginName) || command.pluginType === 'core';

    return official ? command.id : '(third-party plugin)';
  }

  return config.findTopic(id) ? `${id} (topic)` : '(not found)';
}

/**
 * The names of the flags that the command declares and that have a value from
 * `argv` or from the environment. This function never returns the value of a
 * flag, or text that is not a declared flag.
 */
function usedFlagNames(
  Command: Command.Loadable | undefined,
  argv: string[],
): string[] {
  const names = new Set<string>();
  const declared = Object.values(Command?.flags ?? {});

  for (const token of argv) {
    if (token === '--') {
      break;
    }

    if (token.startsWith('--')) {
      const typed = token.slice(2).split('=')[0]!;
      const flag = declared.find((f) =>
        [f.name, ...(f.aliases ?? [])].some(
          (name) => name === typed || `no-${name}` === typed,
        ),
      );
      if (flag) {
        names.add(flag.name);
      }
    } else if (/^-[a-zA-Z]/.test(token)) {
      // One token can contain many short flags, for example `-fj`. The text
      // after a flag that has a value is the value: stop there.
      for (const char of token.slice(1)) {
        const flag = declared.find(
          (f) =>
            f.char === char ||
            (f.charAliases as string[] | undefined)?.includes(char),
        );
        if (!flag) {
          break;
        }
        names.add(flag.name);
        if (flag.type !== 'boolean') {
          break;
        }
      }
    }
  }

  // A flag can get its value from an environment variable, for example
  // DATOCMS_PROFILE for `--profile`.
  for (const flag of declared) {
    if (flag.env && process.env[flag.env]) {
      names.add(flag.name);
    }
  }

  return [...names].sort();
}

type Failure = {
  exit_code: number;
  error_type: string | null;
  error_code: string | null;
  error_location: string | null;
};

/**
 * The name of the class of the error, if code that we know defines the class:
 * JavaScript, oclif, or the DatoCMS API client. A script of the user can
 * throw an error of its own class, and that name is text that the user wrote.
 */
function safeErrorType(error: any): string {
  const type = error.constructor?.name;

  if (typeof type !== 'string' || !/^\w{1,60}$/.test(type)) {
    return 'CustomError';
  }

  const isBuiltIn = (globalThis as any)[type] === error.constructor;
  const isOclif = typeof error.oclif === 'object';
  const isApiError =
    type === 'ApiError' && typeof error.findError === 'function';

  return isBuiltIn || isOclif || isApiError ? type : 'CustomError';
}

/** The packages whose file names are safe to send, with their directories. */
function ownPackages(config: Config): Array<{ name: string; root: string }> {
  const packages = [...config.plugins.values()]
    .filter((plugin) => isOfficialPlugin(plugin.name))
    .map((plugin) => ({ name: plugin.name, root: plugin.root }));

  try {
    // The main file of this package is `lib/index.js`.
    packages.push({
      name: '@datocms/cli-utils',
      root: join(dirname(require.resolve('@datocms/cli-utils')), '..'),
    });
  } catch {
    // Continue without it.
  }

  return packages.flatMap(({ name, root }) => {
    // A stack trace has the real path of a file. The directory of a plugin
    // can be a symbolic link.
    try {
      return [{ name, root: realpathSync(root) }];
    } catch {
      return [];
    }
  });
}

/**
 * Finds where the error comes from in our code: the first line of the stack
 * trace that is in one of our packages. The result has the name of the
 * package and the path of the file in the package, for example
 * `datocms/lib/commands/schema/generate.js:142`. It never has a directory of
 * the computer of the user, or a file of another package.
 */
function errorLocation(error: any, config: Config): string | null {
  if (typeof error.stack !== 'string') {
    return null;
  }

  const packages = ownPackages(config);

  for (const line of error.stack.split('\n')) {
    const match = line.match(/\(?((?:file:\/\/)?[^()\s]+):(\d+):\d+\)?\s*$/);

    if (!match) {
      continue;
    }

    const file = match[1]!.replace(/^file:\/\//, '');

    for (const { name, root } of packages) {
      if (!file.startsWith(root + sep)) {
        continue;
      }

      const relative = file
        .slice(root.length + 1)
        .split(sep)
        .join('/');

      // A dependency that is installed inside our package is not our code.
      if (!relative.includes('node_modules/')) {
        return `${name}/${relative}:${match[2]}`;
      }
    }
  }

  return null;
}

/**
 * Describes an error without its message. The message can contain a path, a
 * name of a project, or other private text.
 */
function describeFailure(error: any, config: Config): Failure | undefined {
  if (!error || error.oclif?.exit === 0) {
    return undefined;
  }

  // A DatoCMS API error has a list of errors, each with a code in capital
  // letters. A Node.js or oclif error has a `code` in the same format.
  const code = error.errors?.[0]?.attributes?.code ?? error.code;

  return {
    exit_code: typeof error.oclif?.exit === 'number' ? error.oclif.exit : 1,
    error_type: safeErrorType(error),
    error_code:
      typeof code === 'string' && /^[A-Z0-9_]{1,60}$/.test(code) ? code : null,
    error_location: errorLocation(error, config),
  };
}

// The child process that sends the event. It gets the URL and the body as
// arguments.
const SENDER_SCRIPT = `
const [url, body] = process.argv.slice(1);
fetch(url, {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body,
  signal: AbortSignal.timeout(5000),
}).catch(() => {});
`;

function send(body: string): void {
  // A different process sends the event, and the CLI does not wait for it.
  // Thus a slow or unavailable network does not make the command slower.
  const child = spawn(
    process.execPath,
    ['-e', SENDER_SCRIPT, POSTHOG_CAPTURE_URL, body],
    { detached: true, stdio: 'ignore', windowsHide: true },
  );

  child.on('error', () => {});
  child.unref();
}

/**
 * Runs after each command, also when the command fails. It sends one
 * `command run` event.
 */
export async function recordCommandRun({
  config,
  id,
  argv,
  Command,
  error,
}: {
  config: Config;
  id: string | undefined;
  argv: string[];
  Command: Command.Loadable | undefined;
  error: Error | undefined;
}): Promise<void> {
  try {
    if (environmentOptOut()) {
      return;
    }

    const state = await readTelemetryState();

    // Send nothing until the notice is on the screen of the user.
    if (!state?.enabled || !state.noticeShown) {
      return;
    }

    const failure = describeFailure(error, config);
    const context = await detectContext();
    const command = Command ?? (id ? config.findCommand(id) : undefined);

    const body = JSON.stringify({
      api_key: POSTHOG_KEY,
      event: 'command run',
      distinct_id: state.anonymousId,
      timestamp: new Date().toISOString(),
      properties: {
        command: safeCommandName(config, id, Command),
        flags: usedFlagNames(command, argv),
        help:
          argv.includes('--help') ||
          id === 'help' ||
          (id !== undefined && HELP_IDS.includes(id)),
        outcome: failure ? 'error' : 'success',
        exit_code: failure?.exit_code ?? 0,
        error_type: failure?.error_type ?? null,
        error_code: failure?.error_code ?? null,
        error_location: failure?.error_location ?? null,
        duration_ms: Date.now() - startedAt,
        cli_version: config.version,
        node_version: process.versions.node,
        os: process.platform,
        arch: process.arch,
        is_tty: Boolean(process.stdout.isTTY),
        is_ci: context.isCi,
        ci_name: context.ciName,
        agent: context.agent,
        logged_in: Boolean(await readCredentials()),
        has_config_file: existsSync('datocms.config.json'),
        plugins: config
          .getPluginsList()
          .filter((p) => p.type !== 'core' && p.name.startsWith('@datocms/'))
          .map((p) => p.name)
          .sort(),
        $lib: 'datocms-cli',
        $lib_version: config.version,
        // Do not make a person profile, and do not find a location from the
        // IP address.
        $process_person_profile: false,
        $geoip_disable: true,
      },
    });

    if (isTruthy(process.env.DATOCMS_TELEMETRY_DEBUG)) {
      process.stderr.write(`[telemetry] ${body}\n`);
      return;
    }

    send(body);
  } catch {
    // Telemetry must never break a command.
  }
}
