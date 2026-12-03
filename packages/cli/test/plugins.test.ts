import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { root, run } from './helpers/run';

/**
 * @oclif/plugin-plugins installs, links and loads plugins. This links the
 * WordPress plugin of this repository, because installing from npm needs the
 * network and a published version.
 */

const wordpressPlugin = resolve(root, '..', 'cli-plugin-wordpress');

describe('a linked plugin', () => {
  it('can be linked, used and unlinked', async () => {
    const link = await run(['plugins:link', wordpressPlugin, '--no-install']);
    expect(link.error).toBeUndefined();

    const list = await run(['plugins']);
    expect(list.stdout).toContain('@datocms/cli-plugin-wordpress');
    expect(list.stdout).toContain('(link)');

    const available = await run(['plugins:available']);
    expect(available.result).toContainEqual(
      expect.objectContaining({
        package: '@datocms/cli-plugin-wordpress',
        installed: true,
      }),
    );

    const help = await run(['wordpress:import', '--help']);
    expect(help.error).toBeUndefined();
    expect(help.stdout).toContain('--wp-url');
    // The plugin gets the global flags from the shared base commands.
    expect(help.stdout).toContain('--api-token');

    const unlink = await run([
      'plugins:unlink',
      '@datocms/cli-plugin-wordpress',
    ]);
    expect(unlink.error).toBeUndefined();

    const after = await run(['wordpress:import', '--help']);
    expect(after.error?.message).toContain('wordpress:import not found');
  });
});
