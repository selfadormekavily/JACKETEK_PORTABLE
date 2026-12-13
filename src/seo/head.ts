/**
 * The <head> of every page: title, description, canonical, hreflang, robots, Open Graph,
 * Twitter card and JSON-LD. The prerender writes it into the HTML (renderHeadHtml); in the
 * browser usePageHead keeps it in step on client-side navigation (applyHead), so the head is
 * always the one of the URL on screen.
 */
import type { Dir, Locale } from "@/i18n/config";
import { LOCALES } from "@/i18n/config";
import { fill } from "@/content/facts";
import { PAGE_META } from "@/content/meta";
import { HREFLANG, LOCALE_ORDER, OG_LOCALE, pageById, pathFor, type PageId } from "@/seo/routes";
import { PRODUCT_IMAGES } from "@/seo/images";
import { absoluteUrl, BRAND, OG_IMAGE } from "@/seo/site";
import { structuredData } from "@/seo/structuredData";

export type HeadData = {
  lang: string;
  dir: Dir;
  title: string;
  description: string;
  canonical: string;
  robots: string;
  alternates: { hreflang: string; href: string }[];
  og: { type: string; image: string; imageWidth: number; imageHeight: number; imageAlt: string; locale: string; localeAlternate: string[] };
  jsonLd: Record<string, unknown> | null;
};

export function headFor(id: PageId, locale: Locale): HeadData {
  const meta = PAGE_META[locale][id];
  const page = pageById(id);
  const alternates = LOCALE_ORDER.flatMap((l) => HREFLANG[l].map((hreflang) => ({ hreflang, href: absoluteUrl(pathFor(id, l)) })));
  alternates.push({ hreflang: "x-default", href: absoluteUrl(pathFor(id, "ar-IQ")) });
  // The configurator shares a picture of the jacket; every other page the brand image.
  const productImage = id === "design" ? PRODUCT_IMAGES[0] : null;
  return {
    lang: LOCALES[locale].htmlLang,
    dir: LOCALES[locale].dir,
    title: fill(meta.title),
    description: fill(meta.description),
    canonical: absoluteUrl(pathFor(id, locale)),
    robots: page.draft ? "noindex, nofollow" : "index, follow, max-image-preview:large",
    alternates: page.draft ? [] : alternates,
    og: {
      type: id === "design" ? "product" : "website",
      image: absoluteUrl(productImage?.src ?? OG_IMAGE.path),
      imageWidth: productImage?.width ?? OG_IMAGE.width,
      imageHeight: productImage?.height ?? OG_IMAGE.height,
      imageAlt: productImage?.alt[locale] ?? (locale === "en" ? "JACKETEK custom graduation jackets" : "JACKETEK — جاكيتات تخرج بتصميمك"),
      locale: OG_LOCALE[locale],
      localeAlternate: LOCALE_ORDER.filter((l) => l !== locale).map((l) => OG_LOCALE[l]),
    },
    jsonLd: page.draft ? null : structuredData(id, locale),
  };
}

/** Head for a page that is not indexable (404, private application routes). */
export function noindexHead(locale: Locale, title: string): HeadData {
  return {
    lang: LOCALES[locale].htmlLang,
    dir: LOCALES[locale].dir,
    title,
    description: "",
    canonical: "",
    robots: "noindex, nofollow",
    alternates: [],
    og: { type: "website", image: "", imageWidth: 0, imageHeight: 0, imageAlt: "", locale: OG_LOCALE[locale], localeAlternate: [] },
    jsonLd: null,
  };
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** JSON for a <script> element: "<" escaped so no string can close the element. */
export const jsonForScript = (value: unknown) => JSON.stringify(value).replace(/</g, "\\u003c");

/** The SEO tags, marked data-seo so the browser can replace exactly these on navigation. */
export function renderHeadHtml(h: HeadData): string {
  const tags: string[] = [`<title>${esc(h.title)}</title>`, `<meta name="robots" content="${esc(h.robots)}" data-seo />`];
  if (h.description) tags.push(`<meta name="description" content="${esc(h.description)}" data-seo />`);
  if (h.canonical) tags.push(`<link rel="canonical" href="${esc(h.canonical)}" data-seo />`);
  for (const a of h.alternates) tags.push(`<link rel="alternate" hreflang="${esc(a.hreflang)}" href="${esc(a.href)}" data-seo />`);
  if (h.canonical) {
    const og: [string, string][] = [
      ["og:site_name", BRAND],
      ["og:type", h.og.type],
      ["og:title", h.title],
      ["og:description", h.description],
      ["og:url", h.canonical],
      ["og:locale", h.og.locale],
      ...h.og.localeAlternate.map((l): [string, string] => ["og:locale:alternate", l]),
      ["og:image", h.og.image],
      ["og:image:width", String(h.og.imageWidth)],
      ["og:image:height", String(h.og.imageHeight)],
      ["og:image:alt", h.og.imageAlt],
    ];
    for (const [p, c] of og) tags.push(`<meta property="${p}" content="${esc(c)}" data-seo />`);
    const tw: [string, string][] = [
      ["twitter:card", "summary_large_image"],
      ["twitter:title", h.title],
      ["twitter:description", h.description],
      ["twitter:image", h.og.image],
      ["twitter:image:alt", h.og.imageAlt],
    ];
    for (const [n, c] of tw) tags.push(`<meta name="${n}" content="${esc(c)}" data-seo />`);
  }
  if (h.jsonLd) tags.push(`<script type="application/ld+json" data-seo>${jsonForScript(h.jsonLd)}</script>`);
  return tags.join("\n    ");
}

/** Browser: replace the SEO tags with those of `h` (client-side navigation). */
export function applyHead(h: HeadData) {
  const head = document.head;
  if (h.title) document.title = h.title;
  head.querySelectorAll("[data-seo]").forEach((el) => el.remove());
  const tpl = document.createElement("template");
  tpl.innerHTML = renderHeadHtml(h).replace(/<title>.*?<\/title>/, "");
  head.append(tpl.content);
}
