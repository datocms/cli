import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { makeTempDir, run, writeDatoConfig } from './helpers/run';

/**
 * These tests stop before the first API call: the errors come from the shared
 * base commands in @datocms/cli-utils, while they read the config file and
 * look for an API token.
 */

describe('config file and profiles', () => {
  it('asks for a profile when the config file has more than one', async () => {
    const configFile = writeDatoConfig(makeTempDir(), {
      first: {},
      second: {},
    });

    const { error } = await run([
      'environments:list',
      `--config-file=${configFile}`,
    ]);

    expect(error?.message).toContain('Multiple profiles detected');
  });

  it('refuses a profile that the config file does not define', async () => {
    const configFile = writeDatoConfig(makeTempDir(), { first: {} });

    const { error } = await run([
      'environments:list',
      `--config-file=${configFile}`,
      '--profile=missing',
    ]);

    expect(error?.message).toContain(
      'Requested profile "missing" is not defined in config file',
    );
  });

  it('refuses a profile when there is no config file', async () => {
    const dir = makeTempDir();

    const { error } = await run([
      'environments:list',
      `--config-file=${join(dir, 'missing.json')}`,
      '--profile=first',
    ]);

    expect(error?.message).toContain(
      'Requested profile "first" but cannot find config file',
    );
  });

  it('refuses a config file that is not valid', async () => {
    const dir = makeTempDir();
    const configFile = join(dir, 'datocms.config.json');
    writeFileSync(
      configFile,
      JSON.stringify({ profiles: { a: { siteId: 1 } } }),
    );

    const { error } = await run([
      'environments:list',
      `--config-file=${configFile}`,
    ]);

    expect(error?.message).toContain('Invalid configuration file');
  });

  it('reads the config file path from DATOCMS_CONFIG_FILE', async () => {
    const configFile = writeDatoConfig(makeTempDir(), {
      first: {},
      second: {},
    });
    process.env.DATOCMS_CONFIG_FILE = configFile;

    try {
      const { error } = await run(['environments:list']);

      expect(error?.message).toContain('Multiple profiles detected');
    } finally {
      process.env.DATOCMS_CONFIG_FILE = undefined;
    }
  });
});

describe('API token lookup', () => {
  it('says where it looked when there is no token', async () => {
    const dir = makeTempDir();

    const { error } = await run([
      'environments:list',
      `--config-file=${join(dir, 'missing.json')}`,
    ]);

    expect(error?.message).toContain(
      'Cannot find an API token to use to call DatoCMS!',
    );
  });

  it('names the variable of the profile in the suggestion', async () => {
    const configFile = writeDatoConfig(makeTempDir(), { staging: {} });

    const { error } = await run([
      'environments:list',
      `--config-file=${configFile}`,
      '--profile=staging',
    ]);

    expect(error?.message).toContain('Cannot find an API token');
    expect(JSON.stringify(error)).toContain(
      'DATOCMS_STAGING_PROFILE_API_TOKEN',
    );
  });

  it('asks to log in when the profile is linked but there are no credentials', async () => {
    const configFile = writeDatoConfig(makeTempDir(), {
      default: { siteId: '123' },
    });

    const { error } = await run([
      'environments:list',
      `--config-file=${configFile}`,
    ]);

    expect(error?.message).toContain(
      'Project is linked but no OAuth credentials found.',
    );
  });
});

describe('unlink', () => {
  it('removes only the given profile', async () => {
    const configFile = writeDatoConfig(makeTempDir(), {
      default: { siteId: '1' },
      staging: { siteId: '2' },
    });

    const { error } = await run([
      'unlink',
      `--config-file=${configFile}`,
      '--profile=staging',
    ]);

    expect(error).toBeUndefined();
    expect(JSON.parse(readFileSync(configFile, 'utf-8'))).toEqual({
      profiles: { default: { siteId: '1' } },
    });
  });

  it('does nothing when there is no config file', async () => {
    const configFile = join(makeTempDir(), 'datocms.config.json');

    const { stdout, error } = await run([
      'unlink',
      `--config-file=${configFile}`,
    ]);

    expect(error).toBeUndefined();
    expect(stdout).toContain('skipping operation');
    expect(existsSync(configFile)).toBe(false);
  });
});

