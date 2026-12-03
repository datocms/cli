import { buildClient } from '@datocms/cma-client-node';
import { beforeAll, describe, expect, it } from 'vitest';
import { useTestProject } from '../helpers/live';
import { runBinary } from '../helpers/run';

/**
 * cma:script in stdin mode, against a new DatoCMS project.
 *
 * In this mode the CLI checks the script, prepares its own npm workspace (in
 * the temporary home directory of this file), type-checks the script with tsc
 * and runs it in a child process. The tests run the real binary in a new
 * process, because the script comes from stdin and the child process writes to
 * the real stdout. The first test also installs the workspace, so it is slow.
 *
 * The tests in this file run in order, and each one starts from the state that
 * the one before it left.
 */

const project = useTestProject('CLI script test');

let articleModelId: string;

function script(source: string, ...args: string[]) {
  return runBinary(['cma:script', `--api-token=${project.apiToken}`, ...args], {
    input: source,
  });
}

function client(environment?: string) {
  return buildClient({ apiToken: project.apiToken, environment });
}

beforeAll(async () => {
  const article = await client().itemTypes.create({
    name: 'Article',
    api_key: 'article',
  });
  await client().fields.create(article, {
    label: 'Title',
    api_key: 'title',
    field_type: 'string',
  });
  articleModelId = article.id;
});

describe('cma:script with a script on stdin', () => {
  it('runs top-level code with the global client', async () => {
    const { code, stdout, stderr } = await script(
      'const models = await client.itemTypes.list();\n' +
        'console.log(JSON.stringify(models.map((model) => model.api_key)));\n',
    );

    expect(stderr).not.toContain('Error');
    expect(code).toBe(0);
    expect(stdout).toContain('["article"]');
  });

  it('types the records with the global Schema', async () => {
    const { code, stdout } = await script(
      `const item = await client.items.create<Schema.Article>({\n  item_type: { id: '${articleModelId}', type: 'item_type' },\n  title: 'Hello',\n});\nconsole.log(\`title=\${item.title}\`);\n`,
    );

    expect(code).toBe(0);
    expect(stdout).toContain('title=Hello');
  });

  it('refuses a script with a type error, before it runs', async () => {
    const { code, stdout, stderr } = await script(
      "await client.itemTypes.create({ name: 'Never', api_key: 42 });\n",
    );

    expect(code).not.toBe(0);
    expect(stdout).toContain('error TS');
    expect(stderr).toContain('Script failed TypeScript validation');

    const models = await client().itemTypes.list();
    expect(models.map((model) => model.api_key)).toEqual(['article']);
  });

  it('runs a script with a type error when validation is skipped', async () => {
    const { code, stdout } = await script(
      "const n: number = 'not a number' as any;\nconsole.log(`n=${n}`);\n",
      '--skip-validation',
    );

    expect(code).toBe(0);
    expect(stdout).toContain('n=not a number');
  });

  it('refuses a default export', async () => {
    const { code, stderr } = await script(
      'export default async function () {}\n',
    );

    expect(code).not.toBe(0);
    expect(stderr).toContain('stdin-mode requires plain top-level code');
  });

  it('refuses an import that is not allowed', async () => {
    const { code, stderr } = await script(
      "import { readFileSync } from 'node:fs';\nconsole.log(readFileSync);\n",
    );

    expect(code).not.toBe(0);
    expect(stderr).toContain('Imports outside the allowlist');
  });

  it('fails when the script throws', async () => {
    const { code, stderr } = await script("throw new Error('boom');\n");

    expect(code).not.toBe(0);
    expect(stderr).toContain('boom');
  });

  it('stops a script that runs longer than the timeout', async () => {
    const { code, stderr } = await script(
      'await new Promise((resolve) => setTimeout(resolve, 5_000));\n' +
        "await client.itemTypes.create({ name: 'Late', api_key: 'late' });\n",
      '--timeout=2',
    );

    expect(code).not.toBe(0);
    expect(stderr).toContain(
      'Script exceeded the timeout of 2 seconds and was terminated',
    );

    // The script must really stop, not only the CLI: give it the time to
    // reach the line that creates the model.
    await new Promise((resolve) => setTimeout(resolve, 8_000));

    const models = await client().itemTypes.list();
    expect(models.map((model) => model.api_key)).toEqual(['article']);
  });

  it('runs in the environment that --environment names', async () => {
    const [primary] = await client().environments.list();
    await client().environments.fork(primary!.id, { id: 'sandbox' });

    const { code } = await script(
      "await client.itemTypes.create({ name: 'Author', api_key: 'author' });\n",
      '--environment=sandbox',
    );

    expect(code).toBe(0);

    const sandboxModels = await client('sandbox').itemTypes.list();
    expect(sandboxModels.map((model) => model.api_key).sort()).toEqual([
      'article',
      'author',
    ]);

    const primaryModels = await client().itemTypes.list();
    expect(primaryModels.map((model) => model.api_key)).toEqual(['article']);
  });
});
