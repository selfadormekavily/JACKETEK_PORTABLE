// Admin order page — Production Tech Pack (R2-CHG07) panel; unit tests (node:test).
//   npm run test:admin
// Bundles the admin's own TypeScript (panel, its rules, the API client) with esbuild and renders the
// panel with react-dom/server. No server, no database: fetch is stubbed where a request is checked.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { before, describe, test } from "node:test";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
let M;

before(async () => {
  const esbuild = await import("esbuild");
  const out = await esbuild.build({
    stdin: {
      contents: [
        'export * from "@/features/admin/productionTechPack";',
        'export { ProductionTechPackView } from "@/features/admin/ProductionTechPackPanel";',
        'export { generateProductionTechPack, fetchProductionTechPack, productionTechPackPdfUrl, APPROVAL_REFERENCE_MIN } from "@/features/admin/api";',
        'export { createElement } from "react";',
        'export { renderToStaticMarkup } from "react-dom/server";',
      ].join("\n"),
      resolveDir: ROOT,
      loader: "ts",
    },
    bundle: true,
    platform: "node",
    format: "esm",
    write: false,
    jsx: "automatic",
    // react-dom/server (CommonJS) requires Node built-ins: give the ESM bundle a real require.
    banner: { js: `import { createRequire } from "node:module"; const require = createRequire(${JSON.stringify(join(ROOT, "package.json"))});` },
    alias: { "@": join(ROOT, "src") },
    logLevel: "silent",
  });
  M = await import(`data:text/javascript;base64,${Buffer.from(out.outputFiles[0].text).toString("base64")}`);
});

const ORDER = "JK-261210-TEST";
const master = { revision: "R2-CHG07", approvalStatus: "PENDING_OWNER_APPROVAL" };
const notGenerated = { approvals: [], techpacks: [], master, jackets: [{ line: 0, jacketId: `${ORDER}-J1`, size: "M" }] };
const pack = (over = {}) => ({
  jacketId: `${ORDER}-J1`, orderId: ORDER, line: 0, masterRevision: "R2-CHG07", masterSha256: "m", snapshotSha256: "s",
  status: "GENERATED", dir: `production-techpacks/${ORDER}/${ORDER}-J1/R2-CHG07-abcdef012345`, pdfName: `JACKETEK_Production_Tech_Pack_${ORDER}-J1.pdf`,
  pdfSha256: "p", pages: 9, error: null, createdAt: "2026-12-11T10:00:00.000Z", generatedAt: "2026-12-11T10:00:40.000Z", ...over,
});
const approval = { orderId: ORDER, line: 0, jacketId: `${ORDER}-J1`, snapshotSha256: "s", method: "Customer confirmation recorded by admin", reference: "Confirmed by phone", approvedAt: "2026-12-11T09:59:00.000Z" };
const render = (state) => M.renderToStaticMarkup(M.createElement(M.ProductionTechPackView, { orderId: ORDER, state, loadError: null, onChanged() {} }));

