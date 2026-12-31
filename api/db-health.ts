import { readFileSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { parseEnv } from 'node:util';

const sharedLedger = '00000000-0000-0000-0000-000000000000';
const checks = ['budgets', 'incomes', 'expenses', 'read_annual_plan'] as const;

function databaseConfig() {
  // Vite loads the repo's public client settings at build time. Node runs separately.
  const env = process.env.VITE_SUPABASE_URL && process.env.VITE_SUPABASE_ANON_KEY
    ? process.env
    : parseEnv(readFileSync('.env', 'utf8'));
  const url = env.VITE_SUPABASE_URL;
  const key = env.VITE_SUPABASE_ANON_KEY;
  if (!url || !key || !url.startsWith('https://')) throw new Error('Missing database configuration');
  return { url, key };
}

async function checkDatabase() {
  const start = Date.now();
  const { url, key } = databaseConfig();
  const signal = AbortSignal.timeout(20_000);
  const headers = { apikey: key, 'Content-Type': 'application/json' };
  const results = await Promise.all(checks.map(async (name) => {
    const isPlan = name === 'read_annual_plan';
    const path = isPlan ? 'rpc/read_annual_plan' : name + '?select=id&limit=1';
    try {
      const response = await fetch(new URL('/rest/v1/' + path, url), {
        method: isPlan ? 'POST' : 'HEAD',
        headers, signal, redirect: 'error', cache: 'no-store',
        body: isPlan ? JSON.stringify({
          p_code: sharedLedger, p_year: Math.max(2027, new Date().getUTCFullYear())
        }) : undefined
      });
      if (!response.ok) return false;
      if (!isPlan) return response.headers.has('content-range');
      const data = await response.json() as { linked?: unknown; plan?: { items?: unknown } | null } | null;
      return typeof data?.linked === 'boolean' &&
        (data.plan === null || Array.isArray(data.plan?.items));
    } catch {
      return false;
    }
  }));
  const failed = checks.filter((_, i) => !results[i]);
  console.info('db-health', { elapsedMs: Date.now() - start, failed });
  return failed.length === 0;
}

// Without CRON_SECRET this is a public, status-only probe. Coalesce repeated
// requests on each warm instance and never send query results to the caller.
let recent: { expires: number; result: Promise<boolean> } | undefined;

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.writeHead(405).end();
  }
  const secret = process.env.CRON_SECRET;
  if (secret && req.headers.authorization !== 'Bearer ' + secret) {
    return res.writeHead(401).end();
  }
  if (!recent || recent.expires <= Date.now()) {
    recent = {
      expires: Date.now() + 60_000,
      result: checkDatabase().catch(() => {
        console.error('db-health configuration error');
        return false;
      })
    };
  }
  return res.writeHead(await recent.result ? 204 : 503).end();
}
