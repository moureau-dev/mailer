# images

The gallery: images that templates point at with `<Img src>`. A file lives in
storage (`platform/storage`), and the gallery keeps a row for it with its public
address, its size and type, its pixel size and its alt text.

An upload has two halves, because the browser sends the bytes straight to
storage:

1. `prepareUpload` checks what the browser says about the file, asks storage for
   a place to put it as the signed-in person, and records the image as
   `pending`. It answers with the address to send the bytes to.
2. `confirmUpload` looks at the file's public address and makes the image
   `ready` with what storage says it really is. A file that has not arrived is
   `UPLOAD_INCOMPLETE`, and can be confirmed again. A file that turns out not to
   be an allowed image is removed from the gallery and from storage.

Only `ready` images are listed. A row that stays `pending` for an hour is
deleted by `prunePendingUploads`.

## Exports

- `prepareUpload({ deps, request, sessionId, user })`, `confirmUpload({ deps, id, sessionId })`
- `listImages({ db, filter })` - one page, newest first, each with `usageCount`,
  the number of templates whose source mentions its address
- `getImage({ db, id })` - the image and those templates
- `updateImage({ db, id, alt })` - sets the alt text
- `deleteImage({ deps, id, sessionId })` - removes the row, then asks storage to
  delete the file as the caller; `fileDeleted` says whether it did, since
  storage deletes a file only for the person who uploaded it
- `prunePendingUploads({ db, now })`
- `ImageDeps`, `PENDING_UPLOAD_SECONDS`

Deleting an image whose file is deleted breaks it in every email already sent
with it, as well as in the templates that use it.

```ts
import { listImages } from "@mailer/core/mail/images";

const page = listImages({ db, filter: { search: "logo" } });
for (const image of page.items) console.log(image.url, image.usageCount);
```
