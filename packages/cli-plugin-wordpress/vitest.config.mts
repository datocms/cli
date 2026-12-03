import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // A test that uses `.only` fails the run, so it cannot hide other tests.
    allowOnly: false,
    // oclif writes its output with console.log. Vitest must not catch it, or
    // runCommand from @oclif/test gets no output.
    disableConsoleIntercept: true,
    // The import runs against live APIs and takes minutes.
    testTimeout: 200_000,
    hookTimeout: 200_000,
  },
});
