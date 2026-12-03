import * as path from 'node:path';
import { CmaClient, CmaClientCommand, oclif } from '@datocms/cli-utils';
import JSON5 from 'json5';

type Resource = {
  jsonApiType: string;
  namespace: string;
  endpoints: Endpoint[];
};

type Endpoint = {
  name?: string; // Simple method name (only present if simpleMethodAvailable)
  rawName: string; // Raw method name (always present)
  method: string;
  comment: string;
  urlTemplate: string;
  urlPlaceholders?: UrlPlaceholder[];
  requestBodyType?: string;
  optionalRequestBody?: boolean;
  docUrl?: string;
};

type UrlPlaceholder = {
  variableName: string;
  isEntityId: boolean;
};

export default class Call extends CmaClientCommand {
  static description = 'Call any DatoCMS Content Management API method';

  static examples = [
    {
      description: 'List all roles',
      command: '<%= config.bin %> <%= command.id %> roles list',
    },
    {
      description: 'Find a specific role',
      command: '<%= config.bin %> <%= command.id %> roles find 123',
    },
    {
      description: 'Create a new role',
      command:
        '<%= config.bin %> <%= command.id %> roles create --data \'{name: "Editor", can_edit_site: true}\'',
    },
    {
      description: 'Update a role',
      command:
        '<%= config.bin %> <%= command.id %> roles update 123 --data \'{name: "Updated Name"}\'',
    },
    {
      description: 'Delete a role',
      command: '<%= config.bin %> <%= command.id %> roles destroy 123',
    },
    {
      description: 'List items with query parameters',
      command:
        '<%= config.bin %> <%= command.id %> items list --params \'{filter: {type: "blog_post"}}\'',
    },
    {
      description: 'Execute command in a specific environment',
      command:
        '<%= config.bin %> <%= command.id %> items list --environment my-environment',
    },
  ];

  static args = {
    resource: oclif.Args.string({
      description: 'The resource to call (e.g., items, itemTypes, etc.)',
      required: true,
    }),
    method: oclif.Args.string({
      description: 'The method to execute (e.g., list, find, create, etc.)',
      required: true,
    }),
  };

  static flags = {
    ...CmaClientCommand.flags,
    environment: oclif.Flags.string({
      char: 'e',
      description: 'Environment to execute the command in',
      required: false,
    }),
    data: oclif.Flags.string({
      description:
        'JSON/JSON5 string containing the request body data (for create/update operations)',
      required: false,
    }),
    params: oclif.Flags.string({
      description: 'JSON/JSON5 string containing query parameters',
      required: false,
    }),
    ...Object.fromEntries(
      // We'll dynamically add flags for URL placeholders during parsing
      [],
    ),
  };

  // Enable strict mode to false to allow dynamic flags
  static strict = false;

  static enableJsonFlag = true;

  async run(): Promise<void> {
    const { args, flags, argv } = await this.parse(Call);
    const positionalArgs = argv.slice(2) as string[]; // Skip resource and method
    const { environment } = flags;

    // Build client with specified environment (if provided)
    const client = await this.buildClient({ environment });

    const resources = this.loadResources();
    const resource = this.findResource(resources, args.resource);
    const { endpoint, methodName } = this.findEndpoint(resource, args.method);

    const urlPlaceholders = this.parseUrlPlaceholders(
      endpoint,
      positionalArgs,
      args,
    );
    const bodyData = this.parseRequestBody(endpoint, flags.data, args);
    const queryParams = this.parseQueryParams(flags.params);

    const result = await this.executeApiCall(
      client,
      resource,
      endpoint,
      methodName,
      urlPlaceholders,
      bodyData,
      queryParams,
    );

    this.log(JSON.stringify(result, null, 2));
  }

