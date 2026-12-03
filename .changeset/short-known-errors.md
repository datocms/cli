---
"datocms": patch
"@datocms/cli-utils": patch
"@datocms/cli-plugin-wordpress": patch
"@datocms/cli-plugin-contentful": patch
---

Show only the short message for an API error that the CLI explains (`INVALID_AUTHORIZATION_HEADER`, `INSUFFICIENT_PERMISSIONS`). Before, the full error object and its stack came first.

An error that the CLI does not explain is shorter too:

- An API error shows one time, on stderr, as an outline: the status, the request, then each error with its code, its details and the address of its documentation. The stack shows only with `DATOCMS_DEBUG=1`, and the message says so.
- Other errors show their stack one time, on stderr, as plain text.
- With `--json`, an error is now JSON on stdout (`{ "error": { "name", "message", "code", "errors" } }`). Before, stdout got a dump that was not JSON.
- Nothing about an error goes to stdout without `--json`.

The messages of the CLI have no exclamation marks now: `FAILED`, `Login successful.`, `An environment called "x" does not exist`.
