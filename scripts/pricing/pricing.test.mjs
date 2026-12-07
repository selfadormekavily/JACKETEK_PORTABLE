// Pricing, fixed options and design migration — unit tests (node:test).
//   npm run test:pricing
// Bundles the website's own TypeScript (pricing rules, catalog, design
// migration) with esbuild — the same code the browser and the server run.
import assert from "node:assert/strict";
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
        'export * from "@/features/cart/pricing";',
        'export { quoteGroup, GROUP_PRICING } from "@/features/cart/groupPricing";',
        'export { JACKET_COLOURS, PALETTE, FABRIC_COLOURS, LEATHER_COLOURS, MATERIALS, FIXED_MATERIALS, BUTTON_FINISHES, ALL_BUTTON_FINISHES, getColour, getButtonFinish, paletteFor } from "@/features/configurator/model/catalog";',
        'export { createDefaultConfig, normalizeChoices } from "@/features/configurator/model/config";',
        'export { migrateConfig } from "@/features/configurator/state/migrateDesign";',
        'export { configuratorReducer, createInitialState } from "@/features/configurator/state/reducer";',
      ].join("\n"),
      resolveDir: ROOT,
      loader: "ts",
    },
    bundle: true,
    platform: "node",
    format: "esm",
    write: false,
    alias: { "@": join(ROOT, "src") },
    logLevel: "silent",
  });
  M = await import(`data:text/javascript;base64,${Buffer.from(out.outputFiles[0].text).toString("base64")}`);
});

const text = (placement, t = "AB") => ({ id: `t-${placement}`, kind: "text", text: t, image: null, placement });
const image = (placement) => ({ id: `i-${placement}`, kind: "image", text: "", image: { src: "data:image/png;base64,AA", aspect: 1 }, placement });
const jacket = (...embroidery) => ({ ...M.createDefaultConfig(), embroidery });

describe("pricing constants (single source of truth)", () => {
  test("base prices, minimum and zone surcharges", () => {
    assert.equal(M.INDIVIDUAL_BASE_PRICE_IQD, 100000);
    assert.equal(M.GROUP_BASE_PRICE_IQD, 85000);
    assert.equal(M.GROUP_MINIMUM, 8);
    assert.equal(M.LEFT_SLEEVE_UPPER_SURCHARGE, 0);
    assert.equal(M.LEFT_SLEEVE_MIDDLE_SURCHARGE, 10000);
    assert.equal(M.LEFT_SLEEVE_LOWER_SURCHARGE, 10000);
    assert.equal(M.RIGHT_SLEEVE_UPPER_SURCHARGE, 0);
    assert.equal(M.RIGHT_SLEEVE_MIDDLE_SURCHARGE, 0);
    assert.equal(M.RIGHT_SLEEVE_LOWER_SURCHARGE, 10000);
    assert.equal(M.PRICING.currency, "IQD");
  });
});

describe("one jacket's price", () => {
  test("individual base: 100,000 IQD", () => {
    assert.equal(M.priceJacket(jacket(), "individual").unitPrice, 100000);
  });
  test("group base: 85,000 IQD", () => {
    assert.equal(M.priceJacket(jacket(), "group").unitPrice, 85000);
  });
  test("left upper is free", () => {
    const p = M.priceJacket(jacket(text("leftSleeveUpper")));
    assert.equal(p.unitPrice, 100000);
    assert.deepEqual(p.surcharges, []);
  });
  test("left middle +10,000", () => assert.equal(M.priceJacket(jacket(text("leftSleeveMiddle"))).unitPrice, 110000));
  test("left lower +10,000", () => assert.equal(M.priceJacket(jacket(image("leftSleeveLower"))).unitPrice, 110000));
  test("right upper is free", () => assert.equal(M.priceJacket(jacket(text("rightSleeveUpper"))).unitPrice, 100000));
  test("right middle is free", () => assert.equal(M.priceJacket(jacket(text("rightSleeveMiddle"))).unitPrice, 100000));
  test("right lower +10,000", () => assert.equal(M.priceJacket(jacket(text("rightSleeveLower"))).unitPrice, 110000));
  test("chest and back zones are included", () => {
    assert.equal(M.priceJacket(jacket(text("leftChest"), image("rightChest"), image("mainBack"), text("backQuote"))).unitPrice, 100000);
  });
  test("multiple paid zones add up: left middle + left lower + right lower = 130,000", () => {
    const p = M.priceJacket(jacket(text("leftSleeveMiddle"), image("leftSleeveLower"), text("rightSleeveLower"), text("leftSleeveUpper")));
    assert.equal(p.unitPrice, 130000);
    assert.deepEqual(p.surcharges.map((s) => s.placement), ["leftSleeveMiddle", "leftSleeveLower", "rightSleeveLower"]);
  });
  test("group member: 85,000 + the same surcharges", () => {
    assert.equal(M.priceJacket(jacket(text("leftSleeveMiddle"), text("rightSleeveLower")), "group").unitPrice, 105000);
  });
  test("unused zones add nothing: empty text, missing image", () => {
    const p = M.priceJacket(jacket({ ...text("leftSleeveMiddle"), text: "   " }, { ...image("leftSleeveLower"), image: null }));
    assert.equal(p.unitPrice, 100000);
  });
  test("a zone is charged once, whatever its layers / elements", () => {
    const layered = { ...image("leftSleeveMiddle"), image: { src: "x", aspect: 1, colourway: { colours: { fill: "red", outline: "black", shadow: "gray" } } } };
    const p = M.priceJacket(jacket(layered, { ...text("leftSleeveMiddle"), id: "dup" }));
    assert.equal(p.unitPrice, 110000);
    assert.equal(p.surcharges.length, 1);
  });
});

