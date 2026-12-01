// Which weekly backups `npm run db:backup` keeps. Pure (no Node built-ins), so the Worker
// tests can import it. Files are named recipes-YYYY-MM-DD.sql.gz; any other file in the
// folder is never touched.
const NAME = /^recipes-(\d{4})-(\d{2})-\d{2}\.sql\.gz$/;
const WEEKLY = 4;
const MONTHS = 12;

function monthNumber(year, month) {
  return Number(year) * 12 + Number(month) - 1;
}

// Keeps the WEEKLY newest backups, plus the newest backup of each of the last MONTHS
// calendar months (this month included), counted from `today` ('YYYY-MM-DD').
export function planRetention(fileNames, today) {
  const backups = fileNames.filter((name) => NAME.test(name)).sort().reverse();
  const [, todayYear, todayMonth] = /^(\d{4})-(\d{2})/.exec(today);
  const thisMonth = monthNumber(todayYear, todayMonth);

  const keep = new Set(backups.slice(0, WEEKLY));
  const monthsSeen = new Set();
  for (const name of backups) {
    const [, year, month] = NAME.exec(name);
    const number = monthNumber(year, month);
    if (thisMonth - number >= MONTHS || monthsSeen.has(number)) continue;
    monthsSeen.add(number);
    keep.add(name);
  }

  return {
    keep: backups.filter((name) => keep.has(name)),
    remove: backups.filter((name) => !keep.has(name)),
  };
}
