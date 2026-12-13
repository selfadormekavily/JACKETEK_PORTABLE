/**
 * The public, indexable pages and the language architecture.
 *
 * Arabic (ar-IQ, the business default) lives at the root, English under /en:
 *   /senior-jackets      Arabic, lang="ar-IQ" dir="rtl"
 *   /en/senior-jackets   English, lang="en" dir="ltr"
 *   /  and  /en/         the two homepages
 * Existing URLs (/design and the advertising links /design?utm_…) keep working unchanged.
 *
 * Every other route is a private application page (cart, checkout, account, orders, groups,
 * invitations, cashier, admin): never prerendered, served with noindex, and still protected by
 * the server's own authorization. Anything else is a real 404.
 *
 * This file is plain data + pure functions: the client, the prerender script, the sitemap and
 * the server's route manifest all read it.
 */
import type { Locale } from "@/i18n/config";

export type PageId =
  | "home"
  | "design"
  | "senior"
  | "varsity"
  | "groupOrders"
  | "embroidery"
  | "materials"
  | "sizeGuide"
  | "howItWorks"
  | "faq"
  | "about"
  | "contact"
  | "privacy"
  | "terms"
  | "returns";

export type PublicPage = {
  id: PageId;
  /** The Arabic path (root). English is "/en" + this ("/en/" for home). */
  path: string;
  /**
   * How the browser takes over the prerendered HTML: "hydrate" (React attaches to it) or
   * "replace" (the configurator: the page is rendered fresh over the same content).
   */
  mode: "hydrate" | "replace";
  /**
   * Owner review required (legal drafts): built only when VITE_SEO_DRAFTS=1, always noindex and
   * never in the sitemap or the navigation. In a normal build these paths are 404.
   */
  draft?: boolean;
  /** Breadcrumb parent (home when omitted, none for home). */
  parent?: PageId;
};

export const PUBLIC_PAGES: readonly PublicPage[] = [
  { id: "home", path: "/", mode: "hydrate" },
  { id: "design", path: "/design", mode: "replace" },
  { id: "senior", path: "/senior-jackets", mode: "hydrate" },
  { id: "varsity", path: "/varsity-jackets", mode: "hydrate" },
  { id: "groupOrders", path: "/group-orders", mode: "hydrate" },
  { id: "embroidery", path: "/embroidery", mode: "hydrate" },
  { id: "materials", path: "/materials", mode: "hydrate" },
  { id: "sizeGuide", path: "/size-guide", mode: "hydrate" },
  { id: "howItWorks", path: "/how-it-works", mode: "hydrate" },
  { id: "faq", path: "/faq", mode: "hydrate" },
  { id: "about", path: "/about", mode: "hydrate" },
  { id: "contact", path: "/contact", mode: "hydrate" },
  { id: "privacy", path: "/privacy", mode: "hydrate", draft: true },
  { id: "terms", path: "/terms", mode: "hydrate", draft: true },
  { id: "returns", path: "/returns", mode: "hydrate", draft: true },
];

export const LOCALE_ORDER: readonly Locale[] = ["ar-IQ", "en"];

/** hreflang values per locale (Arabic also answers the generic "ar"). */
export const HREFLANG: Record<Locale, readonly string[]> = { "ar-IQ": ["ar-IQ", "ar"], en: ["en"] };

/** Open Graph locale per locale. */
export const OG_LOCALE: Record<Locale, string> = { "ar-IQ": "ar_IQ", en: "en_US" };

export const EN_PREFIX = "/en";

/** Drafts are part of this build (preview builds only: VITE_SEO_DRAFTS=1). */
export const draftsEnabled = (): boolean => {
  try {
    return import.meta.env?.VITE_SEO_DRAFTS === "1";
  } catch {
    return false;
  }
};

export const pagesInBuild = (withDrafts = draftsEnabled()) => PUBLIC_PAGES.filter((p) => withDrafts || !p.draft);

export const pageById = (id: PageId): PublicPage => {
  const p = PUBLIC_PAGES.find((x) => x.id === id);
  if (!p) throw new Error(`Unknown page ${id}`);
  return p;
};

/** The URL path of a page in a locale: "/senior-jackets", "/en/senior-jackets", "/", "/en/". */
export function pathFor(id: PageId, locale: Locale): string {
  const { path } = pageById(id);
  if (locale !== "en") return path;
  return path === "/" ? `${EN_PREFIX}/` : `${EN_PREFIX}${path}`;
}

/** "/en/x" → "/x", "/en" or "/en/" → "/", anything else unchanged. */
export function stripLocale(pathname: string): string {
  if (pathname === EN_PREFIX || pathname === `${EN_PREFIX}/`) return "/";
  if (pathname.startsWith(`${EN_PREFIX}/`)) return pathname.slice(EN_PREFIX.length);
  return pathname;
}

export const isEnglishPath = (pathname: string) => pathname === EN_PREFIX || pathname.startsWith(`${EN_PREFIX}/`);

/** The public page at a path (trailing slashes ignored), with its locale; null for anything else. */
export function matchPublicPage(pathname: string, withDrafts = draftsEnabled()): { page: PublicPage; locale: Locale } | null {
  const locale: Locale = isEnglishPath(pathname) ? "en" : "ar-IQ";
  const bare = stripLocale(pathname).replace(/\/+$/, "") || "/";
  const page = pagesInBuild(withDrafts).find((p) => p.path === bare);
  return page ? { page, locale } : null;
}

/**
 * The locale a URL itself decides: public pages and anything under /en. Private application
 * routes return null (they keep the visitor's saved preference, as before).
 */
export function localeForPath(pathname: string): Locale | null {
  if (isEnglishPath(pathname)) return "en";
  return matchPublicPage(pathname) ? "ar-IQ" : null;
}

/** Private application routes (never indexed). Prefix match on whole segments. */
export const PRIVATE_PREFIXES: readonly string[] = [
  "/cart",
  "/checkout",
  "/auth",
  "/order",
  "/cash-payment",
  "/groups",
  "/join",
  "/admin",
];

export const isPrivatePath = (pathname: string) => PRIVATE_PREFIXES.some((p) => pathname === p || pathname.startsWith(`${p}/`));

/**
 * The same page in another locale, for the language switch. Public pages map to their twin;
 * private routes stay as they are (their language is the saved preference).
 */
export function twinPath(pathname: string, locale: Locale): string {
  const match = matchPublicPage(pathname);
  if (!match) return pathname;
  return pathFor(match.page.id, locale);
}

/**
 * A link target in the current locale: public page paths get the /en prefix in English; private
 * routes and anything else are returned unchanged. Query and hash are kept.
 */
export function localizeHref(href: string, locale: Locale): string {
  if (locale !== "en" || !href.startsWith("/") || isEnglishPath(href)) return href;
  const cut = href.search(/[?#]/);
  const path = cut === -1 ? href : href.slice(0, cut);
  const rest = cut === -1 ? "" : href.slice(cut);
  const match = matchPublicPage(path);
  return match ? `${pathFor(match.page.id, "en")}${rest}` : href;
}

/** Breadcrumb trail (ids), home first. Home itself has none. */
export function breadcrumbTrail(id: PageId): PageId[] {
  if (id === "home") return [];
  const trail: PageId[] = [id];
  let p = pageById(id).parent;
  while (p && p !== "home") {
    trail.unshift(p);
    p = pageById(p).parent;
  }
  return ["home", ...trail];
}
