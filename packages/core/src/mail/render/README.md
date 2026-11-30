# render

Turns a template's TSX source and its props into HTML and plain text. A template
is code, so it never runs in the caller's thread: `WorkerRenderer` writes the
source to a file named by its SHA-256, and a worker thread imports that file and
renders its default export with React Email.

- A render that outlasts the timeout ends with the worker terminated, a
  `RENDER_TIMEOUT` refusal, and a fresh worker for the next render. The clock
  starts once the worker has loaded, so starting one is never the template's
  time.
- A source that does not compile, has no default export, or throws while
  rendering is a `RENDER_FAILED` refusal carrying the message, without the cache
  path in it.
- A worker that failed while rendering is replaced. What a template imports
  keeps state between renders, and a failure can leave it broken: React Email
  keeps one Tailwind compiler per config, the compiler keeps every class it was
  shown, and a class such as `bg-[#]` makes its stylesheet unparsable from then
  on, for every template. A source that only failed to load rendered nothing,
  and keeps its worker.
- A failure with such a class in the source names it, since the parser's own
  message does not (`hints.ts`).
- With `standby: true` a worker starts with the renderer and a second one waits
  loaded, so the first render and a replacement do not wait for one to load. A
  server asks for it; a script that renders once does not.
- Renders run one at a time, so a template that hangs costs nobody else their
  render.
- A worker keeps every module it imported. It is replaced after it has compiled
  `maxSources` distinct sources, which frees them.

The worker bounds a hang. It is not a sandbox: a template can read the
environment, the filesystem and the network like any other code in the process.
Only let people you trust write templates.

## Exports

- `Renderer` - the interface: `render({ source, props })` and `close()`
- `WorkerRenderer` - the implementation, with `generation`, the number of
  workers it has started
- `createRenderer(options)` - a `WorkerRenderer` with the defaults
- `sourceHash(source)` - the SHA-256 that names a source's file
- `DEFAULT_RENDER_TIMEOUT_MS`, `DEFAULT_MAX_SOURCES`, `DEFAULT_CACHE_DIR`

The cache folder defaults to `packages/core/.cache/templates`. Another folder
must sit somewhere `react` and `react-email` resolve from, since the templates
import them.

```ts
import { createRenderer } from "@mailer/core/mail/render";

const renderer = createRenderer();
const { html, text } = await renderer.render({
  source: `export default ({ name }: { name: string }) => <p>Hello {name}</p>;`,
  props: { name: "Ada" },
});
renderer.close();
```
