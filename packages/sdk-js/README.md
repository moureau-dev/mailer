# @moureau/mailer

The JavaScript SDK for Mailer, a self-hosted transactional email service. It sends emails through a template or raw content, reads the send log, and reports every refusal as a code your code can branch on.

## Install

```sh
bun add @moureau/mailer
```

```sh
npm install @moureau/mailer
```

## Setup

Create a key in the dashboard and give it to the SDK. The key starts with `mlr_`.

```ts
import { Mailer } from "@moureau/mailer";

const mailer = new Mailer({ apiKey: "mlr_your_key_here" });
```

The SDK talks to `https://mailer.moureau.dev` by default. Pass `baseUrl` to use your own instance.

## Sending with a template

```ts
const { data, error } = await mailer.emails.send({
  to: "ada@example.com",
  template: "welcome",
  variables: { name: "Ada" },
});

if (error !== null) {
  console.error(error.code, error.message);
} else {
  console.log(data.id);
}
```

`to` accepts one address or an array. `cc` and `bcc` work the same way. `subject` replaces the template's subject when you pass it.

## Sending raw HTML or text

Raw content needs a `subject` and at least one of `html` or `text`.

```ts
const { data, error } = await mailer.emails.send({
  to: ["ada@example.com"],
  subject: "Hello",
  html: "<p>Hello</p>",
  text: "Hello",
});
```

A message uses either a template or raw content, never both.

## Reading an email

```ts
const { data, error } = await mailer.emails.get("email-id");

if (error !== null) {
  console.error(error.code);
} else {
  console.log(data.status, data.recipients.to);
}
```

Only the key that sent an email can read it. Another key's row is `EMAIL_NOT_FOUND`.

## Handling errors

Every method resolves to `{ data, error }`. Exactly one is set, so check `error` first.

```ts
const { data, error } = await mailer.emails.send({
  to: "ada@example.com",
  template: "welcome",
  variables: { name: "Ada" },
});

if (error !== null) {
  switch (error.code) {
    case "RATE_LIMITED":
      console.warn(`retry in ${error.details.retryAfterSeconds} seconds`);
      break;
    case "MISSING_VARIABLE":
      console.warn(`missing ${error.details.variable}`);
      break;
    default:
      console.error(error.code, error.message);
  }
}
```

`error.code` is one of the codes below. `error.status` is the HTTP status, or 0 when the request never reached the server. `error.details` holds facts such as the variable at fault or the id of a failed log row.

| Code | Meaning |
| --- | --- |
| `INVALID_API_KEY` | The key is missing, malformed, rotated, or deleted. |
| `VALIDATION` | The request body did not match the API. |
| `INVALID_ADDRESS` | A recipient or reply-to address cannot be parsed. |
| `INVALID_FROM_DOMAIN` | The From address is not on a domain this instance allows. |
| `TOO_MANY_RECIPIENTS` | The message has more than 50 recipients across to, cc and bcc. |
| `INVALID_CONTENT` | The message mixes a template and raw content, lacks content, or has an unusable subject. |
| `TEMPLATE_NOT_FOUND` | No template has the slug the send names. |
| `MISSING_VARIABLE` | A required template variable has no value. |
| `UNKNOWN_VARIABLE` | The send passes a variable the template does not declare. |
| `INVALID_VARIABLE` | A variable value does not fit its declared type. |
| `RENDER_FAILED` | The template did not compile or render. |
| `RENDER_TIMEOUT` | Rendering the template took too long. |
| `RATE_LIMITED` | The key sent too many emails in a minute. |
| `RELAY_REJECTED` | The mail relay refused the message. |
| `UNKNOWN` | The request never reached the server, or the answer was not the server's shape. |

## Pointing it at your own instance

```ts
const mailer = new Mailer({
  apiKey: "mlr_your_key_here",
  baseUrl: "https://mail.example.com",
});
```

`baseUrl` must be an absolute `http` or `https` URL.

## Server-side only

An API key can send email as your instance, so keep it on a server. Do not ship it in a browser bundle or a mobile app.

## Licence

Apache 2.0.
