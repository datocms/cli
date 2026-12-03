import { Config } from '@oclif/core';
import { describe, expect, it } from 'vitest';
import { root, run } from './helpers/run';

/**
 * Every command that the CLI registers, with the oclif plugins it bundles.
 * When a command is added or removed, change this list on purpose. When an
 * upgrade changes it, the upgrade broke how commands load.
 */
const COMMANDS = [
  'agents:reference',
  'autocomplete',
  'autocomplete:create',
  'autocomplete:script',
  'cma:call',
  'cma:docs',
  'cma:script',
  'environments:destroy',
  'environments:fork',
  'environments:index',
  'environments:list',
  'environments:primary',
  'environments:promote',
  'environments:rename',
  'help',
  'link',
  'login',
  'logout',
  'maintenance:off',
  'maintenance:on',
  'migrations:new',
  'migrations:run',
  'plugins',
  'plugins:add',
  'plugins:available',
  'plugins:inspect',
  'plugins:install',
  'plugins:link',
  'plugins:remove',
  'plugins:reset',
  'plugins:uninstall',
  'plugins:unlink',
  'plugins:update',
  'profile:remove',
  'profile:set',
  'projects:list',
  'schema:generate',
  'schema:inspect',
  'telemetry:disable',
  'telemetry:enable',
  'telemetry:status',
  'unlink',
  'whoami',
];

describe('command loading', () => {
  it('registers every command', async () => {
    const config = await Config.load(root);
    const ids = config.commands.map((command) => command.id).sort();

    expect(ids).toEqual(COMMANDS);
  });

  it.each(COMMANDS)('shows the help of %s', async (id) => {
    const { stdout, error } = await run([id, '--help']);

    expect(error).toBeUndefined();
    expect(stdout).toContain('USAGE');
    // `help` always shows the main help, which has no usage line of its own.
    expect(stdout).toContain(
      id === 'help' ? '$ datocms [COMMAND]' : `$ datocms ${id}`,
    );
  });

  it('lists the topics in the main help', async () => {
    const { stdout, error } = await run(['help']);

    expect(error).toBeUndefined();

    for (const topic of [
      'cma',
      'environments',
      'maintenance',
      'migrations',
      'plugins',
      'projects',
      'schema',
      'telemetry',
    ]) {
      expect(stdout).toMatch(new RegExp(`^ {2}${topic}\\s`, 'm'));
    }
  });

  it('shows the global flags in the help of an API command', async () => {
    const { stdout } = await run(['environments:list', '--help']);

    expect(stdout).toContain('GLOBAL FLAGS');
    for (const flag of [
      '--api-token',
      '--config-file',
      '--json',
      '--log-level',
      '--log-mode',
      '--profile',
    ]) {
      expect(stdout).toContain(flag);
    }
    // A hidden flag stays hidden.
    expect(stdout).not.toContain('--base-url');
  });
});

describe('argument and flag parsing', () => {
  it('refuses a command without a required argument', async () => {
    const { error } = await run(['environments:promote', '--api-token=x']);

    expect(error?.message).toContain('Missing 1 required arg');
    expect(error?.message).toContain('ENVIRONMENT_ID');
  });

  it('refuses an unknown flag', async () => {
    const { error } = await run(['environments:list', '--no-such-flag']);

    expect(error?.message).toContain('Nonexistent flag: --no-such-flag');
  });

  it('refuses a value that is not one of the options', async () => {
    const { error } = await run([
      'environments:list',
      '--api-token=x',
      '--log-level=LOUD',
    ]);

    expect(error?.message).toContain('Expected --log-level=LOUD to be one of');
  });

  it('refuses two flags that exclude each other', async () => {
    const { error } = await run([
      'migrations:new',
      'foo',
      '--api-token=x',
      '--ts',
      '--js',
    ]);

    expect(error?.message).toContain('cannot also be provided when using');
  });

  it('refuses a flag without the flag it depends on', async () => {
    const { error } = await run([
      'environments:fork',
      'main',
      'copy',
      '--api-token=x',
      '--force',
    ]);

    expect(error?.message).toContain(
      'All of the following must be provided when using --force: --fast',
    );
  });
});

describe('bundled oclif plugins', () => {
  it('tells that a mistyped command does not exist', async () => {
    const { stderr } = await run(['enviroments:list']);

    expect(stderr).toContain('enviroments:list is not a datocms command');
  });

  it('prints the zsh autocomplete setup', async () => {
    const { stdout, error } = await run(['autocomplete:script', 'zsh']);

    expect(error).toBeUndefined();
    expect(stdout).toContain('DATOCMS_AC_ZSH_SETUP_PATH');
  });

  it('lists the official plugins as not installed', async () => {
    const { stdout, result, error } = await run(['plugins:available']);

    expect(error).toBeUndefined();
    // The table wraps long cells, so check its frame and its headers here,
    // and its data in `result`.
    expect(stdout).toContain('┌');
    expect(stdout).toContain('┘');
    expect(stdout).toContain('package');
    expect(stdout).toContain('description');
    expect(result).toEqual([
      expect.objectContaining({
        package: '@datocms/cli-plugin-wordpress',
        installed: false,
      }),
      expect.objectContaining({
        package: '@datocms/cli-plugin-contentful',
        installed: false,
      }),
    ]);
  });
});
