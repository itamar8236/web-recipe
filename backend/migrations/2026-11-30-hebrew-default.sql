-- The user's default language: adds users.hebrew_default. Every existing user gets 1 (the
-- DEFAULT), so the app keeps opening in Hebrew for everyone until they change it.
--
-- Run once, by the owner, from backend/, BEFORE merging the default-language PR (the new
-- code reads this column, so every logged-in request fails until it exists):
--   npx wrangler d1 execute recipes-db --remote --file=migrations/2026-11-30-hebrew-default.sql
-- Locally, once, on a local database made before this change (a fresh one made by
-- `npm run db:schema:local` already has the column):
--   npx wrangler d1 execute recipes-db --local --file=migrations/2026-11-30-hebrew-default.sql
--
-- Running it twice fails with "duplicate column name" and changes nothing.

ALTER TABLE users ADD COLUMN hebrew_default INTEGER NOT NULL DEFAULT 1 CHECK (hebrew_default IN (0, 1));
