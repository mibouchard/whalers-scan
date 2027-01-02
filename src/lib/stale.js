// Stale-site check: which leagues have stopped moving for longer than their own calendar explains.
//
// The scan keeps, per league, the total games played by every skater on each daily point (state/ws.hist.<lg>.json).
// A site that serves old numbers shows the same total day after day. So does a league that is simply not playing.
// Until Jan 2027 the check could not tell the two apart: any league flat for 4 daily points was flagged, which flagged
// 11 leagues over Christmas 2026, the Swedish and Czech leagues through every international break, and leagues that
// play twice a week (SHL: Thursday and Saturday, so five flat points most weeks) on ordinary weeks.
//
// Two things now explain a flat stretch:
//   QUIET   how many flat points in a row are normal for the league's own week (a weekend league sits still Sunday to
//           Friday). Default 4, the old line.
//   BREAKS  scheduled breaks, as month-day ranges of SCAN dates (the first game-free day to the day play resumes, both
//           included: the scan of the morning play resumes is still flat). They repeat every season, with a day or two
//           of margin because the calendar shifts by weekday. A flat point inside a break is not counted.
// A league is flagged when the flat points OUTSIDE its breaks reach its QUIET number, and at least three other leagues
// moved (so a morning when nothing could be read flags nobody). A site that goes stale during a break is therefore
// flagged a few days after the break ends, not never.
//
// Where the dates come from: this season's own daily totals (Oct 3, 2026 to Jan 2, 2027), the SHL schedule (no games
// Nov 1-11, Dec 6-16, Dec 20-25 2026, Feb 7-15 2027) and the KHL calendar (pauses Dec 7-14, Dec 31-Jan 2, Feb 5-8).
// The February ranges for the Finnish, Czech and second-tier Swedish leagues are assumed to match the SHL's, as their
// November ones did. Review the table each September.

export const QUIET = { default: 4, OHL: 5, QMJHL: 5, Czech: 5, SHL: 6, Allsvenskan: 6, USHL: 7, NCAA: 7, J20: 7 };

const EURO = ['SHL', 'Allsvenskan', 'Liiga', 'Czech', 'J20'];
export const BREAKS = [
  { why: 'November international break', from: '11-01', to: '11-13', leagues: EURO },
  { why: 'December international break', from: '12-06', to: '12-17', leagues: ['SHL', 'Allsvenskan', 'Czech', 'KHL'] },
  { why: 'World Juniors', from: '12-15', to: '01-09', leagues: ['J20'] },
  { why: 'holiday break', from: '12-19', to: '12-30', leagues: ['NHL', 'AHL', 'ECHL', 'OHL', 'WHL', 'QMJHL', 'USHL', 'NCAA', 'Liiga', 'SHL', 'Allsvenskan', 'Czech'] },
  { why: 'New Year break', from: '12-30', to: '01-04', leagues: ['KHL', 'VHL', 'MHL'] },
  { why: 'All-Star break', from: '02-04', to: '02-09', leagues: ['KHL'] },
  { why: 'February international break', from: '02-05', to: '02-17', leagues: EURO },
];

// Is the scan date (YYYY-MM-DD) inside the month-day range? A range may run over New Year (12-15 to 01-09).
const within = (day, from, to) => { const md = day.slice(5); return from <= to ? (md >= from && md <= to) : (md >= from || md <= to); };
// The break a league is in on that scan date, or null.
export const breakOn = (lg, day, breaks = BREAKS) => breaks.find(b => b.leagues.includes(lg) && within(day, b.from, b.to)) || null;

// totals: { league: [[day, total games played], ...] } oldest first, as engine.histTotals gives them.
// Returns { stale: { league: text }, quiet: { league: why } }: quiet lists leagues that are flat past their usual
// week but inside a scheduled break, so a reader can see why they were not flagged.
export function staleLeagues(totals, opts = {}) {
  const breaks = opts.breaks || BREAKS, quietOf = lg => (opts.quiet || QUIET)[lg] ?? (opts.quiet || QUIET).default ?? 4;
  const flat = {}; // league -> { since, n (flat points), out (flat points outside a break), why (the break, if any) }
  for (const [lg, all] of Object.entries(totals || {})) {
    const t = (all || []).filter(x => x[1] > 0); if (t.length < 4) continue;
    let n = 1; while (n < t.length && t[t.length - 1 - n][1] === t[t.length - 1][1]) n++;
    const run = t.slice(t.length - n); const inBreak = run.map(x => breakOn(lg, x[0], breaks));
    flat[lg] = { since: run[0][0], n, out: inBreak.filter(b => !b).length, why: inBreak.filter(Boolean).pop()?.why || null };
  }
  // "moving" keeps its old meaning (fewer than 4 flat points), so the guard against a dead morning is unchanged
  const moving = Object.values(flat).filter(f => f.n < 4).length;
  const stale = {}, quiet = {};
  for (const [lg, f] of Object.entries(flat)) {
    const need = quietOf(lg);
    if (f.out >= need && moving >= 3) stale[lg] = `no change in games played over the last ${f.n} daily points (since ${f.since}${f.out < f.n ? `; ${f.out} of them outside the ${f.why}` : ''}): the site may be serving old numbers`;
    else if (f.n >= need && f.why) quiet[lg] = f.why;
  }
  return { stale, quiet };
}
