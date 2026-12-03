# @datocms/cli-utils

## 5.0.0

### Major Changes

- 5f7a807: Require Node.js 22 or newer, and move to oclif 5.

  - Every package now needs Node.js 22.0.0 or newer. On Node.js 18 or 20, stay on version 4.
  - `@oclif/core` goes from 4 to 5. The bundled oclif plugins move to their versions for oclif 5: `plugin-help` 7, `plugin-plugins` 7, `plugin-autocomplete` 4, `plugin-not-found` 4 and `plugin-warn-if-update-available` 4. The commands, their flags and their output do not change.
  - Plugins that you installed with `datocms plugins:install`, including the WordPress and Contentful importers at version 4, continue to work.
  - `@datocms/cli-utils` moves `tty-table` from 4 to 7, which removes a moderate advisory in `csv-parse`.

### Minor Changes

- 6e9ec38: Collect anonymous usage data, to learn which commands and flags people use and where they fail.

  - Each command sends one event: the command name, the names of the flags (never their values), the outcome, the duration, and the versions of the CLI, Node.js and the operating system. It contains no API token, no account or project identifier, and no content. The "Telemetry" section of the README has the full list.
  - The first run prints a notice on stderr.
  - To turn it off, run `datocms telemetry:disable`, or set `DATOCMS_TELEMETRY_DISABLED=1` or `DO_NOT_TRACK=1`. `datocms telemetry:status` shows the current state.
  - The CLI never waits for the network: a separate process sends the event.
  - Each error that the CLI raises now shows a code (for example `Code: NO_API_TOKEN`). `cma:call` shows the code of the API error.

- a25a7ff: Show the DatoCMS text faces in the terminal.

  - While a task runs, a face moves its eyes next to the label (`Forking environment... [••]`). When the task stops, the line is `Forking environment... done`, as before.
  - A face plays one time at the end of `login`, `logout`, `link`, `environments:promote`, `maintenance:on`, `maintenance:off`, `migrations:run`, `wordpress:import` and `contentful:import`.
  - The first line of the main help (`datocms`, `datocms --help`) ends with `[••]`.
  - The faces show only to a person at a terminal. With `--json`, in a pipe or in CI, the output does not change. Set `DATOCMS_NO_FACES=1` to stop them.
  - `@datocms/cli-utils` exports `createFaceSpinner`, `playFace` and `facesEnabled`, and `BaseCommand` has a `playFace` method. `BaseCommand.startSpinner` takes only the label: the `status` and `opts` arguments, which no command used, are gone.

## 4.2.1

### Patch Changes

- 1fdbb5d: Add the `repository` field to the package manifest. It was the only package
  here without one, so npm had no link back to the source, and tooling that reads
  that field could not resolve the repository.

## 4.2.0

### Minor Changes

- 76614b9: Move to the 6.x DatoCMS clients, and drop the `default_field_metadata` encoder.

  `@datocms/cma-client` 6.0.0 made the simple `uploads` methods speak one
  `default_field_metadata` shape whatever the environment does: they convert the
  field-keyed shape the types describe into whatever the environment accepts on
  the way out, and back again on the way in. That is exactly the problem
  `buildDefaultFieldMetadataEncoder` was added to solve in 4.1.0, so it is gone
  from `@datocms/cli-utils` — the importers now build the field-keyed shape the
  types describe and hand it to `uploads.createFromUrl`, and the assertions read
  `default_field_metadata` back the same way.

  One consequence worth naming: the encoder asked the project which shape it
  spoke, once per import, with an extra `site.find()`. The client asks the same
  question, memoized per client and only when metadata is actually written, so
  the call has not moved so much as it has stopped being the importer's business.

  Anyone who imported `buildDefaultFieldMetadataEncoder` from `@datocms/cli-utils`
  directly should delete the call and pass the field-keyed shape straight through.

## 4.1.0

### Minor Changes

- 7ab4723: Fix asset imports failing with `422 INVALID_FORMAT` on every upload.

  An asset's `default_field_metadata` has two shapes on the wire, and which one a
  project accepts is a per-project setting rather than a version: projects created
  before the [Non-localized focal
  points](https://www.datocms.com/product-updates/non-localized-focal-points)
  update take it keyed by locale (`{ en: { alt, title } }`), while newer projects —
  and any project whose owner activated the one-way opt-in — take it keyed by
  field (`{ alt: { en }, title: { en } }`). Each refuses the other on write.

  Both importers hardcoded the locale-keyed shape, so no asset could be imported
  into a project that had opted in, which today includes every newly created one.
  They now ask the project, via the new `buildDefaultFieldMetadataEncoder` helper
  in `@datocms/cli-utils`, and send the shape it accepts.
