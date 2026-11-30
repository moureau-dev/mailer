# images

The gallery: every image the instance holds, the screen that lists it, and the
dialog the template editor opens to choose one. An upload goes straight from the
browser to storage in three steps, with the server preparing the row and
confirming the file afterwards.

The folder exports `ImagesScreen`, `ImagePicker` and `imageTag`. The plain
helpers in `images.ts` cover the checks, the labels and the `<Img>` tag, and
`upload.ts` covers the three steps and the wait between confirms.

```tsx
import { imageTag } from "./images.ts";

imageTag({ url: "https://cdn.example.com/logo.png", alt: "Logo", width: 600, height: 200 });
// <Img src="https://cdn.example.com/logo.png" alt="Logo" width="600" height="200" />
```
