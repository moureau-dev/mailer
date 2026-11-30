# API keys repository

The repository over the `api_keys` table. It stores keys by their hash and a
visible prefix; generating a secret and hashing it belongs to the keys module.

## Exports

- `ApiKeysRepository` with `create`, `get`, `getByHash`, `list`, `rotate`,
  `touch` and `delete`.

## Example

```ts
const key = keys.create({ name: "billing", prefix: "mlr_abcd", hash, by: "ana@example.com" });
const same = keys.getByHash(hash);
keys.touch({ id: key.id, at: 1_700_000_000 });
```
