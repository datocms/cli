import { appendFileSync, existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import {
  ApiError,
  type Client,
  type ClientConfigOptions,
  LogLevel,
  buildClient,
} from '@datocms/cma-client-node';
import {
  ApiError as DashboardApiError,
  buildClient as buildDashboardClient,
} from '@datocms/dashboard-client';
import { Flags } from '@oclif/core';
import { fetch as ponyfillFetch } from '@whatwg-node/fetch';
import chalk from 'chalk';
import { readCredentials } from './credentials';
import { DatoProfileConfigCommand } from './dato-profile-config-command';

const fetchFn = typeof fetch === 'undefined' ? ponyfillFetch : fetch;

export const logLevelMap = {
  NONE: LogLevel.NONE,
  BASIC: LogLevel.BASIC,
  BODY: LogLevel.BODY,
  BODY_AND_HEADERS: LogLevel.BODY_AND_HEADERS,
} as const;

export type LogLevelFlagEnum = keyof typeof logLevelMap;
export const logLevelOptions = Object.keys(logLevelMap) as LogLevelFlagEnum[];

export type LogLevelModeEnum = 'stdout' | 'file' | 'directory';
export const logLevelModes = ['stdout', 'file', 'directory'];

/**
 * Where the CLI found the API token. The permissions of the token have a
 * different origin for each source, thus the help for a permission error is
 * different too.
 */
type ApiTokenSource =
  | { type: 'flag' }
  | { type: 'linkedProject' }
  | { type: 'env'; name: string };

const AUTHORIZED_APPLICATIONS_URL =
  'https://dashboard.datocms.com/account/applications';

export abstract class CmaClientCommand extends DatoProfileConfigCommand {
  static baseFlags = {
    ...DatoProfileConfigCommand.baseFlags,
    'api-token': Flags.string({
      description: 'Specify a custom API key to access a DatoCMS project',
      helpGroup: 'GLOBAL',
    }),
    'log-level': Flags.custom<LogLevelFlagEnum>({
      options: logLevelOptions,
      description: 'Level of logging for performed API calls',
      helpGroup: 'GLOBAL',
    })(),
    'log-mode': Flags.custom<LogLevelModeEnum>({
      options: logLevelModes,
      description: 'Where logged output should be written to',
      helpGroup: 'GLOBAL',
    })(),
    'base-url': Flags.string({ hidden: true }),
  };

  protected client!: Client;

  private apiTokenSource?: ApiTokenSource;

  protected async init(): Promise<void> {
    await super.init();

    this.client = await this.buildClient();
  }

  protected async buildBaseClientInitializationOptions(): Promise<
    Partial<ClientConfigOptions> & {
      apiToken: string;
    }
  > {
    const defaultEnvName =
      this.profileId === 'default'
        ? 'DATOCMS_API_TOKEN'
        : `DATOCMS_${this.profileId.toUpperCase()}_PROFILE_API_TOKEN`;

    const apiTokenEnvName =
      this.datoProfileConfig?.apiTokenEnvName || defaultEnvName;

    const { flags } = await this.parse(this.ctor as typeof CmaClientCommand);

    let apiToken = flags['api-token'];
    let apiTokenSource: ApiTokenSource | undefined = apiToken
      ? { type: 'flag' }
      : undefined;

    const baseUrl = flags['base-url'] || this.datoProfileConfig?.baseUrl;

    const logLevelCode = flags['log-level'] || this.datoProfileConfig?.logLevel;

    const logMode = flags['log-mode'] || this.datoProfileConfig?.logMode;

    const logLevel =
      flags.json || flags.output || !logLevelCode
        ? LogLevel.NONE
        : logLevelMap[logLevelCode];

    if (!apiToken && this.datoProfileConfig?.siteId) {
      apiToken = await this.resolveTokenFromSiteId(
        this.datoProfileConfig.siteId,
        this.datoProfileConfig.organizationId,
      );

      if (apiToken) {
        apiTokenSource = { type: 'linkedProject' };
      }
    }

    if (!apiToken) {
      apiToken = process.env[apiTokenEnvName];

      if (apiToken) {
        apiTokenSource = { type: 'env', name: apiTokenEnvName };
      }
    }

    if (!apiToken) {
      this.error('Cannot find an API token to use to call DatoCMS', {
        code: 'NO_API_TOKEN',
        suggestions: [
          `The API token to use is determined by looking at:
* The --api-token flag
* The ${apiTokenEnvName} environment variable (we look inside .env.local and .env too)
* A linked project via "datocms link" (requires "datocms login" first)`,
        ],
      });
    }

    this.apiTokenSource = apiTokenSource;

    return {
      apiToken,
      baseUrl,
      logLevel,
      logFn: (message) => {
        if (logMode === 'directory') {
          // every message starts with '[<API-CALL-SEQUENTIAL-INTEGER>] ...'
          const match = message.match(/^\[([^\]]+)\]/);

          if (!match) {
            return;
          }

          const sequentialInteger = match[1];
          const logDir = './api-calls';
          const logFileName = join(logDir, `${sequentialInteger}.log`);

          // Ensure the directory exists
          if (!existsSync(logDir)) {
            mkdirSync(logDir, { recursive: true });
          }

          appendFileSync(logFileName, `${message}\n`, {
            encoding: 'utf8',
          });
        } else if (logMode === 'file') {
          appendFileSync('./api-calls.log', `${message}\n`, {
            encoding: 'utf8',
          });
        } else {
          this.log(chalk.gray(message));
        }
      },
    };
  }

  protected async buildClient(
    config: Partial<ClientConfigOptions> = {},
  ): Promise<Client> {
    return buildClient({
      ...(await this.buildBaseClientInitializationOptions()),
      ...config,
      fetchFn,
    });
  }

  private async resolveTokenFromSiteId(
    siteId: string,
    organizationId?: string,
  ): Promise<string | undefined> {
    const credentials = await readCredentials();

    if (!credentials) {
      this.error('Project is linked but no OAuth credentials found.', {
        code: 'NOT_LOGGED_IN',
        suggestions: [
          'Run "datocms login" to authenticate',
          'Use --api-token to provide a token directly',
        ],
      });
    }

    const dashboardClient = buildDashboardClient({
      apiToken: credentials.apiToken,
      ...(credentials.dashboardBaseUrl
        ? { baseUrl: credentials.dashboardBaseUrl }
        : {}),
      ...(organizationId ? { organization: organizationId } : {}),
    });

    try {
      const site = await dashboardClient.sites.find(siteId);

      if (!site.access_token) {
        this.error(
          `Could not retrieve an API token for project "${site.name}" (ID: ${siteId}). You may not have access to this project.`,
          { code: 'NO_PROJECT_API_TOKEN' },
        );
      }

      return site.access_token;
    } catch (error) {
      if (
        error instanceof DashboardApiError &&
        error.findError('INVALID_AUTHORIZATION_HEADER')
      ) {
        this.error('Your OAuth token is invalid or has been revoked.', {
          code: 'INVALID_OAUTH_TOKEN',
          suggestions: [
            'Run "datocms login" to re-authenticate',
            'Use --api-token to provide a token directly',
          ],
        });
      }

      this.error(
        `Could not access linked project (ID: ${siteId}). Possible causes:\n  - The project has been deleted or moved to a different organization\n  - Your OAuth permissions have changed and you no longer have access to this project`,
        {
          code: 'LINKED_PROJECT_NOT_ACCESSIBLE',
          suggestions: [
            'Run "datocms login" to re-authenticate with updated permissions',
            'Run "datocms link" to re-link to a project',
            'Use --api-token to provide a token directly',
          ],
        },
      );
    }
  }

  protected explainError(err: Error): void {
    if (!(err instanceof ApiError)) {
      return;
    }

    if (err.findError('INVALID_AUTHORIZATION_HEADER')) {
      // Keep the code of the API error. The telemetry event contains
      // the code, and never the message.
      this.error('Invalid API token', {
        code: 'INVALID_AUTHORIZATION_HEADER',
        suggestions: [
          'Run "datocms login" to re-authenticate',
          'Use --api-token to provide a valid token',
        ],
      });
    }

    if (err.findError('INSUFFICIENT_PERMISSIONS')) {
      this.explainInsufficientPermissions();
    }
  }

  /**
   * The API error does not say which limit refused the operation. Thus give
   * each limit that applies to the source of the token, and say where the
   * user can change it. Roles and API tokens are in the settings of the
   * project. The level of access of the CLI is in the account dashboard.
   */
  private explainInsufficientPermissions(): never {
    const code = 'INSUFFICIENT_PERMISSIONS';

    if (this.apiTokenSource?.type === 'linkedProject') {
      // The token of a linked project has the role of the account in the
      // project. The level of access that the account gave to the CLI at
      // login can decrease that role.
      this.error(
        'Your DatoCMS account does not have the necessary permission to perform the operation in this project',
        {
          code,
          suggestions: [
            'Your role in the project can be the limit: ask an administrator of the project for a role with more permissions (Project settings > Collaborators, or Roles)',
            `The level of access that you gave to the CLI can be the limit: see it at ${AUTHORIZED_APPLICATIONS_URL}, and run "datocms login" again to select a different level`,
            'Use --api-token to provide a token with the required permissions',
          ],
        },
      );
    }

    this.error(
      'The API token does not have the necessary permission to perform the operation',
      {
        code,
        suggestions: [
          'Give the token a role with more permissions in the settings of the project (Project settings > API tokens)',
          this.apiTokenSource?.type === 'env'
            ? `Put a token with the required permissions in ${this.apiTokenSource.name}, or use --api-token`
            : 'Use --api-token to provide a token with the required permissions',
        ],
      },
    );
  }
}
