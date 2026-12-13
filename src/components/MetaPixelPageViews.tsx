import { useEffect } from "react";
import { useLocation } from "react-router-dom";
import { trackPageView } from "@/lib/metaPixel";
import { stripLocale } from "@/seo/routes";

/** Sends a Meta PageView for each public route (private routes are skipped in lib/metaPixel). */
export default function MetaPixelPageViews() {
  const { pathname, search } = useLocation();
  // Keyed on the page without its language prefix: switching language (/x ↔ /en/x) is the same
  // page and sends no extra PageView, exactly as when the language switched in place.
  const page = stripLocale(pathname);
  useEffect(() => {
    trackPageView();
  }, [page, search]);
  return null;
}
