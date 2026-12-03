# @datocms/cli

## 5.0.0

### Major Changes

- 5f7a807: Require Node.js 22 or newer, and move to oclif 5.

  - Every package now needs Node.js 22.0.0 or newer. On Node.js 18 or 20, stay on version 4.
  - `@oclif/core` goes from 4 to 5. The bundled oclif plugins move to their versions for oclif 5: `plugin-help` 7, `plugin-plugins` 7, `plugin-autocomplete` 4, `plugin-not-found` 4 and `plugin-warn-if-update-available` 4. The commands, their flags and their output do not change.
  - Plugins that you installed with `datocms plugins:install`, including the WordPress and Contentful importers at version 4, continue to work.
  - `@datocms/cli-utils` moves `tty-table` from 4 to 7, which removes a moderate advisory in `csv-parse`.

### Patch Changes

- Updated dependencies [6e9ec38]
- Updated dependencies [a25a7ff]
- Updated dependencies [7e233d6]
- Updated dependencies [5f7a807]
  - datocms@5.0.0
