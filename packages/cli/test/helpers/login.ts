import { buildTestDashboardClient } from '../../../../test-helpers/dashboardClient';

/**
 * Vitest runs this once, before it starts the test files.
 *
 * Each test file runs in its own process, and the login endpoint has a rate
 * limit. So log in here, once: the processes that Vitest starts after this
 * get DATOCMS_SESSION_ID, and `buildTestDashboardClient` uses it.
 *
 * Without credentials, do nothing: the offline tests can still run, and the
 * live tests fail with a message that says what is missing.
 */
export default async function setup() {
  if (
    !process.env.DATOCMS_ACCOUNT_EMAIL ||
    !process.env.DATOCMS_ACCOUNT_PASSWORD
  ) {
    return;
  }

  await buildTestDashboardClient();
}
