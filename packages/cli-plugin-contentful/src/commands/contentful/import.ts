import {
  type CmaClient,
  CmaClientCommand,
  type LogLevelFlagEnum,
  oclif,
} from '@datocms/cli-utils';
import { Scheduler } from 'async-scheduler';
import type {
  Asset,
  ContentFields,
  ContentType,
  EditorInterface,
  Entry,
  Environment,
} from 'contentful-management';
import {
  Listr,
  type ListrRendererFactory,
  type ListrTaskWrapper,
} from 'listr2';
import AddValidations from '../../import/add-validations';
import DestroyDatoSchema from '../../import/destroy-dato-schema';
import ImportAssets from '../../import/import-assets';
import ImportFields from '../../import/import-fields';
import ImportModels from '../../import/import-models';
import ImportRecords from '../../import/import-records';
import { cfEnvironmentApi } from '../../utils/build-contentful-client';
import { getAll } from '../../utils/getAll';
import isArrayWithAtLeastOneElement from '../../utils/is-array-with-at-least-one-element';

export type StepOptions = {
  client: CmaClient.Client;
  cfEnvironmentApi: Environment;
  autoconfirm: boolean;
  ignoreErrors: boolean;
  skipContent: boolean;
  scheduler: Scheduler;
  ctx: Context;
  task: ListrTaskWrapper<Context, ListrRendererFactory>;
  importOnly: string[] | undefined;
};

export type Context = {
  itemTypesToDestroy: CmaClient.ApiTypes.ItemType[];
  datoItemTypes: CmaClient.ApiTypes.ItemType[];
  contentTypes: ContentType[];
  defaultLocale: string;
  assetBlockId: string;
  locales: [string, ...string[]];
  contentTypeIdToDatoItemType: {
    [k: ContentType['sys']['id']]: CmaClient.ApiTypes.ItemType;
  };
  contentTypeIdToDatoFields: {
    [key: ContentType['sys']['id']]: {
      [key: ContentFields['id']]: CmaClient.ApiTypes.Field;
    };
  };
  contentTypeIdToContentfulFields: {
    [key: ContentType['sys']['id']]: {
      [key: ContentFields['id']]: ContentFields;
    };
  };
  contentTypeIdToEditorInterface: {
    [key: ContentType['sys']['id']]: EditorInterface;
  };
  entriesWithLinkField: Entry[];
  entryIdToDatoItem: {
    [k: Entry['sys']['id']]: CmaClient.ApiTypes.Item;
  };
  uploadIdToDatoUploadInfo: {
    [key: Asset['sys']['id']]: {
      id: CmaClient.ApiTypes.UploadIdentity;
      url: string;
    } | null;
  };
  uploadUrlToDatoUploadUrl: Record<string, string>;
};
export default class ImportCommand extends CmaClientCommand {
  static description = 'Import a Contentful project into a DatoCMS project';

  static flags = {
    'contentful-token': oclif.Flags.string({
      description: 'Your Contentful project read-only API token',
    }),
    'contentful-space-id': oclif.Flags.string({
      description: 'Your Contentful project space ID',
    }),
    'contentful-environment': oclif.Flags.string({
      description: 'The environment you want to work with',
    }),
    autoconfirm: oclif.Flags.boolean({
      description:
        'Automatically enter an affirmative response to all confirmation prompts, enabling the command to execute without waiting for user confirmation, like forcing the destroy of existing Contentful schema models.',
    }),
    'ignore-errors': oclif.Flags.boolean({
      description: 'Ignore errors encountered during import',
    }),
    'log-level': oclif.Flags.custom<LogLevelFlagEnum>({
      options: ['NONE', 'BASIC', 'BODY', 'BODY_AND_HEADERS'],
      description: 'Level of logging to use for the profile',
    })(),
    'skip-content': oclif.Flags.boolean({
      description:
        'Exclusively import the schema (models) and ignore records and assets',
    }),
    'only-content-type': oclif.Flags.string({
      description:
        'Exclusively import the specified content types. Specify the content types you want to import with comma separated Contentful IDs - Example: blogPost,landingPage,author',
    }),
    concurrency: oclif.Flags.integer({
      description:
        'Specify the maximum number of operations to be run concurrently',
      default: 15,
    }),
  };

  protected cfEnvironmentApi!: Environment;
  protected datoSchema!: Record<string, string>;

