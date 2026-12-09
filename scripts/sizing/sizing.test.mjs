// Size system + "Find your size" calculator — unit tests (node:test).
//   npm run test:sizing
// Bundles the website's own TypeScript (src/features/sizing/recommend.ts, the catalog) with esbuild —
// the same code the browser runs. Passing tests show the algorithm behaves as designed on these cases;
// they are NOT evidence of real-world fit accuracy (that needs fit sessions with real customers).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { before, describe, test } from "node:test";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const REGISTRY = JSON.parse(readFileSync(join(ROOT, "garment-spec/JACKETEK_FACTORY_MASTER_ORIG_R2/traceability/sizing/size-system.json"), "utf8"));
const MODEL = JSON.parse(readFileSync(join(ROOT, "garment-spec/JACKETEK_FACTORY_MASTER_ORIG_R2/traceability/sizing/anthropometric-model.json"), "utf8"));
let Z;

before(async () => {
  const esbuild = await import("esbuild");
  const out = await esbuild.build({
    stdin: {
      contents: ['export * from "@/features/sizing/recommend";', 'export { SIZES, LEGACY_SIZES } from "@/features/configurator/model/catalog";',
        'export { migrateConfig } from "@/features/configurator/state/migrateDesign";', 'export { createDefaultConfig } from "@/features/configurator/model/config";',
        'export { MEASUREMENTS, measurementCm, formatMeasure } from "@/features/sizing/measurements";', 'export { MEASURE_GUIDES } from "@/three/measure/measurementAnchors";',
        'export { configuratorReducer, createInitialState } from "@/features/configurator/state/reducer";'].join("\n"),
      resolveDir: ROOT, loader: "ts",
    },
    bundle: true, platform: "node", format: "esm", write: false, alias: { "@": join(ROOT, "src") }, logLevel: "silent",
  });
  Z = await import(`data:text/javascript;base64,${Buffer.from(out.outputFiles[0].text).toString("base64")}`);
});
const rec = (heightCm, weightKg, chestCm = null, fit = "regular") => Z.recommendSize({ heightCm, weightKg, chestCm, fit });
const order = (s) => ["S", "M", "L", "XL"].indexOf(s);

describe("one source of truth", () => {
  test("website chart = sizing registry (no hand-typed table) and the catalog offers exactly S / M / L / XL", () => {
    const W = Z.SIZE_SYSTEM;
    assert.equal(W.registrySha256OfContent, REGISTRY.sha256OfContent, "website subset written from the current registry");
    assert.deepEqual([...Z.SIZES], REGISTRY.sizes);
    assert.deepEqual([...Z.SIZES], ["S", "M", "L", "XL"]);
    for (const s of REGISTRY.sizes) {
      for (const k of ["chestCircumference", "chestFlat", "acrossShoulder", "hpsLength", "sleeveLength", "cbToCuff"]) assert.equal(W.chart[s][k], REGISTRY.garment[s][k].cm, `${s} ${k}`);
      assert.deepEqual(W.body[s].chestCm, REGISTRY.body[s].chestCm);
    }
    for (const k of ["a", "b", "c"]) assert.equal(W.model.chest[k], MODEL.chest[k], `chest model ${k} = the ANSUR II fit`);
    assert.equal(W.model.reachSlope, MODEL.reach.e, "reach slope = the ANSUR II fit");
  });
  test("graded chart increases monotonically and M is the CHG-07 base (chest 119.00, shoulder 51.00)", () => {
    const c = Z.SIZE_SYSTEM.chart;
    assert.equal(c.M.chestCircumference, 119);
    assert.equal(c.M.acrossShoulder, 51);
    for (const k of ["chestCircumference", "acrossShoulder", "hpsLength", "sleeveLength"])
      for (let i = 1; i < 4; i++) assert.ok(c[Z.SIZES[i]][k] > c[Z.SIZES[i - 1]][k], `${k} ${Z.SIZES[i]}`);
  });
  test("legacy XS / XXL in a saved design are cleared (customer chooses again), S–XL kept", () => {
    for (const legacy of Z.LEGACY_SIZES) assert.equal(Z.migrateConfig({ ...Z.createDefaultConfig(), size: legacy }).config.size, null, legacy);
    for (const s of Z.SIZES) assert.equal(Z.migrateConfig({ ...Z.createDefaultConfig(), size: s }).config.size, s);
  });
});

