---
"datocms": minor
"@datocms/cli-utils": minor
"@datocms/cli-plugin-wordpress": minor
"@datocms/cli-plugin-contentful": minor
---

Show the DatoCMS text faces in the terminal.

- While a task runs, a face moves its eyes next to the label (`Forking environment... [••]`). When the task stops, the line is `Forking environment... done`, as before.
- A face plays one time at the end of `login`, `logout`, `link`, `environments:promote`, `maintenance:on`, `maintenance:off`, `migrations:run`, `wordpress:import` and `contentful:import`.
- The first line of the main help (`datocms`, `datocms --help`) ends with `[••]`.
- The faces show only to a person at a terminal. With `--json`, in a pipe or in CI, the output does not change. Set `DATOCMS_NO_FACES=1` to stop them.
- `@datocms/cli-utils` exports `createFaceSpinner`, `playFace` and `facesEnabled`, and `BaseCommand` has a `playFace` method. `BaseCommand.startSpinner` takes only the label: the `status` and `opts` arguments, which no command used, are gone.
