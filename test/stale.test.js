// Offline tests of the stale-site check and the day's roster baseline (no network). Run: npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.WS_STATE_DIR ||= fs.mkdtempSync(path.join(os.tmpdir(), 'ws-state-'));
const { staleLeagues, breakOn } = await import('../src/lib/stale.js');
const { baselineOf, movesFrom, replacesBaseline, readBaseline, writeBaseline } = await import('../src/lib/baseline.js');
const { diffMoves } = await import('../src/lib/fantrax.js');

// daily points from `from` for `totals.length` days
const series = (from, totals) => totals.map((v, i) => [new Date(Date.parse(from) + i * 864e5).toISOString().slice(0, 10), v]);
// three leagues that play every day, so the "others moved" guard is met
const busy = from => ({ NHL: series(from, [10, 20, 30, 40, 50, 60, 70, 80, 90, 100, 110, 120, 130, 140, 150, 160, 170, 180]), WHL: series(from, [5, 9, 14, 18, 22, 27, 31, 36, 40, 44, 49, 53, 58, 62, 66, 71, 75, 80]), VHL: series(from, [3, 6, 9, 12, 15, 18, 21, 24, 27, 30, 33, 36, 39, 42, 45, 48, 51, 54]) });

test('a daily league flat for 4 points outside any break is still flagged', () => {
  const r = staleLeagues({ ...busy('2026-10-10'), AHL: series('2026-10-10', [100, 110, 120, 120, 120, 120]) });
  assert.match(r.stale.AHL, /^no change in games played over the last 4 daily points \(since 2026-10-12\): the site may be serving old numbers$/);
  assert.deepEqual(r.quiet, {});
});

test('a league that plays twice a week is not flagged on an ordinary week', () => {
  // SHL: Thursday and Saturday games, so five flat points from Sunday to Thursday
  const ok = staleLeagues({ ...busy('2026-10-08'), SHL: series('2026-10-08', [400, 400, 430, 460, 460, 460, 460, 460]) });
  assert.equal(ok.stale.SHL, undefined);
  const six = staleLeagues({ ...busy('2026-10-08'), SHL: series('2026-10-08', [400, 400, 430, 460, 460, 460, 460, 460, 460]) });
  assert.match(six.stale.SHL, /last 6 daily points/);
});

test('the holiday break explains a flat league, and says so', () => {
  // QMJHL as it was: last games Dec 18, flat on every scan from Dec 19 to Dec 28
  const r = staleLeagues({ ...busy('2026-12-15'), QMJHL: series('2026-12-15', [800, 820, 840, 860, 880, 880, 880, 880, 880, 880, 880, 880, 880, 880]) });
  assert.equal(r.stale.QMJHL, undefined);
  assert.equal(r.quiet.QMJHL, 'holiday break');
});

test('a site that is still flat well after the break ends is flagged, with the count outside the break', () => {
  // flat from Dec 19 to Jan 4: Dec 31 to Jan 4 are 5 points outside the break, QMJHL's own line
  const days = 21, moving = Array.from({ length: days }, (_, i) => i + 1);
  const q = [800, 820, 840, 860, ...Array(days - 4).fill(880)];
  const r = staleLeagues({ NHL: series('2026-12-15', moving), AHL: series('2026-12-15', moving), ECHL: series('2026-12-15', moving), QMJHL: series('2026-12-15', q) });
  assert.match(r.stale.QMJHL, /last 17 daily points \(since 2026-12-19; 5 of them outside the holiday break\)/);
  // one day earlier it is still explained
  const e = staleLeagues({ NHL: series('2026-12-15', moving.slice(0, -1)), AHL: series('2026-12-15', moving.slice(0, -1)), ECHL: series('2026-12-15', moving.slice(0, -1)), QMJHL: series('2026-12-15', q.slice(0, -1)) });
  assert.equal(e.stale.QMJHL, undefined);
});

test('a break that runs over New Year is read on both sides of it', () => {
  assert.equal(breakOn('J20', '2026-12-31')?.why, 'World Juniors');
  assert.equal(breakOn('J20', '2027-01-09')?.why, 'World Juniors');
  assert.equal(breakOn('J20', '2027-01-10'), null);
  assert.equal(breakOn('NHL', '2026-11-05'), null);
  assert.equal(breakOn('KHL', '2026-12-10')?.why, 'December international break');
});

