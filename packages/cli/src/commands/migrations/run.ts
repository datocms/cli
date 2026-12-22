import { access, readdir } from 'node:fs/promises';
import { dirname, join, relative, resolve } from 'node:path';
import { CmaClient, CmaClientCommand, oclif } from '@datocms/cli-utils';
import { require as tsxRequire } from 'tsx/cjs/api';

const MIGRATION_FILE_REGEXP = /^\d+.*\.(js|ts)$/;

export default class Command extends CmaClientCommand {
  static description = 'Run migration scripts that have not run yet';

  static flags = {
    source: oclif.Flags.string({
      description: 'Specify the environment to fork',
    }),
    destination: oclif.Flags.string({
      description: 'Specify the name of the new forked environment',
      exclusive: ['in-place'],
    }),
    'in-place': oclif.Flags.boolean({
      description:
        'Run the migrations in the --source environment, without forking',
      exclusive: ['destination'],
    }),
    'allow-primary': oclif.Flags.boolean({
      description:
        'Allow running migrations in-place on the primary environment. Only use for strictly additive migrations (no data/schema destruction): there is no rollback if the run fails partway through',
      dependsOn: ['in-place'],
    }),
    'dry-run': oclif.Flags.boolean({
      description:
        'Simulate the execution of the migrations, without making any actual change',
    }),
    'fast-fork': oclif.Flags.boolean({
      description:
        'Run a fast fork. A fast fork reduces processing time, but it also prevents writing to the source environment during the process',
      dependsOn: ['destination'],
    }),
    force: oclif.Flags.boolean({
      description:
        'Forces the start of a fast fork, even there are users currently editing records in the environment to copy',
      dependsOn: ['fast-fork'],
    }),
    'migrations-dir': oclif.Flags.string({
      description: 'Directory where script migrations are stored',
    }),
    'migrations-model': oclif.Flags.string({
      description: 'API key of the DatoCMS model used to store migration data',
    }),
    'migrations-tsconfig': oclif.Flags.string({
      description:
        'Path of the tsconfig.json to use to run TS migrations scripts',
    }),
  };

  private registeredTsNode?: boolean;

  async run(): Promise<{
    environmentId: string;
    runMigrationScripts: string[];
  }> {
    this.requireDatoProfileConfig();

    const preference = this.datoProfileConfig?.migrations;
    const parsed = await this.parse(Command);

    const {
      'dry-run': dryRun,
      'in-place': inPlace,
      'allow-primary': allowPrimary,
      'fast-fork': fastFork,
      force,
      source: sourceEnvId,
      destination: rawDestinationEnvId,
    } = parsed.flags;

    const migrationsDir = resolve(
      parsed.flags['migrations-dir'] ||
        (preference?.directory
          ? resolve(dirname(this.datoConfigPath), preference?.directory)
          : undefined) ||
        './migrations',
    );

    const migrationsModelApiKey =
      parsed.flags['migrations-model'] ||
      preference?.modelApiKey ||
      'schema_migration';

    const migrationsTsconfig =
      parsed.flags['migrations-tsconfig'] ||
      (preference?.tsconfig
        ? resolve(dirname(this.datoConfigPath), preference?.tsconfig)
        : undefined);

    try {
      await access(migrationsDir);
    } catch {
      this.error(`Directory "${migrationsDir}" does not exist`, {
        code: 'NO_MIGRATIONS_DIRECTORY',
      });
    }

    if (migrationsTsconfig) {
      try {
        await access(migrationsTsconfig);
      } catch {
        this.error(`File "${migrationsTsconfig}" does not exist`, {
          code: 'NO_MIGRATIONS_TSCONFIG',
        });
      }
    }

    const allEnvironments = await this.client.environments.list();

    const primaryEnv = allEnvironments.find((env) => env.meta.primary);

    const sourceEnv = sourceEnvId
      ? await this.client.environments.find(sourceEnvId)
      : primaryEnv;

    if (!sourceEnv) {
      this.error(
        `You have no permissions to access the "${
          sourceEnvId ? `"${sourceEnvId}"` : 'primary'
        }" environment`,
        { code: 'ENVIRONMENT_NOT_ACCESSIBLE' },
      );
    }

    let destinationEnvId = inPlace
      ? sourceEnv.id
      : rawDestinationEnvId || `${sourceEnv.id}-post-migrations`;

    const destinationIsPrimary =
      !!primaryEnv && primaryEnv.id === destinationEnvId;

    this.log(
      `Migrations will be ${
        dryRun ? 'simulated (dry run)' : 'run'
      } in "${destinationEnvId}" ${
        destinationIsPrimary ? 'primary' : 'sandbox'
      } environment`,
    );

    if (inPlace) {
      if (destinationIsPrimary) {
        if (!allowPrimary) {
          this.error(
            'Running migrations on primary environment is not allowed',
            {
              code: 'PRIMARY_ENVIRONMENT_NOT_ALLOWED',
              suggestions: [
                'The recommended workflow is to fork, run migrations on the sandbox, and then promote it.',
                'If your migration is strictly additive (no data or schema destruction) you can override this guard with --allow-primary. WARNING: there is no rollback if the run fails partway through — the primary environment may be left in a partially-migrated state.',
              ],
            },
          );
        }

        this.warn(
          'Running migrations in-place on the primary environment (--allow-primary). ' +
            'Ensure the migration is strictly additive: a failure partway through will leave primary in an inconsistent state with no automatic rollback.',
        );
      }
    } else {
      destinationEnvId = await this.forkEnvironment(
        sourceEnv,
        destinationEnvId,
        allEnvironments,
        dryRun,
        fastFork,
        force,
      );
    }

    const envClient = await this.buildClient({ environment: destinationEnvId });

    const migrationModel = await this.upsertMigrationModel(
      envClient,
      migrationsModelApiKey,
      dryRun,
    );

    const migrationScriptsToRun = await this.migrationScriptsToRun(
      migrationModel,
      envClient,
      migrationsDir,
    );

    const someMigrationScriptRequiresLegacyClient = migrationScriptsToRun.some(
      (s) => s.legacy,
    );

    let legacyEnvClient = null;

    if (someMigrationScriptRequiresLegacyClient) {
      const config = await this.buildBaseClientInitializationOptions();

      try {
        const libraryName = 'datocms-client';
        const { SiteClient } = await import(libraryName);
        legacyEnvClient = new SiteClient(config.apiToken, {
          environment: destinationEnvId,
        });
      } catch {
        this.error('Detected some migrations that require legacy client', {
          code: 'LEGACY_CLIENT_MISSING',
          suggestions: ['Please add the "datocms-client" NPM package'],
        });
      }
    }

    for (const migrationScript of migrationScriptsToRun) {
      // eslint-disable-next-line no-await-in-loop
      await this.runMigrationScript(
        migrationScript,
        envClient,
        legacyEnvClient,
        dryRun,
        migrationModel,
        migrationsDir,
        migrationsTsconfig,
      );
    }

    if (migrationScriptsToRun.length > 0 && !dryRun) {
      await this.logWithFace(
        `Successfully run ${migrationScriptsToRun.length} migration scripts`,
        'approved',
      );
    } else {
      this.log(
        migrationScriptsToRun.length === 0
          ? 'No new migration scripts to run, skipping operation'
          : `Successfully simulated ${migrationScriptsToRun.length} migration scripts (dry run, no changes were made)`,
      );
    }

    return {
      environmentId: destinationEnvId,
      runMigrationScripts: migrationScriptsToRun.map((s) => s.path),
    };
  }

