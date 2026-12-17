// Small shared helpers: retry with backoff, deadlines, JSON fetch.
export const sleep = ms => new Promise(r => setTimeout(r, ms));
export const errText = e => String(e?.message || e) + (e?.cause ? ' (' + (e.cause.code || e.cause.message || e.cause) + ')' : '');

// retry(fn, tries): runs fn(attempt) until it resolves; waits base * 2^attempt (+ jitter) between tries.
// opts.signal stops retrying once aborted; an error with .noRetry = true is thrown at once.
export async function retry(fn, tries = 3, opts = {}) {
  const base = opts.base ?? 1500; let last;
  for (let t = 0; t < tries; t++) {
    if (opts.signal?.aborted) throw last || new Error('aborted');
    try { return await fn(t); } catch (e) {
      last = e; if (e?.noRetry || t === tries - 1) break;
      if (opts.onRetry) opts.onRetry(e, t + 1);
      await sleep(base * 2 ** t + Math.random() * base);
    }
  }
  throw last;
}

// Run work(signal) with a time limit. On timeout the signal is aborted (so its fetches stop), the work gets a short grace
// period to unwind, and the returned promise rejects with "deadline".
export async function withDeadline(work, ms, label = 'task') {
  const ac = new AbortController(); let timer;
  const p = Promise.resolve().then(() => work(ac.signal));
  const timeout = new Promise((_, rej) => { timer = setTimeout(() => { ac.abort(new Error('deadline')); rej(new Error(`${label}: deadline of ${Math.round(ms / 1000)}s exceeded`)); }, ms); });
  try { return await Promise.race([p, timeout]); }
  catch (e) { if (ac.signal.aborted) await Promise.race([p.catch(() => { }), sleep(8000)]); throw e; }
  finally { clearTimeout(timer); }
}

export async function getJSON(u, o) {
  const r = await fetch(u, o);
  if (!r.ok) throw new Error(`${r.status} ${String(u).split('?')[0]}`);
  return r.json();
}
// getJSON with three tries
export const getJSONr = (u, o) => retry(() => getJSON(u, o), 3);

// The NHL stats reports (api.nhle.com/stats/rest) return at most 100 rows a request since Nov 20, 2026, whatever limit is
// asked (limit=-1 no longer returns everyone); the answer's "total" still gives the true row count. Read a report in
// pages of 100, in one fixed order, and treat a short or doubled read as a failure, so that a part of a report is never
// used as if it were the whole of it (data/fo/season.json held 100 skaters of 780 for six days while its step said ok).
//   url: the report's address with its cayenneExp filter (nhlReportFilter) and no limit, start or sort
// Since Dec 17, 2026 the reports answer 400 "Unsupported request (...)" to anything but the request shape the NHL's own
// stats pages send: isAggregate and isGame given, sort as a JSON list, and the filter in one fixed order (game type,
// then any extra condition with its value in double quotes, then the season as a range). The old shape
// ("seasonId=20262027 and gameTypeId=2", sort=playerId) failed step stats on every run that day.
export const NHL_REPORT_SORT = '[{"property":"playerId","direction":"ASC"}]';
//   season: '20262027'; extra: one more condition, e.g. 'isRookie="1"' (single quotes are turned into double quotes)
export const nhlReportFilter = (season, extra) =>
  `gameTypeId=2${extra ? ' and ' + String(extra).replace(/'/g, '"') : ''} and seasonId<=${season} and seasonId>=${season}`;
export async function nhlReportRows(url, get = getJSONr) {
  const sep = url.includes('?') ? '&' : '?'; const what = String(url).split('?')[0].split('/').slice(-2).join('/');
  const rows = []; let total = null;
  for (let start = 0; total === null || start < total; start += 100) {
    const j = await get(`${url}${sep}isAggregate=false&isGame=false&sort=${encodeURIComponent(NHL_REPORT_SORT)}&start=${start}&limit=100`);
    if (j && !Array.isArray(j.data) && j.message) throw new Error(`NHL report ${what}: ${j.message}`);
    if (!Array.isArray(j?.data)) throw new Error(`NHL report ${what}: no data`);
    rows.push(...j.data);
    if (typeof j.total === 'number') total = j.total; else if (j.data.length < 100) total = rows.length;
    if (!j.data.length) break;
  }
  if (rows.length !== total) throw new Error(`NHL report ${what}: short read, ${rows.length} of ${total} rows`);
  if (new Set(rows.map(r => JSON.stringify(r))).size !== rows.length) throw new Error(`NHL report ${what}: a row came back twice`);
  return rows;
}

// One pipe-separated scan row -> object. Number-like fields become numbers, EXCEPT the text columns: a Fantrax id made of
// digits only ("05977") is still an id, and as the number 5977 it matches no roster, free-agent map or badge cache
// (15 fawatch rows lost their status and badge this way on Dec 4, 2026; ids such as "012e5" would have become 1200000).
export const TEXT_COLS = new Set(['lg', 'fx', 'own', 'st', 'name', 'team', 'pos', 'toi', 'min', 'dr', 'ak', 'mq']);
export const rowObj = (cols, s) => Object.fromEntries(String(s).split('|').map((v, i) => [cols[i], v === '' ? null : (TEXT_COLS.has(cols[i]) || isNaN(v)) ? v : +v]));
