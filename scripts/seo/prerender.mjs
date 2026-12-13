// Prerenders the public pages into static HTML (run by `npm run build`, after the client build and
// the SSR build of src/entry-server.tsx into dist-ssr/).
//
// Writes into dist/:
//   _pages/<locale>/<page>.html  every public page × language: full <head> (title, description,
//                                 canonical, hreflang, Open Graph, Twitter, JSON-LD) and the page's
//                                 visible HTML inside #root (data-ssr="hydrate" | "replace")
//   _pages/<locale>/404.html      the not-found page (served with status 404, noindex)
//   _pages/app.html               the application shell for private routes (noindex)
//   seo-routes.json               URL → file manifest for the Node server (server/seoRoutes.mjs)
//   sitemap.xml                   canonical public URLs with hreflang alternates and product images
//   llms.txt                      optional plain-text index of the public pages
// _pages/ and seo-routes.json are never served by URL (the server refuses them).
//
// Options: VITE_SEO_DRAFTS=1 also renders the legal drafts (noindex, not in the sitemap).
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const DIST = join(ROOT, "dist");
const SSR = join(ROOT, "dist-ssr");
const entryFile = ["entry-server.js", "entry-server.mjs"].map((f) => join(SSR, f)).find(existsSync);
if (!entryFile) throw new Error("dist-ssr/entry-server.js missing: run `vite build --ssr src/entry-server.tsx --outDir dist-ssr` first.");

// The SSR bundle reads browser globals only inside effects; nothing here provides a DOM.
const ssr = await import(pathToFileURL(entryFile).href);
await ssr.preload();

const template = readFileSync(join(DIST, "index.html"), "utf8");
if (!template.includes('<div id="root"></div>')) throw new Error("dist/index.html: <div id=\"root\"></div> not found.");

const OUT = join(DIST, "_pages");
rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });

/** The template with this page's <html> attributes, head tags and body. */
function page({ head, body, mode, urlLocale, preload = [] }) {
  let html = template;
  // Images the first paint needs (the homepage hero's jacket placeholder: its LCP on phones).
  if (preload.length) html = html.replace("</head>", `${preload.map((href) => `    <link rel="preload" as="image" href="${href}" fetchpriority="high" />`).join("\n")}\n  </head>`);
  html = html.replace(/<html[^>]*>/, `<html lang="${head.lang}" dir="${head.dir}"${urlLocale ? " data-url-locale" : ""}>`);
  html = html.replace(/<title>[\s\S]*?<\/title>/, ssr.renderHeadHtml(head));
  html = html.replace('<div id="root"></div>', `<div id="root"${mode ? ` data-ssr="${mode}"` : ""}>${body}</div>`);
  return html;
}

const routes = {};
const written = [];
const pages = ssr.pagesInBuild();
for (const p of pages) {
  for (const locale of ssr.LOCALE_ORDER) {
    const url = ssr.pathFor(p.id, locale);
    const body = ssr.render(url, locale);
    const head = ssr.headFor(p.id, locale);
    const file = `_pages/${locale}/${p.id}.html`;
    mkdirSync(join(DIST, `_pages/${locale}`), { recursive: true });
    const preload = p.id === "home" ? ["/assets/auth/jacket.webp"] : [];
    writeFileSync(join(DIST, file), page({ head, body, mode: p.mode, urlLocale: true, preload }));
    routes[url] = { file, page: p.id, locale, draft: Boolean(p.draft) };
    written.push(`${url} → ${file} (${(Buffer.byteLength(body) / 1024).toFixed(1)} KB body)`);
  }
}

// 404 in each language (the browser re-renders it: its language may come from the saved preference).
const notFound = {};
for (const locale of ssr.LOCALE_ORDER) {
  const url = locale === "en" ? "/en/__not-found__" : "/__not-found__";
  const body = ssr.render(url, locale);
  const head = ssr.noindexHead(locale, ssr.message(locale, "meta.title.notFound"));
  const file = `_pages/${locale}/404.html`;
  writeFileSync(join(DIST, file), page({ head, body, mode: "replace", urlLocale: locale === "en" }));
  notFound[locale] = file;
}

