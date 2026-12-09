<!--datocms-autoinclude-header start-->

<a href="https://www.datocms.com/"><picture><source media="(prefers-color-scheme: dark)" srcset="https://www.datocms.com/brand/datocms-wordmark-white.svg"><img src="https://www.datocms.com/brand/datocms-wordmark-dark.svg" height="24" alt="DatoCMS"></picture></a>

[Visit the DatoCMS homepage](https://www.datocms.com) or see [What is DatoCMS?](#what-is-datocms)

---

<!--datocms-autoinclude-header end-->

# DatoCMS CLI

DatoCMS CLI tool for managing DatoCMS projects, environments and schemas.

- [@datocms/cli](https://github.com/datocms/cli/tree/main/packages/cli): Main CLI package
- [@datocms/cli-plugin-wordpress](https://github.com/datocms/cli/tree/main/packages/cli-plugin-wordpress): CLI plugin to import WordPress websites into DatoCMS projects
- [@datocms/cli-plugin-contentful](https://github.com/datocms/cli/tree/main/packages/cli-plugin-contentful): CLI plugin to import Contentful spaces into DatoCMS projects

## Development

This is an npm-workspaces monorepo: `npm install` links the packages to each
other, and Turborepo derives the build order from their dependencies, so there
is nothing to bootstrap.

```
npm install
npm run build
npm test
```

`npm test` includes the WordPress and Contentful import suites, which talk to
live APIs: they need a `.env` at the root (copy `.env.sample`) and, for
WordPress, `docker compose up` in `packages/cli-plugin-wordpress`. Each suite
checks its prerequisites first and tells you which one is missing.

## Trying a change before it's released

Every push to a branch here publishes a preview of all the packages, which you
can run or install anywhere — no npm release, no `npm link`:

```
npx https://pkg.pr.new/datocms@<commit-sha> environments:list
npm i https://pkg.pr.new/@datocms/cli-plugin-wordpress@<commit-sha>
```

The exact URLs show up in the commit's check run on GitHub, and in a comment on
the pull request once there is one. Installing one preview pulls in the previews
of its siblings built from the same commit, so a change spanning several
packages can be tried as one coherent set.

Previews are throwaway: they are never published to npm, and the URL stops
resolving after a while. Never commit one to a `package.json` that ships.

## Releasing

Maintainers only. A release publishes the packages that changed, and gives them
all the same version number; the ones you didn't touch keep the version they
already had.

1. **Describe your change.** Run `npx changeset` in the same PR that makes the
   change: it asks which packages are affected and whether the bump is a
   patch/minor/major, then writes a small markdown file under `.changeset/`
   which you commit. `patch` is for bug fixes only; new API surface is
   `minor`. See [`.changeset/README.md`](.changeset/README.md).
2. **Release.** From an up-to-date, clean `main`, run `npm run release`.
   It builds and tests first, then applies the pending changesets (bumping the
   versions and writing the `CHANGELOG.md`s), regenerates the oclif command
   reference in the READMEs of the packages that moved, publishes to npm, and
   only then tags each of them `name@X.Y.Z`, pushes, and publishes one GitHub
   release per tag — its notes are the changelog entries changesets just wrote.

If a release is interrupted, **do not undo anything**: run `npm run release`
again. It detects that some package is still missing from the registry and
resumes the publish instead of starting a new release.

`npm run release:next` does the same under the `next` dist-tag, leaving
`latest` untouched; its GitHub releases are marked as prereleases, so they
don't become the repository's "Latest release" either.

The script is [`@datocms/release-toolchain`](https://github.com/datocms/release-toolchain),
shared with every other DatoCMS repository and pinned here by tag;
`toolchain/release.mjs` is the twenty lines that are only true here, where the
oclif command reference has to be regenerated between the version bump and the
release commit.

Releases up to v4.0.29 carried a single `vX.Y.Z` tag covering the whole repo.
Those tags stay where they are; new ones are per package, which is also what the
source links in the generated command reference now point at.

<!--datocms-autoinclude-footer start-->

---

# What is DatoCMS?

<a href="https://www.datocms.com/"><picture><source media="(prefers-color-scheme: dark)" srcset="https://www.datocms.com/brand/datocms-wordmark-white.svg"><img src="https://www.datocms.com/brand/datocms-wordmark-dark.svg" height="24" alt="DatoCMS"></picture></a>

[DatoCMS](https://www.datocms.com/) is a headless CMS for the modern web. Trusted by 25,000+ businesses, agencies, and individuals, it gives your team one place to manage content and ship it to any website, app, or device via API.

**New here?** [Get started](https://dashboard.datocms.com/signup) and read the [documentation](https://www.datocms.com/docs). Stuck? Ask the [community](https://community.datocms.com/). To see what’s new, read the [product updates](https://www.datocms.com/product-updates).

**Building with AI:** [agent skills](https://www.datocms.com/docs/agent-skills) turn coding assistants (Claude Code, Cursor) into expert DatoCMS developers, with full read and write access through the CLI. No local terminal? Use the [MCP server](https://www.datocms.com/docs/mcp-server).

**Talking to DatoCMS from code:**
- [Content Delivery API](https://www.datocms.com/docs/content-delivery-api) (CDA): the fast, read-only GraphQL API that your website or app uses to fetch published content.
- [Content Management API](https://www.datocms.com/docs/content-management-api) (CMA): the REST API that creates and updates content, models, and project settings, for scripts, migrations, and integrations.
- [CLI](https://www.datocms.com/docs/cli): the terminal tool for schema migrations, and for imports from Contentful and WordPress.

**Framework guides:** recipes that go from start to end for fetching content, rendering Structured Text, optimizing images and video, handling SEO, and setting up live preview with visual editing in [Next.js](https://www.datocms.com/docs/next-js), [Nuxt](https://www.datocms.com/docs/nuxt), [Svelte](https://www.datocms.com/docs/svelte), and [Astro](https://www.datocms.com/docs/astro).

**Want a head start?** Browse our [starter projects](https://www.datocms.com/starters): sites that are ready to deploy, for the popular frameworks.


<!--datocms-autoinclude-footer end-->
