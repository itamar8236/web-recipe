// Back up production to a gzipped SQL file outside the repo, and prune old backups.
// Production is only read (exported); the local database is never touched.
// Run by the owner once a week, from backend/:
//   npx wrangler login
//   npm run db:backup -- "<folder>"      (or set RECIPES_BACKUP_DIR instead)
//   npx wrangler logout
// Restoring is in docs/operations/00_database.md.
import { execSync } from 'node:child_process';
import { createReadStream, createWriteStream, mkdirSync, readdirSync, renameSync, rmSync } from 'node:fs';
import { dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { createGzip } from 'node:zlib';
import { planRetention } from './backup-retention.mjs';
import { exportProduction } from './export-production.mjs';

function fail(message) {
  console.error(message);
  process.exit(1);
}

function git(args) {
  return execSync(`git ${args}`, { encoding: 'utf8' }).trim();
}

function isInside(folder, root) {
  const path = relative(root.toLowerCase(), folder.toLowerCase());
  return path === '' || (!path.startsWith('..') && !isAbsolute(path));
}

function localDate() {
  const now = new Date();
  const pad = (number) => String(number).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

const given = process.argv[2] || process.env.RECIPES_BACKUP_DIR;
if (!given) fail('Give the backup folder: npm run db:backup -- "<folder>", or set RECIPES_BACKUP_DIR.');
const folder = resolve(given);

// The dump holds every user's data and password hashes, so it must never be where git
// could pick it up: not in this checkout, and not in the main one when this is a worktree.
const roots = [git('rev-parse --show-toplevel'), dirname(git('rev-parse --path-format=absolute --git-common-dir'))];
if (roots.some((root) => isInside(folder, resolve(root)))) {
  fail(`Refusing ${folder}: it is inside the repo. Choose a folder outside it.`);
}

mkdirSync(folder, { recursive: true });
const today = localDate();
const sql = join(folder, `recipes-${today}.sql`);
const gz = `${sql}.gz`;
const partial = `${gz}.partial`;
try {
  exportProduction(sql);
  // Written under another name first, so a failed run never leaves a broken backup that
  // the pruning below would count as a good one.
  await pipeline(createReadStream(sql), createGzip(), createWriteStream(partial));
  renameSync(partial, gz);
} finally {
  rmSync(sql, { force: true });
  rmSync(partial, { force: true });
}
console.log(`Saved ${gz}`);

const { keep, remove } = planRetention(readdirSync(folder), today);
for (const name of remove) rmSync(join(folder, name));
console.log(`Kept (${keep.length}):\n${keep.map((name) => `  ${name}`).join('\n')}`);
console.log(`Deleted (${remove.length}):${remove.map((name) => `\n  ${name}`).join('') || ' none'}`);
