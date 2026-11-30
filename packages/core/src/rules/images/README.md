# Image rules

Deciding which files the gallery takes and what it records about them: the
type and size of an upload, a safe filename, the dimensions and alt text, and
which templates point at an image. Every refusal is a `MailerError` with code
`INVALID_IMAGE` and a `reason` detail.

## Exports

- `MAX_ALT_LENGTH`
- `MAX_FILENAME_LENGTH`
- `MAX_DIMENSION`
- `CheckedUpload`
- `isImageMimeType`
- `extensionFor`
- `safeFilename`
- `checkUpload`
- `checkStored`
- `checkAlt`
- `usedIn`

## Example

```ts
const upload = checkUpload({
  filename: "Café Crème.PNG",
  mimeType: "image/png",
  sizeBytes: 2048,
  width: 640,
  height: 480,
});
// upload.filename is "cafe-creme.png"
const usage = usedIn({ url: image.url, templates });
```
