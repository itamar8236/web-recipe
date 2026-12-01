// Exports production to a SQL file (schema and every row, pictures as hex BLOBs). Read-only:
// `wrangler d1 export` never writes to the database. Shared by db:pull and db:backup, both
// run by the owner only, while wrangler is logged in.
import { execSync } from 'node:child_process';

export function exportProduction(file) {
  const command = `npx wrangler d1 export recipes-db --remote --output="${file}"`;
  console.log(`> ${command}`);
  execSync(command, { stdio: 'inherit' });
}
