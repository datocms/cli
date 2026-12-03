import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // A test that uses `.only` fails the run, so it cannot hide other tests.
    allowOnly: false,
    // oclif writes its output with console.log. Vitest must not catch it, or
    // runCommand from @oclif/test gets no output.
    disableConsoleIntercept: true,
    // Log in to the test account once, for all the test files.
    globalSetup: ['./test/helpers/login.ts'],
    // Each test file gets its own empty home directory.
    setupFiles: ['./test/helpers/isolate.ts'],
    // The tests in test/live/ create a DatoCMS project and call the real API.
    testTimeout: 200_000,
    hookTimeout: 200_000,
  },
});
