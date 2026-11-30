# Rate limit

A fixed-window counter that decides how many sends one API key may make per
window. It keeps its windows in memory and takes the clock as a function, so
tests move time by hand.

## Exports

- `RateLimiter` with `take`, `assert` and `size`.
- `LimitDecision`, the answer for one attempt.

## Example

```ts
const limiter = new RateLimiter({ limit: 60 });
const decision = limiter.take("key-id");
if (!decision.allowed) {
  console.log(`try again in ${decision.retryAfterSeconds} seconds`);
}
```
