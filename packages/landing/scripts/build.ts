import { join } from "node:path";
import { buildSite } from "../src/build/index.ts";

const { pages, assets } = await buildSite({ outDir: join(import.meta.dir, "..", "dist") });
console.log(`wrote ${pages.join(", ")} with ${assets.stylesheet}`);