test('nobody is flagged on a morning when fewer than three leagues moved', () => {
  const flat = series('2026-10-10', [100, 100, 100, 100, 100, 100]);
  const r = staleLeagues({ AHL: flat, ECHL: flat, OHL: flat, NHL: series('2026-10-10', [1, 2, 3, 4, 5, 6]) });
  assert.deepEqual(r.stale, {});
});

// ---- the day's roster baseline ----
const roster = rows => ({ t1: { short: 'HFD', cur: rows, next: rows } });
const A = ['a1', 'MINORS', 0, 'C', 'Alpha', 'NYR', 'C'], B = ['b2', 'RESERVE', 4.75, 'LW', 'Bravo', 'DET', 'LW'], C = ['c3', 'MINORS', 0, 'D', 'Charlie', 'LAK', 'D'];

test('an evening run reports the day so far and leaves the baseline alone', () => {
  const morning = '2027-01-04T10:16:00.000Z', evening = '2027-01-05T01:30:00.000Z'; // 8:30 PM Toronto, same day
  const base = baselineOf(roster([A, B]), morning);
  const since = movesFrom(base, null);
  assert.equal(since.at, morning);
  assert.deepEqual(diffMoves(since.teams, roster([A, C])).map(m => [m.id, m.from, m.to]), [['c3', null, 'MINORS'], ['b2', 'RESERVE', null]]);
  assert.equal(replacesBaseline(base, { daily: false, at: evening }), false);
});

test('the next morning still sees a drop made the afternoon before, evening run or not', () => {
  const base = baselineOf(roster([A, B]), '2027-01-04T10:16:00.000Z');
  // the evening file already showed B dropped; the morning job must not compare with that file
  const eveningFile = { at: '2027-01-05T01:30:00.000Z', teams: roster([A, C]) };
  const since = movesFrom(base, eveningFile);
  assert.equal(since.src, 'baseline');
  assert.deepEqual(diffMoves(since.teams, roster([A, C])).filter(m => m.to == null).map(m => m.id), ['b2']);
  assert.equal(replacesBaseline(base, { daily: true, at: '2027-01-05T10:16:00.000Z' }), true);
});

test('only the first daily run of a Toronto day replaces the baseline', () => {
  const base = baselineOf(roster([A]), '2027-01-04T10:16:00.000Z');
  assert.equal(replacesBaseline(base, { daily: true, at: '2027-01-04T17:40:00.000Z' }), false);  // a re-run the same day
  assert.equal(replacesBaseline(base, { daily: true, at: '2027-01-05T03:30:00.000Z' }), false);  // 10:30 PM Toronto, still Jan 4
  assert.equal(replacesBaseline(base, { daily: false, at: '2027-01-05T09:00:00.000Z' }), false); // a late evening run on the new day
  assert.equal(replacesBaseline(null, { daily: true, at: '2027-01-04T10:16:00.000Z' }), true);
  assert.equal(replacesBaseline(null, { daily: false, at: '2027-01-04T10:16:00.000Z' }), false);
});

test('with no baseline yet, moves are measured against the previous league.json, as before', () => {
  const prev = { at: '2027-01-03T10:16:00.000Z', teams: roster([A, B]) };
  assert.deepEqual(movesFrom(null, prev), { at: prev.at, teams: prev.teams, src: 'previous league.json' });
  assert.equal(movesFrom(null, null), null);
});

test('the baseline file round-trips and keeps only what the move check reads', () => {
  const f = path.join(process.env.WS_STATE_DIR, 'base-test.json');
  writeBaseline(baselineOf(roster([A, B]), '2027-01-04T10:16:00.000Z'), f);
  const b = readBaseline(f);
  assert.deepEqual(b.teams.t1, { short: 'HFD', next: [A.slice(0, 5), B.slice(0, 5)] });
  assert.equal(readBaseline(path.join(process.env.WS_STATE_DIR, 'missing.json')), null);
});
