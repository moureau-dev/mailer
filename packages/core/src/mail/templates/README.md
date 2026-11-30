# templates

The template operations the dashboard and the command line use: validate what a
person typed, render it with the samples to be sure it works, then store it. A
source that does not render is never saved, so a typo cannot break a live send.
It also previews an unsaved source and reads, lists and deletes stored ones.

## Exports

- `MAX_SLUG_LENGTH`, `MAX_NAME_LENGTH`, `MAX_SUBJECT_LENGTH`, `MAX_SOURCE_BYTES`, `MAX_VARIABLES`
- `validateTemplateInput`, checks and tidies what a person typed
- `previewTemplate`, renders an unsaved source with the samples or given values
- `createTemplate`, validates, renders and stores a new template
- `updateTemplate`, validates, renders and replaces a template
- `deleteTemplate`, `getTemplate`, `getTemplateBySlug`, `listTemplates`

## Example

```ts
import { createTemplate, previewTemplate } from "@mailer/core/mail/templates";
import { createRenderer } from "@mailer/core/mail/render";

const renderer = createRenderer();
const preview = await previewTemplate({
  renderer,
  source,
  subject: "Hello {{name}}",
  variables: [{ name: "name", type: "string", required: true, sample: "Ada" }],
});
const created = await createTemplate({
  db,
  renderer,
  input: { slug: "welcome", name: "Welcome", subject: "Hello {{name}}", source, variables: [] },
  by: "user-1",
});
renderer.close();
```
