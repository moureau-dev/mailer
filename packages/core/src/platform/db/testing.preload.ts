// Loaded by `bun test` before every test file (see bunfig.toml). The temporary
// databases a file made are removed when it is done, since the test runner ends
// without the process's exit event.
import { afterAll } from "bun:test";
import { removeTemporaryDatabases } from "./testing.ts";

afterAll(removeTemporaryDatabases);