describe("calculator", () => {
  test("same height, increasing weight → same or larger size, never smaller", () => {
    const seq = [58, 66, 74, 82, 90, 100, 110].map((w) => rec(178, w));
    assert.ok(seq.every((r) => r.ok));
    for (let i = 1; i < seq.length; i++) assert.ok(order(seq[i].size) >= order(seq[i - 1].size), `178 cm ${seq[i].size} after ${seq[i - 1].size}`);
    assert.equal(seq[0].size, "S");
    assert.equal(seq.at(-1).size, "XL");
  });
  test("same weight, different heights: the chest estimate falls with height (leaner build), sleeves are checked", () => {
    const short = rec(165, 80), tall = rec(192, 80);
    assert.ok(short.bodyChestCm > tall.bodyChestCm);
    assert.ok(order(short.size) >= order(tall.size));
    assert.ok(["slightlyShort", "short", "good"].includes(tall.sleeve), tall.sleeve);
  });
  test("similar height / weight, different measured chest → the chest decides", () => {
    const a = rec(178, 78, 94), b = rec(178, 78, 100), c = rec(178, 78, 106);
    assert.deepEqual([a.size, b.size, c.size], ["S", "M", "L"]);
    for (const r of [a, b, c]) assert.equal(r.basis, "measuredChest");
    assert.equal(b.easeCm, 19);
  });
  test("measured chest exactly at the S/M line → both sizes shown, 'between'", () => {
    const line = (Z.SIZE_SYSTEM.chart.S.chestCircumference + Z.SIZE_SYSTEM.chart.M.chestCircumference) / 2 - 20;
    const r = rec(176, 72, line);
    assert.equal(r.certainty, "between");
    assert.deepEqual([r.size, r.alternative].sort(), ["M", "S"]);
    assert.equal(r.alternativeReason, "betweenSizes");
  });
  test("measured chest in the middle of M → clear M, no alternative", () => {
    const r = rec(178, 75, 99);
    assert.equal(r.size, "M");
    assert.equal(r.alternative, null);
    assert.equal(r.certainty, "clear");
  });
  test("roomier preference moves the same body to the same or a bigger size", () => {
    for (const [h, w, c] of [[175, 70, null], [180, 85, null], [178, 78, 98], [170, 64, 92]]) {
      const reg = rec(h, w, c, "regular"), roomy = rec(h, w, c, "roomy");
      assert.ok(order(roomy.size) >= order(reg.size), `${h}/${w}/${c}`);
    }
    assert.equal(rec(178, 78, 99, "roomy").size, "L");
  });
  test("very tall / very short: sleeve warnings, neighbour offered only if the chest still fits", () => {
    const tall = rec(200, 80);
    assert.ok(tall.ok && ["short", "slightlyShort"].includes(tall.sleeve) || tall.alternativeReason === "sleeveShort", JSON.stringify(tall));
    const small = rec(150, 50);
    assert.ok(small.ok);
    assert.equal(small.size, "S");
    if (small.alternative) assert.ok(order(small.alternative) >= 0);
  });
  test("outside the range: XL / S named with an explicit out-of-range flag, never a size outside S–XL", () => {
    const big = rec(185, 150), huge = rec(180, 120, 125), tiny = rec(160, 45, 78);
    assert.equal(big.outOfRange, "aboveRange");
    assert.equal(big.size, "XL");
    assert.equal(huge.outOfRange, "aboveRange");
    assert.equal(tiny.outOfRange, "belowRange");
    assert.equal(tiny.size, "S");
    for (const r of [big, huge, tiny]) assert.equal(r.alternative, null);
  });
  test("chest is optional: height + weight alone give a preliminary size with a ±4 cm chest range", () => {
    const r = rec(178, 78);
    assert.equal(r.basis, "heightWeight");
    assert.ok(["M", "L"].includes(r.size));
    assert.equal(Math.round((r.bodyChestRangeCm[1] - r.bodyChestRangeCm[0]) * 10) / 10, 8);
    const shares = Object.values(r.shares).reduce((a, b) => a + b, 0);
    assert.ok(Math.abs(shares - 1) < 1e-6);
  });
  test("invalid input is refused with field errors, never a size", () => {
    assert.deepEqual(rec(null, null).errors, ["heightRequired", "weightRequired"]);
    assert.deepEqual(rec(90, 70).errors, ["heightRange"]);
    assert.deepEqual(rec(178, 20).errors, ["weightRange"]);
    assert.deepEqual(rec(178, 78, 200).errors, ["chestRange"]);
    assert.deepEqual(rec(Number.NaN, 78).errors, ["heightRequired"]);
    assert.equal(rec(178, -5).ok, false);
  });
  test("input parsing: Arabic-Indic / Persian digits, comma decimals, empty → null", () => {
    assert.equal(Z.parseMeasure("١٧٨"), 178);
    assert.equal(Z.parseMeasure("۷۸٫۵"), 78.5);
    assert.equal(Z.parseMeasure("98,5"), 98.5);
    assert.equal(Z.parseMeasure("  "), null);
    assert.ok(Number.isNaN(Z.parseMeasure("abc")));
  });
  test("units: cm → inches (2.54) for the chart", () => {
    assert.equal(Z.toInches(119), 46.9);
    assert.equal(Z.toInches(2.54), 1);
    assert.equal(Z.toInches(51), 20.1);
  });
  test("deterministic and the estimate matches the ANSUR II power law", () => {
    assert.deepEqual(rec(181, 84), rec(181, 84));
    const m = Z.SIZE_SYSTEM.model.chest;
    assert.ok(Math.abs(Z.estimateChestCm(181, 84) - Math.exp(m.a) * 84 ** m.b * 181 ** m.c) < 1e-9);
    assert.ok(Math.abs(Z.phi(0) - 0.5) < 1e-9 && Math.abs(Z.phi(1.96) - 0.975) < 1e-4);
  });
});


