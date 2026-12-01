# Database runbook

Steps for `recipes-db`. Agents only read this to know what to ask the owner for: running
anything here against production, `npm run db:pull`, `npm run db:backup` and `wrangler login` are **owner-only**
(`AGENTS.md` → How to work here). The rules for local data are in the `local-dev` skill.

## Local copies

- `wrangler dev` uses a local SQLite copy in `backend/.wrangler/state` and never touches
  production. Each git worktree has its own copy, empty at first.
- **Refresh the main checkout's copy from production (owner)**: wrangler stays logged out so
  agents can't reach production, so from `backend/`:
  `npx wrangler login`, `npm run db:pull`, `npx wrangler logout`.
  [`scripts/db-pull.mjs`](../../backend/scripts/db-pull.mjs) exports production (read-only)
  to `.wrangler/prod-dump.sql`, replaces the local database with it, then applies
  `schema.sql`. `wrangler d1 execute` refuses statements over 100 KB, which a picture row is,
  so picture rows are inserted afterwards with their bytes bound
  ([`scripts/load-dump.mjs`](../../backend/scripts/load-dump.mjs)).
- **A worktree's copy**: `npm run db:copy-main`
  ([`scripts/db-copy-main.mjs`](../../backend/scripts/db-copy-main.mjs)) replaces it with a
  copy of the main checkout's local database (found through git), then applies `schema.sql`.
  It reads only local files and changes nothing in the main checkout.
- The production dump holds real user data: it's git-ignored; never commit, copy or paste it.

## Backups (owner)

- **Weekly**, from `backend/`: `npx wrangler login`, `npm run db:backup -- "<folder>"` (or
  set `RECIPES_BACKUP_DIR`), `npx wrangler logout`.
  [`scripts/db-backup.mjs`](../../backend/scripts/db-backup.mjs) exports production
  (read-only, pictures included) to `<folder>/recipes-YYYY-MM-DD.sql.gz` and never touches
  the local database. It refuses a folder inside the repo: a dump holds every user's data
  and password hashes, so keep the folder private (and not shared or synced to anyone else).
- It then keeps the 4 newest backups plus the newest of each of the last 12 months, deletes
  the other `recipes-*.sql.gz` files there, and prints both lists
  ([`scripts/backup-retention.mjs`](../../backend/scripts/backup-retention.mjs)).

### Restore a backup into the local database

In a worktree (its local data is a throwaway copy; `npm run db:copy-main` brings it back),
with its dev server stopped, from `backend/`:

```
node -e "require('node:fs').writeFileSync('.wrangler/restore.sql', require('node:zlib').gunzipSync(require('node:fs').readFileSync(process.argv[1])))" "<folder>/recipes-YYYY-MM-DD.sql.gz"
Remove-Item -Recurse -Force .wrangler/state/v3/d1
node -e "import('./scripts/load-dump.mjs').then((m) => m.loadDump('.wrangler/restore.sql'))"
npm run db:schema:local
```

### Copy one user's rows back to production

1. Restore the backup into a worktree's local database as above.
2. Cut it down to that user (`<id>` from `SELECT id, username FROM users`). Deleting the
   other users cascades to all their rows; logins, model requests and pictures are left out:
   `npx wrangler d1 execute recipes-db --local --command "DROP TRIGGER users_admin_not_deleted; DELETE FROM users WHERE id <> <id>; DELETE FROM sessions; DELETE FROM llm_requests; DELETE FROM llm_usage; DELETE FROM recipe_pictures; DELETE FROM deleted_recipe_pictures;"`
3. `npx wrangler d1 export recipes-db --local --no-schema --output=.wrangler/user-rows.sql`
   gives their `users`, `recipes`, `tags`, `recipe_tags` and `deleted_recipes` rows as
   INSERTs with column names.
4. If the user still exists in production, delete from the file every row production still
   has (an INSERT of an id that exists fails). Then, logged in:
   `npx wrangler d1 execute recipes-db --remote --file=.wrangler/user-rows.sql`.

Pictures can't come back this way: D1 refuses any SQL statement over 100 KB, and a picture
row is bigger. The user adds them again in the edit form.

## Production schema (owner)

- New tables: apply `schema.sql`, which is safe to re-run:
  `npx wrangler d1 execute recipes-db --remote --file=schema.sql`.
- Changes to existing tables: run the PR's file in `backend/migrations/` as its top comment
  says, before or after the merge as the PR says. It may break the site for a few moments.

## Running the purge by hand

The daily cron ([Data → Recently deleted](../internals/02_data.md#recently-deleted)) can be run
locally: `npx wrangler dev --test-scheduled --port <8788-8799>`, then open
`/cdn-cgi/handler/scheduled` on that port (`/__scheduled` is served the static 404 page,
since only `/api/*` reaches the Worker).
