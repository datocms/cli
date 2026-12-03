import { resolve } from 'node:path';
import { CmaClient } from '@datocms/cli-utils';
import type { Client } from '@datocms/dashboard-client';
import { runCommand } from '@oclif/test';
import type { Document } from 'datocms-structured-text-utils';
import get from 'lodash/get';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  buildTestDashboardClient,
  createTestSite,
  destroyTestSite,
} from '../../../test-helpers/dashboardClient';
import { requireEnv } from '../../../test-helpers/preflight';
import { waitForMuxPlaybackId } from '../../../test-helpers/waitForMuxPlaybackId';
import type { UploadData } from '../src/utils/item-create-helpers';

interface BlogPostType extends CmaClient.ApiTypes.Item {
  author: CmaClient.ApiTypes.ItemIdentity | null;
  title: { 'en-US': string | null; it?: string | null };
  hero_image: UploadData | null;
  gallery: UploadData[] | [];
}
interface AuthorType extends CmaClient.ApiTypes.Item {
  name: string;
}
interface LandingPageType extends CmaClient.ApiTypes.Item {
  title: string;
  latest_posts: CmaClient.ApiTypes.ItemIdentity | null;
  content: Document;
}

// Vitest hides the caller from oclif, so oclif cannot find the package root by
// itself. Give the root to each command.
const root = resolve(import.meta.dirname, '..');