// Measurement guides on the 3D jacket (Review: shown by default; Hide / Show measurements).
const src = (f) => readFileSync(join(ROOT, f), "utf8");
describe("3D measurement guides", () => {
  test("A–D are the registry's chart POMs (chest = full round B01-C, length = HPS B07, sleeve = shoulder point → cuff S02-E)", () => {
    assert.deepEqual(Z.MEASUREMENTS.map((m) => [m.id, m.key, m.pom]), [
      ["A", "chestCircumference", "B01-C"], ["B", "acrossShoulder", "B09"], ["C", "hpsLength", "B07"], ["D", "sleeveLength", "S02-E"],
    ]);
    for (const m of Z.MEASUREMENTS) assert.equal(REGISTRY.garmentDefinitions.find((d) => d.key === m.key)?.pom, m.pom, m.key);
    assert.match(REGISTRY.garmentDefinitions.find((d) => d.key === "chestCircumference").definition, /Full round/);
  });
  test("overlay values come from the registry, with the chart's rounding", () => {
    for (const s of REGISTRY.sizes) {
      for (const m of Z.MEASUREMENTS) {
        assert.equal(Z.measurementCm(s, m), REGISTRY.garment[s][m.key].cm, `${s} ${m.id}`);
        const half = Math.round(REGISTRY.garment[s][m.key].cm * 2) / 2;
        assert.equal(Number(Z.formatMeasure(Z.measurementCm(s, m), "cm")), half);
        assert.equal(Z.formatMeasure(Z.measurementCm(s, m), "in"), Z.toInches(REGISTRY.garment[s][m.key].cm).toFixed(1));
      }
    }
    assert.equal(Z.formatMeasure(Z.measurementCm("M", Z.MEASUREMENTS[0]), "cm"), "119");
    // no second copy of the chart values in the overlay code
    for (const f of ["src/features/sizing/measurements.ts", "src/three/measure/MeasurementGuides.tsx", "src/three/measure/measurementAnchors.ts", "src/features/configurator/components/ConfiguratorStage.tsx"]) {
      assert.doesNotMatch(src(f), /\b(113\.02|119\.0|124\.98|130\.97|49\.5|52\.5|66\.21|68\.71|71\.21|73\.71)\b/, f);
    }
  });
  test("switching size changes every value (larger size → larger value); the mesh is not rescaled", () => {
    for (const m of Z.MEASUREMENTS) {
      const v = REGISTRY.sizes.map((s) => Z.measurementCm(s, m));
      for (let i = 1; i < v.length; i++) assert.ok(v[i] > v[i - 1], `${m.id} ${REGISTRY.sizes[i]}`);
    }
    assert.doesNotMatch(src("src/three/measure/MeasurementGuides.tsx"), /\bsize\b.*scale|scale.*\bsize\b/);
  });
  test("measurement mode never changes the selected size (UI state only; camera views leave the design untouched)", () => {
    for (const f of ["src/features/sizing/measureContext.tsx", "src/features/sizing/measureView.ts", "src/three/measure/MeasurementGuides.tsx", "src/features/configurator/components/ConfiguratorStage.tsx"]) {
      assert.doesNotMatch(src(f), /setSize/, f);
    }
    let st = Z.createInitialState();
    st = Z.configuratorReducer(st, { type: "setSize", size: "L" });
    const config = st.config;
    for (const view of ["front", "threeQuarter", "front"]) st = Z.configuratorReducer(st, { type: "setView", view });
    assert.equal(st.config, config, "setView leaves the design (and its size) untouched");
    assert.equal(st.config.size, "L");
  });
  test("on by default on every visit to Review; the toggle reads Hide / Show measurements", () => {
    const stage = src("src/features/configurator/components/ConfiguratorStage.tsx");
    assert.match(stage, /setActive\(review\)/, "entering Review switches the guides on, leaving switches them off");
    assert.match(stage, /measuring \? t\("configurator\.sizing\.measure\.hide"\) : t\("configurator\.sizing\.measure\.show"\)/);
    // not saved anywhere: a hidden state lasts for the current visit only
    assert.doesNotMatch(src("src/features/sizing/measureContext.tsx"), /localStorage|sessionStorage|indexedDB/);
    assert.match(src("src/features/sizing/measureContext.tsx"), /useCallback\(\(on: boolean\)/, "stable setter: hiding is not undone by a re-render");
    for (const [f, hide, show] of [["src/locales/en/configurator.ts", "Hide measurements", "Show measurements"], ["src/locales/ar-IQ/configurator.ts", "إخفاء القياسات", "إظهار القياسات"]]) {
      const l = src(f);
      assert.ok(l.includes(`hide: "${hide}"`) && l.includes(`show: "${show}"`), f);
    }
  });
  test("the static 2D measurement illustration is gone from the size chart", () => {
    const chart = src("src/features/sizing/SizeChart.tsx");
    assert.doesNotMatch(chart, /MeasureDiagram|<svg|<figure/);
    assert.match(chart, /useMeasureView/);
  });
  test("guide anchors: on the model, on its front side (no labels floating on the back)", () => {
    for (const [id, g] of Object.entries(Z.MEASURE_GUIDES)) {
      assert.ok(g.line.length >= 2, id);
      for (const [x, y, z] of [...g.line, g.label, ...g.extensions.flat()]) {
        assert.ok(Math.abs(x) <= 0.36 && y >= 0 && y <= 0.76, `${id} inside the jacket's space`);
        assert.ok(z >= -0.03, `${id} front side`);
      }
    }
    const D = Z.MEASURE_GUIDES.D.line;
    assert.ok(D[0][1] > 0.55 && D.at(-1)[1] < 0.02, "D runs shoulder point → cuff edge");
    const C = Z.MEASURE_GUIDES.C.line;
    assert.ok(C[0][1] > 0.68 && C.at(-1)[1] < 0.05, "C runs HPS → finished waistband edge");
  });
});
