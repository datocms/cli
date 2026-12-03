---
"datocms": patch
"@datocms/cli-utils": patch
"@datocms/cli-plugin-wordpress": patch
"@datocms/cli-plugin-contentful": patch
---

Give the correct help for an `INSUFFICIENT_PERMISSIONS` error. Before, the CLI said to check the permissions "in the DatoCMS dashboard" in each case. Now the help comes from the source of the token:

- A token from `--api-token` or from the environment: the CLI points to the API tokens in the settings of the project.
- A linked project (`datocms login`): the CLI names the two possible limits. The first is the role of your account in the project. The second is the level of access that you gave to the CLI, with the page of the dashboard that shows it.
