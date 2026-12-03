import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { saveCredentials } from '@datocms/cli-utils';
import { beforeAll, describe, expect, it } from 'vitest';
import { useTestProject } from '../helpers/live';
import { makeTempDir, run } from '../helpers/run';

/**
 * The commands that use the OAuth credentials of `datocms login`, against a
 * new DatoCMS project. A test cannot do the browser login, so it stores the
 * session of the test account as the credentials. The account API accepts
 * both kinds of token.
 *
 * There is no test of `logout` here: it revokes the token, and the other test
 * files use the same session.
 */

const project = useTestProject('CLI account test');

const organizationId = process.env.DATOCMS_ORGANIZATION_ID || undefined;

beforeAll(async () => {
  await saveCredentials({
    apiToken: process.env.DATOCMS_SESSION_ID!,
    ...(process.env.ACCOUNT_API_BASE_URL
      ? { dashboardBaseUrl: process.env.ACCOUNT_API_BASE_URL }
      : {}),
  });
});

describe('with stored credentials', () => {
  it('shows the account', async () => {
    const { stdout, error } = await run(['whoami']);

    expect(error).toBeUndefined();
    expect(stdout).toContain('Email:');
  });

  it('finds the project', async () => {
    const { result, error } = await run([
      'projects:list',
      // @oclif/test splits arguments on spaces, so search for one word.
      'account',
      '--limit=50',
      '--json',
    ]);

    expect(error).toBeUndefined();
    expect(result).toContainEqual(
      expect.objectContaining({ id: project.siteId }),
    );
  });

  it('links a directory to the project, and uses it', async () => {
    const configFile = join(makeTempDir(), 'datocms.config.json');

    const link = await run([
      'link',
      `--config-file=${configFile}`,
      `--site-id=${project.siteId}`,
      ...(organizationId ? [`--organization-id=${organizationId}`] : []),
    ]);

    expect(link.error).toBeUndefined();
    expect(link.stdout).toContain(`(ID: ${project.siteId})`);

    const config = JSON.parse(readFileSync(configFile, 'utf-8'));
    expect(config.profiles.default).toMatchObject({
      siteId: project.siteId,
      migrations: {
        directory: './migrations',
        modelApiKey: 'schema_migration',
      },
    });

    // The command gets the API token of the linked project through the
    // credentials, without --api-token.
    const list = await run([
      'environments:list',
      '--json',
      `--config-file=${configFile}`,
    ]);

    expect(list.error).toBeUndefined();
    expect(JSON.parse(list.stdout)).toHaveLength(1);
  });

  it('does not link a project that does not exist', async () => {
    const configFile = join(makeTempDir(), 'datocms.config.json');

    const { error } = await run([
      'link',
      `--config-file=${configFile}`,
      '--site-id=999999999',
      ...(organizationId ? [`--organization-id=${organizationId}`] : []),
    ]);

    expect(error?.message).toContain(
      'Could not find project with ID "999999999"',
    );
  });
});
