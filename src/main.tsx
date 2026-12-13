import { StrictMode } from "react";
import { createRoot, hydrateRoot } from "react-dom/client";
import App, { ContentPage } from "@/App";
import { markHydrationBoot } from "@/lib/hydration";
import { DesignPage } from "@/pages/DesignRoute";
import { matchPublicPage } from "@/seo/routes";
import "@/styles/index.css";
import "@/styles/auth.css";
import "@/styles/cart.css";
import "@/styles/details.css";
import "@/styles/embroidery.css";
import "@/styles/i18n.css";
import "@/styles/l10n-home.css";
import "@/styles/l10n-configurator.css";
import "@/styles/configurator-flow.css";
import "@/styles/l10n-auth.css";
import "@/styles/l10n-cart.css";
import "@/styles/group.css";
import "@/styles/payments.css";

/**
 * Public pages arrive prerendered (scripts/seo/prerender.mjs) with data-ssr on #root:
 *   "hydrate"  React attaches to the HTML that is already on screen (content pages, homepage);
 *   "replace"  the page is rendered fresh over it (the configurator, /design).
 * Everything else (private routes, 404) is the plain app shell, rendered as before.
 */
const root = document.getElementById("root")!;
const app = (
  <StrictMode>
    <App />
  </StrictMode>
);
const match = matchPublicPage(window.location.pathname);

if (root.dataset.ssr === "hydrate" && match) {
  markHydrationBoot();
  // The page's own chunk first, so the first render is the page itself (as in the HTML).
  const ready = match.page.id === "home" ? Promise.resolve() : ContentPage.preload();
  ready.then(
    () =>
      hydrateRoot(root, app, {
        // A mismatch is recovered by React (it renders that part fresh); logged so tests can see it.
        onRecoverableError: (error) => console.warn("[hydrate]", error instanceof Error ? error.message : error),
      }),
    () => createRoot(root).render(app)
  );
} else {
  if (match?.page.id === "design") void DesignPage.preload();
  createRoot(root).render(app);
}
