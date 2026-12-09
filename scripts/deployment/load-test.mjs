#!/usr/bin/env node
// Small, NON-destructive load test of a running JACKETEK server: read-only requests only (pages, scripts,
// the jacket model revalidation, the embroidery library index, the session API) at 1 / 10 / 25 / 50
// concurrent virtual users. Nothing is written to the server's database. Prints latency percentiles and
// throughput per level; pair it with a process monitor for CPU / RAM.
//
//   node scripts/deployment/load-test.mjs [baseUrl=http://localhost:8787] [secondsPerLevel=15] [out.json]
import { writeFileSync } from "node:fs";

const [BASE = "http://localhost:8787", SECS = "15", OUT] = process.argv.slice(2);
const html = await (await fetch(`${BASE}/`)).text();
const assets = [...html.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)].map((m) => m[1]);
const glb = await fetch(`${BASE}/models/fidelio_varsity_v09.glb`, { method: "HEAD" });
const etag = glb.headers.get("etag");
// a visit's request mix: page + its hashed bundles (compressed) + library index + session + model revalidation
const MIX = [
  { path: "/", headers: { "accept-encoding": "br" } },
  { path: "/design", headers: { "accept-encoding": "br" } },
  ...assets.map((path) => ({ path, headers: { "accept-encoding": "br" } })),
  { path: "/embroidery-library/library.json", headers: { "accept-encoding": "br" } },
  { path: "/api/auth/session", headers: {} },
  { path: "/models/fidelio_varsity_v09.glb", headers: { "if-none-match": etag } },
];

async function level(users, seconds) {
  const lat = [];
  let errors = 0, bytes = 0;
  const end = Date.now() + seconds * 1000;
  await Promise.all(Array.from({ length: users }, async (_, u) => {
    let i = u;
    while (Date.now() < end) {
      const r = MIX[i++ % MIX.length];
      const t = performance.now();
      try {
        const res = await fetch(`${BASE}${r.path}`, { headers: r.headers });
        bytes += (await res.arrayBuffer()).byteLength;
        if (res.status >= 400) errors++;
      } catch { errors++; }
      lat.push(performance.now() - t);
    }
  }));
  lat.sort((a, b) => a - b);
  const p = (q) => +lat[Math.min(lat.length - 1, Math.floor(q * lat.length))].toFixed(1);
  const row = { users, requests: lat.length, rps: +(lat.length / seconds).toFixed(1), p50ms: p(0.5), p95ms: p(0.95), p99ms: p(0.99), maxms: +lat.at(-1).toFixed(1), errors, MBps: +(bytes / seconds / 1048576).toFixed(2) };
  console.log(JSON.stringify(row));
  return row;
}

const rows = [];
for (const users of [1, 10, 25, 50]) rows.push(await level(users, Number(SECS)));
if (OUT) writeFileSync(OUT, JSON.stringify({ base: BASE, mix: MIX.map((m) => m.path), rows }, null, 1));