describe('link without a terminal', () => {
  it('asks for --site-id', async () => {
    const configFile = join(makeTempDir(), 'datocms.config.json');

    const { error } = await run(['link', `--config-file=${configFile}`]);

    expect(error?.message).toContain(
      'Running in a non-interactive shell and no --site-id was provided.',
    );
  });

  it('asks to log in first when there are no credentials', async () => {
    const configFile = join(makeTempDir(), 'datocms.config.json');

    const { error } = await run([
      'link',
      `--config-file=${configFile}`,
      '--site-id=123',
    ]);

    expect(error?.message).toContain(
      'Not logged in, and OAuth login requires an interactive terminal.',
    );
  });
});

describe('whoami and logout without credentials', () => {
  it('says that nobody is logged in', async () => {
    const { error } = await run(['whoami']);

    expect(error?.message).toContain('Not logged in.');
  });

  it('logs out anyway', async () => {
    const { stdout, error } = await run(['logout']);

    expect(error).toBeUndefined();
    expect(stdout).toContain('Logged out successfully.');
  });
});

describe('migrations:new', () => {
  let dir: string;
  let configFile: string;

  afterEach(() => {
    process.env.DATOCMS_API_TOKEN = undefined;
  });

  function setUp(profile: Record<string, unknown> = {}) {
    dir = makeTempDir();
    configFile = writeDatoConfig(dir, {
      default: { migrations: { directory: './migrations' }, ...profile },
    });
    // The command makes an API client before it runs, but these cases make
    // no API calls, so any token works.
    process.env.DATOCMS_API_TOKEN = 'unused';
  }

  function migrationFiles() {
    return readdirSync(join(dir, 'migrations'));
  }

  it('writes a TypeScript migration in the directory of the profile', async () => {
    setUp();

    const { result, error } = await run([
      'migrations:new',
      'add-articles',
      '--ts',
      `--config-file=${configFile}`,
    ]);

    expect(error).toBeUndefined();
    expect(migrationFiles()).toEqual([
      expect.stringMatching(/^\d+_addArticles\.ts$/),
    ]);
    expect(result).toBe(join(dir, 'migrations', migrationFiles()[0]!));
    expect(readFileSync(result as string, 'utf-8')).toContain(
      'export default async function(client: Client)',
    );
  });

  it('writes a JavaScript migration', async () => {
    setUp();

    const { result, error } = await run([
      'migrations:new',
      'add-articles',
      '--js',
      `--config-file=${configFile}`,
    ]);

    expect(error).toBeUndefined();
    expect(migrationFiles()).toEqual([
      expect.stringMatching(/^\d+_addArticles\.js$/),
    ]);
    expect(readFileSync(result as string, 'utf-8')).toContain(
      'module.exports = async (client) => {',
    );
  });

  it('copies the template of the profile', async () => {
    setUp({ migrations: { directory: './migrations', template: 'tpl.ts' } });
    writeFileSync(join(dir, 'tpl.ts'), '// my template\n');

    const { result, error } = await run([
      'migrations:new',
      'from-template',
      `--config-file=${configFile}`,
    ]);

    expect(error).toBeUndefined();
    expect(readFileSync(result as string, 'utf-8')).toBe('// my template\n');
  });

  it('needs a config file', async () => {
    dir = makeTempDir();
    process.env.DATOCMS_API_TOKEN = 'unused';

    const { error } = await run([
      'migrations:new',
      'foo',
      `--config-file=${join(dir, 'datocms.config.json')}`,
    ]);

    expect(error?.message).toContain('No config file found');
  });
});
