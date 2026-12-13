import { createElement, lazy, useSyncExternalStore, type ComponentType } from "react";

/**
 * Prerendered pages (scripts/seo/prerender.mjs) arrive as full HTML; the browser then either
 * hydrates them (React attaches to the existing markup) or renders over them. During hydration
 * the first client render must produce exactly the server's markup, so browser-only state
 * (storage, WebGL, media queries) starts at its server value and updates right after.
 */
let hydrationBoot = false;

/** main.tsx: this page load hydrates prerendered HTML. */
export const markHydrationBoot = () => {
  hydrationBoot = true;
};

/**
 * True for a page load that hydrates prerendered HTML. Read it only in the initial state of
 * providers that mount once at boot (CartProvider): it stays true for the whole visit.
 */
export const isHydrationBoot = () => hydrationBoot;

const noopSubscribe = () => () => {};

/** false on the server and during hydration, true afterwards (and on every client-only render). */
export function useHydrated(): boolean {
  return useSyncExternalStore(
    noopSubscribe,
    () => true,
    () => false
  );
}

export type PreloadableComponent<P> = ComponentType<P> & { preload: () => Promise<void> };

/**
 * React.lazy that can be loaded ahead: main.tsx preloads the current page's chunk before
 * hydrating, so the first render has the real component (not a Suspense fallback) and matches
 * the prerendered HTML.
 */
export function lazyPage<P extends object>(factory: () => Promise<{ default: ComponentType<P> }>): PreloadableComponent<P> {
  let Loaded: ComponentType<P> | null = null;
  const load = () =>
    factory().then((m) => {
      Loaded = m.default;
      return m;
    });
  const Lazy = lazy(load);
  const Page = ((props: P) => createElement((Loaded ?? Lazy) as ComponentType<P>, props)) as PreloadableComponent<P>;
  Page.preload = () => load().then(() => undefined);
  return Page;
}
