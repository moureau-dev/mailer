# mail

Templates, keys and sending. It imports `types/`, `platform/` and `rules/`, and
no other group imports it.

- `history/` lists one page of the send log, reads a single email while keeping
  one API key from seeing another key's rows, and prunes emails past their
  retention and sessions past their expiry.
- `keys/` generates and hashes API key secrets and creates, lists, rotates,
  deletes and verifies keys.
- `render/` turns a template's TSX source and its props into HTML and plain text
  in a worker thread, with a timeout and a fresh worker after a hang.
- `send/` is `send`, the one function every email goes through: it checks the
  message, renders a template, hands the message to the relay and writes the log
  row.
- `smtp/` builds the nodemailer options for the relay, wraps a transporter in a
  `Transport`, and provides `MemoryTransport` for tests.
- `images/` is the gallery: it prepares and confirms an upload, lists the images
  with the number of templates that use each, sets an alt text and deletes.
- `templates/` validates what a person typed, renders it with the samples before
  storing it, previews an unsaved source, and reads, lists and deletes stored
  templates.

A template is code. `render/` runs it in a worker thread, which bounds a hang but
is not a sandbox: a template can read the environment, the filesystem and the
network like any other code in the process. Only let people you trust write
templates.
