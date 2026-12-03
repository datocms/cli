import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterAll } from 'vitest';

/**
 * Vitest runs this file before each test file.
 *
 * The CLI reads and writes state outside the project: OAuth credentials (in
 * the home directory, through env-paths), linked and installed plugins (in the
 * oclif data directory), and the cma:script workspace. Without this file, the
 * tests would use the state of the person who runs them, and could change it.
 * Each test file gets a new, empty home directory instead, and runs in it.
 */

const home = mkdtempSync(join(tmpdir(), 'datocms-cli-test-'));

process.env.HOME = home;
process.env.XDG_CONFIG_HOME = join(home, '.config');
process.env.XDG_DATA_HOME = join(home, '.local', 'share');
process.env.XDG_CACHE_HOME = join(home, '.cache');

// oclif reads these before it reads the XDG variables.
process.env.DATOCMS_CONFIG_DIR = join(home, 'oclif-config');
process.env.DATOCMS_DATA_DIR = join(home, 'oclif-data');
process.env.DATOCMS_CACHE_DIR = join(home, 'oclif-cache');

// Do not ask the npm registry for a newer version of the CLI.
process.env.DATOCMS_SKIP_NEW_VERSION_CHECK = 'true';

// Do not send usage data from the tests. `telemetry.test.ts` removes this
// variable, and sets DATOCMS_TELEMETRY_DEBUG to print the events instead.
process.env.DATOCMS_TELEMETRY_DISABLED = 'true';

// cma:script installs packages with npm. Keep the npm download cache between
// runs, so that only the first run downloads them. It holds only copies of
// public packages, so it cannot change what a test sees.
process.env.npm_config_cache = resolve(
  __dirname,
  '../../../../node_modules/.cache/datocms-cli-test-npm',
);

// A token or a profile from the shell must not change which project a test
// uses.
for (const name of Object.keys(process.env)) {
  if (/^DATOCMS_.*(API_TOKEN|PROFILE|CONFIG_FILE)$/.test(name)) {
    delete process.env[name];
  }
}

for (const dir of [
  process.env.XDG_CONFIG_HOME,
  process.env.XDG_DATA_HOME,
  process.env.XDG_CACHE_HOME,
]) {
  mkdirSync(dir, { recursive: true });
}

// The CLI loads `.env.local` and `.env` from the current directory, and the
// developer may keep a real token there. Run from the empty home instead.
process.chdir(home);

afterAll(() => {
  rmSync(home, { recursive: true, force: true });
});
