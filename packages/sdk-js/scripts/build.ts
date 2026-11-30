import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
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
// writes declarations for everything it reads. Only this package's one file is
// kept. It must import nothing: no server, and no sibling file either, since a
// relative import in a declaration resolves differently for `import` and for
// `require`.
run(["bunx", "tsc", "-p", "tsconfig.build.json"]);
const declaration = readFileSync(join(types, "packages", "sdk-js", "src", "index.d.ts"), "utf8");
rmSync(types, { recursive: true, force: true });

const imported = declaration.match(/(?:\bfrom|\bimport)\s*\(?\s*["']([^"']+)["']/);
if (imported) {
  throw new Error(`the declarations import ${imported[1]}: the published types must stand alone in one file`);
}
// The same declarations serve both entry points, under the name each one looks for.
writeFileSync(join(dist, "index.d.ts"), declaration);
writeFileSync(join(dist, "index.d.cts"), declaration);

console.log("wrote dist/ with index.js, index.cjs, index.d.ts and index.d.cts");
