-- New sign-ups wait for the admin's approval: adds users.approved. Every existing user
-- gets 1 (the DEFAULT), so nobody who can log in today is locked out.
--
-- Run once, by the owner, from backend/, BEFORE merging the user-approval PR (the new code
-- reads this column, so every logged-in request fails until it exists):
--   npx wrangler d1 execute recipes-db --remote --file=migrations/2026-11-29-user-approval.sql
-- Locally, once, on a local database made before this change (a fresh one made by
-- `npm run db:schema:local` already has the column):
--   npx wrangler d1 execute recipes-db --local --file=migrations/2026-11-29-user-approval.sql
--
-- Running it twice fails with "duplicate column name" and changes nothing.
--
-- No BEGIN/COMMIT: D1 rejects transaction statements in files and runs the file as one unit.

ALTER TABLE users ADD COLUMN approved INTEGER NOT NULL DEFAULT 1 CHECK (approved IN (0, 1));
