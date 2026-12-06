#!/usr/bin/env node
// One-time cash deposit codes for the payment point (Book Center).
//
//   npm run payment-codes -- [count=100] [--no-pdf]
//
// Creates `count` new AVAILABLE codes in the server database (only their
// keyed hashes are stored — server/payments.mjs) and writes the ONLY
// plaintext copy as a printable sheet:
//   <DATA_DIR>/payment-codes/<batch>.csv   Code, Batch, Status
//   <DATA_DIR>/payment-codes/<batch>.pdf   A4 cut-sheet (if Chrome / Edge is installed)
// DATA_DIR (default server-data/) is outside Git and is never served by the
// website. Keep the sheet safe: anyone holding an unused code can confirm a deposit.
// Run it with the server stopped or running — SQLite serialises the writes.
import { execFile } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { promisify } from "node:util";
import "../../server/env.mjs";
import { DATA_DIR } from "../../server/orders.mjs";
import { codeCounts, generateCodes } from "../../server/payments.mjs";

const args = process.argv.slice(2);
const count = Number(args.find((a) => !a.startsWith("--")) ?? 100);
const wantPdf = !args.includes("--no-pdf");
if (!Number.isInteger(count) || count < 1 || count > 1000) {
  console.error("Usage: npm run payment-codes -- [count 1–1000]");
  process.exit(1);
}

const OUT = join(DATA_DIR, "payment-codes");
mkdirSync(OUT, { recursive: true });

const { batchId, codes } = generateCodes(count);
const created = new Date().toISOString().slice(0, 16).replace("T", " ");

writeFileSync(join(OUT, `${batchId}.csv`), `\uFEFFCode,Batch,Status\r\n${codes.map((c) => `${c},${batchId},AVAILABLE`).join("\r\n")}\r\n`, { flag: "wx" });

const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${batchId}</title><style>
@page { size: A4; margin: 12mm; }
body { font-family: "Segoe UI", Arial, sans-serif; color: #1a2340; margin: 0; }
header { display: flex; justify-content: space-between; align-items: baseline; border-bottom: 1.5px solid #1a2340; padding-bottom: 4mm; margin-bottom: 4mm; }
h1 { font-size: 15pt; letter-spacing: .12em; margin: 0; }
.meta { font-size: 8.5pt; color: #555; text-align: right; line-height: 1.5; }
.grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 0; }
.cell { border: 1px dashed #9aa; padding: 3.2mm 2mm; text-align: center; break-inside: avoid; }
.code { font: 600 13.5pt/1.2 Consolas, "Courier New", monospace; letter-spacing: .06em; }
.small { font-size: 6.5pt; color: #666; margin-top: 1mm; }
.note { font-size: 8pt; color: #444; margin-top: 4mm; line-height: 1.5; }
</style></head><body>
<header><h1>JACKETEK · CASH DEPOSIT CODES</h1><div class="meta">Batch ${batchId} · ${codes.length} codes<br>Created ${created} UTC · Status: AVAILABLE</div></header>
<div class="grid">${codes.map((c, i) => `<div class="cell"><div class="code">${c}</div><div class="small">#${String(i + 1).padStart(3, "0")} · ${batchId} · one use only</div></div>`).join("")}</div>
<p class="note">Book Center — give ONE code to a customer after they pay their 50% deposit in cash, then cross it out. Each code works once.
CONFIDENTIAL: keep this sheet locked away; report a lost sheet so the batch can be voided.</p>
</body></html>`;

const BROWSERS = [
  "C:/Program Files (x86)/Google/Chrome/Application/chrome.exe",
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  "C:/Program Files/Microsoft/Edge/Application/msedge.exe",
  "/usr/bin/google-chrome", "/usr/bin/chromium", "/usr/bin/chromium-browser",
];
const browser = wantPdf ? BROWSERS.find((p) => existsSync(p)) : null;
const pdf = join(OUT, `${batchId}.pdf`);
if (browser) {
  // The HTML (plaintext codes) lives only in a private temp folder under DATA_DIR and is deleted after printing.
  const tmp = mkdtempSync(join(OUT, ".print-"));
  try {
    const page = join(tmp, "sheet.html");
    writeFileSync(page, html);
    await promisify(execFile)(browser, ["--headless=new", "--disable-gpu", "--no-pdf-header-footer", `--user-data-dir=${join(tmp, "profile")}`, `--print-to-pdf=${pdf}`, pathToFileURL(page).href], { timeout: 120_000 });
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

console.log(`Created ${codes.length} cash codes in batch ${batchId}.`);
console.log(`  CSV: ${join(OUT, `${batchId}.csv`)}`);
console.log(existsSync(pdf) ? `  PDF: ${pdf}` : "  PDF: not written (no Chrome / Edge found) — print the CSV instead.");
console.log(`Codes in the database: ${JSON.stringify(codeCounts())}`);
