import { cpSync, mkdirSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";

/**
 * Builds the package that goes to npm: one ESM file, one CommonJS file, and the
 * type declarations of this package alone. The SDK is typed against the server
 * while it is written, but nothing of the server may reach what is published,
 * so the build fails if a declaration still points outside the package.
 */

const root = join(import.meta.dir, "..");
const dist = join(root, "dist");
const types = join(root, ".types");

function run(cmd: string[]): void {
  const result = Bun.spawnSync({ cmd, cwd: root, stdout: "inherit", stderr: "inherit" });
  if (result.exitCode !== 0) throw new Error(`${cmd.join(" ")} failed with exit code ${result.exitCode}`);
}

rmSync(dist, { recursive: true, force: true });
rmSync(types, { recursive: true, force: true });
mkdirSync(dist, { recursive: true });

const bundle = ["bunx", "esbuild", "src/index.ts", "--bundle", "--minify", "--sourcemap", "--platform=neutral"];
run([...bundle, "--main-fields=module,main", "--format=esm", "--outfile=dist/index.js"]);
run([...bundle, "--main-fields=main,module", "--format=cjs", "--outfile=dist/index.cjs"]);

// The compiler follows the server's types to check the SDK against them, and
// writes declarations for everything it reads. Only this package's are kept.
run(["bunx", "tsc", "-p", "tsconfig.build.json"]);
const emitted = join(types, "packages", "sdk-js", "src");
for (const name of readdirSync(emitted)) {
  if (name.endsWith(".d.ts") && !name.endsWith(".test.d.ts")) cpSync(join(emitted, name), join(dist, name));
}
rmSync(types, { recursive: true, force: true });

const declarations = readdirSync(dist).filter((name) => name.endsWith(".d.ts"));
if (!declarations.includes("index.d.ts")) throw new Error("the build wrote no index.d.ts");
for (const name of declarations) {
  const text = readFileSync(join(dist, name), "utf8");
  for (const match of text.matchAll(/(?:from|import)\s*\(?\s*["']([^"']+)["']/g)) {
    const specifier = match[1] ?? "";
    if (!specifier.startsWith("./")) {
      throw new Error(`dist/${name} imports ${specifier}: the published types must stand alone`);
    }
  }
}

console.log(`wrote dist/ with ${declarations.join(", ")}`);
