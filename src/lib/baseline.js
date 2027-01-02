// The day's roster baseline: what `moves` in data/league.json is measured against.
//
// Why this exists: `moves` used to compare the rosters with the previous league.json, whatever wrote it. That was fine
// while the league tool ran once a day. With an evening refresh (so the 9 PM reports see the day's moves instead of a
// file up to 21 hours old) the next morning's file would only show what changed overnight: a drop made at noon would
// be in the evening file, then gone, and the morning report and the dead-cap reader would never see it.
//
// So the rosters of the first daily run of each Toronto day are kept in state/ws.league.base.json, and every run that
// day measures against them:
//   morning (daily) run   moves = everything since yesterday morning; then today's rosters become the baseline
//   any later run         moves = everything since this morning; the baseline stays
// Only a run started with the `daily` argument (the morning job) can replace the baseline, and only once a day, so an
// evening run that GitHub starts hours late, or a run by hand, can never eat the morning's moves.
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, torontoDate } from './config.js';

export const LEAGUE_BASE_FILE = path.join(process.env.WS_STATE_DIR || path.join(ROOT, 'state'), 'ws.league.base.json');
export function readBaseline(file = LEAGUE_BASE_FILE) { try { const b = JSON.parse(fs.readFileSync(file, 'utf8')); return b && b.at && b.teams ? b : null; } catch { return null; } }
export function writeBaseline(base, file = LEAGUE_BASE_FILE) { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, JSON.stringify(base)); return file; }

// Rosters in the small shape diffMoves reads: the next period's rows (the current ones when there is no next), each cut
// to [id, status, salary, pos, name].
export const baselineOf = (teams, at) => ({ at, teams: Object.fromEntries(Object.entries(teams || {}).map(([tid, t]) => [tid, { short: t.short, next: (t.next || t.cur || []).map(r => r.slice(0, 5)) }])) });

// What to measure moves against: the stored baseline, or (the first run after this change, or a lost state file) the
// previous league.json, as before. null when there is neither.
export function movesFrom(base, prevLeague) {
  if (base?.teams && base.at) return { at: base.at, teams: base.teams, src: 'baseline' };
  if (prevLeague?.teams) return { at: prevLeague.at || null, teams: prevLeague.teams, src: 'previous league.json' };
  return null;
}

// Should this run's rosters become the baseline? Only a daily run, and only when the stored one is from an earlier
// Toronto day (or there is none).
export function replacesBaseline(base, { daily, at }) {
  if (!daily) return false;
  if (!base?.at) return true;
  return torontoDate(new Date(base.at)) < torontoDate(new Date(at));
}
