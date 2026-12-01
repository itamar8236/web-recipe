import { describe, expect, it } from 'vitest';
import { planRetention } from '../scripts/backup-retention.mjs';

// Weekly backup names from `first` going back `count` weeks.
function weekly(first, count) {
  const names = [];
  const day = new Date(`${first}T00:00:00Z`);
  for (let i = 0; i < count; i += 1) {
    names.push(`recipes-${day.toISOString().slice(0, 10)}.sql.gz`);
    day.setUTCDate(day.getUTCDate() - 7);
  }
  return names;
}

describe('planRetention', () => {
  it('keeps everything while there are only a few backups', () => {
    const names = weekly('2026-12-01', 3);
    expect(planRetention(names, '2026-12-01')).toEqual({ keep: names, remove: [] });
  });

  it('keeps the 4 newest and the newest of each earlier month', () => {
    const names = weekly('2026-12-01', 9); // 2026-12-01 back to 2026-10-06
    const { keep, remove } = planRetention(names, '2026-12-01');
    expect(keep).toEqual([
      'recipes-2026-12-01.sql.gz',
      'recipes-2026-11-24.sql.gz',
      'recipes-2026-11-17.sql.gz',
      'recipes-2026-11-10.sql.gz',
      'recipes-2026-10-27.sql.gz',
    ]);
    expect(remove).toEqual([
      'recipes-2026-11-03.sql.gz',
      'recipes-2026-10-20.sql.gz',
      'recipes-2026-10-13.sql.gz',
      'recipes-2026-10-06.sql.gz',
    ]);
  });

  it('keeps one per month for 12 months, this month included, across a year change', () => {
    const { keep, remove } = planRetention(weekly('2026-12-01', 80), '2026-12-01');
    const monthly = keep.slice(4).map((name) => name.slice(8, 15));
    expect(monthly).toEqual([
      '2026-10', '2026-09', '2026-08', '2026-07', '2026-06',
      '2026-05', '2026-04', '2026-03', '2026-02', '2026-01',
    ]);
    expect(keep).toHaveLength(14);
    expect(remove).toHaveLength(66);
    expect(remove).toContain('recipes-2025-12-30.sql.gz');
  });

  it('counts months from today, not from the newest backup', () => {
    const { keep, remove } = planRetention(['recipes-2025-01-07.sql.gz', 'recipes-2025-12-02.sql.gz'], '2026-12-01');
    expect(keep).toEqual(['recipes-2025-12-02.sql.gz', 'recipes-2025-01-07.sql.gz']);
    expect(remove).toEqual([]);
  });

  it('never touches files that are not backups', () => {
    const names = ['notes.txt', 'recipes-2026-12-01.sql', 'recipes-latest.sql.gz', ...weekly('2026-12-01', 1)];
    expect(planRetention(names, '2026-12-01')).toEqual({ keep: ['recipes-2026-12-01.sql.gz'], remove: [] });
  });
});
