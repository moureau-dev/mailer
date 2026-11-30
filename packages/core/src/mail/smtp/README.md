# smtp

The one place the mailer talks SMTP. It builds the nodemailer options for the
configured relay, wraps a nodemailer transporter in a small `Transport`
interface, and provides an in-memory transport for tests.

Exports:

- `OutgoingMessage`, `SendReceipt` and `Transport`, the shapes the rest of the
  mailer uses.
- `transportOptions(smtp)`, the nodemailer options for a relay.
- `wrapTransporter(transporter)`, a `Transport` over a nodemailer transporter.
- `createTransport(smtp)`, a `Transport` to the configured relay. It connects
  only on the first send.
- `MemoryTransport`, which keeps what it is given and can be told to fail.

```ts
import { MemoryTransport } from "@mailer/core/mail/smtp";

const transport = new MemoryTransport();
const receipt = await transport.send({
  from: "Ana <ana@example.com>",
  to: ["bob@example.com"],
  cc: [],
  bcc: [],
  subject: "Hello",
  text: "Hello Bob",
});
// receipt.messageId is "memory-1"
// transport.sent[0] is the message above
```
