import { useEffect } from "react";
import { useLocation } from "react-router-dom";
import { trackPageView } from "@/lib/metaPixel";

/** Sends a Meta PageView for each public route (private routes are skipped in lib/metaPixel). */
export default function MetaPixelPageViews() {
  const { pathname, search } = useLocation();
  useEffect(() => {
    trackPageView();
  }, [pathname, search]);
  return null;
}
