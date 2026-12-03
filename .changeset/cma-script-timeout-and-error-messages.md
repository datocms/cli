---
"datocms": patch
---

- `cma:script --timeout` now stops a script read from stdin. Before, the CLI said that it terminated the script, but the script continued to run. The script now runs in a single Node process that loads tsx (`node --import tsx`, which needs Node 18.19 or newer), not through `npx tsx`.
- `environments:fork` onto an environment that already exists shows the "already exists" message again, with the suggestion to destroy it, instead of the raw API error.
- `migrations:new --autogenerate` with an environment that does not exist names that environment, instead of saying `Environment "undefined" does not exist`.
