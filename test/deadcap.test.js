// Offline tests of the dead-cap reader and the scan-row parser (no network). Run: npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.WS_STATE_DIR ||= fs.mkdtempSync(path.join(os.tmpdir(), 'ws-state-'));
const { parseCapHit, trackDrops, dueForCheck, totalOf, refreshDeadCap } = await import('../src/lib/deadcap.js');
const { rowObj } = await import('../src/lib/util.js');
const { DEAD_CAP } = await import('../src/lib/config.js');

test('parseCapHit: the Fantrax profile line, in $M', () => {
  assert.deepEqual(parseCapHit('HFD: $1,187,500'), { HFD: 1.188 });
  assert.deepEqual(parseCapHit('HFD: $375,000, CGY: $100,000'), { HFD: 0.375, CGY: 0.1 });
  assert.deepEqual(parseCapHit(null), {}); assert.deepEqual(parseCapHit('none'), {});
});
test('trackDrops: only our own exits, and a live charge keeps its first date', () => {
  const state = { team: 'HFD', players: { a1: { name: 'Old', dropped: '2026-11-07', hit: 0.375, checked: '2026-12-01' } } };
  const added = trackDrops(state, [
    { team: 'HFD', id: 'b2', name: 'Jason Zucker', from: 'RESERVE', to: null, salaryFrom: 4.75 },
    { team: 'HFD', id: 'a1', name: 'Old', from: 'RESERVE', to: null },      // already charged: untouched
    { team: 'CGY', id: 'c3', name: 'Other team', from: 'MINORS', to: null },  // not ours
    { team: 'HFD', id: 'd4', name: 'A claim', from: null, to: 'MINORS' },     // an add, not a drop
  ], 'HFD', '2026-11-28');
  assert.deepEqual(added, ['b2']);
  assert.equal(state.players.a1.dropped, '2026-11-07'); assert.equal(state.players.b2.hit, null);
});
test('refreshDeadCap: sums live charges, clears a deleted one, keeps the last value when a read fails', async () => {
  const state = { team: 'HFD', players: {
    a1: { name: 'Jiricek', dropped: '2026-11-07', hit: 0.375, checked: '2026-12-01' },
    j9: { name: 'Jonsson', dropped: '2026-10-13', hit: 0.214, checked: '2026-12-01' },   // the commissioner deleted this one
    h5: { name: 'Helleson', dropped: '2026-11-09', hit: 0.275, checked: '2026-12-01' } } };
  const profiles = { a1: { capHit: 'HFD: $375,000' }, j9: { capHit: null }, b2: { capHit: 'HFD: $1,187,500' } };
  const read = async id => { if (!profiles[id]) throw new Error('no miscData'); return profiles[id]; };
  const r = await refreshDeadCap([{ team: 'HFD', id: 'b2', name: 'Zucker', from: 'RESERVE', to: null }], { state, read, today: '2026-12-04', save: false, team: 'HFD' });
  assert.equal(r.total, 1.838);                       // 0.375 + 0.275 (kept: read failed) + 1.188; Jonsson cleared and forgotten
  assert.equal(state.players.j9, undefined);
  assert.equal(r.failed, 1); assert.match(r.notes[0], /Helleson not read.*kept at 0.275/);
  assert.equal(DEAD_CAP.HFD, 1.838); assert.equal(totalOf(state), 1.838);
  assert.equal(dueForCheck({ hit: 0, dropped: '2026-11-01' }, '2026-12-04'), false);
  assert.equal(dueForCheck({ hit: 0, dropped: '2026-12-03' }, '2026-12-04'), true);
});
test('rowObj: a digits-only Fantrax id stays text', () => {
  const o = rowObj(['lg', 'fx', 'own', 'name', 'age', 'gp', 'ppg', 'toi'], 'AHL|05977||Ben McCartney|25|14|1.29|');
  assert.deepEqual(o, { lg: 'AHL', fx: '05977', own: null, name: 'Ben McCartney', age: 25, gp: 14, ppg: 1.29, toi: null });
  assert.equal(rowObj(['fx'], '012e5').fx, '012e5');
});
