import { spawn } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { runCommand } from '@oclif/test';

/**
 * The root of the `datocms` package. Vitest hides the caller from oclif, so
 * oclif cannot find the root by itself.
 */
export const root = resolve(__dirname, '../..');

/** Runs a CLI command in this process, and captures its output. */
export function run(args: string | string[]) {
  return runCommand(args, { root });
}

/**
 * Runs the `datocms` binary in a new process, as a shell does: it gets `input`
 * on stdin, and it runs the compiled code in `lib/`, so build the package
 * first (`npm test` does). Use it when the test needs a real stdin, or a child
 * process that writes to the real stdout. The process gets the environment and
 * the current directory of the test.
 */
export function runBinary(
  args: string[],
  { input = '' }: { input?: string } = {},
): Promise<{ code: number | null; stdout: string; stderr: string }> {
  return new Promise((resolvePromise, reject) => {
    const child = spawn(process.execPath, [join(root, 'bin', 'run'), ...args], {
      env: process.env,
      stdio: ['pipe', 'pipe', 'pipe'],
    });

    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (chunk) => {
      stdout += chunk;
    });
    child.stderr.on('data', (chunk) => {
      stderr += chunk;
    });
    child.on('error', reject);
    child.on('close', (code) => resolvePromise({ code, stdout, stderr }));

    child.stdin.end(input);
  });
}

/**
 * Makes an empty directory for a test, and returns its path. It is inside the
 * home directory that `isolate.ts` makes, so it is deleted with it.
 */
export function makeTempDir(prefix = 'project-'): string {
  return mkdtempSync(join(process.env.HOME!, prefix));
}

/** Writes a `datocms.config.json` with these profiles, and returns its path. */
export function writeDatoConfig(
  dir: string,
  profiles: Record<string, unknown>,
): string {
  const path = join(dir, 'datocms.config.json');
  writeFileSync(path, JSON.stringify({ profiles }, null, 2));
  return path;
}