  private loadResources(): Resource[] {
    // Try direct path first, then via cli-utils (for monorepo)
    const pathGetters = [
      () => this.getResourcesPath('@datocms/cma-client/package.json'),
      () => this.getResourcesPathViaCliUtils(),
    ];

    for (const getPath of pathGetters) {
      try {
        const resourcesPath = getPath();
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        return require(resourcesPath);
      } catch {
        // Try next path
      }
    }

    this.error(
      'Could not load resources.json from @datocms/cma-client package',
      {
        code: 'RESOURCES_NOT_LOADED',
        suggestions: [
          'This might be an installation issue. Try running `npm install` again.',
        ],
      },
    );
  }

  private getResourcesPath(packagePath: string): string {
    const pkgPath = require.resolve(packagePath);
    return path.join(path.dirname(pkgPath), 'resources.json');
  }

  private getResourcesPathViaCliUtils(): string {
    const cliUtilsPath = require.resolve('@datocms/cli-utils/package.json');
    return path.join(
      path.dirname(cliUtilsPath),
      'node_modules',
      '@datocms',
      'cma-client',
      'resources.json',
    );
  }

  private findResource(resources: Resource[], userInput: string): Resource {
    const resource = resources.find((r) =>
      this.matchesResourceName(r, userInput),
    );

    if (!resource) {
      this.error(`Resource "${userInput}" not found.`, {
        code: 'RESOURCE_NOT_FOUND',
        suggestions: this.getResourceSuggestions(resources, userInput),
      });
    }

    return resource;
  }

  private findEndpoint(
    resource: Resource,
    methodName: string,
  ): { endpoint: Endpoint; methodName: string } {
    const normalizedInput = methodName.toLowerCase();

    // Try to match against both name (simple) and rawName (raw)
    const endpoint = resource.endpoints.find((e) =>
      this.matchesMethodName(e, normalizedInput),
    );

    if (!endpoint) {
      this.error(
        `Method "${methodName}" not found for resource "${resource.jsonApiType}".`,
        {
          code: 'METHOD_NOT_FOUND',
          suggestions: this.getMethodSuggestions(resource, methodName),
        },
      );
    }

    // Determine which method name matched (simple or raw)
    const matchedMethodName = this.getMatchedMethodName(
      endpoint,
      normalizedInput,
    );

    return { endpoint, methodName: matchedMethodName };
  }

  private matchesMethodName(
    endpoint: Endpoint,
    normalizedInput: string,
  ): boolean {
    return (
      endpoint.name?.toLowerCase() === normalizedInput ||
      endpoint.rawName.toLowerCase() === normalizedInput
    );
  }

  private getMatchedMethodName(
    endpoint: Endpoint,
    normalizedInput: string,
  ): string {
    return endpoint.name?.toLowerCase() === normalizedInput
      ? endpoint.name
      : endpoint.rawName;
  }

  private parseUrlPlaceholders(
    endpoint: Endpoint,
    positionalArgs: string[],
    args: { resource: string; method: string },
  ): Record<string, string> {
    const urlPlaceholders: Record<string, string> = {};

    const expectedPlaceholders = endpoint.urlPlaceholders?.length || 0;

    // Check for too many arguments
    if (positionalArgs.length > expectedPlaceholders) {
      const placeholderNames =
        expectedPlaceholders > 0
          ? endpoint
              .urlPlaceholders!.map((p) => `<${p.variableName}>`)
              .join(' ')
          : '';

      this.error(`Too many arguments for ${args.method} method`, {
        code: 'TOO_MANY_ARGUMENTS',
        suggestions: [
          `This method requires ${expectedPlaceholders} parameter(s)${
            expectedPlaceholders > 0
              ? `: ${endpoint
                  .urlPlaceholders!.map((p) => p.variableName)
                  .join(', ')}`
              : ''
          }`,
          `You provided ${
            positionalArgs.length
          } argument(s): ${positionalArgs.join(', ')}`,
          `Usage: ${this.config.bin} ${this.id} ${args.resource} ${
            args.method
          }${placeholderNames ? ` ${placeholderNames}` : ''}`,
        ],
      });
    }

    if (!endpoint.urlPlaceholders || endpoint.urlPlaceholders.length === 0) {
      return urlPlaceholders;
    }

    if (positionalArgs.length < endpoint.urlPlaceholders.length) {
      const placeholderNames = endpoint.urlPlaceholders
        .map((p) => `<${p.variableName}>`)
        .join(' ');

      const parameterList = endpoint.urlPlaceholders
        .map((p) => p.variableName)
        .join(', ');

      this.error(`Missing required parameters for ${args.method} method`, {
        code: 'MISSING_PARAMETERS',
        suggestions: [
          `This method requires ${endpoint.urlPlaceholders.length} parameter(s): ${parameterList}`,
          `Usage: ${this.config.bin} ${this.id} ${args.resource} ${args.method} ${placeholderNames}`,
        ],
      });
    }

    // Map positional arguments to URL placeholders
    for (let i = 0; i < endpoint.urlPlaceholders.length; i++) {
      const placeholder = endpoint.urlPlaceholders[i];
      const arg = positionalArgs[i];
      if (placeholder && typeof arg === 'string') {
        urlPlaceholders[placeholder.variableName] = arg;
      }
    }

    return urlPlaceholders;
  }

