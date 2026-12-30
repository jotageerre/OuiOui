# Running the SQL suites locally

Everything runs against a **throwaway** PostgreSQL cluster on port 54329. Nothing talks to Supabase.

```bash
initdb -D /tmp/ouioui-pg -U postgres --auth=trust -E UTF8 --locale-provider=icu --icu-locale=es-ES --locale=C
pg_ctl -D /tmp/ouioui-pg -o "-p 54329 -c listen_addresses=127.0.0.1" -l /tmp/ouioui-pg.log start
bash scripts/db-local/reset.sh            # shim + schema + migrations + seed
bash scripts/db-local/run-sql-tests.sh    # suites that work with the demo content
```

- Use an **ICU** cluster: with the plain `C` locale several accent/case assertions fail.
- The suites assume the **UTC** time zone (the Supabase default); the scripts set it.
- `scripts/db-local/shim.sql` provides the minimal `auth` and `storage` objects that Supabase normally supplies, so RLS
  behaviour is exercised, but it is not a full Supabase environment.

## Public edition and private content

This edition ships the demonstration curriculum (a subset of lessons) instead of the full one. Suites that depend on the
complete content (exams, missions, scenarios, decks and similar) are kept for reference but are not expected to pass here.
