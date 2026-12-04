// Dead cap, read from Fantrax itself.
//
// Why this exists: the public roster feed carries no drop penalties, so the cap used to rest on a hand-kept list in
// config.json. From Nov 27 to Dec 4, 2026 that list lacked Jason Zucker's 1.1875M and still carried a 0.214M penalty
// the commissioner had deleted, so every cap number in the reports and on the pages was off by about 1M.
// Fantrax's league player profile shows a team's charge for a dropped player as leagueData "Cap Hit", e.g.
// "HFD: $1,187,500". This module keeps a small list of the players our team has dropped (state/ws.deadcap.json),
// reads that line for each, and sums it. config.json deadCap stays as the fallback when nothing could be read.
import { MY, DEAD_CAP, DEAD_CAP_FILE, readDeadCapState, torontoDate } from './config.js';
import { readProfile } from './minors.js';
import { sleep, errText } from './util.js';
import fs from 'node:fs';
import path from 'node:path';

const days = (a, b) => Math.round((Date.parse(a) - Date.parse(b)) / 864e5);
const r3 = x => +(+x).toFixed(3);

// "HFD: $1,187,500" or "HFD: $375,000, CGY: $100,000" -> { HFD: 1.188, CGY: 0.1 } in $M. Anything else -> {}.
export function parseCapHit(text) {
  const out = {};
  for (const m of String(text || '').matchAll(/([A-Z]{2,4}):\s*\$([\d,]+(?:\.\d+)?)/g)) out[m[1]] = r3(+m[2].replace(/,/g, '') / 1e6);
  return out;
}

// Add every player `team` let go since the last run: a move whose `to` is null (a drop, or a trade away: a traded player
// simply has no Cap Hit line, reads 0, and is forgotten after 30 days). Returns the ids added.
export function trackDrops(state, moves, team, today) {
  const added = [];
  for (const m of moves || []) {
    if (m.team !== team || m.to != null || m.from == null || !m.id) continue;
    const e = state.players[m.id];
    if (e && e.hit > 0) continue; // already carrying a charge: keep its first drop date
    state.players[m.id] = { name: m.name || e?.name || m.id, dropped: today, hit: null, checked: null, sal: m.salaryFrom ?? null };
    added.push(m.id);
  }
  return added;
}

// Which entries to ask Fantrax about today: new ones, every live charge (the commissioner may delete it), and a zero for
// three days after the drop. Older zeros are settled.
export const dueForCheck = (e, today) => e.hit == null || e.hit > 0 || days(today, e.dropped || today) <= 3;
export const totalOf = state => r3(Object.values(state.players).reduce((s, e) => s + (+e.hit || 0), 0));

// Refresh the state from Fantrax and set DEAD_CAP for our team. `read` is injectable for tests.
export async function refreshDeadCap(moves, opts = {}) {
  const team = opts.team || MY, today = opts.today || torontoDate(), read = opts.read || readProfile;
  const state = opts.state || readDeadCapState() || { team, players: {} };
  state.team = team; state.players ||= {};
  trackDrops(state, moves, team, today);
  const notes = []; let asked = 0, failed = 0;
  for (const [id, e] of Object.entries(state.players)) {
    if (!dueForCheck(e, today)) continue;
    asked++;
    try { const p = await read(id); e.hit = parseCapHit(p.capHit)[team] ?? 0; e.checked = today; }
    catch (err) { failed++; notes.push(`dead cap: ${e.name} not read (${errText(err).slice(0, 80)})${e.hit == null ? ', counted as 0' : ', kept at ' + e.hit}`); }
    if (!opts.read) await sleep(400);
  }
  for (const [id, e] of Object.entries(state.players)) if (e.hit === 0 && days(today, e.dropped || today) > 30) delete state.players[id];
  const known = Object.values(state.players).some(e => e.checked);
  if (!known) { notes.push('dead cap: nothing read from Fantrax; using the list in config.json'); return { total: +DEAD_CAP[team] || 0, items: [], src: 'config.json', notes }; }
  state.total = totalOf(state); state.at = new Date().toISOString(); state.src = 'Fantrax getPlayerProfile, leagueData "Cap Hit"';
  if (opts.save !== false) { fs.mkdirSync(path.dirname(DEAD_CAP_FILE), { recursive: true }); fs.writeFileSync(DEAD_CAP_FILE, JSON.stringify(state, null, 1)); }
  DEAD_CAP[team] = state.total;
  const items = Object.values(state.players).filter(e => e.hit > 0).map(e => [e.name, e.hit, e.dropped]);
  return { total: state.total, items, src: state.src, asked, failed, notes };
}