describe("group quote", () => {
  const line = (id, member, quantity, config = null) => ({ itemId: id, memberId: member, quantity, config });
  test("8 jackets: group base 85,000", () => {
    const q = M.quoteGroup([line("a", "m1", 5), line("b", "m2", 3)]);
    assert.equal(q.qualifies, true);
    assert.equal(q.unitPrice, 85000);
    assert.equal(q.total, 8 * 85000);
  });
  test("under the threshold (7) does NOT get the group base", () => {
    const q = M.quoteGroup([line("a", "m1", 4), line("b", "m2", 3)]);
    assert.equal(q.qualifies, false);
    assert.equal(q.unitPrice, 100000);
    assert.equal(q.jacketsToGroupPrice, 1);
    assert.equal(q.total, 7 * 100000);
  });
  test("surcharges ride on the group base per jacket", () => {
    const q = M.quoteGroup([line("a", "m1", 7), line("b", "m2", 1, jacket(text("leftSleeveLower")))]);
    assert.equal(q.total, 7 * 85000 + 95000);
    assert.equal(q.members.find((m) => m.memberId === "m2").total, 95000);
  });
});

describe("fixed options", () => {
  test("only five colours exist, in every part's palette", () => {
    assert.deepEqual(M.JACKET_COLOURS.map((c) => c.id), ["burgundy", "dark-navy", "black", "gray", "soya-milk"]);
    assert.deepEqual(M.JACKET_COLOURS.map((c) => c.hex), ["#4F1021", "#101C30", "#111111", "#6B6B6B", "#F1E9DA"]);
    for (const part of ["felt", "leather", "rib"]) assert.equal(M.paletteFor(part).length, 5);
  });
  test("body = Wool Melton only, sleeves = Leather only", () => {
    assert.deepEqual(M.FIXED_MATERIALS, { body: "felt", sleeves: "leather" });
    assert.equal(M.MATERIALS.find((m) => m.id === "felt").name, "Wool Melton");
    assert.ok(!M.MATERIALS.some((m) => /cotton/i.test(m.name + m.description)));
    assert.deepEqual(M.createDefaultConfig().materials, { body: "felt", sleeves: "leather" });
  });
  test("snaps = Black / Silver only", () => {
    assert.deepEqual(M.BUTTON_FINISHES.map((b) => b.id), ["black", "silver"]);
  });
  test("the configurator refuses colours and finishes outside the offer", () => {
    const s = M.createInitialState ? M.createInitialState() : { config: M.createDefaultConfig(), ui: {} };
    assert.equal(M.configuratorReducer(s, { type: "setButtons", finish: "gold" }), s);
    assert.equal(M.configuratorReducer(s, { type: "setColour", zone: "body", colour: "fabric-pink" }), s);
    assert.equal(M.configuratorReducer(s, { type: "setColour", zone: "body", colour: "fabric-gray" }).config.colours.body, "fabric-gray");
  });
});

describe("old saved designs (backward compatibility)", () => {
  const old = {
    colours: { body: "fabric-navy", sleeves: "leather-white", trim: "fabric-red" },
    materials: { body: "leather", sleeves: "felt" },
    buttons: "gold",
    zipper: false,
    embroidery: [],
    size: "M",
    fit: "relaxed",
  };
  test("legacy colours, materials and snaps migrate to today's options", () => {
    const { config, changed } = M.migrateConfig(old);
    assert.equal(changed, true);
    assert.deepEqual(config.materials, { body: "felt", sleeves: "leather" });
    assert.deepEqual(config.colours, { body: "fabric-dark-navy", sleeves: "leather-soya-milk", trim: "fabric-burgundy" });
    assert.equal(config.buttons, "silver");
    assert.equal(M.migrateConfig({ ...old, buttons: "gunmetal" }).config.buttons, "black");
  });
  test("the original single palette and unknown ids never crash", () => {
    const { config } = M.migrateConfig({ ...old, colours: { body: "navy", sleeves: "ivory", trim: "not-a-colour" } });
    assert.equal(config.colours.body, "fabric-dark-navy");
    assert.equal(config.colours.sleeves, "leather-soya-milk");
    assert.equal(config.colours.trim, M.createDefaultConfig().colours.trim);
  });
  test("a current design comes back unchanged", () => {
    const current = M.createDefaultConfig();
    const { config, changed } = M.migrateConfig({ ...current, size: "M" });
    assert.equal(changed, false);
    assert.deepEqual(config.colours, current.colours);
  });
  test("historical colour / finish ids still resolve for display (orders are not rewritten)", () => {
    assert.equal(M.getColour("fabric-pink").name, "Pink");
    assert.equal(M.getButtonFinish("gold").name, "Gold");
  });
});

