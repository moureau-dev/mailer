import { join } from "node:path";
import type { SitePaths } from "../../types.ts";

/** The file a public address names, as a response, or null when the address is not one of the site's. */

const HTML = "text/html; charset=utf-8";
const FOREVER = "public, max-age=31536000, immutable";
const SHORT = "public, max-age=3600";
const PAGE = "no-cache";

/** Whether a path segment is a plain file name that cannot leave its folder. */
function isName(name: string): boolean {
  if (name === "" || name === "." || name === ".." || name.startsWith(".")) return false;
  return !name.includes("/") && !name.includes("\\") && !name.includes("\0");
}

/** A file of the site, or null when it is not there. */
async function file({
  path,
  cache,
  type,
}: {
  path: string;
  cache: string;
  type?: string;
}): Promise<Response | null> {
  const body = Bun.file(path);
  if (!(await body.exists())) return null;
  return new Response(body, {
    headers: { "content-type": type ?? body.type, "cache-control": cache },
  });
}

/**
 * The response for an address that names a file of the landing or the client,
 * or null for anything else, such as the API, `/health` or `/llms.txt`.
 */
export async function siteResponse({
  pathname,
  paths,
}: {
  pathname: string;
  paths: SitePaths;
}): Promise<Response | null> {
  let address: string;
  try {
    address = decodeURIComponent(pathname);
  } catch {
    return null;
  }

  if (address === "/" || address === "/not-invited" || address === "/not-invited/") {
    const name = address === "/" ? "index.html" : "not-invited/index.html";
    return file({ path: join(paths.landing, name), cache: PAGE, type: HTML });
  }

  if (address.startsWith("/assets/")) {
    const name = address.slice("/assets/".length);
    if (!isName(name)) return null;
    return file({ path: join(paths.landing, "assets", name), cache: FOREVER });
  }

  if (address.startsWith("/app/assets/")) {
    const name = address.slice("/app/assets/".length);
    if (!isName(name)) return null;
    return file({ path: join(paths.client, name), cache: FOREVER });
  }

  if (address.startsWith("/app/fonts/")) {
    const name = address.slice("/app/fonts/".length);
    if (!isName(name)) return null;
    return file({ path: join(paths.client, "fonts", name), cache: FOREVER });
  }

  if (address === "/app/icon.svg") {
    return file({ path: join(paths.client, "icon.svg"), cache: SHORT });
  }

  if (address === "/app" || address === "/app/" || address.startsWith("/app/")) {
    return file({ path: join(paths.client, "index.html"), cache: PAGE, type: HTML });
  }

  return null;
}
