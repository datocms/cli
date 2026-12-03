import type { Client } from '@datocms/dashboard-client';
import { afterAll, beforeAll } from 'vitest';
import {
  buildTestDashboardClient,
  createTestSite,
  destroyTestSite,
} from '../../../../test-helpers/dashboardClient';
import { requireEnv } from '../../../../test-helpers/preflight';

export type TestProject = {
  /** The ID of the project. */
  siteId: string;
  /** A full-access CMA token for the project. */
  apiToken: string;
  /** A client of the account API, logged in to the test account. */
  dashboardClient: Client;
};

/**
 * Makes a new, empty DatoCMS project before the tests of the file, and deletes
 * it after them. Call it at the top level of a test file. The returned object
 * gets its values when the `beforeAll` hook runs.
 */
export function useTestProject(name: string): TestProject {
  const project = {} as TestProject;

  beforeAll(async () => {
    requireEnv('DATOCMS_ACCOUNT_EMAIL', 'DATOCMS_ACCOUNT_PASSWORD');

    project.dashboardClient = await buildTestDashboardClient();

    const site = await createTestSite(project.dashboardClient, name);

    project.siteId = site.id;
    project.apiToken = site.access_token!;
  });

  afterAll(async () => {
    await destroyTestSite(project.dashboardClient, project.siteId);
  });

  return project;
}
