import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { buildClient } from '@datocms/cma-client-node';
import { beforeAll, describe, expect, it } from 'vitest';
import { useTestProject } from '../helpers/live';
import { makeTempDir, run, writeDatoConfig } from '../helpers/run';

/**
 * migrations:run and migrations:new --autogenerate, against a new DatoCMS
 * project. The tests in this file run in order, and each one starts from the
 * state that the one before it left.
 */

const project = useTestProject('CLI migrations test');

let dir: string;
let configFile: string;
let primaryId: string;

function api(...args: string[]) {
  return run([
    ...args,
    `--api-token=${project.apiToken}`,
    `--config-file=${configFile}`,
  ]);
}

function client(environment?: string) {
  return buildClient({ apiToken: project.apiToken, environment });
}

async function modelApiKeys(environment: string) {
  const models = await client(environment).itemTypes.list();
  return models.map((model) => model.api_key).sort();
}

beforeAll(async () => {
  dir = makeTempDir();
  configFile = writeDatoConfig(dir, {
    default: { migrations: { directory: './migrations' } },
  });

  const migrations = join(dir, 'migrations');
  mkdirSync(migrations);

  // A JavaScript migration, in the format that `migrations:new --js` writes.
  writeFileSync(
    join(migrations, '1000_createArticle.js'),
    [
      "'use strict';",
      'module.exports = async (client) => {',
      "  await client.itemTypes.create({ name: 'Article', api_key: 'article' });",
      '};',
      '',
    ].join('\n'),
  );

  // A TypeScript migration, in the format that `migrations:new --ts` writes.
  writeFileSync(
    join(migrations, '2000_addTitle.ts'),
    [
      "import type { Client } from '@datocms/cma-client-node';",
      '',
      'export default async function (client: Client): Promise<void> {',
      "  const article = await client.itemTypes.find('article');",
      '  await client.fields.create(article, {',
      "    label: 'Title',",
      "    api_key: 'title',",
      "    field_type: 'string',",
      '  });',
      '}',
      '',
    ].join('\n'),
  );

  const environments = await client().environments.list();
  primaryId = environments.find((env) => env.meta.primary)!.id;
});

describe('migrations:run', () => {
  it('simulates the migrations without changing anything', async () => {
    const { stdout, error } = await api('migrations:run', '--dry-run');

    expect(error).toBeUndefined();
    expect(stdout).toContain('Successfully simulated 2 migration scripts');

    const environments = await client().environments.list();
    expect(environments).toHaveLength(1);
  });

  it('runs the migrations in a fork of the primary environment', async () => {
    const { result, error } = await api('migrations:run');

    expect(error).toBeUndefined();
    expect(result).toEqual({
      environmentId: `${primaryId}-post-migrations`,
      runMigrationScripts: [
        join(dir, 'migrations', '1000_createArticle.js'),
        join(dir, 'migrations', '2000_addTitle.ts'),
      ],
    });

    const sandbox = `${primaryId}-post-migrations`;
    expect(await modelApiKeys(sandbox)).toEqual([
      'article',
      'schema_migration',
    ]);
    expect(await modelApiKeys(primaryId)).toEqual([]);

    const fields = await client(sandbox).fields.list('article');
    expect(fields.map((field) => field.api_key)).toEqual(['title']);
  });

  it('does not fork onto an environment that exists', async () => {
    const { error } = await api('migrations:run');

    expect(error?.message).toContain(
      `Environment "${primaryId}-post-migrations" already exists!`,
    );
  });

  it('skips the migrations that already ran', async () => {
    const { stdout, error } = await api(
      'migrations:run',
      `--source=${primaryId}-post-migrations`,
      '--in-place',
    );

    expect(error).toBeUndefined();
    expect(stdout).toContain(
      'No new migration scripts to run, skipping operation',
    );
  });

  it('refuses to run in place on the primary environment', async () => {
    const { error } = await api('migrations:run', '--in-place');

    expect(error?.message).toContain(
      'Running migrations on primary environment is not allowed!',
    );
  });

  it('runs in place on the primary environment when allowed', async () => {
    const { stdout, error } = await api(
      'migrations:run',
      '--in-place',
      '--allow-primary',
    );

    expect(error).toBeUndefined();
    expect(stdout).toContain('Successfully run 2 migration scripts');
    expect(await modelApiKeys(primaryId)).toEqual([
      'article',
      'schema_migration',
    ]);
  });

  it('stops at a migration that fails, and says which one', async () => {
    const failing = join(dir, 'migrations', '3000_fail.js');
    writeFileSync(
      failing,
      "module.exports = async () => { throw new Error('boom'); };\n",
    );

    try {
      const { stdout, error } = await api(
        'migrations:run',
        '--destination=failing',
      );

      expect(error?.message).toContain('Migration "3000_fail.js" failed');
      expect(stdout).toContain('boom');
    } finally {
      rmSync(failing);
    }
  });
});

describe('migrations:new --autogenerate', () => {
  it('writes a migration from the differences between two environments', async () => {
    // The diff matches models by ID, so compare the primary environment with
    // a fork of it, where the models keep their IDs.
    await client().environments.fork(primaryId, { id: 'with-author' });
    await client('with-author').itemTypes.create({
      name: 'Author',
      api_key: 'author',
    });

    const { result, error } = await api(
      'migrations:new',
      'add-author',
      '--ts',
      `--autogenerate=with-author:${primaryId}`,
    );

    expect(error).toBeUndefined();

    const script = readFileSync(result as string, 'utf-8');
    expect(script).toContain('itemTypes.create');
    expect(script).toContain('"author"');
    expect(script).not.toContain('"article"');
  });

  it('names the environment that does not exist', async () => {
    const { error } = await api(
      'migrations:new',
      'missing',
      '--ts',
      '--autogenerate=missing',
    );

    expect(error?.message).toContain('Environment "missing" does not exist');
  });
});
