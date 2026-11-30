# API keys

Making API keys, hashing their secrets, and the create, list, rotate, delete and
verify operations the server and the command line call. A secret exists only in
the value returned at creation and rotation; the database holds its hash and a
short visible prefix.

## Exports

- `KEY_PREFIX_LENGTH`, `MAX_KEY_NAME_LENGTH`, `TOUCH_INTERVAL_SECONDS`
- `generateSecret`
- `hashSecret`
- `prefixOf`
- `looksLikeSecret`
- `createKey`
- `listKeys`
- `getKey`
- `rotateKey`
- `deleteKey`
- `verifyKey`

## Example

```ts
const { key, secret } = createKey({ db, name: "billing", by: "ana@example.com" });
const listed = listKeys({ db });
const same = verifyKey({ db, secret });
const rotated = rotateKey({ db, id: key.id });
deleteKey({ db, id: key.id });
```