  async run(): Promise<void> {
    const { flags } = await this.parse(ImportCommand);

    this.cfEnvironmentApi = await cfEnvironmentApi({
      contentfulToken: flags['contentful-token'],
      contentfulSpaceId: flags['contentful-space-id'],
      contentfulEnvironment: flags['contentful-environment'],
      logLevel: flags['log-level'],
      logFn: (await this.buildBaseClientInitializationOptions()).logFn,
    });

    const options: Omit<StepOptions, 'ctx' | 'task'> = {
      autoconfirm: flags.autoconfirm,
      ignoreErrors: flags['ignore-errors'],
      client: this.client,
      cfEnvironmentApi: this.cfEnvironmentApi,
      scheduler: new Scheduler(flags.concurrency),
      importOnly: flags['only-content-type']?.split(','),
      skipContent: flags['skip-content'],
    };

    const tasks = new Listr<Context>(
      [
        {
          title: 'Download Contentful schema',
          task: async (ctx, _task) => {
            const contentfulTypes = await getAll(
              this.cfEnvironmentApi.getContentTypes.bind(this.cfEnvironmentApi),
            );

            ctx.contentTypes = options.importOnly
              ? contentfulTypes.filter((type) =>
                  options.importOnly?.includes(type.sys.id),
                )
              : contentfulTypes;

            // We need EditorInterface API because some options in Contentful are just
            // an editor setting; i.e. the slug field
            ctx.contentTypeIdToEditorInterface = {};
            for (const contentType of ctx.contentTypes) {
              const editorInterface =
                await this.cfEnvironmentApi.getEditorInterfaceForContentType(
                  contentType.sys.id,
                );

              ctx.contentTypeIdToEditorInterface[contentType.sys.id] =
                editorInterface;
            }
          },
        },
        {
          title: 'Destroy existing Contentful schema from DatoCMS project',
          task: async (ctx, task) => {
            return new DestroyDatoSchema({ ...options, ctx, task }).task(
              ctx,
              task,
            );
          },
        },
        {
          title: 'Copy Contentful schema',
          task: async () => {
            return new Listr<Context>([
              {
                title: 'Set locales',
                task: async (ctx, _task) => {
                  const rawLocales = await getAll(
                    this.cfEnvironmentApi.getLocales.bind(
                      this.cfEnvironmentApi,
                    ),
                  );

                  if (!isArrayWithAtLeastOneElement(rawLocales)) {
                    throw new Error('This should not happen');
                  }

                  const defaultLocale = rawLocales.find(
                    (locale) => locale.default,
                  );

                  if (!defaultLocale) {
                    throw new Error('This should not happen');
                  }

                  ctx.defaultLocale = defaultLocale.code;

                  ctx.locales = rawLocales.map((locale) => locale.code) as [
                    string,
                    ...string[],
                  ];

                  await this.client.site.update({
                    locales: ctx.locales,
                  });
                },
              },
              {
                title: 'Import models from Contentful',
                task: async (ctx, task) => {
                  return new ImportModels({
                    ...options,
                    ctx,
                    task,
                  }).task(ctx, task);
                },
              },
              {
                title: 'Import fields from Contentful',
                task: async (ctx, task) => {
                  return new ImportFields({
                    ...options,
                    ctx,
                    task,
                  }).task(ctx, task);
                },
              },
            ]);
          },
        },
        {
          title: 'Import content from Contentful',
          task: async () => {
            return new Listr<Context>([
              {
                title: 'Import assets from Contentful',
                task: async (ctx, task) => {
                  return new ImportAssets({
                    ...options,
                    ctx,
                    task,
                  }).task(ctx, task);
                },
              },
              {
                title: 'Import records from Contentful',
                task: async (ctx, task) => {
                  return new ImportRecords({
                    ...options,
                    ctx,
                    task,
                  }).task();
                },
              },
            ]);
          },
          enabled: !flags['skip-content'],
        },
        {
          title: 'Add validations to fields',
          task: async (ctx, task) => {
            return new AddValidations({
              ...options,
              ctx,
              task,
            }).task(ctx, task);
          },
        },
      ],
      {
        rendererOptions: {
          collapse: false,
          showTimer: true,
          clearOutput: false,
          collapseErrors: false,
        },
      },
    );

    await tasks.run();
    await this.logWithFace('Import completed.', 'dance');
  }
}
