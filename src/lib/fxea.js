// One door to the Fantrax API (https://www.fantrax.com/fxea/general/...). Since Dec 15, 2026 every call needs an API key
// (docs: https://www.fantrax.com/developer). The key is read from the FANTRAX_API_KEY environment variable, which the
// workflows fill from the repository secret of the same name. It is never written to a file, a log or a URL: it travels
// in the JSON body of a POST and only leagueId goes in the query string, so an error message that names the URL cannot
// leak it. This repository is public: the key must never be committed.
import { retry } from './util.js';

const B = 'https://www.fantrax.com/fxea/general/';
// Fantrax asks every program to name itself in the User-Agent
const AGENT = 'whalers-scan/1.0 (+https://github.com/mibouchard/whalers-scan)';
export const apiKey = () => (process.env.FANTRAX_API_KEY || '').trim();

export async function fxeaOnce(method, params = {}) {
  const key = apiKey();
  if (!key) throw Object.assign(new Error(`${method}: FANTRAX_API_KEY is not set (repository secret missing): Fantrax answers no call without a key`), { noRetry: true });
  const data = Object.fromEntries(Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== ''));
  // With a JSON body Fantrax reads leagueId from the URL and every other parameter from the body (checked Dec 16, 2026:
  // a period given only in the URL was ignored and the current period came back, with no error)
  const qs = data.leagueId ? '?leagueId=' + encodeURIComponent(data.leagueId) : '';
  const r = await fetch(B + method + qs, { method: 'POST', headers: { 'Content-Type': 'application/json', 'User-Agent': AGENT, Accept: 'application/json' }, body: JSON.stringify({ ...data, apiKey: key }) });
  if (!r.ok) throw new Error(`${r.status} ${method}`);
  const j = await r.json();
  // Fantrax reports a refused call (bad key, wrong league) as HTTP 200 with an error object
  if (j && j.error) throw Object.assign(new Error(`${method}: Fantrax refused the call (${String(j.error.code || '')} ${String(j.error.message || '').split(key).join('***')})`.replace(/\s+\)/, ')')), { noRetry: /KEY|LEAGUE_ID/i.test(String(j.error.code || '') + String(j.error.message || '')) });
  return j;
}
export const fxea = (method, params) => retry(() => fxeaOnce(method, params), 3);
