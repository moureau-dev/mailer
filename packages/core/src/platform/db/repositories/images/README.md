# images

The image gallery over the `images` table. A row starts pending until its file is confirmed in storage, and only ready images are listed for templates to point at.

- `ImagesRepository` stores, marks ready, updates, lists, deletes and prunes images.
- `NewImage` is what a new row is made from.
- `DEFAULT_IMAGE_PAGE_SIZE` is the page size a listing uses when it names none.
- `MAX_IMAGE_PAGE_SIZE` is the largest page a listing may ask for.

```ts
import { ImagesRepository } from "@mailer/core/platform/db";

const images = new ImagesRepository(handles);
const image = images.create({ image: { ... }, at: 1_700_000_000 });
images.markReady({ id: image.id, mimeType: "image/png", sizeBytes: 1024 });
const page = images.list({ search: "logo", page: 1 });
```
