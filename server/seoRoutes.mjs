// Page routing for the built site, from dist/seo-routes.json (written by scripts/seo/prerender.mjs):
//
//   public page   (/, /en/, /senior-jackets, /en/design …)  → its prerendered HTML, 200
//   private route (/cart, /checkout, /auth, /order/…, /cash-payment…, /groups…, /join/…, /admin…)
//                 → the application shell, 200, X-Robots-Tag: noindex (authorization stays in the API)
//   trailing slash (/design/, /en/senior-jackets/), /en, /index.html → 301 to the canonical path
//   /_pages/…, /seo-routes.json (build internals)                   → 404
//   anything else without a file extension                          → the 404 page, status 404, noindex
//
// Files with an extension (assets, robots.txt, sitemap.xml, images) are not routed here.
// Without a manifest (a build from before prerendering) every route falls back to index.html, as before.
import { existsSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

export function createSeoRouter(dist) {
  const manifestFile = join(dist, "seo-routes.json");
  let cached = null;
  let cachedMtime = 0;

  function manifest() {
    if (!existsSync(manifestFile)) return null;
    const mtime = statSync(manifestFile).mtimeMs;
    if (!cached || mtime !== cachedMtime) {
      cached = JSON.parse(readFileSync(manifestFile, "utf8"));
      cachedMtime = mtime;
    }
    return cached;
  }

  const isPrivate = (m, path) => m.privatePrefixes.some((p) => path === p || path.startsWith(`${p}/`));

  /**
   * What to answer for a GET/HEAD of `path` (no query) that is not an existing static file.
   * Returns one of:
   *   { redirect: "/x" }                        301 (the caller appends the query string)
   *   { file, status, robots? }                 a page
   *   null                                      no manifest: legacy SPA fallback
   */
  function resolve(path) {
    const m = manifest();
    if (path === "/index.html") return { redirect: "/" };
    if (!m) return null;
    if (path.startsWith("/_pages/") || path === "/_pages" || path === "/seo-routes.json") return notFound(m, path);
    if (path === "/en") return { redirect: "/en/" };
    if (path.length > 1 && path.endsWith("/") && path !== "/en/") {
      const bare = path.replace(/\/+$/, "") || "/";
      return { redirect: bare === "/en" ? "/en/" : bare };
    }
    const route = m.routes[path];
    if (route) return { file: join(dist, route.file), status: 200, robots: route.draft ? "noindex, nofollow" : null };
    if (isPrivate(m, path)) return { file: join(dist, m.app), status: 200, robots: "noindex, nofollow" };
    return notFound(m, path);
  }

  function notFound(m, path) {
    const locale = path === "/en" || path.startsWith("/en/") ? "en" : "ar-IQ";
    return { file: join(dist, m.notFound[locale]), status: 404, robots: "noindex, nofollow" };
  }

  return { resolve, manifest };
}