  private async runMigrationScript(
    script: { filename: string; path: string; legacy: boolean },
    envClient: CmaClient.Client,
    legacyEnvClient: unknown,
    dryRun: boolean,
    migrationModel: CmaClient.ApiTypes.ItemType | null,
    migrationsDir: string,
    _migrationsTsconfig: string | undefined,
  ) {
    const relativePath = relative(migrationsDir, script.path);

    this.startSpinner(
      dryRun
        ? `Simulating migration "${relativePath}" (dry run)`
        : `Running migration "${relativePath}"`,
    );

    try {
      if (!dryRun) {
        const exportedThing = tsxRequire(script.path, __filename);

        const migration: (client: unknown) => Promise<void> | undefined =
          typeof exportedThing === 'function'
            ? exportedThing
            : 'default' in exportedThing &&
                typeof exportedThing.default === 'function'
              ? exportedThing.default
              : undefined;

        if (!migration) {
          this.error('The script does not export a valid migration function', {
            code: 'NO_MIGRATION_FUNCTION',
          });
        }

        try {
          await migration(script.legacy ? legacyEnvClient : envClient);
        } catch (e) {
          this.stopSpinnerWithFailure();

          if (e instanceof Error) {
            this.log();
            this.log('----');
            this.log(e.stack);
            this.log('----');
            this.log();
          }

          this.error(`Migration "${relativePath}" failed`, {
            code: 'MIGRATION_FAILED',
          });
        }
      }

      if (!dryRun && migrationModel) {
        await envClient.items.create({
          item_type: migrationModel,
          name: relativePath,
        });
      }

      this.stopSpinner();
    } catch (e) {
      this.stopSpinnerWithFailure();
      throw e;
    }
  }

  private async migrationScriptsToRun(
    migrationModel: CmaClient.ApiTypes.ItemType | null,
    envClient: CmaClient.Client,
    migrationsDir: string,
  ) {
    const alreadyRunMigrations = migrationModel
      ? await this.fetchAlreadyRunMigrationScripts(envClient, migrationModel)
      : [];

    const allMigrationScripts = (await readdir(migrationsDir))
      .filter((file) => file.match(MIGRATION_FILE_REGEXP))
      .map((file) => ({
        filename: file,
        path: join(migrationsDir, file),
        legacy: false,
      }));

    let allLegacyMigrationScripts: Array<{
      filename: string;
      path: string;
      legacy: boolean;
    }> = [];

    try {
      const legacyMigrationsDir = join(migrationsDir, 'legacyClient');
      await access(legacyMigrationsDir);

      allLegacyMigrationScripts = (await readdir(legacyMigrationsDir))
        .filter((file) => file.match(MIGRATION_FILE_REGEXP))
        .map((file) => ({
          filename: file,
          path: join(legacyMigrationsDir, file),
          legacy: true,
        }));
    } catch {}

    return [...allMigrationScripts, ...allLegacyMigrationScripts]
      .sort((a, b) => a.filename.localeCompare(b.filename))
      .filter((script) => !alreadyRunMigrations.includes(script.filename));
  }