describe('Import from Contentful', () => {
  let dashboardClient: Client;
  let siteId: string | undefined;

  beforeAll(async () => {
    requireEnv(
      'DATOCMS_ACCOUNT_EMAIL',
      'DATOCMS_ACCOUNT_PASSWORD',
      'CONTENTFUL_TOKEN',
    );

    dashboardClient = await buildTestDashboardClient();
  });

  afterAll(async () => {
    await destroyTestSite(dashboardClient, siteId);
  });

  it('works', async () => {
    const site = await createTestSite(
      dashboardClient,
      'Contentful import test',
    );
    siteId = site.id;

    const datoApiToken = site.access_token!;
    process.env.DATOCMS_API_TOKEN = datoApiToken;
    const client = CmaClient.buildClient({
      apiToken: datoApiToken,
    });

    // ========= SKIP CONTENT ==================

    const { error: skipContentError } = await runCommand(
      `contentful:import --contentful-token=${process.env.CONTENTFUL_TOKEN} --contentful-space-id=h8ccnsgl3udu --autoconfirm --only-content-type=landingPage --skip-content`,
      { root },
    );

    if (skipContentError) {
      console.error('Skip content import error:', skipContentError.message);
    }

    const skipContentModels = await client.itemTypes.list();
    expect(skipContentModels.length).to.eq(1);

    const skipContentItems = await client.items.list();
    expect(skipContentItems.length).to.eq(0);

    // ========= IMPORT FULL PROJECT ==================

    const { error } = await runCommand(
      `contentful:import --contentful-token=${process.env.CONTENTFUL_TOKEN} --contentful-space-id=h8ccnsgl3udu --autoconfirm`,
      { root },
    );

    if (error) {
      console.error('Importer error:', error.message);
    }

    const createdSite = await client.site.find();
    expect(createdSite.locales).to.have.all.members(['en-US', 'it']);

    // =================== MODELS ===================
    const models = await client.itemTypes.list();
    expect(models.length).to.eq(4);

    const blogPostModel = models.find((m) => m.api_key === 'blog_post_model');
    expect(blogPostModel).to.exist;

    const landingModel = models.find((m) => m.api_key === 'landing_page_model');
    expect(landingModel).to.exist;

    const authorModel = models.find((m) => m.api_key === 'person_model');
    expect(authorModel).to.exist;

    const assetBlock = models.find((m) => m.modular_block);
    expect(assetBlock?.api_key).to.eq('structured_text_asset');

    if (!(blogPostModel && landingModel && authorModel && assetBlock)) {
      return;
    }

    // =================== FIELDS ===================

    const blogPostFields = await client.fields.list(blogPostModel.id);

    const authorLinkField = blogPostFields.find(
      (f: CmaClient.ApiTypes.Field) => f.field_type === 'link',
    );
    const postValidators = authorLinkField?.validators.item_item_type as Record<
      'item_types',
      CmaClient.ApiTypes.ItemTypeIdentity[]
    >;
    expect(postValidators.item_types).to.have.all.members([authorModel.id]);

    const landingFields = await client.fields.list(landingModel.id);
    const landingRichTextField = landingFields.find(
      (f: CmaClient.ApiTypes.Field) => f.field_type === 'structured_text',
    );
    const landingLinkedModels = landingRichTextField?.validators
      .structured_text_blocks as Record<
      'item_types',
      CmaClient.ApiTypes.ItemTypeIdentity[]
    >;
    expect(landingLinkedModels.item_types).to.have.all.members([assetBlock.id]);

    const floatField = blogPostFields.find(
      (f: CmaClient.ApiTypes.Field) => f.field_type === 'float',
    );
    expect(floatField?.validators).to.deep.equal({
      number_range: { min: 0.5 },
    });

    const integerField = blogPostFields.find(
      (f: CmaClient.ApiTypes.Field) => f.field_type === 'integer',
    );
    expect(integerField?.validators).to.deep.equal({
      number_range: { min: 1, max: 200 },
    });

    const dateField = blogPostFields.find(
      (f: CmaClient.ApiTypes.Field) => f.field_type === 'date_time',
    );
    expect(dateField?.validators).to.deep.equal({
      required: {},
      date_time_range: {
        min: '2022-06-01T01:00:00+01:00',
        max: '2026-06-01T01:00:00+01:00',
      },
    });

    const assetField = blogPostFields.find(
      (f: CmaClient.ApiTypes.Field) => f.field_type === 'file',
    );

    expect(assetField?.validators).to.deep.equal({
      file_size: {
        max_unit: 'B',
        max_value: 104857600,
        min_unit: 'B',
        min_value: 1,
      },
      required: {},
    });

    const galleryField = blogPostFields.find(
      (f: CmaClient.ApiTypes.Field) => f.field_type === 'gallery',
    );
    expect(galleryField?.validators).to.deep.equal({
      size: { min: 1, max: 3 },
    });

    // =================== ASSETS ===================

    const uploads = await client.uploads.list();
    expect(uploads.length).to.eq(3);

    const computerImage = uploads.find(
      (u) => u.default_field_metadata.title['en-US'] === 'Computer',
    );
    expect(computerImage).to.exist;

    expect(computerImage!.default_field_metadata.alt['en-US']).to.eq(
      'Computer pixel',
    );
    expect(computerImage!.default_field_metadata.title.it).to.eq(
      'Computer ITA',
    );

    const video = uploads.find((u) => u.format === 'mp4');
    expect(video).to.exist;

    expect(video!.default_field_metadata.title['en-US']).to.eq('beach video');
    expect((await waitForMuxPlaybackId(client, video!.id)).mux_playback_id).to
      .not.be.null;

    // =================== RECORDS ===================

    const blogPostArticles = (await client.items.list({
      filter: { type: blogPostModel.api_key },
      version: 'current',
    })) as BlogPostType[];

    expect(blogPostArticles.length).to.eq(2);

    const unpublishedArticle = blogPostArticles.find(
      (a) => a.slug === 'static',
    );

    expect(unpublishedArticle?.meta.created_at).to.eq(
      '2026-01-16T10:50:37.536+00:00',
    );
    expect(unpublishedArticle?.meta.first_published_at).to.eq(
      '2026-01-16T10:57:16.631+00:00',
    );
    expect(unpublishedArticle?.meta.status).to.eq('draft');
    expect(unpublishedArticle?.title).to.have.own.property('en-US');
    expect(unpublishedArticle?.title?.['en-US']).to.eq(
      'Static sites are great',
    );
    expect(unpublishedArticle?.title).to.have.own.property('it');
    expect(unpublishedArticle?.title?.it).to.eq('');

    const publishedArticle = blogPostArticles.find((a) => a.slug === 'hello');

    expect(publishedArticle?.meta.created_at).to.eq(
      '2026-01-16T10:51:47.834+00:00',
    );
    expect(publishedArticle?.meta.first_published_at).to.eq(
      '2026-01-16T10:55:20.882+00:00',
    );
    expect(publishedArticle?.meta.status).to.eq('published');
    expect(publishedArticle?.title.it).to.eq('Ciao Mondo!');
    expect(publishedArticle?.hero_image?.upload_id).to.eq(computerImage?.id);
    expect(publishedArticle?.number).to.eq(1.4);
    expect(publishedArticle?.integer).to.eq(12);
    expect(publishedArticle?.tags).to.eq('general, javascript');
    expect(publishedArticle?.gallery[0].upload_id).to.eq(video?.id);
    expect(publishedArticle?.location).to.deep.equal({
      latitude: 52.52,
      longitude: 13.40495,
    });
    expect(publishedArticle?.body).to.include(`${computerImage?.url}`);

    // =================== LINKS ===================
    const authors = (await client.items.list({
      filter: { type: authorModel.api_key },
      version: 'current',
    })) as AuthorType[];

    const author = authors[0];
    expect(publishedArticle?.author).to.eq(author.id);
    expect(unpublishedArticle?.author).to.eq(author.id);
    expect(unpublishedArticle?.hero_image?.upload_id).to.eq(computerImage?.id);
    expect(
      unpublishedArticle?.gallery.map((i) => i.upload_id),
    ).to.have.all.members([computerImage?.id, video?.id]);

    const landings = (await client.items.list({
      filter: { type: landingModel.api_key },
      version: 'current',
    })) as LandingPageType[];

    const landing = landings[0];
    expect(landing?.latest_posts).to.have.all.members([
      publishedArticle?.id,
      unpublishedArticle?.id,
    ]);

    // =================== STRUCTURED TEXT ===================

    const content = landing?.content.document.children;

    const expectedHeading = get(content, '[0]');
    expect(expectedHeading).to.deep.equal({
      type: 'heading',
      level: 1,
      children: [
        {
          type: 'span',
          value: 'Lorem Ipsum',
        },
      ],
    });

    const expectedParagraph = get(content, '[1]');
    expect(expectedParagraph).to.deep.equal({
      type: 'paragraph',
      children: [
        {
          type: 'span',
          marks: ['strong'],
          value: 'Lorem ipsum,',
        },
        {
          type: 'span',
          marks: ['emphasis'],
          value: ' et dolore magna aliqua',
        },
      ],
    });

    const expectedInlineItem = get(content, '[2]');
    expect(expectedInlineItem).to.deep.equal({
      type: 'paragraph',
      children: [
        {
          item: publishedArticle?.id,
          type: 'inlineItem',
        },
      ],
    });

    const expectedCode = get(content, '[3]');
    expect(expectedCode).to.deep.equal({
      code: 'const foo = "bar";',
      type: 'code',
    });

    const expectedInlineLink = get(content, '[4]');
    expect(expectedInlineLink).to.deep.equal({
      type: 'paragraph',
      children: [
        {
          type: 'span',
          value: 'Duis aute irure dolor ',
        },
        {
          item: author.id,
          type: 'itemLink',
          children: [
            {
              type: 'span',
              value: 'in reprehenderit',
            },
          ],
        },
        {
          type: 'span',
          value:
            ' in voluptate velit esse cillum dolore eu fugiat nulla pariatur. ',
        },
      ],
    });

    expect(get(content, '[5].type')).to.eq('block');

    const expectedBlockquote = get(content, '[6]');
    expect(expectedBlockquote).to.deep.equal({
      type: 'blockquote',
      children: [
        {
          type: 'paragraph',
          children: [
            {
              type: 'span',
              value:
                'Excepteur sint occaecat cupidatat non proident, sunt in culpa qui officia deserunt mollit anim id est laborum. ',
            },
          ],
        },
      ],
    });

    const expectedAuthorInline = get(content, '[7]');
    expect(expectedAuthorInline).to.deep.equal({
      type: 'paragraph',
      children: [
        {
          item: author.id,
          type: 'inlineItem',
        },
      ],
    });

    expect(get(content, '[8].type')).to.eq('thematicBreak');

    const expectedLinkToAsset = get(content, '[9]');
    expect(expectedLinkToAsset).to.deep.equal({
      type: 'paragraph',
      children: [
        {
          url: computerImage?.url,
          type: 'link',
          children: [
            {
              type: 'span',
              value: 'Asset hyperlink',
            },
          ],
        },
      ],
    });

    const expectedList = get(content, '[10]');
    expect(expectedList).to.deep.equal({
      type: 'list',
      style: 'numbered',
      children: [
        {
          type: 'listItem',
          children: [
            {
              type: 'paragraph',
              children: [
                {
                  type: 'span',
                  value:
                    'Sed do eiusmod tempor incididunt ut labore et dolore magna aliqua. ',
                },
              ],
            },
          ],
        },
        {
          type: 'listItem',
          children: [
            {
              type: 'paragraph',
              children: [
                {
                  type: 'span',
                  value:
                    'Ut enim ad minim veniam, quis nostrud exercitation ullamco laboris nisi ut aliquip ex ea commodo consequat. ',
                },
              ],
            },
          ],
        },
      ],
    });

    expect(landing.meta.status).to.eq('updated');
  });
});
