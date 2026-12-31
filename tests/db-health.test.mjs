import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

async function setup(t, secret = '') {
  const original = process.env;
  process.env = { ...original, CRON_SECRET: secret,
    VITE_SUPABASE_URL: 'https://db.example.test', VITE_SUPABASE_ANON_KEY: 'demo' };
  t.after(() => { process.env = original; });
  const { default: handler } = await import('../api/db-health.ts?' + encodeURIComponent(t.name));
  const request = async (method = 'GET', authorization) => {
    const headers = {};
    let status;
    await handler({ method, headers: { authorization } }, {
      setHeader(name, value) { headers[name] = value; },
      writeHead(code) { status = code; return this; },
      end(body) { assert.equal(body, undefined); }
    });
    assert.equal(headers['Cache-Control'], 'no-store');
    return status;
  };
  const log = t.mock.method(console, 'info', () => {});
  return { request, log };
}

test('한국 시간 매일 오전 9시로 예약한다', () => {
  const config = JSON.parse(readFileSync('vercel.json', 'utf8'));
  assert.deepEqual(config.crons, [{ path: '/api/db-health', schedule: '0 0 * * *' }]);
});

test('설정된 비밀값과 GET 메서드를 확인한 뒤 읽기 전용 요청만 보낸다', async t => {
  const { request, log } = await setup(t, 'test-secret');
  const fetch = t.mock.method(globalThis, 'fetch', async (url, options) =>
    options.method === 'HEAD' ? new Response(null, { headers: { 'Content-Range': '*/*' } })
      : Response.json({ linked: true, plan: { items: ['private-item'] } }));
  assert.equal(await request('POST'), 405);
  assert.equal(await request(), 401);
  assert.equal(await request('GET', 'Bearer wrong'), 401);
  assert.equal(fetch.mock.callCount(), 0);
  assert.equal(await request('GET', 'Bearer test-secret'), 204);
  const calls = fetch.mock.calls.map(c => c.arguments);
  assert.deepEqual(calls.map(([url, opts]) => opts.method + ' ' + url.pathname + url.search), [
    'HEAD /rest/v1/budgets?select=id&limit=1',
    'HEAD /rest/v1/incomes?select=id&limit=1',
    'HEAD /rest/v1/expenses?select=id&limit=1',
    'POST /rest/v1/rpc/read_annual_plan'
  ]);
  assert.ok(calls.every(([url, opts]) => url.hostname === 'db.example.test' && opts.signal instanceof AbortSignal));
  assert.ok(JSON.parse(calls[3][1].body).p_year >= 2027);
  assert.doesNotMatch(JSON.stringify(log.mock.calls[0].arguments), /private-item|test-secret|demo/);
});

test('동시 요청은 한 번만 처리하고 1분 후에는 DB를 다시 점검한다', async t => {
  const { request } = await setup(t);
  let now = Date.now();
  t.mock.method(Date, 'now', () => now);
  const fetch = t.mock.method(globalThis, 'fetch', async (url, opts) => opts.method === 'HEAD'
    ? new Response(null, { headers: { 'content-range': '*/*' } })
    : Response.json({ linked: false, plan: null }));
  assert.deepEqual(await Promise.all([request(), request()]), [204, 204]);
  assert.equal(fetch.mock.callCount(), 4);
  now += 60_000;
  assert.equal(await request(), 204);
  assert.equal(fetch.mock.callCount(), 8);
});

test('시간 초과, HTTP 오류, 잘못된 응답은 503으로 알리고 원문을 기록하지 않는다', async t => {
  const { request, log } = await setup(t);
  t.mock.method(globalThis, 'fetch', async url => {
    if (url.pathname.endsWith('incomes')) throw new DOMException('private', 'TimeoutError');
    if (url.pathname.endsWith('expenses')) return new Response('private', { status: 401 });
    return Response.json({ message: 'private' });
  });
  assert.equal(await request(), 503);
  const [, report] = log.mock.calls[0].arguments;
  assert.deepEqual(report.failed, ['budgets', 'incomes', 'expenses', 'read_annual_plan']);
  assert.doesNotMatch(JSON.stringify(report), /private/);
});
