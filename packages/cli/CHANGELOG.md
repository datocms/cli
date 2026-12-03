# datocms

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

### Patch Changes

- 7e233d6: - `cma:script --timeout` now stops a script read from stdin. Before, the CLI said that it terminated the script, but the script continued to run. The script now runs in a single Node process that loads tsx (`node --import tsx`, which needs Node 18.19 or newer), not through `npx tsx`.
  - `environments:fork` onto an environment that already exists shows the "already exists" message again, with the suggestion to destroy it, instead of the raw API error.
  - `migrations:new --autogenerate` with an environment that does not exist names that environment, instead of saying `Environment "undefined" does not exist`.
- Updated dependencies [6e9ec38]
- Updated dependencies [a25a7ff]
- Updated dependencies [5f7a807]
  - @datocms/cli-utils@5.0.0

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

### Patch Changes

- Updated dependencies [76614b9]
  - @datocms/cli-utils@4.2.0
