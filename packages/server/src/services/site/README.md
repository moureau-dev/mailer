# Site

The files the server hands out besides the API: the landing package's built pages and the
client's built single page. The client's routes all get its `index.html`, while its hashed
bundles, fonts and icon are served from the client's `dist` with long caches.

## Exports

- `siteResponse` - the response for an address, or `null` when the address is not one of
  the site's.

## Example

```ts
import { siteResponse } from "./services/site/index.ts";

const response = await siteResponse({
  pathname: "/app/templates",
  paths: { landing: "packages/landing/dist", client: "packages/client/dist", llms: "llms.txt" },
});
```
