// Tells IndexNow search engines (Bing, Yandex, Seznam, Naver…) which public URLs changed.
// Run AFTER a deploy is live, never before (the engines fetch the key file and the pages).
//
//   npm run indexnow -- --changed     URLs whose prerendered HTML differs from the last submission
//   npm run indexnow -- --all         every URL in dist/sitemap.xml (first submission)
//   add --dry-run to print the request without sending it
//
// The key is public by design: public/<key>.txt holds it and is served at https://jacketek.com/<key>.txt.
// The last submitted page hashes are kept in .indexnow-state.json (git-ignored).
import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const HOST = "jacketek.com";
const args = process.argv.slice(2);
const dry = args.includes("--dry-run");
const all = args.includes("--all");

const keyFile = readdirSync(join(ROOT, "public")).find((f) => /^[a-f0-9]{32}\.txt$/.test(f));
if (!keyFile) throw new Error("public/<key>.txt not found");
const key = readFileSync(join(ROOT, "public", keyFile), "utf8").trim();

const manifest = JSON.parse(readFileSync(join(ROOT, "dist/seo-routes.json"), "utf8"));
const stateFile = join(ROOT, ".indexnow-state.json");
const state = existsSync(stateFile) ? JSON.parse(readFileSync(stateFile, "utf8")) : {};
const next = {};
const urls = [];
for (const [path, route] of Object.entries(manifest.routes)) {
  if (route.draft) continue;
  const hash = createHash("sha256").update(readFileSync(join(ROOT, "dist", route.file))).digest("hex");
  next[path] = hash;
  if (all || state[path] !== hash) urls.push(`https://${HOST}${path}`);
}
if (!urls.length) {
  console.log("IndexNow: nothing changed since the last submission.");
  process.exit(0);
}
const body = { host: HOST, key, keyLocation: `https://${HOST}/${keyFile}`, urlList: urls };
console.log(`IndexNow: ${urls.length} URL(s)\n  ${urls.join("\n  ")}`);
if (dry) {
  console.log("(dry run: not sent)");
  process.exit(0);
}
const res = await fetch("https://api.indexnow.org/indexnow", {
  method: "POST",
  headers: { "Content-Type": "application/json; charset=utf-8" },
  body: JSON.stringify(body),
});
console.log(`IndexNow answered ${res.status} ${res.statusText}`);
if (res.status === 200 || res.status === 202) writeFileSync(stateFile, JSON.stringify(next, null, 2));
else process.exitCode = 1;