// Private application routes: the plain shell, marked noindex (the server also sends X-Robots-Tag).
writeFileSync(join(OUT, "app.html"), template.replace(/<title>/, '<meta name="robots" content="noindex, nofollow" />\n    <title>'));

writeFileSync(
  join(DIST, "seo-routes.json"),
  JSON.stringify({ generated: new Date().toISOString(), routes, notFound, app: "_pages/app.html", privatePrefixes: ssr.PRIVATE_PREFIXES }, null, 2)
);

// --- sitemap.xml ---------------------------------------------------------------------------
// lastmod: the last commit that touched what the page is built from (no invented dates).
function lastmod(files) {
  try {
    const out = execFileSync("git", ["log", "-1", "--format=%cs", "--", ...files], { cwd: ROOT, encoding: "utf8" }).trim();
    return out || null;
  } catch {
    return null;
  }
}
const SOURCES = {
  common: ["src/content/meta.ts", "src/content/facts.ts", "src/features/cart/pricing.ts", "src/seo"],
  home: ["src/content/sections.ts", "src/sections", "src/locales"],
  design: ["src/content/sections.ts", "src/features/configurator", "src/pages/DesignPage.tsx"],
  content: ["src/content/pages", "src/pages/ContentPage.tsx"],
  sizeGuide: ["src/features/sizing/sizeSystem.generated.json"],
};
const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const urls = [];
for (const p of pages.filter((x) => !x.draft)) {
  const files = [...SOURCES.common, ...(p.id === "home" ? SOURCES.home : p.id === "design" ? SOURCES.design : SOURCES.content), ...(p.id === "sizeGuide" ? SOURCES.sizeGuide : [])];
  const mod = lastmod(files);
  for (const locale of ssr.LOCALE_ORDER) {
    const loc = ssr.absoluteUrl(ssr.pathFor(p.id, locale));
    const alternates = ssr.LOCALE_ORDER.flatMap((l) => ssr.HREFLANG[l].map((h) => [h, ssr.absoluteUrl(ssr.pathFor(p.id, l))]));
    alternates.push(["x-default", ssr.absoluteUrl(ssr.pathFor(p.id, "ar-IQ"))]);
    const images = p.id === "design" ? ssr.PRODUCT_IMAGES.map((img) => `\n    <image:image><image:loc>${esc(ssr.absoluteUrl(img.src))}</image:loc></image:image>`).join("") : "";
    urls.push(
      `  <url>\n    <loc>${esc(loc)}</loc>${mod ? `\n    <lastmod>${mod}</lastmod>` : ""}${alternates
        .map(([h, href]) => `\n    <xhtml:link rel="alternate" hreflang="${h}" href="${esc(href)}"/>`)
        .join("")}${images}\n  </url>`
    );
  }
}
writeFileSync(
  join(DIST, "sitemap.xml"),
  `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">\n${urls.join("\n")}\n</urlset>\n`
);

// --- llms.txt (optional; not a ranking signal — a plain index of the public pages) ---------------
const enPages = pages.filter((x) => !x.draft);
const metaOf = (id, locale) => ssr.headFor(id, locale);
const llms = [
  "# JACKETEK",
  "",
  `> ${metaOf("about", "en").description}`,
  "",
  "Public pages exist in Arabic (ar-IQ, at the root) and English (under /en). Prices and details on the pages are the current ones.",
  "",
  "## Pages (English)",
  ...enPages.map((p) => `- [${metaOf(p.id, "en").title.replace(/ \| JACKETEK$/, "")}](${ssr.absoluteUrl(ssr.pathFor(p.id, "en"))}): ${metaOf(p.id, "en").description}`),
  "",
  "## الصفحات (عربي)",
  ...enPages.map((p) => `- [${metaOf(p.id, "ar-IQ").title.replace(/ \| JACKETEK$/, "")}](${ssr.absoluteUrl(ssr.pathFor(p.id, "ar-IQ"))})`),
  "",
].join("\n");
writeFileSync(join(DIST, "llms.txt"), llms);

console.log(`prerendered ${written.length} pages${ssr.draftsEnabled() ? " (drafts included)" : ""}:`);
for (const w of written) console.log("  " + w);
console.log(`sitemap.xml: ${urls.length} URLs · 404 pages: ${Object.keys(notFound).join(", ")} · llms.txt`);
