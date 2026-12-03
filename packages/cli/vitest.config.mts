import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // A test that uses `.only` fails the run, so it cannot hide other tests.
    allowOnly: false,
    // oclif writes its output with console.log. Vitest must not catch it, or
    // runCommand from @oclif/test gets no output.
    disableConsoleIntercept: true,
  },
});
