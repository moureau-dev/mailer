# storage

The one place the mailer talks to file storage. It asks Basebox's CDN for a
place to upload a file, looks at a public address to confirm a file arrived,
and deletes a file as the person who uploaded it. A second implementation keeps
everything in memory for the tests of other modules.

Exports:

- `UploadTicket` - a file's asset id, its short-lived upload address and its
  public address.
- `StoredObject` - the MIME type and size storage reports for a file.
- `Storage` - `requestUpload`, `stat` and `remove`.
- `baseboxStorage({ publicKey, baseUrl?, fetch? })` - storage on Basebox's CDN.
  `stat` asks for the file with a GET and drops the body unread, because the
  CDN answers a HEAD without the file's length.
- `MemoryStorage` - storage in memory, with `put` to play the browser's part.

```ts
import { baseboxStorage } from "@mailer/core/platform/storage";

const storage = baseboxStorage({ publicKey: process.env.BB_ANON_KEY! });
const ticket = await storage.requestUpload({
  sessionId,
  filename: "logo.png",
  mimeType: "image/png",
  sizeBytes: 4096,
});
// the browser PUTs the file to ticket.uploadUrl
const stored = await storage.stat(ticket.publicUrl);
// stored is { mimeType: "image/png", sizeBytes: 4096 } or null
```
