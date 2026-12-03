---
"datocms": minor
"@datocms/cli-utils": minor
---

Collect anonymous usage data, to learn which commands and flags people use and where they fail.

- Each command sends one event: the command name, the names of the flags (never their values), the outcome, the duration, and the versions of the CLI, Node.js and the operating system. It contains no API token, no account or project identifier, and no content. The "Telemetry" section of the README has the full list.
- The first run prints a notice on stderr.
- To turn it off, run `datocms telemetry:disable`, or set `DATOCMS_TELEMETRY_DISABLED=1` or `DO_NOT_TRACK=1`. `datocms telemetry:status` shows the current state.
- The CLI never waits for the network: a separate process sends the event.
- Each error that the CLI raises now shows a code (for example `Code: NO_API_TOKEN`). `cma:call` shows the code of the API error.
