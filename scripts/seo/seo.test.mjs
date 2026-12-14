// SEO checks of the built site (run `npm run build` first): every prerendered page, the sitemap,
// robots.txt, the server's page routing (real 404s, noindex on private routes, canonical
// redirects) and the content rules (no unsupported claims). `npm run test:seo`.
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { createSeoRouter } from "../../server/seoRoutes.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const DIST = join(ROOT, "dist");
const SITE = "https://jacketek.com";
assert.ok(existsSync(join(DIST, "seo-routes.json")), "dist/seo-routes.json missing: run npm run build");
const manifest = JSON.parse(readFileSync(join(DIST, "seo-routes.json"), "utf8"));
const routes = Object.entries(manifest.routes);
const publicRoutes = routes.filter(([, r]) => !r.draft);
const html = (file) => readFileSync(join(DIST, file), "utf8");

const attr = (tag, name) => tag.match(new RegExp(`${name}="([^"]*)"`))?.[1] ?? null;
const all = (s, re) => [...s.matchAll(re)];
const decode = (s) => s.replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#x27;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">");
function headOf(doc) {
  const head = doc.slice(0, doc.indexOf("</head>"));
  const tags = (re) => all(head, re).map((m) => m[0]);
  return {
    html: doc.match(/<html[^>]*>/)[0],
    title: decode(head.match(/<title[^>]*>([^<]*)<\/title>/)?.[1] ?? ""),
    titles: all(head, /<title/g).length,
    description: decode(attr(tags(/<meta name="description"[^>]*>/g)[0] ?? "", "content") ?? ""),
    robots: attr(tags(/<meta name="robots"[^>]*>/g)[0] ?? "", "content"),
    canonical: tags(/<link rel="canonical"[^>]*>/g).map((t) => attr(t, "href")),
    alternates: tags(/<link rel="alternate" hreflang[^>]*>/g).map((t) => [attr(t, "hreflang"), attr(t, "href")]),
    og: Object.fromEntries(tags(/<meta property="og:[^"]+"[^>]*>/g).map((t) => [attr(t, "property"), decode(attr(t, "content"))])),
    jsonld: all(head, /<script type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g).map((m) => JSON.parse(m[1])),
  };
}
const rootOf = (doc) => doc.slice(doc.indexOf('<div id="root"'), doc.lastIndexOf("</div>"));
const text = (s) => decode(s.replace(/<script[\s\S]*?<\/script>/g, " ").replace(/<style[\s\S]*?<\/style>/g, " ").replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();

test("every public page × language is prerendered (Arabic at the root, English under /en)", () => {
  const paths = publicRoutes.map(([p]) => p);
  for (const p of ["/", "/en/", "/design", "/en/design", "/senior-jackets", "/en/senior-jackets", "/varsity-jackets", "/group-orders", "/embroidery", "/materials", "/size-guide", "/how-it-works", "/faq", "/about", "/contact"]) {
    assert.ok(paths.includes(p), `${p} not prerendered`);
  }
  for (const [p, r] of routes) {
    assert.equal(r.locale === "en", p.startsWith("/en/"), `${p}: language does not match the URL`);
  }
  assert.ok(!paths.some((p) => ["/privacy", "/terms", "/returns"].includes(p.replace(/^\/en/, ""))), "legal drafts must not be published without owner approval");
});

for (const [path, route] of publicRoutes) {
  test(`page ${path}: head, H1, text, links and structured data before JavaScript`, () => {
    const doc = html(route.file);
    const h = headOf(doc);
    const lang = route.locale === "en" ? "en" : "ar-IQ";
    assert.match(h.html, new RegExp(`lang="${lang}"`));
    assert.match(h.html, new RegExp(`dir="${route.locale === "en" ? "ltr" : "rtl"}"`));
    assert.equal(h.titles, 1, "one <title>");
    assert.ok(h.title.length >= 15 && h.title.length <= 70, `title length ${h.title.length}: ${h.title}`);
    assert.ok(h.description.length >= 70 && h.description.length <= 170, `description length ${h.description.length}`);
    assert.equal(h.robots, "index, follow, max-image-preview:large");
    assert.deepEqual(h.canonical, [SITE + path], "one self-referencing canonical");

    // hreflang: ar-IQ + ar → Arabic URL, en → English URL, x-default → Arabic; reciprocal on the twin.
    const map = Object.fromEntries(h.alternates);
    assert.deepEqual(Object.keys(map).sort(), ["ar", "ar-IQ", "en", "x-default"]);
    assert.equal(map["ar-IQ"], map.ar);
    assert.equal(map["x-default"], map["ar-IQ"]);
    assert.ok(Object.values(map).includes(SITE + path), "the page lists itself");
    const twin = (route.locale === "en" ? map["ar-IQ"] : map.en).slice(SITE.length);
    const twinRoute = manifest.routes[twin];
    assert.ok(twinRoute, `twin ${twin} prerendered`);
    assert.deepEqual(Object.fromEntries(headOf(html(twinRoute.file)).alternates), map, "hreflang reciprocal");

    assert.equal(h.og["og:url"], SITE + path);
    assert.equal(h.og["og:title"], h.title);
    assert.ok(h.og["og:image"]?.startsWith(SITE + "/"), "og:image absolute");
    const ogImage = h.og["og:image"].slice(SITE.length);
    assert.ok(existsSync(join(DIST, ogImage)), `og:image file exists: ${ogImage}`);

    const body = rootOf(doc);
    const h1s = all(body, /<h1[\s>]/g).length;
    assert.equal(h1s, 1, "exactly one H1 in the HTML");
    assert.ok(text(body).length > 800, `meaningful visible text (${text(body).length} chars)`);
    const links = all(body, /<a [^>]*href="(\/[^"]*)"/g).map((m) => m[1]);
    assert.ok(links.length >= 8, `internal links (${links.length})`);
    for (const l of links) {
      const p = l.split(/[?#]/)[0];
      if (/\.[a-z0-9]+$/i.test(p)) continue;
      const priv = manifest.privatePrefixes.some((x) => p === x || p.startsWith(`${x}/`));
      assert.ok(manifest.routes[p] || priv, `${path} links to ${l}, which is neither a page nor an app route`);
      if (route.locale === "en" && manifest.routes[p]) assert.ok(p.startsWith("/en/"), `English page links to the Arabic ${p}`);
      if (route.locale === "ar-IQ" && manifest.routes[p]) assert.ok(!p.startsWith("/en/"), `Arabic page links to the English ${p}`);
    }

    // Structured data: valid JSON, one @graph, the page itself and its breadcrumb; no ratings/reviews.
    assert.equal(h.jsonld.length, 1);
    const graph = h.jsonld[0]["@graph"];
    assert.ok(Array.isArray(graph));
    const types = graph.map((n) => n["@type"]);
    assert.ok(types.some((t) => ["WebPage", "AboutPage", "ContactPage", "CollectionPage", "FAQPage"].includes(t)), "a WebPage node");
    if (path !== "/" && path !== "/en/") assert.ok(types.includes("BreadcrumbList"), "breadcrumb");
    const json = JSON.stringify(h.jsonld);
    for (const banned of ["aggregateRating", "\"review\"", "\"Review\"", "SearchAction", "LocalBusiness", "streetAddress", "telephone"]) {
      assert.ok(!json.includes(banned), `${banned} must not appear in structured data`);
    }
    const page = graph.find((n) => n.url === SITE + path);
    assert.ok(page, "a node for this URL");
    assert.equal(page.inLanguage, lang);

    // The root is marked for hydration (or a fresh render for the configurator).
    assert.match(doc, new RegExp(`<div id="root" data-ssr="${route.page === "design" ? "replace" : "hydrate"}">`));
    assert.ok(doc.includes("data-url-locale"), "URL language marker (the saved preference must not override it)");
  });
}

test("Organization: one consistent entity; sameAs only verified profiles", () => {
  const orgs = publicRoutes.flatMap(([, r]) => headOf(html(r.file)).jsonld[0]["@graph"].filter((n) => n["@id"] === `${SITE}/#organization`));
  assert.ok(orgs.length >= 2, "Organization on the homepage and About page");
  const core = (o) => JSON.stringify({ id: o["@id"], name: o.name, url: o.url, logo: o.logo, sameAs: o.sameAs, areaServed: o.areaServed });
  for (const o of orgs) assert.equal(core(o), core(orgs[0]), "same Organization facts everywhere");
  assert.deepEqual(orgs[0].sameAs, ["https://www.instagram.com/jacketek.iq/"]);
  assert.equal(orgs[0].name, "JACKETEK");
  assert.ok(!("address" in orgs[0]), "no address (online business)");
});

test("Product/Offer on /design matches the prices the shop charges", () => {
  const src = readFileSync(join(ROOT, "src/features/cart/pricing.ts"), "utf8");
  const num = (name) => Number(src.match(new RegExp(`${name}\\s*=\\s*([\\d_]+)`))?.[1].replace(/_/g, ""));
  const individual = num("INDIVIDUAL_BASE_PRICE_IQD");
  const group = num("GROUP_BASE_PRICE_IQD");
  const minimum = num("GROUP_MINIMUM");
  for (const path of ["/design", "/en/design"]) {
    const g = headOf(html(manifest.routes[path].file)).jsonld[0]["@graph"];
    const product = g.find((n) => n["@type"] === "Product");
    assert.ok(product, `${path}: Product`);
    assert.ok(product.image.length >= 1 && product.image.every((i) => existsSync(join(DIST, i.replace(SITE, "")))), "product images exist");
    // One Offer: the single-jacket price. The group price is not in the schema (Google has no
    // quantity-conditional price), only on the visible page, with its minimum.
    const offer = product.offers;
    assert.ok(offer && !Array.isArray(offer), `${path}: exactly one Offer`);
    assert.equal(Number(offer.price), individual);
    assert.equal(offer.priceCurrency, "IQD");
    assert.ok(!("availability" in offer), `${path}: no availability (no supported value fits made-to-order)`);
    assert.ok(!("eligibleQuantity" in offer));
    assert.ok(!JSON.stringify(g).includes(String(group)), `${path}: group price not in structured data`);
    const visible = text(rootOf(html(manifest.routes[path].file)));
    assert.ok(visible.includes(individual.toLocaleString("en-US")) && visible.includes(group.toLocaleString("en-US")), `${path}: prices are visible on the page`);
    assert.ok(visible.includes(String(minimum)), `${path}: group minimum is visible`);
    assert.ok(!JSON.stringify(product).includes("aggregateRating"));
  }
});

test("sitemap.xml: exactly the canonical public URLs, with alternates", () => {
  const xml = readFileSync(join(DIST, "sitemap.xml"), "utf8");
  assert.match(xml, /^<\?xml version="1.0" encoding="UTF-8"\?>/);
  const locs = all(xml, /<loc>([^<]+)<\/loc>/g).map((m) => m[1]);
  assert.deepEqual([...locs].sort(), publicRoutes.map(([p]) => SITE + p).sort());
  for (const l of locs) {
    const p = l.slice(SITE.length);
    assert.ok(!manifest.privatePrefixes.some((x) => p.startsWith(x)), `private ${p} in sitemap`);
    assert.deepEqual(headOf(html(manifest.routes[p].file)).canonical, [l], `${p}: sitemap URL is the canonical`);
  }
  assert.equal(all(xml, /<url>/g).length, locs.length);
  assert.equal(all(xml, /hreflang="x-default"/g).length, locs.length);
  for (const m of all(xml, /<lastmod>([^<]+)<\/lastmod>/g)) assert.match(m[1], /^\d{4}-\d{2}-\d{2}$/);
  for (const m of all(xml, /<image:loc>([^<]+)<\/image:loc>/g)) assert.ok(existsSync(join(DIST, m[1].slice(SITE.length))), m[1]);
});

test("robots.txt: search crawlers and OAI-SearchBot allowed, GPTBot disallowed, private paths blocked", () => {
  const robots = readFileSync(join(DIST, "robots.txt"), "utf8");
  const groups = robots.split(/\n\s*\n/).map((g) => g.split("\n").filter((l) => l && !l.startsWith("#")));
  const groupFor = (ua) => groups.find((g) => g.some((l) => l.toLowerCase() === `user-agent: ${ua.toLowerCase()}`));
  for (const ua of ["*", "Googlebot", "Bingbot", "OAI-SearchBot"]) {
    const g = groupFor(ua);
    assert.ok(g, `${ua} group`);
    assert.ok(!g.includes("Disallow: /"), `${ua} must not be blocked from the site`);
    for (const p of ["/api/", "/admin", "/order/", "/cash-payment", "/join/"]) assert.ok(g.includes(`Disallow: ${p}`), `${ua}: ${p}`);
    for (const [path] of publicRoutes) assert.ok(!g.some((l) => l.startsWith("Disallow: ") && l.slice(10) !== "" && path.startsWith(l.slice(10))), `${ua} may crawl ${path}`);
  }
  assert.deepEqual(groupFor("GPTBot").filter((l) => !l.startsWith("User-agent")), ["Disallow: /"]);
  assert.match(robots, /^Sitemap: https:\/\/jacketek\.com\/sitemap\.xml$/m);
});

test("server routing: real 404, noindex on private routes, canonical redirects", () => {
  const r = createSeoRouter(DIST);
  for (const [p, route] of routes) assert.deepEqual(r.resolve(p), { file: join(DIST, route.file), status: 200, robots: route.draft ? "noindex, nofollow" : null });
  for (const p of ["/nope", "/en/nope", "/DESIGN", "/design/x", "/en/cart", "/wp-login.php.html", "/_pages/ar-IQ/home", "/seo-routes.json"]) {
    const res = r.resolve(p);
    assert.equal(res.status, 404, p);
    assert.equal(res.robots, "noindex, nofollow", p);
  }
  for (const p of ["/cart", "/checkout", "/auth", "/order/JK-ABC", "/cash-payment", "/cash-payment/x/y", "/groups", "/groups/abc", "/join/token", "/admin", "/admin/orders"]) {
    const res = r.resolve(p);
    assert.equal(res.status, 200, p);
    assert.equal(res.robots, "noindex, nofollow", p);
    assert.equal(res.file, join(DIST, manifest.app));
  }
  assert.deepEqual(r.resolve("/design/"), { redirect: "/design" });
  assert.deepEqual(r.resolve("/en"), { redirect: "/en/" });
  assert.deepEqual(r.resolve("/en/senior-jackets/"), { redirect: "/en/senior-jackets" });
  assert.deepEqual(r.resolve("/index.html"), { redirect: "/" });
  assert.match(html(manifest.notFound["ar-IQ"]), /<meta name="robots" content="noindex/);
  assert.match(html(manifest.notFound.en), /<html lang="en"/);
  assert.match(html(manifest.app), /<meta name="robots" content="noindex, nofollow" \/>/);
});

test("content rules: no unsupported claims in published pages", () => {
  const banned = [
    /unisex/i, /genuine leather/i, /real leather/i, /\bPU\b/, /faux leather/i, /vegan leather/i, /جلد طبيعي/, /جلد صناعي/, /يونيسكس/,
    /\b\d{1,3}\s?%\s?(wool|cotton|polyester)/i, /refund/i, /money.back/i, /استرجاع المبلغ/, /all (18 )?governorates/i, /كل المحافظات/,
    /aggregateRating/, /\bawards?\b/i, /years of experience/i, /\bthousands of\b/i, /best in Iraq/i, /#1/,
  ];
  for (const [path, route] of publicRoutes) {
    const visible = text(html(route.file));
    for (const re of banned) assert.ok(!re.test(visible), `${path}: "${visible.match(re)?.[0]}" is not a supported claim`);
  }
});

test("llms.txt lists only public pages", () => {
  const llms = readFileSync(join(DIST, "llms.txt"), "utf8");
  const urls = all(llms, /\((https:\/\/jacketek\.com[^)]*)\)/g).map((m) => m[1].slice(SITE.length));
  for (const u of urls) assert.ok(manifest.routes[u] && !manifest.routes[u].draft, u);
});
