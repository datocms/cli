# AGENTS.md

This file provides guidance to AI coding agents when working with code in this repository.

## Overview

This is the DatoCMS CLI - a monorepo containing CLI tools for managing DatoCMS projects, environments, and schemas. It includes:

- `datocms` (`packages/cli/`): Main CLI package with environment management, migrations, and maintenance commands
- `@datocms/cli` (`packages/cli-legacy/`): Legacy scoped alias that just depends on `datocms`
- `@datocms/cli-plugin-wordpress`: WordPress import functionality
- `@datocms/cli-plugin-contentful`: Contentful import functionality
- `@datocms/cli-utils`: Shared utilities and base commands

## Architecture

The packages live under `packages/` and are **npm workspaces**. **Turborepo** runs the builds, deriving the order from the dependencies between packages, and **Changesets** handles versioning and the changelogs.

### Key Components

**CLI Core (`packages/cli/`)**:
- Built on oclif framework for CLI command structure
- Commands organized by topic: `environments`, `migrations`, `maintenance`, `profile`
- Uses `environments-diff` utility for schema synchronization between environments
- Migration system with timestamped files in `migrations/` directory

**Plugin Architecture**:
- WordPress and Contentful plugins extend base functionality
- Both plugins follow similar patterns with step-based imports and validation
- Base command classes in `cli-utils` provide shared functionality

**Common Patterns**:
- All packages use TypeScript with strict configuration
- Commands extend base classes from `@datocms/cli-utils`
- API interactions through DatoCMS REST clients
- Step-based processing for complex operations (imports, migrations)
- The text faces of the brand (`[••]`) are in `packages/cli-utils/src/faces.ts`. `startSpinner` shows one while a task runs, and `this.logWithFace(message, name)` and `this.stopSpinnerWithFace(name)` play one at the end of the last line of a command: one time for each command at most, and only for a moment that matters. A face ends a full sentence, on the same line and in the same color: never put a face on a line of its own, or in the middle of a sentence. They show only to a person at a terminal, never with `--json`, in a pipe or in CI

## Development Commands

```bash
# Initial setup
npm install
npm run build

# Development workflow
npm run format     # Format and fix code with Biome
npm run lint       # Check code quality with Biome
npm run build      # Build all packages, in dependency order, via Turborepo
npm run test       # Run every package's tests via Turborepo

# Releasing
npx changeset        # Describe a change, in the PR that makes it
npm run release      # Build, test, version, publish, tag, release notes
npm run release:next # The same, under the `next` dist-tag
```

Changes worth mentioning in a release need a changeset committed alongside them
(`npx changeset`); see `.changeset/README.md`. Note that `changeset version`
runs no npm lifecycle hooks, so anything that used to hang off one — the
`oclif readme` regeneration, in particular — lives in `toolchain/release.mjs`,
which is this repo's `beforeCommit` hook into the shared
[`@datocms/release-toolchain`](https://github.com/datocms/release-toolchain).

### Individual Package Commands

Each package supports:
```bash
cd packages/cli
npm run build    # TypeScript compilation
npm run test     # Vitest tests
npm run prepack  # Build + generate oclif manifest
```

## Testing

- Uses **Vitest**, which runs the TypeScript tests directly
- Test files follow pattern `test/**/*.test.ts`
- Each package manages its own tests; `npm test` at the root runs them
  through Turborepo, after building what they depend on
- The WordPress and Contentful import suites, and `packages/cli/test/live/`,
  talk to live APIs and create real DatoCMS projects, which they delete
  afterwards. They need a `.env` at the root (see `.env.sample`) and, for
  WordPress, `docker compose up` in its package. `npm test` runs them, and so
  does `npm run release` — a release cannot be cut without that setup. Each
  prerequisite is checked in a `before` hook that says what is missing and how
  to fix it, so a misconfiguration fails as itself rather than as a 401 halfway
  through an import
- `packages/cli`'s tests run every command in-process with `@oclif/test`. Each
  test file gets an empty, temporary home directory and runs in it
  (`test/helpers/isolate.ts`), so the tests never see the stored login,
  installed plugins or `.env` of the person who runs them. The tests outside
  `test/live/` need no network or account
- The login endpoint allows 50 logins before it answers 429 for many hours,
  and all the test accounts share that limit. `packages/cli` logs in once for
  each run (`test/helpers/login.ts`), and only if the run includes a file from
  `test/live/`. To run the offline tests only:
  `npx vitest run --exclude 'test/live/**'` in `packages/cli`
- `@oclif/test` splits command arguments on spaces, so a test cannot pass an
  argument that contains a space
- A test that needs a real stdin or a real child process (`cma:script` with a
  script on stdin) starts the binary with `runBinary` from
  `test/helpers/run.ts`. That runs the compiled `lib/`, not `src/`: run
  `npm run build` before you run such a test on its own (`npm test` does it)

## Code Quality

- **Biome** for linting and formatting (configured in `biome.json`)
- **Husky** + **lint-staged** for pre-commit hooks
- TypeScript strict mode enabled
- Uses single quotes, space indentation
- Ignores generated `lib/` directories

## Telemetry

The `datocms` package sends one anonymous `command run` event to PostHog after
each command, from two oclif hooks (`packages/cli/src/hooks/`) that call
`packages/cli/src/utils/telemetry.ts`. The hooks also cover the commands of the
plugins.

- An event must contain no account, project or content data, and no value that
  the user typed. When you add a property, add it to the "Telemetry" section of
  `packages/cli/README.md` too
- Telemetry must never fail or slow a command: each function catches its own
  errors, and a detached child process sends the event
- A checkout of this repository sends nothing: the code finds the `src`
  directory, which the package on npm does not have. This covers the tests,
  `bin/dev` and `bin/run`. `test/telemetry.test.ts` uses
  `DATOCMS_TELEMETRY_DEBUG`, which prints the events to stderr and sends nothing
- The `std-env` package finds the CI service and the AI agent. Do not add a
  list of environment variables to this repository
- An error that the CLI raises with `this.error` gets a `code` option (for
  example `NO_API_TOKEN`). The event contains the code, never the message
- For an error, the event also contains `error_location`: the file and line of
  the first stack frame that is in one of our packages, as a path in the
  package. `error_type` is `CustomError` for an error class that JavaScript,
  oclif or the API client does not define, because a user script can name it

## Migration System

The CLI includes a migration system (`packages/cli/migrations/`) for schema changes:
- Timestamped migration files (format: `TIMESTAMP_description.ts`)
- Use `datocms migrations:new` to create new migrations
- Use `datocms migrations:run` to execute pending migrations