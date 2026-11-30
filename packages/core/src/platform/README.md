# platform

Infrastructure with no knowledge of email. It imports only `types/`, and no
other group.

- `auth/` turns a Basebox session id into a `User`, caches the answer for five
  minutes and says whether the user is on the allowlist.
- `config/` parses the environment into one `Config`, collects every bad variable
  into a `ConfigError`, and refuses when a section a command asks for is missing.
- `db/` opens the SQLite file, applies the migrations, holds the Drizzle schema
  and hands out one repository per table.
