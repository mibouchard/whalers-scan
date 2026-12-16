// Offline tests of the Fantrax API door: the key comes from the environment, travels in the POST body and never in the URL.
import test from 'node:test';
import assert from 'node:assert/strict';
const { fxeaOnce } = await import('../src/lib/fxea.js');

const withFetch = async (answer, fn) => {
  const real = globalThis.fetch; const calls = [];
  globalThis.fetch = async (u, o) => { calls.push({ u: String(u), o }); return { ok: true, status: 200, json: async () => answer }; };
  try { return await fn(calls); } finally { globalThis.fetch = real; }
};

test('fxea: key in the body, leagueId in the URL, every other parameter in the body', async () => {
  process.env.FANTRAX_API_KEY = 'test-key-123';
  await withFetch({ period: 13, rosters: {} }, async calls => {
    const j = await fxeaOnce('getTeamRosters', { leagueId: 'abc', period: 13, skip: undefined });
    assert.equal(j.period, 13);
    assert.equal(calls[0].u, 'https://www.fantrax.com/fxea/general/getTeamRosters?leagueId=abc');
    assert.ok(!calls[0].u.includes('test-key-123'), 'the key is never in the URL');
    assert.deepEqual(JSON.parse(calls[0].o.body), { leagueId: 'abc', period: 13, apiKey: 'test-key-123' });
    assert.equal(calls[0].o.method, 'POST'); assert.match(calls[0].o.headers['User-Agent'], /^whalers-scan\//);
  });
});

test('fxea: no key is a clear error with no request; a refusal is an error that does not show the key', async () => {
  delete process.env.FANTRAX_API_KEY;
  await withFetch({}, async calls => {
    await assert.rejects(() => fxeaOnce('getStandings', { leagueId: 'abc' }), /FANTRAX_API_KEY is not set/);
    assert.equal(calls.length, 0);
  });
  process.env.FANTRAX_API_KEY = 'test-key-123';
  await withFetch({ error: { code: 'WARNING', message: 'This API requires an API key. test-key-123' } }, async () => {
    await assert.rejects(() => fxeaOnce('getStandings', { leagueId: 'abc' }), e => /Fantrax refused the call/.test(e.message) && !e.message.includes('test-key-123') && e.noRetry === true);
  });
  delete process.env.FANTRAX_API_KEY;
});
