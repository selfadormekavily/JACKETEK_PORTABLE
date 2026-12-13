import { useEffect } from "react";
import { useLocation } from "react-router-dom";
import { stripLocale } from "@/seo/routes";

/**
 * Resets scroll position on route change, like a normal page load. Switching language
 * (/x ↔ /en/x) is the same page: the position stays.
 */
export default function ScrollToTop() {
  const pathname = stripLocale(useLocation().pathname);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);

  return null;
}