describe("Production Tech Pack panel", () => {
  test("appears with the R2-CHG07 title, NOT GENERATED, size and Jacket ID", () => {
    const html = render(notGenerated);
    assert.match(html, /Production Tech Pack — R2-CHG07/);
    assert.match(html, /NOT GENERATED/);
    assert.match(html, />M</);
    assert.match(html, new RegExp(`${ORDER}-J1`));
    assert.doesNotMatch(html, /Download Tech Pack/);
  });

  test("an approval reference is required before generating: field shown, button disabled while empty", () => {
    const html = render(notGenerated);
    assert.match(html, /Customer approval reference \(required\)/);
    assert.match(html, /<button type="submit" disabled=""[^>]*>Generate Tech Pack<\/button>/);
    const [v] = M.jacketTechPackViews(notGenerated);
    assert.equal(v.needsReference, true);
    assert.equal(v.action.label, "Generate Tech Pack");
    assert.equal(M.isApprovalReferenceValid(""), false);
    assert.equal(M.isApprovalReferenceValid("   ab  "), false);
    assert.equal(M.isApprovalReferenceValid("Customer confirmed by phone"), true);
    assert.equal(M.APPROVAL_REFERENCE_MIN, 5);
  });

  test("a recorded approval is shown and no reference is asked again", () => {
    const html = render({ ...notGenerated, approvals: [approval] });
    assert.doesNotMatch(html, /Customer approval reference \(required\)/);
    assert.match(html, /Confirmed by phone/);
    assert.match(html, /<button type="submit"[^>]*>Generate Tech Pack<\/button>/);
    assert.doesNotMatch(html, /<button type="submit" disabled=""/);
  });

  test("generated: download + open links to the existing PDF route, pages and master; no regenerate on the same master", () => {
    const state = { ...notGenerated, approvals: [approval], techpacks: [pack()] };
    const html = render(state);
    assert.match(html, /GENERATED/);
    assert.match(html, /Download Tech Pack/);
    assert.match(html, /Open Tech Pack/);
    assert.ok(html.includes(`/api/admin/orders/${ORDER}/production-techpack/${ORDER}-J1/R2-CHG07-abcdef012345/pdf`));
    assert.ok(html.includes(`/api/admin/orders/${ORDER}/production-techpack/${ORDER}-J1/R2-CHG07-abcdef012345/pdf?inline=1`));
    assert.equal(M.jacketTechPackViews(state)[0].pages, 9);
    assert.equal(M.jacketTechPackViews(state)[0].action, null);
    assert.doesNotMatch(html, /type="submit"/);
  });

  test("regenerate only when safe: FAILED → retry; master moved on → regenerate with the new master", () => {
    const failed = M.jacketTechPackViews({ ...notGenerated, approvals: [approval], techpacks: [pack({ status: "FAILED", dir: null, pages: null, error: "boom" })] })[0];
    assert.equal(failed.action.label, "Retry generation");
    assert.equal(failed.error, "boom");
    const moved = M.jacketTechPackViews({ ...notGenerated, master: { revision: "R2-CHG08" }, approvals: [approval], techpacks: [pack()] })[0];
    assert.equal(moved.action.label, "Regenerate with R2-CHG08");
    assert.equal(moved.masterRevision, "R2-CHG07");
    const pending = M.jacketTechPackViews({ ...notGenerated, approvals: [approval], techpacks: [pack({ status: "PENDING", dir: null })] })[0];
    assert.equal(pending.action, null);
  });

  test("no generate action when the active master can't be loaded", () => {
    const state = { ...notGenerated, master: { revision: null, error: "pin mismatch" } };
    assert.equal(M.jacketTechPackViews(state)[0].action, null);
    assert.match(render(state), /The active master can(&#x27;|')t be used: pin mismatch/);
  });

  test("generation request uses POST /api/admin/orders/:id/production-techpack with a 1-based line and the reference", async () => {
    const calls = [];
    const real = globalThis.fetch;
    globalThis.fetch = async (url, init) => {
      calls.push({ url, init });
      return new Response(JSON.stringify({ techpack: pack(), approvals: [approval], techpacks: [pack()] }), { status: 200, headers: { "Content-Type": "application/json" } });
    };
    try {
      await M.generateProductionTechPack(ORDER, 1, "Confirmed by phone");
      await M.generateProductionTechPack(ORDER, 2);
    } finally {
      globalThis.fetch = real;
    }
    assert.equal(calls[0].url, `/api/admin/orders/${ORDER}/production-techpack`);
    assert.equal(calls[0].init.method, "POST");
    assert.equal(calls[0].init.headers["X-Jacketek-Admin"], "1");
    assert.deepEqual(JSON.parse(calls[0].init.body), { line: 1, approvalReference: "Confirmed by phone" });
    assert.deepEqual(JSON.parse(calls[1].init.body), { line: 2 });
  });
});

describe("Admin order page shows one production document", () => {
  // Code only: the page's doc comment explains why RFQ / the legacy drawing are no longer shown.
  const page = readFileSync(join(ROOT, "src/pages/AdminOrderPage.tsx"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
  const list = readFileSync(join(ROOT, "src/pages/AdminOrdersPage.tsx"), "utf8");

  test("the R2-CHG07 panel is on the page", () => {
    assert.match(page, /<ProductionTechPackPanel orderId=\{order\.id\} \/>/);
  });

  test("the RFQ Tech Pack and the legacy production drawing are not shown", () => {
    for (const s of ["RfqPanel", "rfqPdfUrl", "generateRfq", "ProductionPanel", "productionPdfUrl", "generateProductionPdf", "Production drawing", "Download production PDF", "RFQ", "legacy chart"])
      assert.ok(!page.includes(s), `AdminOrderPage still contains "${s}"`);
    assert.ok(!list.includes("productionPdf"), "the orders list still shows the legacy drawing status");
  });

  test("their server routes are kept (traceability)", () => {
    const server = readFileSync(join(ROOT, "server/index.mjs"), "utf8");
    assert.match(server, /parts\[4\] === "production-pdf"/);
    assert.match(server, /parts\[4\] === "rfq"/);
    assert.match(server, /handleProductionTechPack/);
  });
});
