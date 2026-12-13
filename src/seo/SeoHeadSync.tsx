import { useEffect } from "react";
import { useLocation } from "react-router-dom";
import { useI18n } from "@/i18n/useI18n";
import { applyHead, headFor, noindexHead } from "@/seo/head";
import { matchPublicPage } from "@/seo/routes";

/**
 * Keeps <head> on the URL shown after client-side navigation: a public page gets its title,
 * description, canonical, hreflang, Open Graph and JSON-LD; any other route (private pages,
 * 404) drops them and gets robots noindex (its own title stays). The first page load already has
 * the right head in the HTML (prerendered, or the server's noindex response).
 */
export default function SeoHeadSync() {
  const { pathname } = useLocation();
  const { locale } = useI18n();
  useEffect(() => {
    const match = matchPublicPage(pathname);
    applyHead(match ? headFor(match.page.id, match.locale) : noindexHead(locale, ""));
  }, [pathname, locale]);
  return null;
}