  private parseRequestBody(
    endpoint: Endpoint,
    dataFlag: string | undefined,
    args: { resource: string; method: string },
  ): unknown {
    const bodyData = dataFlag
      ? this.parseJsonFlag(dataFlag, '--data')
      : undefined;

    this.validateRequestBody(endpoint, dataFlag, args);

    return bodyData;
  }

  private parseJsonFlag(jsonString: string, flagName: string): unknown {
    try {
      return JSON5.parse(jsonString);
    } catch {
      this.error(`Invalid JSON/JSON5 in ${flagName} flag`, {
        code: 'INVALID_JSON',
        suggestions: [
          'Make sure your JSON/JSON5 is properly formatted',
          `Example: ${flagName} '{name: "My Item", value: 123}'`,
        ],
      });
    }
  }

  private validateRequestBody(
    endpoint: Endpoint,
    dataFlag: string | undefined,
    args: { resource: string; method: string },
  ): void {
    const acceptsBody = Boolean(endpoint.requestBodyType);
    const requiresBody = acceptsBody && !endpoint.optionalRequestBody;

    // User provided --data but endpoint doesn't accept it
    if (dataFlag && !acceptsBody) {
      this.error(
        `Method "${args.method}" does not accept a request body (--data flag).`,
        { code: 'UNEXPECTED_REQUEST_BODY' },
      );
    }

    // Endpoint requires --data but user didn't provide it
    if (requiresBody && !dataFlag) {
      this.error(
        `Method "${args.method}" requires a request body (--data flag).`,
        {
          code: 'MISSING_REQUEST_BODY',
          suggestions: [
            'Provide request body data using the --data flag',
            `Example: ${this.config.bin} ${this.id} ${args.resource} ${args.method} --data '{key: "value"}'`,
            ...(endpoint.docUrl ? [`See: ${endpoint.docUrl}`] : []),
          ],
        },
      );
    }
  }

  private parseQueryParams(
    paramsFlag: string | undefined,
  ): Record<string, unknown> {
    return paramsFlag
      ? (this.parseJsonFlag(paramsFlag, '--params') as Record<string, unknown>)
      : {};
  }

  private async executeApiCall(
    client: CmaClient.Client,
    resource: Resource,
    endpoint: Endpoint,
    methodName: string,
    urlPlaceholders: Record<string, string>,
    bodyData: unknown,
    queryParams: Record<string, unknown>,
  ): Promise<unknown> {
    const resourceClient = this.getResourceClient(client, resource);
    const method = this.getMethod(resourceClient, resource, methodName);
    const methodArgs = this.buildMethodArguments(
      endpoint,
      urlPlaceholders,
      bodyData,
      queryParams,
    );

    try {
      const boundMethod = (
        method as (...args: unknown[]) => Promise<unknown>
      ).bind(resourceClient);

      return await boundMethod(...methodArgs);
    } catch (error) {
      this.handleApiError(error, endpoint);
      throw error;
    }
  }

