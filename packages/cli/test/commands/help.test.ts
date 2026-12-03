import { resolve } from 'node:path';
import { runCommand } from '@oclif/test';
import { describe, expect, it } from 'vitest';

// Vitest hides the caller from oclif, so oclif cannot find the package root by
// itself. Give the root to each command.
const root = resolve(import.meta.dirname, '../..');

describe('datocms', () => {
  it('lists the plugins topic in the help', async () => {
    const { stdout } = await runCommand('help', { root });
    expect(stdout).to.contain('plugins');
  });
});
