-- Which recipe a copy saved from Browse was copied from, so Browse can show a recipe the
-- user already saved as saved: adds one optional column to recipes. It starts NULL on every
-- existing recipe, so copies saved before this change don't show as saved, and the code
-- from before this change keeps working.
--
-- Run once, by the owner, from backend/, BEFORE merging the browse-saved PR (the new code
-- reads and writes this column, so Browse and saving a copy fail until it exists):
--   npx wrangler d1 execute recipes-db --remote --file=migrations/2026-12-01-recipe-copied-from.sql
-- Locally, once, on a local database made before this change (a fresh one made by
-- `npm run db:schema:local` already has the column):
--   npx wrangler d1 execute recipes-db --local --file=migrations/2026-12-01-recipe-copied-from.sql
--
-- Running it twice fails with "duplicate column name" and changes nothing.
--
-- No BEGIN/COMMIT: D1 rejects transaction statements in files and runs the file as one unit.

ALTER TABLE recipes ADD COLUMN copied_from INTEGER;
