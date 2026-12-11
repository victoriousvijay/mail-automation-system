// Guard: the app must never overwrite, clear or delete data in the Google Sheet.
// Allowed Sheets calls: values.batchGet / values.get (read) and values.append with INSERT_ROWS.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? files(p) : /\.tsx?$/.test(f) && !f.endsWith('.test.ts') ? [p] : [];
  });
}
const sources = files('src').map((p) => ({ p, s: readFileSync(p, 'utf8') }));

test('no Sheets call that can overwrite, clear or delete', () => {
  const forbidden = /spreadsheets\.(batchUpdate|values\.(update|batchUpdate|clear|batchClear|batchClearByDataFilter|batchUpdateByDataFilter))\b/;
  for (const { p, s } of sources) assert.ok(!forbidden.test(s), `${p} uses a Sheets write call that could overwrite data`);
});

test('every append inserts new rows (never overwrites)', () => {
  const total = sources.reduce((n, { s }) => n + (s.match(/values\.append\(/g)?.length ?? 0), 0);
  assert.ok(total >= 2, 'expected the sheet sync appends to be found');
  for (const { p, s } of sources) {
    const appends = s.split('\n').filter((line) => line.includes('values.append('));
    for (const a of appends) assert.match(a, /insertDataOption: 'INSERT_ROWS'/, `${p}: append without INSERT_ROWS`);
  }
});
