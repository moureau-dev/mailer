# rules

Decisions made from a message and the instance's settings, with no IO. It
imports only `types/`, and no `node:` or `bun` module, so every rule is a plain
function that is easy to test.

- `addresses/` parses `a@b.co` and `Name <a@b.co>`, checks the From domain
  against the allowed list, turns the recipients of a send into bare lowercased
  lists and refuses a header value that could start a new line.
- `images/` says which files the gallery takes, makes a filename safe, checks an
  alt text, and finds the templates whose source mentions an image's address.
- `limits/` is `RateLimiter`, a fixed-window counter per API key, with `take` for
  a decision and `assert` for the refusal.
- `variables/` checks a template's declared variables and the values a send
  passes, lists and checks the placeholders in a subject, and fills them from the
  values.
