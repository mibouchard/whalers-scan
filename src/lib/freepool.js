// The free draftee pool in the small shape the Front Office page reads (data/fo/freepool.json).
//
// Why this exists: the page knew a free prospect only when the minors scan listed him among his league's leaders. Anyone
// else was shown without this season's games, and a player from a league that gives no birthdates was shown without his
// age or last season, so the page and the reports disagreed about the same player. This file carries what the page needs
// for every free or waiver skater in the draftee pool: age, draft slot, and every league line of last season and this
// one from his NHL page. It holds public facts only: no ratings and no opinions.
//
// { at, d, src, cols, n, rows: ["<fx>|<name>|<pos>|<draft year>|<overall pick>|<draft club>|<age>|<FA or WW>|<team>|<gem>|<tr>|<rgp>|<last>|<cur>", ...] }
//   age   whole years on Oct 1 of the season (days / 365.25, rounded down), blank when the birthdate is missing
//   team, gem, tr, rgp   from today's data/adhoc/fawatch.json when he is in it (his row with the most games), else blank
//   last, cur   "<league>:<gp>:<g>:<a>" per league line, joined with ";" in the order his NHL page lists them, with the
//               scan's league names (SHL, J20, Czech ...) and any other league as the NHL writes it; blank = no games
export const FREEPOOL_COLS = ['fx', 'name', 'pos', 'y', 'pk', 'tm', 'age', 'st', 'team', 'gem', 'tr', 'rgp', 'last', 'cur'];

const ymd = s => (/^\d{4}-\d{2}-\d{2}$/.test(String(s || '')) ? Date.parse(s + 'T00:00:00Z') : NaN);
// Age at the start of the season that begins in `now` (2026 for 2026-27)
export function ageOct1(dob, now) {
  const b = ymd(dob); if (isNaN(b)) return null;
  return Math.floor((Date.UTC(now, 9, 1) - b) / 864e5 / 365.25);
}
const POS = { L: 'LW', R: 'RW' };
const clean = s => String(s ?? '').replace(/[|;:]/g, ' ').replace(/\s+/g, ' ').trim();

// rows: the draftee pool's rows; now: 2026 for 2026-27; leagues: { NHL page name: scan name }; watch: fawatch skaters
export function freePool(rows, { now, leagues = {}, watch = [] }) {
  const cur = now * 10000 + now + 1, last = (now - 1) * 10000 + now;
  const best = new Map();
  for (const w of watch || []) if (w && w.fx && (!best.has(w.fx) || (w.gp || 0) > (best.get(w.fx).gp || 0))) best.set(w.fx, w);
  const line = (r, sea) => (r.seasons || []).filter(s => s[0] === sea && s[2] > 0)
    .map(s => [clean(leagues[s[1]] || s[1]), s[2], s[3] || 0, s[4] || 0].join(':')).join(';');
  const num = v => (typeof v === 'number' && isFinite(v) ? v : '');
  // seasons is null when his NHL page could not be read today: he is left out, so the page keeps what it already knew
  return (rows || []).filter(r => r && r.fx && r.pos !== 'G' && r.y && r.pk && Array.isArray(r.seasons)).map(r => {
    const w = best.get(r.fx) || {};
    return [r.fx, clean(r.n), POS[r.pos] || r.pos, r.y, r.pk, r.tm || '', ageOct1(r.dob, now) ?? '', r.st, clean(w.team), num(w.gem), num(w.tr), num(w.rgp), line(r, last), line(r, cur)].join('|');
  });
}
