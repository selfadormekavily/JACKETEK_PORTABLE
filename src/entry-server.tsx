/* eslint-disable react-refresh/only-export-components -- build-time server entry, never hot-reloaded */
/**
 * Build-time rendering of the public pages (scripts/seo/prerender.mjs; built with
 * `vite build --ssr src/entry-server.tsx`). Never runs in production: Node serves the resulting
 * static HTML files. Exposes the renderer plus the route, head and sitemap helpers the script
 * needs, so all of them come from the same source as the site.
 */
import { StrictMode } from "react";
import { renderToString } from "react-dom/server";
import { StaticRouter } from "react-router-dom";
import { AppShell, ContentPage } from "@/App";
import type { Locale } from "@/i18n/config";
import { MESSAGES } from "@/locales";
import { headFor, noindexHead, renderHeadHtml } from "@/seo/head";
import { PRODUCT_IMAGES } from "@/seo/images";
import { draftsEnabled, HREFLANG, LOCALE_ORDER, pagesInBuild, pathFor, PRIVATE_PREFIXES } from "@/seo/routes";
import { absoluteUrl, SITE_URL } from "@/seo/site";
import { lookup } from "@/i18n/format";

export { headFor, noindexHead, renderHeadHtml, pagesInBuild, pathFor, PRIVATE_PREFIXES, LOCALE_ORDER, HREFLANG, absoluteUrl, SITE_URL, PRODUCT_IMAGES, draftsEnabled };

/** Load lazily split pages before rendering, so the HTML has their content (not a fallback). */
export const preload = () => ContentPage.preload();

export function render(url: string, locale: Locale): string {
  return renderToString(
    <StrictMode>
      <StaticRouter location={url}>
        <AppShell initialLocale={locale} />
      </StaticRouter>
    </StrictMode>
  );
}

/** A message by key (the 404 page's title). */
export const message = (locale: Locale, key: string): string => {
  const v = lookup(MESSAGES[locale], key) ?? lookup(MESSAGES.en, key);
  return typeof v === "string" ? v : key;
};
