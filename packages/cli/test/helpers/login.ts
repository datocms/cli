import type { TestProject } from 'vitest/node';
import { buildTestDashboardClient } from '../../../../test-helpers/dashboardClient';

/**
 * Vitest runs this once, before it starts the test files.
 *
 * Each test file runs in its own process, and the login endpoint has a rate
 * limit. So log in here, once: the processes that Vitest starts after this
 * get DATOCMS_SESSION_ID, and `buildTestDashboardClient` uses it.
 *
 * Log in only if this run includes a file from `test/live/`. The rate limit
 * is small (50 logins, for all the accounts together), and the other tests
 * need no account: a run of the offline tests must not use it.
 *
 * Without credentials, do nothing: the offline tests can still run, and the
 * live tests fail with a message that says what is missing.
 */
export default async function setup(project: TestProject) {
  if (
    !process.env.DATOCMS_ACCOUNT_EMAIL ||
    !process.env.DATOCMS_ACCOUNT_PASSWORD
  ) {
    return;
  }

  // Vitest records the files of the run before it calls this function.
  const runsLiveTests = project.vitest.state
    .getPaths()
    .some((file) => /[\\/]test[\\/]live[\\/]/.test(file));

  if (!runsLiveTests) {
    return;
  }

  try {
    await buildTestDashboardClient();
  } catch (error) {
    // Vitest 5 does not show an error from this function: it prints only
    // "No test files found". Print the cause here.
    console.error('\nCould not log in to the DatoCMS test account:', error);
    throw error;
  }
}