describe("delivery fee and the 50 % deposit", () => {
  test("delivery is 5,000 IQD once per order", () => {
    assert.equal(M.DELIVERY_FEE_IQD, 5000);
    assert.equal(M.PRICING.deliveryFee, 5000);
  });
  test("total = jackets + paid zones + delivery; deposit = 50 %; remaining = the rest", () => {
    const jacket130 = M.priceJacket(jacket(text("leftSleeveMiddle"), image("leftSleeveLower"), text("rightSleeveLower"))).unitPrice;
    assert.deepEqual(M.orderAmounts(jacket130), { subtotal: 130000, delivery: 5000, total: 135000, deposit: 67500, remaining: 67500 });
    assert.deepEqual(M.orderAmounts(2 * 100000), { subtotal: 200000, delivery: 5000, total: 205000, deposit: 102500, remaining: 102500 });
  });
  test("whole dinars: an odd total rounds the deposit up; deposit + remaining = total", () => {
    const a = M.orderAmounts(100001);
    assert.equal(a.deposit, 52501);
    assert.equal(a.remaining, 52500);
    assert.equal(a.deposit + a.remaining, a.total);
  });
});

describe("payment reference and checkout locations (display only; the server decides)", () => {
  const bundle = async (spec, withDefault = spec.includes("/locales/")) => {
    const esbuild = await import("esbuild");
    const out = await esbuild.build({ stdin: { contents: `export * from "${spec}";${withDefault ? ` export { default } from "${spec}";` : ""}`, resolveDir: ROOT, loader: "ts" }, bundle: true, platform: "node", format: "esm", write: false, alias: { "@": join(ROOT, "src") }, logLevel: "silent" });
    return import(`data:text/javascript;base64,${Buffer.from(out.outputFiles[0].text).toString("base64")}`);
  };

  test("a typed PAY- reference is normalised as typed; the retired code helpers are gone", async () => {
    const P = await bundle("@/features/cart/payment");
    assert.equal(P.formatPaymentReference("pay 7k3m9q"), "PAY-7K3M9Q");
    assert.equal(P.formatPaymentReference("7K3"), "PAY-7K3");
    assert.equal(P.formatPaymentReference("PAY-7K3M9Q-EXTRA"), "PAY-7K3M9Q");
    assert.equal(P.formatPaymentReference(""), "");
    assert.equal(P.formatCashCode, undefined);
    assert.equal(P.QI_CARD_WALLET, "5137641238");
    assert.equal(P.PAYMENT_POINT.id, "BOOK_CENTER_HAY_AL_JAMIAA");
  });

  test("checkout suggests Iraq's 18 governorates, Baghdad first; older (Jordanian) cities stay readable", async () => {
    const C = await bundle("@/features/cart/cities");
    const values = C.CITIES.map((c) => c.value);
    assert.deepEqual(values, [
      "Baghdad", "Basra", "Erbil", "Sulaymaniyah", "Najaf", "Karbala", "Mosul", "Kirkuk", "Duhok",
      "Anbar", "Diyala", "Wasit", "Babil", "Maysan", "Dhi Qar", "Muthanna", "Qadisiyah", "Salah al-Din",
    ]);
    assert.ok(!values.includes("Amman") && !values.includes("Zarqa"));
    // Every governorate has a name in both languages.
    const ar = (await bundle("@/locales/ar-IQ/checkout")).default.cities;
    const en = (await bundle("@/locales/en/checkout")).default.cities;
    for (const c of C.CITIES) assert.ok(ar[c.key] && en[c.key], c.key);
    assert.equal(ar.Baghdad, "بغداد");
    assert.equal(ar.Qadisiyah, "الديوانية");
    // Picking the Arabic name records the English one; anything else is kept as typed.
    assert.equal(C.cityValue("بغداد", (k) => ar[k]), "Baghdad");
    assert.equal(C.cityValue("ذي قار", (k) => ar[k]), "Dhi Qar");
    assert.equal(C.cityValue("Amman", (k) => ar[k]), "Amman");
    // An order recorded with an older city has no key: it is shown exactly as stored.
    assert.equal(C.cityKey("Amman"), undefined);
    assert.equal(C.cityKey("Dhi Qar"), "DhiQar");
    // The area placeholder stays.
    assert.equal((await bundle("@/locales/ar-IQ/checkout")).default.fields.areaPlaceholder, "حي الجامعة");
  });
});
