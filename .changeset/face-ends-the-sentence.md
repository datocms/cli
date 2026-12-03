---
"datocms": patch
"@datocms/cli-utils": minor
"@datocms/cli-plugin-wordpress": patch
"@datocms/cli-plugin-contentful": patch
---

Put the text face at the end of the last line of a command, not on a line of its own.

- The face now ends the sentence, in the same color: `Login successful! Credentials saved. [•ᴗ•]/`, `Promoting environment "x"... done \\[^ᴗ^]/`. This is the rule of the website: a face comes after a full sentence, joined to its last word.
- `wordpress:import` and `contentful:import` end with a new line, `Import completed.`, which the face follows. This line also shows in a pipe and in CI.
- `@datocms/cli-utils`: `BaseCommand` has `logWithFace(message, name, style?)` and `stopSpinnerWithFace(name, message?)`, which replace `BaseCommand.playFace(name)`. `playFace` takes `text` and `style` options, the spinner has `stopWithFace`, and `saveDatoConfig` takes an optional face.
