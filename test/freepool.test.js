// The small free-pool file for the Front Office page (src/lib/freepool.js): pure, no network.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FREEPOOL_COLS, ageOct1, freePool } from '../src/lib/freepool.js';

const LG = { HockeyAllsvenskan: 'Allsvenskan', 'U20 Nationell': 'J20', Czechia: 'Czech' };
const read = s => Object.fromEntries(s.split('|').map((v, i) => [FREEPOOL_COLS[i], v]));

test('ageOct1: whole years at the season start, blank when unreadable', () => {
  assert.equal(ageOct1('2005-04-15', 2026), 21);
  assert.equal(ageOct1('2007-10-23', 2026), 18);   // birthday after Oct 1: not yet
  assert.equal(ageOct1('2007-09-23', 2026), 19);
  assert.equal(ageOct1(null, 2026), null);
  assert.equal(ageOct1('2005-4-15', 2026), null);
});

test('freePool: one row per free skater, this season and last by league, goalies left out', () => {
  const rows = [
    { fx: 'a1', n: 'Two Leagues', pos: 'L', y: 2025, pk: 40, tm: 'SEA', dob: '2006-12-01', st: 'FA', seasons: [
      [20242025, 'SHL', 9, 9, 9, 18],
      [20252026, 'U20 Nationell', 27, 19, 25, 44], [20252026, 'HockeyAllsvenskan', 36, 6, 6, 12],
      [20262027, 'SHL', 9, 0, 1, 1], [20262027, 'HockeyAllsvenskan', 13, 6, 4, 10], [20262027, 'Czechia', 0, 0, 0, 0]] },
    { fx: 'g1', n: 'A Goalie', pos: 'G', y: 2025, pk: 41, tm: 'SEA', dob: '2006-12-01', st: 'FA', seasons: [] },
    { fx: 'd1', n: 'No Games', pos: 'D', y: 2023, pk: 200, tm: 'UTA', dob: null, st: 'WW', seasons: [] },
    { fx: 'x1', n: 'Page Unread', pos: 'C', y: 2023, pk: 202, tm: 'UTA', dob: null, st: 'FA', seasons: null },   // left out, never published blank
    { fx: null, n: 'No Id', pos: 'C', y: 2023, pk: 201, tm: 'UTA', st: 'FA', seasons: [] },
  ];
  const out = freePool(rows, { now: 2026, leagues: LG });
  assert.equal(out.length, 2);
  const a = read(out[0]);
  assert.deepEqual([a.fx, a.name, a.pos, a.y, a.pk, a.tm, a.age, a.st], ['a1', 'Two Leagues', 'LW', '2025', '40', 'SEA', '19', 'FA']);
  assert.equal(a.last, 'J20:27:19:25;Allsvenskan:36:6:6');          // the season before last is not carried
  assert.equal(a.cur, 'SHL:9:0:1;Allsvenskan:13:6:4');              // a league with no games is left out
  assert.deepEqual([a.team, a.gem, a.tr, a.rgp], ['', '', '', '']);
  const d = read(out[1]);
  assert.deepEqual([d.pos, d.age, d.st, d.last, d.cur], ['D', '', 'WW', '', '']);
  assert.ok(out.every(s => s.split('|').length === FREEPOOL_COLS.length));
});

test('freePool: club, pace and trend come from his watch row with the most games', () => {
  const rows = [{ fx: 'a1', n: 'Pipe | Name', pos: 'C', y: 2025, pk: 40, tm: 'SEA', dob: '2006-12-01', st: 'FA', seasons: [] }];
  const watch = [{ fx: 'a1', team: 'Small', gp: 4, gem: 50, tr: 1, rgp: 3 }, { fx: 'a1', team: 'Main', gp: 20, gem: 21.5, tr: -0.2, rgp: 5 }, { fx: null, team: 'x', gp: 99 }];
  const a = read(freePool(rows, { now: 2026, leagues: LG, watch })[0]);
  assert.deepEqual([a.name, a.team, a.gem, a.tr, a.rgp], ['Pipe Name', 'Main', '21.5', '-0.2', '5']);
  const none = read(freePool(rows, { now: 2026, watch: [{ fx: 'a1', team: 'Main', gp: 20, gem: null }] })[0]);
  assert.deepEqual([none.gem, none.tr], ['', '']);                  // a missing number is blank, never 0
});