  private handleApiError(error: unknown, _endpoint: Endpoint): void {
    if (error instanceof CmaClient.ApiError) {
      // Keep the code of the API error. The telemetry event contains the
      // code, and never the message.
      const code = error.errors[0]?.attributes.code;

      this.error(`API Error: ${error.message}`, code ? { code } : {});
    }
  }

  private getResourceClient(
    client: CmaClient.Client,
    resource: Resource,
  ): Record<string, unknown> {
    const resourceClient = (client as unknown as Record<string, unknown>)[
      resource.namespace
    ];

    if (!resourceClient) {
      this.error(
        `Could not find client for resource "${resource.jsonApiType}".`,
        {
          code: 'RESOURCE_CLIENT_NOT_FOUND',
          suggestions: [
            `Expected client property: ${resource.namespace}`,
            'This might be an internal error. Please report this issue.',
          ],
        },
      );
    }

    return resourceClient as Record<string, unknown>;
  }

  private getMethod(
    resourceClient: Record<string, unknown>,
    resource: Resource,
    methodName: string,
  ): unknown {
    const method = resourceClient[methodName];

    if (typeof method !== 'function') {
      this.error(
        `Method "${methodName}" is not available on the ${resource.namespace} client.`,
        {
          code: 'METHOD_NOT_AVAILABLE',
          suggestions: [
            'This might be an internal error. Please report this issue.',
          ],
        },
      );
    }

    return method;
  }

  private buildMethodArguments(
    endpoint: Endpoint,
    urlPlaceholders: Record<string, string>,
    bodyData: unknown,
    queryParams: Record<string, unknown>,
  ): unknown[] {
    const methodArgs: unknown[] = [];

    // 1. Add URL placeholder values (if any)
    if (endpoint.urlPlaceholders && endpoint.urlPlaceholders.length > 0) {
      const placeholderValues = endpoint.urlPlaceholders.map(
        (p) => urlPlaceholders[p.variableName],
      );
      methodArgs.push(...placeholderValues);
    }

    // 2. Add request body (if endpoint accepts it)
    if (endpoint.requestBodyType) {
      methodArgs.push(bodyData);
    }

    // 3. Always add query parameters as last argument
    methodArgs.push(queryParams);

    return methodArgs;
  }

  /**
   * Check if a user input matches a resource name
   * Matches against both jsonApiType (e.g., "role", "item_type") and
   * namespace (e.g., "roles", "itemTypes")
   */
  private matchesResourceName(resource: Resource, userInput: string): boolean {
    const normalizedInput = this.normalizeString(userInput);
    return (
      this.normalizeString(resource.jsonApiType) === normalizedInput ||
      this.normalizeString(resource.namespace) === normalizedInput
    );
  }

  private normalizeString(str: string): string {
    return str.toLowerCase().replace(/[_-]/g, '');
  }

  /**
   * Get suggestions for similar resource names
   */
  private getResourceSuggestions(
    resources: Resource[],
    _input: string,
  ): string[] {
    const suggestions: string[] = ['Available resources:'];

    // Group by common prefixes
    const resourceNames = resources
      .map((r) => r.jsonApiType)
      .sort()
      .map((name) => `  - ${name}`)
      .slice(0, 20);

    return [...suggestions, ...resourceNames];
  }

  /**
   * Get suggestions for similar method names
   */
  private getMethodSuggestions(resource: Resource, _input: string): string[] {
    const suggestions: string[] = [
      `Available methods for ${resource.jsonApiType}:`,
    ];

    const methodNames = resource.endpoints
      .flatMap((e) => {
        const methods = [`  - ${e.rawName}: ${e.comment}`];
        // Include simple method name if available
        if (e.name) {
          methods.push(`  - ${e.name}: ${e.comment} (simple variant)`);
        }
        return methods;
      })
      .slice(0, 20);

    return [...suggestions, ...methodNames];
  }
}
