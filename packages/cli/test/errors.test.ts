import { type Server, createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { saveCredentials } from '@datocms/cli-utils';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { makeTempDir, run, writeDatoConfig } from './helpers/run';

/** Starts a local API that answers each request with this API error. */
function fakeApi(status: number, code: string): Promise<Server> {
  const server = createServer((_request, response) => {
    response.writeHead(status, { 'content-type': 'application/json' });
    response.end(
      JSON.stringify({
        data: [
          {
            id: 'abc123',
            type: 'api_error',
            attributes: {
              code,
              details: { field: 'title', options: { min: 3 }, tags: ['a'] },
              doc_url: `https://example.com/errors#${code}`,
            },
          },
        ],
      }),
    );
  });

  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve(server));
  });
}

/** Starts a local Account API that gives this token for each project. */
function fakeAccountApi(accessToken: string): Promise<Server> {
  const server = createServer((_request, response) => {
    response.writeHead(200, { 'content-type': 'application/json' });
    response.end(
      JSON.stringify({
        data: {
          id: '123',
          type: 'site',
          attributes: { name: 'Project', access_token: accessToken },
        },
      }),
    );
  });

  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve(server));
  });
}

const urlOf = (server: Server) =>
  `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

describe('the errors of the API', () => {
  let forbidden: Server;
  let broken: Server;

  beforeAll(async () => {
    forbidden = await fakeApi(401, 'INSUFFICIENT_PERMISSIONS');
    broken = await fakeApi(422, 'SOMETHING_ELSE');
  });

  afterAll(() => {
    forbidden.close();
    broken.close();
  });

  it('shows only a short message for an error that we know', async () => {
    const { stdout, error } = await run([
      'maintenance:on',
      '--api-token=xxx',
      `--base-url=${urlOf(forbidden)}`,
    ]);

    expect(error?.message).toContain(
      'The API token does not have the necessary permission',
    );
    expect(stdout).not.toContain('ApiError');
    expect(stdout).not.toContain('stack');
  });

  it('sends the owner of a token to the API tokens of the project', async () => {
    const { error } = await run([
      'maintenance:on',
      '--api-token=xxx',
      `--base-url=${urlOf(forbidden)}`,
    ]);

    expect(JSON.stringify(error)).toContain('Project settings > API tokens');
    expect(JSON.stringify(error)).not.toContain('datocms login');
  });

  it('names the variable when the token comes from the environment', async () => {
    process.env.DATOCMS_API_TOKEN = 'xxx';

    try {
      const { error } = await run([
        'maintenance:on',
        `--base-url=${urlOf(forbidden)}`,
      ]);

      expect(error?.message).toContain('The API token does not have');
      expect(JSON.stringify(error)).toContain('in DATOCMS_API_TOKEN');
    } finally {
      // An assignment of `undefined` would put the text "undefined" in
      // the variable.
      Reflect.deleteProperty(process.env, 'DATOCMS_API_TOKEN');
    }
  });

  it('gives the role and the level of access for a linked project', async () => {
    const accountApi = await fakeAccountApi('xxx');

    try {
      await saveCredentials({
        apiToken: 'oauth',
        dashboardBaseUrl: urlOf(accountApi),
      });

      const configFile = writeDatoConfig(makeTempDir(), {
        default: { siteId: '123' },
      });

      const { error } = await run([
        'maintenance:on',
        `--config-file=${configFile}`,
        `--base-url=${urlOf(forbidden)}`,
      ]);

      expect(error?.message).toContain('Your DatoCMS account does not have');

      const suggestions = JSON.stringify(error);
      expect(suggestions).toContain(
        'Project settings > Collaborators, or Roles',
      );
      expect(suggestions).toContain(
        'https://dashboard.datocms.com/account/applications',
      );
      expect(suggestions).toContain('datocms login');
    } finally {
      accountApi.close();
    }
  });

  it('shows the message of an error that we do not know, with no stack', async () => {
    const { stdout, stderr, error } = await run([
      'maintenance:on',
      '--api-token=xxx',
      `--base-url=${urlOf(broken)}`,
    ]);

    expect(error?.message).toContain('SOMETHING_ELSE');
    expect(stdout).toBe('');
    expect(stderr).toContain(
      [
        'API error: 422 Unprocessable Entity',
        `PUT ${urlOf(broken)}/maintenance-mode/activate`,
        '',
        'SOMETHING_ELSE',
        '  field: title',
        '  options:',
        '    min: 3',
        '  tags:',
        '    - a',
        '  https://example.com/errors#SOMETHING_ELSE',
        '',
      ].join('\n'),
    );
    expect(stderr).toContain('DATOCMS_DEBUG=1');
    expect(stderr).not.toContain('    at ');
  });

  it('prints the error as JSON with --json', async () => {
    const { stdout } = await run([
      'maintenance:on',
      '--json',
      '--api-token=xxx',
      `--base-url=${urlOf(broken)}`,
    ]);

    const { error } = JSON.parse(stdout);

    expect(error.name).toBe('ApiError');
    expect(error.errors[0].attributes.code).toBe('SOMETHING_ELSE');
  });

  it('prints an error that we know as JSON with --json', async () => {
    const { stdout } = await run([
      'maintenance:on',
      '--json',
      '--api-token=xxx',
      `--base-url=${urlOf(forbidden)}`,
    ]);

    const { error } = JSON.parse(stdout);

    expect(error.code).toBe('INSUFFICIENT_PERMISSIONS');
    expect(error.message).toContain('necessary permission');
  });
});
