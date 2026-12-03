import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import envPaths from 'env-paths';
import { beforeEach, describe, expect, it } from 'vitest';
import { run } from './helpers/run';

/**
 * These tests never use the network: with DATOCMS_TELEMETRY_DEBUG, the CLI
 * prints each event to stderr and does not send it.
 */

const statePath = () =>
  join(envPaths('datocms-cli', { suffix: '' }).config, 'telemetry.json');

/** Returns the events that a command printed to stderr. */
function eventsIn(stderr: string) {
  return stderr
    .split('\n')
    .filter((line) => line.startsWith('[telemetry] '))
    .map((line) => JSON.parse(line.slice('[telemetry] '.length)));
}

beforeEach(async () => {
  // `isolate.ts` disables telemetry for the other test files.
  for (const name of ['DATOCMS_TELEMETRY_DISABLED', 'DO_NOT_TRACK']) {
    delete process.env[name];
  }
  process.env.DATOCMS_TELEMETRY_DEBUG = '1';

  // Start each test as an installation that already printed the notice.
  await run(['telemetry:enable']);
});

describe('telemetry', () => {
  it('prints the notice one time only, on stderr', async () => {
    writeFileSync(statePath(), '');

    const first = await run(['plugins:available']);
    const second = await run(['plugins:available']);

    expect(first.stderr).toContain('collects anonymous usage data');
    expect(first.stderr).toContain('datocms telemetry:disable');
    expect(first.stdout).not.toContain('anonymous usage data');
    expect(second.stderr).not.toContain('anonymous usage data');
  });

  it('records a command that succeeds', async () => {
    const { stderr } = await run(['plugins:available', '--json']);

    const [event, ...others] = eventsIn(stderr);

    expect(others).toEqual([]);
    expect(event.event).toBe('command run');
    expect(event.distinct_id).toBe(
      JSON.parse(readFileSync(statePath(), 'utf-8')).anonymousId,
    );
    expect(event.properties).toMatchObject({
      command: 'plugins:available',
      flags: ['json'],
      outcome: 'success',
      exit_code: 0,
      error_type: null,
      error_code: null,
      error_location: null,
      logged_in: false,
      has_config_file: false,
      plugins: [],
      $process_person_profile: false,
      $geoip_disable: true,
    });
    expect(event.properties.duration_ms).toBeGreaterThanOrEqual(0);
  });

  it('records a failure without the values that the user typed', async () => {
    const { stderr, error } = await run([
      'environments:promote',
      '--api-token=SECRET-TOKEN',
      '--profile=SECRET-PROFILE',
    ]);

    expect(error?.message).toContain('Missing 1 required arg');

    const [event] = eventsIn(stderr);

    expect(event.properties).toMatchObject({
      command: 'environments:promote',
      flags: ['api-token', 'profile'],
      outcome: 'error',
      exit_code: 2,
      error_type: 'RequiredArgsError',
    });
    expect(JSON.stringify(event)).not.toContain('SECRET');
    expect(JSON.stringify(event)).not.toContain('Missing');
  });

  it('records the code of an error that has one', async () => {
    const { stderr, error } = await run(['environments:list']);

    expect(error?.message).toContain('Cannot find an API token');
    expect(eventsIn(stderr)[0].properties).toMatchObject({
      command: 'environments:list',
      outcome: 'error',
      error_type: 'CLIError',
      error_code: 'NO_API_TOKEN',
    });
    // The place in our code that raised the error, and no other part of the
    // path of the file.
    expect(eventsIn(stderr)[0].properties.error_location).toMatch(
      /^@datocms\/cli-utils\/(lib|src)\/cma-client-command\.(js|ts):\d+$/,
    );
    expect(JSON.stringify(eventsIn(stderr)[0])).not.toContain(process.env.HOME);
    expect(JSON.stringify(eventsIn(stderr)[0])).not.toContain('/Users/');
  });

  it('sends nothing from the source repository', async () => {
    // Without this variable, only the check for a checkout stops the events.
    process.env.DATOCMS_TELEMETRY_DEBUG = '';

    const { stderr } = await run(['plugins:available']);
    const status = await run(['telemetry:status', '--json']);

    expect(stderr).not.toContain('anonymous usage data');
    expect(status.result).toEqual({
      enabled: false,
      reason: 'the CLI runs from its source repository',
    });
  });

  it.each([
    ['--version', '(version)', false],
    ['--help', '(help)', true],
    ['-h', '(help)', true],
  ])(
    'records %s as %s, and not as an unknown command',
    async (id, command, help) => {
      const { stderr } = await run([id]);

      expect(eventsIn(stderr)[0].properties).toMatchObject({ command, help });
    },
  );

  it('finds a flag that gets its value from the environment', async () => {
    process.env.DATOCMS_PROFILE = 'some-profile';

    const { stderr } = await run(['schema:generate', 'out.ts', '-e', 'x']);

    for (const name of ['DATOCMS_PROFILE']) {
      delete process.env[name];
    }

    const [event] = eventsIn(stderr);

    expect(event.properties.flags).toEqual(
      expect.arrayContaining(['environment', 'profile']),
    );
    expect(JSON.stringify(event)).not.toContain('some-profile');
  });

  it('records the code of an error that has no API error behind it', async () => {
    const { stderr } = await run(['cma:docs', 'no-such-resource']);

    expect(eventsIn(stderr)[0].properties).toMatchObject({
      outcome: 'error',
      error_code: 'RESOURCE_NOT_FOUND',
    });
  });

  it('does not record the text of a command that does not exist', async () => {
    const { stderr } = await run(['my-secret-thing']);

    const [event] = eventsIn(stderr);

    expect(event.properties.command).toBe('(not found)');
    expect(JSON.stringify(event)).not.toContain('my-secret-thing');
  });

  it('records nothing after "telemetry:disable"', async () => {
    const disable = await run(['telemetry:disable']);
    const { stderr } = await run(['plugins:available']);
    const status = await run(['telemetry:status', '--json']);

    expect(eventsIn(disable.stderr)).toEqual([]);
    expect(eventsIn(stderr)).toEqual([]);
    expect(stderr).not.toContain('anonymous usage data');
    expect(status.result).toEqual({
      enabled: false,
      reason: '"datocms telemetry:disable" was run',
    });
  });

  it.each(['DATOCMS_TELEMETRY_DISABLED', 'DO_NOT_TRACK'])(
    'records nothing, and writes no file, when %s is set',
    async (variable) => {
      writeFileSync(statePath(), '');
      process.env[variable] = '1';

      try {
        const { stderr } = await run(['plugins:available']);
        const status = await run(['telemetry:status', '--json']);

        expect(stderr).not.toContain('anonymous usage data');
        expect(eventsIn(stderr)).toEqual([]);
        expect(readFileSync(statePath(), 'utf-8')).toBe('');
        expect(status.result).toEqual({
          enabled: false,
          reason: `${variable} is set`,
        });
      } finally {
        delete process.env[variable];
      }
    },
  );

  // Each row: the environment, then the `is_ci`, `ci_name` and `agent` that
  // the event must have.
  it.each([
    [{}, false, null, null],
    [{ CI: 'true' }, true, null, null],
    [{ GITHUB_ACTIONS: 'true', CI: 'true' }, true, 'github_actions', null],
    [{ AWS_APP_ID: 'x', CODEBUILD_BUILD_ARN: 'y' }, true, 'aws_amplify', null],
    [{ CODEBUILD_BUILD_ARN: 'y' }, true, 'codebuild', null],
    // A build on Vercel is a CI run. A function that runs there is not.
    [{ NOW_BUILDER: '1', VERCEL: '1' }, true, 'vercel', null],
    [{ VERCEL: '1' }, false, null, null],
    [{ CLAUDECODE: '1' }, false, null, 'claude'],
    [{ CURSOR_AGENT: '1' }, false, null, 'cursor'],
    // A person in the terminal of Cursor is not an agent.
    [{ CURSOR_TRACE_ID: 'abc' }, false, null, null],
    [{ AI_AGENT: 'github_copilot_cloud_agent' }, false, null, 'copilot'],
    [{ AI_AGENT: 'claude-code_2-1-335_agent' }, false, null, 'claude'],
    [{ AI_AGENT: 'pilot-internal' }, false, null, 'other'],
    [{ AI_AGENT: 'My-Private-Agent', CLAUDECODE: '1' }, false, null, 'other'],
    [
      { GITHUB_ACTIONS: 'true', CLAUDECODE: '1' },
      true,
      'github_actions',
      'claude',
    ],
  ])(
    'finds the CI service and the agent in %j',
    async (env, isCi, ciName, agent) => {
      // The person or the agent that runs the tests sets some of these.
      const names = Object.keys(process.env).filter((name) =>
        /^(CI|AI_AGENT|EDITOR|TERM_PROGRAM|GITHUB_ACTIONS|CLAUDE|CURSOR|CODEX|GEMINI|COPILOT|OPENCODE|REPL_ID|AWS_APP_ID|CODEBUILD|VERCEL|NOW_BUILDER|GOOSE|JUNIE|AUGMENT)/.test(
          name,
        ),
      );
      const saved = Object.fromEntries(
        [...names, ...Object.keys(env)].map((name) => [
          name,
          process.env[name],
        ]),
      );

      for (const name of names) {
        delete process.env[name];
      }
      Object.assign(process.env, env);

      try {
        const { stderr } = await run(['plugins:available']);
        const [event] = eventsIn(stderr);

        expect(event.properties).toMatchObject({
          is_ci: isCi,
          ci_name: ciName,
          agent,
        });
        expect(JSON.stringify(event)).not.toContain('private');
      } finally {
        for (const [name, value] of Object.entries(saved)) {
          if (value === undefined) {
            delete process.env[name];
          } else {
            process.env[name] = value;
          }
        }
      }
    },
  );

  it('keeps the identifier when telemetry is enabled again', async () => {
    const before = JSON.parse(readFileSync(statePath(), 'utf-8')).anonymousId;

    await run(['telemetry:disable']);
    await run(['telemetry:enable']);

    expect(existsSync(statePath())).toBe(true);
    expect(JSON.parse(readFileSync(statePath(), 'utf-8'))).toEqual({
      anonymousId: before,
      enabled: true,
      noticeShown: true,
    });
  });
});
