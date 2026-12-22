import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { type Server, createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { makeTempDir, run, writeDatoConfig } from './helpers/run';

/** The request that the local API refuses, and the code of its error. */
type Refusal = { request: string; status: number; code: string };

/**
 * Starts a local API for a project that has no migrations model. It keeps the
 * list of the requests that it gets.
 */
async function fakeApi(refusal?: Refusal) {
  const requests: string[] = [];

  const server: Server = createServer((request, response) => {
    const path = request.url!.split('?')[0];
    const id = `${request.method} ${path}`;
    requests.push(id);

    const send = (status: number, body: unknown) => {
      response.writeHead(status, { 'content-type': 'application/json' });
      response.end(JSON.stringify(body));
    };

    const sendError = (status: number, code: string) =>
      send(status, {
        data: [{ id: 'x', type: 'api_error', attributes: { code } }],
      });

    if (id === refusal?.request) {
      sendError(refusal.status, refusal.code);
    } else if (id === 'GET /environments') {
      send(200, {
        data: [{ id: 'main', type: 'environment', meta: { primary: true } }],
      });
    } else if (id === 'GET /item-types/schema_migration') {
      sendError(404, 'NOT_FOUND');
    } else {
      send(200, { data: { id: '123', type: 'item_type', attributes: {} } });
    }
  });

  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve());
  });

  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

  return { server, requests, url };
}

/**
 * Makes a directory with one migration script. The script makes a marker file,
 * which shows that it ran.
 */
function migrationsProject() {
  const dir = makeTempDir();
  const migrationsDir = join(dir, 'migrations');
  const marker = join(dir, 'ran');

  mkdirSync(migrationsDir);
  writeFileSync(
    join(migrationsDir, '1_marker.js'),
    `module.exports = async () => require('node:fs').writeFileSync(${JSON.stringify(
      marker,
    )}, '');`,
  );

  const configFile = writeDatoConfig(dir, { default: {} });

  return { configFile, migrationsDir, marker };
}

describe('migrations:run without a migrations model', () => {
  let api: Awaited<ReturnType<typeof fakeApi>>;

  afterEach(() => {
    api.server.close();
  });

  const migrate = (
    { configFile, migrationsDir }: ReturnType<typeof migrationsProject>,
    ...flags: string[]
  ) =>
    run([
      'migrations:run',
      `--config-file=${configFile}`,
      '--api-token=xxx',
      `--base-url=${api.url}`,
      `--migrations-dir=${migrationsDir}`,
      '--in-place',
      '--allow-primary',
      ...flags,
    ]);

  it('runs no script when the creation of the model is refused', async () => {
    api = await fakeApi({
      request: 'POST /item-types',
      status: 401,
      code: 'INSUFFICIENT_PERMISSIONS',
    });
    const project = migrationsProject();

    const { error } = await migrate(project);

    expect(error).toMatchObject({ code: 'MIGRATIONS_MODEL_NOT_CREATED' });
    expect(existsSync(project.marker)).toBe(false);
  });

  it('deletes the model when the creation of its field fails', async () => {
    api = await fakeApi({
      request: 'POST /item-types/123/fields',
      status: 422,
      code: 'SOMETHING_ELSE',
    });
    const project = migrationsProject();

    const { error } = await migrate(project);

    // The cause stays visible.
    expect(error?.message).toContain('SOMETHING_ELSE');
    expect(api.requests).toContain('DELETE /item-types/123');
    expect(existsSync(project.marker)).toBe(false);
  });

  it('creates nothing and gives no error in a dry run', async () => {
    api = await fakeApi();
    const project = migrationsProject();

    const { error, result } = await migrate(project, '--dry-run');

    expect(error).toBeUndefined();
    expect(result).toMatchObject({
      runMigrationScripts: [join(project.migrationsDir, '1_marker.js')],
    });
    expect(api.requests).not.toContain('POST /item-types');
    expect(existsSync(project.marker)).toBe(false);
  });
});
