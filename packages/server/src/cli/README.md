# cli

The commands a person or a script runs without the server: managing API keys,
sending an email, rendering a template and pruning the send log. Each command
is a thin call into core behind one entry point, `runCommand`, which returns
the process exit code. `serve` is routed by the program entry point, not here.

- `ParsedArgs`, the words, valued flags and switches of one command line.
- `parseArgs`, splits arguments into positionals, flags and switches.
- `parsePairs`, turns `name=value` pairs into an object.
- `CliIo`, where a command writes its output and errors.
- `CliFactories`, the renderer and transport a test replaces.
- `USAGE`, the usage text.
- `runCommand`, runs one command and returns `0`, `1` or `2`.

```ts
import { runCommand } from "./cli";

const code = await runCommand({
  argv: ["keys", "create", "ci"],
  env: process.env,
});
```
