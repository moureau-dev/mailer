# variables

The rules for a template's declared variables: checking the declarations,
checking the values a send passes against them, and filling `{{name}}`
placeholders in a subject. It does no IO.

## Exports

- `validateDeclarations` refuses a list of declarations that is not usable.
- `checkValues` checks the values a send passes and returns what to render with.
- `sampleValues` gives the sample of each variable that has one.
- `placeholders` lists the placeholder names in a subject.
- `checkSubject` refuses a subject that names an undeclared variable.
- `interpolate` fills a subject's placeholders from the values.

## Example

```ts
import { checkValues, interpolate } from "@mailer/core/rules/variables";

const values = checkValues({ variables: template.variables, values: { name: "Ada" } });
const subject = interpolate({ subject: "Hello {{name}}", values });
```
