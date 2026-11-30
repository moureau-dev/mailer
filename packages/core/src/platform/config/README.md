# config

Reads the environment once and hands back a validated `Config`. Every problem is
collected, so a misconfigured deploy reports all its bad variables at once.
Commands ask for the sections they need and get an error when one is missing.

- `ENV_VARIABLES` - every environment variable the mailer reads.
- `ConfigError` - thrown when the environment is not usable; `variables` names
  each variable at fault.
- `loadConfig` - parses the environment into a `Config`.

```ts
import { loadConfig } from "@mailer/core/platform/config";

const config = loadConfig({ needs: ["smtp"] });
```
