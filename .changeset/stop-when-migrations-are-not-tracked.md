---
"datocms": patch
---

`migrations:run` now stops before it runs any script if it cannot create the model that keeps track of the migrations already run. Before, it ran the scripts without recording them, and the next run executed all of them again.
