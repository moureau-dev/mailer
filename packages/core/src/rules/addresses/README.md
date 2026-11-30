# Address rules

Parsing email addresses and checking a From address against the instance's
allowed domains. It also turns the recipients of a send into the bare lists the
log and the relay take, and refuses header values that could start a new line.

## Exports

- `ParsedAddress`
- `parseAddress`
- `formatAddress`
- `domainOf`
- `assertFromAllowed`
- `normalizeRecipients`
- `assertHeaderSafe`

## Example

```ts
const from = assertFromAllowed({ from: "Ana <ana@example.com>", domains: ["example.com"] });
const recipients = normalizeRecipients({ to: "bob@example.com", cc: ["BOB@example.com"] });
// recipients.to is ["bob@example.com"] and recipients.cc is []
```
