import { describe, expect, it } from 'vitest';
import { useTestProject } from '../helpers/live';
import { makeTempDir, run, writeDatoConfig } from '../helpers/run';

/**
 * The environment and maintenance commands, against a new DatoCMS project.
 * The tests in this file run in order, and each one starts from the state that
 * the one before it left.
 */

const project = useTestProject('CLI environments test');

function api(...args: string[]) {
  return run([...args, `--api-token=${project.apiToken}`]);
}

describe('environments', () => {
  let primaryId: string;

  it('lists the environments in a table', async () => {
    const { stdout, error } = await api('environments:list');

    expect(error).toBeUndefined();
    expect(stdout).toContain('┌');
    expect(stdout).toContain('meta.primary');
    expect(stdout).toContain('true');
  });

  it('lists the environments as JSON, without the table', async () => {
    const { stdout, error } = await api('environments:list', '--json');

    expect(error).toBeUndefined();
    expect(stdout).not.toContain('┌');

    const environments = JSON.parse(stdout);
    expect(environments).toHaveLength(1);
    expect(environments[0].meta.primary).toBe(true);

    primaryId = environments[0].id;
  });

  it('prints the primary environment', async () => {
    const { stdout, error } = await api('environments:primary');

    expect(error).toBeUndefined();
    expect(stdout.trim()).toBe(primaryId);
  });

  it('forks an environment', async () => {
    const { result, error } = await api(
      'environments:fork',
      primaryId,
      'sandbox',
    );

    expect(error).toBeUndefined();
    expect(result).toMatchObject({ id: 'sandbox', type: 'environment' });
  });

  it('does not fork onto an environment that exists', async () => {
    const { error } = await api('environments:fork', primaryId, 'sandbox');

    expect(error?.message).toContain(
      'An environment called "sandbox" already exists',
    );
  });

  it('does not fork an environment that does not exist', async () => {
    const { error } = await api('environments:fork', 'missing', 'other');

    expect(error?.message).toContain(
      'An environment called "missing" does not exist',
    );
  });

  it('renames an environment', async () => {
    const { result, error } = await api(
      'environments:rename',
      'sandbox',
      'renamed',
    );

    expect(error).toBeUndefined();
    expect(result).toMatchObject({ id: 'renamed' });
  });

  it('promotes an environment', async () => {
    const { error } = await api('environments:promote', 'renamed');
    expect(error).toBeUndefined();

    const { stdout } = await api('environments:primary');
    expect(stdout.trim()).toBe('renamed');
  });

  it('does not promote an environment that does not exist', async () => {
    const { error } = await api('environments:promote', 'missing');

    expect(error?.message).toContain(
      'An environment called "missing" does not exist!',
    );
  });

  it('destroys an environment', async () => {
    const { error } = await api('environments:destroy', primaryId);
    expect(error).toBeUndefined();

    const { stdout } = await api('environments:list', '--json');
    expect(JSON.parse(stdout).map((env: { id: string }) => env.id)).toEqual([
      'renamed',
    ]);
  });

  it('does not destroy an environment that does not exist', async () => {
    const { error } = await api('environments:destroy', 'missing');

    expect(error?.message).toContain(
      'An environment called "missing" does not exist',
    );
  });
});

describe('maintenance mode', () => {
  it('turns on', async () => {
    const { result, error } = await api('maintenance:on');

    expect(error).toBeUndefined();
    expect(result).toMatchObject({ active: true });
  });

  it('turns off', async () => {
    const { result, error } = await api('maintenance:off');

    expect(error).toBeUndefined();
    expect(result).toMatchObject({ active: false });
  });
});

describe('API token', () => {
  it('says when the token is not valid', async () => {
    const { error } = await run([
      'environments:list',
      '--api-token=not-a-valid-token',
    ]);

    expect(error?.message).toContain('Invalid API token');
  });

  it('reads the token from DATOCMS_API_TOKEN', async () => {
    process.env.DATOCMS_API_TOKEN = project.apiToken;

    try {
      const { error } = await run(['environments:primary']);
      expect(error).toBeUndefined();
    } finally {
      process.env.DATOCMS_API_TOKEN = undefined;
    }
  });

  it('reads the token from the variable that the profile names', async () => {
    const configFile = writeDatoConfig(makeTempDir(), {
      staging: { apiTokenEnvName: 'MY_STAGING_TOKEN' },
    });
    process.env.MY_STAGING_TOKEN = project.apiToken;

    try {
      const { error } = await run([
        'environments:primary',
        `--config-file=${configFile}`,
        '--profile=staging',
      ]);
      expect(error).toBeUndefined();
    } finally {
      process.env.MY_STAGING_TOKEN = undefined;
    }
  });

  it('writes the API calls when asked to', async () => {
    const { stdout, error } = await api(
      'environments:primary',
      '--log-level=BASIC',
    );

    expect(error).toBeUndefined();
    expect(stdout).toMatch(
      /GET https:\/\/site-api\.datocms\.com\/environments/,
    );
  });
});