  private async forkEnvironment(
    sourceEnv: CmaClient.ApiTypes.Environment,
    destinationEnvId: string,
    allEnvironments: CmaClient.ApiTypes.Environment[],
    dryRun: boolean,
    fastFork: boolean,
    force: boolean,
  ) {
    try {
      this.startSpinner(
        `Creating a fork of "${
          sourceEnv.id
        }" environment called "${destinationEnvId}"${
          dryRun ? ' (dry run, skipped)' : ''
        }`,
      );

      const existingEnvironment = allEnvironments.find(
        (env) => env.id === destinationEnvId,
      );

      if (existingEnvironment) {
        this.error(`Environment "${destinationEnvId}" already exists`, {
          code: 'ENVIRONMENT_ALREADY_EXISTS',
          suggestions: [
            `To execute the migrations inside the existing environment, run "${this.config.bin} migrations:run --source=${destinationEnvId} --in-place"`,
            `To delete the environment, run "${this.config.bin} environments:destroy ${destinationEnvId}"`,
          ],
        });
      }

      if (!dryRun) {
        await this.client.environments.fork(
          sourceEnv.id,
          {
            id: destinationEnvId,
          },
          {
            fast: fastFork,
            force,
          },
        );
      }

      this.stopSpinner();

      return dryRun ? sourceEnv.id : destinationEnvId;
    } catch (e) {
      this.stopSpinnerWithFailure();

      if (
        e instanceof CmaClient.ApiError &&
        e.findError('ACTIVE_EDITING_SESSIONS')
      ) {
        this.error(
          'Cannot proceed with a fast fork of the environment, as some users are currently editing records',
          {
            code: 'ACTIVE_EDITING_SESSIONS',
            suggestions: ['To proceed anyway, use the --force flag'],
          },
        );
      }

      throw e;
    }
  }

  private async fetchAlreadyRunMigrationScripts(
    client: CmaClient.Client,
    model: CmaClient.ApiTypes.ItemType,
  ) {
    const migrationScripts: string[] = [];

    for await (const item of client.items.listPagedIterator({
      filter: { type: model.id },
    })) {
      migrationScripts.push(item.name as string);
    }

    return migrationScripts;
  }

  private async upsertMigrationModel(
    client: CmaClient.Client,
    migrationModelApiKey: string,
    dryRun: boolean,
  ): Promise<CmaClient.ApiTypes.ItemType | null> {
    try {
      return await client.itemTypes.find(migrationModelApiKey);
    } catch (e) {
      if (e instanceof CmaClient.ApiError && e.response.status === 404) {
        this.startSpinner(
          `Creating "${migrationModelApiKey}" model${
            dryRun ? ' (dry run, skipped)' : ''
          }`,
        );

        let migrationItemType: CmaClient.ApiTypes.ItemType | null = null;

        try {
          if (!dryRun) {
            migrationItemType = await this.createMigrationModel(
              client,
              migrationModelApiKey,
            );
          }

          this.stopSpinner();
        } catch (e) {
          this.stopSpinnerWithFailure();

          // Stop here. Without the model, the CLI cannot record the scripts,
          // and the next run does them again.
          if (
            e instanceof CmaClient.ApiError &&
            e.findError('INSUFFICIENT_PERMISSIONS')
          ) {
            this.error(
              `Cannot create the "${migrationModelApiKey}" model, which keeps track of the migrations already run. No migration script was run`,
              {
                code: 'MIGRATIONS_MODEL_NOT_CREATED',
                suggestions: [
                  'Use credentials that can change the schema: run "datocms login", or use an API token whose role can edit models and fields',
                ],
              },
            );
          }

          throw e;
        }

        return migrationItemType;
      }

      throw e;
    }
  }

  private async createMigrationModel(
    client: CmaClient.Client,
    migrationModelApiKey: string,
  ): Promise<CmaClient.ApiTypes.ItemType> {
    const model = await client.itemTypes.create(
      {
        name: 'Schema migration',
        api_key: migrationModelApiKey,
        draft_mode_active: false,
      },
      { skip_menu_item_creation: true },
    );

    try {
      await client.fields.create(model.id, {
        label: 'Migration file name',
        api_key: 'name',
        field_type: 'string',
        validators: {
          required: {},
        },
      });
    } catch (e) {
      // Delete the new model. If it stays without its field, the next run
      // finds it, does the scripts, and then cannot record them.
      // If the deletion fails too, keep the first error.
      await client.itemTypes.destroy(model.id).catch(() => {});
      throw e;
    }

    return model;
  }
}
