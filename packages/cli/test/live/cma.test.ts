import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { buildClient } from '@datocms/cma-client-node';
import { describe, expect, it } from 'vitest';
import { useTestProject } from '../helpers/live';
import { makeTempDir, run } from '../helpers/run';

/**
 * cma:call, cma:script, cma:docs and the schema commands, against a new
 * DatoCMS project. The tests in this file run in order, and each one starts
 * from the state that the one before it left.
 */

const project = useTestProject('CLI CMA test');

function api(...args: string[]) {
  return run([...args, `--api-token=${project.apiToken}`]);
}

function client() {
  return buildClient({ apiToken: project.apiToken });
}

describe('cma:call', () => {
  let modelId: string;

  it('creates a model from JSON5 data', async () => {
    const { stdout, error } = await api(
      'cma:call',
      'itemTypes',
      'create',
      "--data={name:'Article',api_key:'article'}",
    );

    expect(error).toBeUndefined();

    const model = JSON.parse(stdout);
    expect(model).toMatchObject({ api_key: 'article', name: 'Article' });
    modelId = model.id;
  });

  it('finds a model by the ID in a positional argument', async () => {
    const { stdout, error } = await api(
      'cma:call',
      'itemTypes',
      'find',
      modelId,
    );

    expect(error).toBeUndefined();
    expect(JSON.parse(stdout)).toMatchObject({ id: modelId });
  });

  it('creates a field in the model', async () => {
    const { error } = await api(
      'cma:call',
      'fields',
      'create',
      modelId,
      "--data={label:'Title',api_key:'title',field_type:'string'}",
    );

    expect(error).toBeUndefined();

    const fields = await client().fields.list(modelId);
    expect(fields.map((field) => field.api_key)).toEqual(['title']);
  });

  it('lists records with query parameters', async () => {
    await client().items.create({
      item_type: { type: 'item_type', id: modelId },
      title: 'Hello',
    });

    const { stdout, error } = await api(
      'cma:call',
      'items',
      'list',
      "--params={filter:{type:'article'}}",
    );

    expect(error).toBeUndefined();
    expect(JSON.parse(stdout)).toEqual([
      expect.objectContaining({ title: 'Hello' }),
    ]);
  });

  it('refuses data that is not valid JSON5', async () => {
    const { error } = await api(
      'cma:call',
      'itemTypes',
      'create',
      '--data={name:',
    );

    expect(error?.message).toContain('Invalid JSON/JSON5 in --data flag');
  });
});

describe('schema commands', () => {
  it('inspects a model', async () => {
    const { stdout, error } = await api('schema:inspect', 'article');

    expect(error).toBeUndefined();
    expect(stdout).toContain('article');
    expect(stdout).toContain('title');
  });

  it('inspects a model as JSON', async () => {
    const { stdout, error } = await api('schema:inspect', 'article', '--json');

    expect(error).toBeUndefined();
    expect(JSON.stringify(JSON.parse(stdout))).toContain('"api_key":"title"');
  });

  it('generates the TypeScript types of the schema', async () => {
    const file = join(makeTempDir(), 'schema.ts');

    const { stdout, error } = await api('schema:generate', file);

    expect(error).toBeUndefined();
    expect(stdout).toContain(`Schema types generated at: ${file}`);
    expect(readFileSync(file, 'utf-8')).toContain('Article');
  });
});

describe('cma:script', () => {
  it('runs the default export of a TypeScript file with a client', async () => {
    const file = join(makeTempDir(), 'script.ts');
    writeFileSync(
      file,
      [
        "import type { Client } from '@datocms/cma-client-node';",
        '',
        'export default async function (client: Client) {',
        "  await client.itemTypes.create({ name: 'Author', api_key: 'author' });",
        '}',
        '',
      ].join('\n'),
    );

    const { error } = await api('cma:script', file);

    expect(error).toBeUndefined();

    const models = await client().itemTypes.list();
    expect(models.map((model) => model.api_key).sort()).toEqual([
      'article',
      'author',
    ]);
  });

  it('says when the script fails', async () => {
    const file = join(makeTempDir(), 'failing.ts');
    writeFileSync(
      file,
      [
        "import type { Client } from '@datocms/cma-client-node';",
        '',
        'export default async function (client: Client) {',
        "  throw new Error('boom');",
        '}',
        '',
      ].join('\n'),
    );

    const { stdout, error } = await api('cma:script', file);

    expect(error?.message).toMatch(/Script ".*failing\.ts" failed/);
    expect(stdout).toContain('boom');
  });

  it('refuses a script that does not pass validation', async () => {
    const file = join(makeTempDir(), 'invalid.ts');
    writeFileSync(file, 'export default async function (client: unknown) {}\n');

    const { error } = await api('cma:script', file);

    expect(error?.message).toContain('Script has structural issues');
    expect(error?.message).toContain("Explicit 'unknown' type");
  });
});

describe('cma:docs', () => {
  it('lists the actions of a resource', async () => {
    const { stdout, error } = await run(['cma:docs', 'roles']);

    expect(error).toBeUndefined();
    expect(stdout).toContain('# Available actions');
    expect(stdout).toContain('- instances (List all roles)');
  });

  it('describes an action of a resource', async () => {
    const { stdout, error } = await run(['cma:docs', 'roles', 'instances']);

    expect(error).toBeUndefined();
    expect(stdout).toContain('client.roles.list');
  });
});
