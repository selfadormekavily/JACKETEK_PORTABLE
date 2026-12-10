/**
 * Meta Pixel (browser events only) for the public shop pages.
 *
 * - The Pixel ID comes from VITE_META_PIXEL_ID (.env.production); without it
 *   nothing loads and every call is a no-op (dev, tests, other builds).
 * - The Meta script loads only once a customer opens a trackable page, so
 *   a visit straight to /admin, /cash-payment or an invite never loads it.
 * - autoConfig is off (no automatic button / form scraping, no automatic
 *   advanced matching) and the history-change PageView is off: the only
 *   events sent are the five below, and only from trackable pages.
 * - No customer details, phone numbers, addresses, order or group IDs,
 *   receipts, PINs or support text are ever sent; the Purchase event ID is
 *   a one-way hash of the order ID.
 */

type Fbq = ((...args: unknown[]) => void) & {
  callMethod?: (...args: unknown[]) => void;
  queue: unknown[];
  push: Fbq;
  loaded: boolean;
  version: string;
  disablePushState?: boolean;
  allowDuplicatePageViews?: boolean;
};

declare global {
  interface Window {
    fbq?: Fbq;
    _fbq?: Fbq;
  }
}

const PIXEL_ID = (import.meta.env.VITE_META_PIXEL_ID ?? "").trim();
const CURRENCY = "IQD";
const CONTENT_ID = "graduation-jacket";
const FIRED_KEY = "jacketek.meta.purchases";

/** Private pages: admin, the cashier's payment point, group invites, group pages and order confirmations (IDs in the URL). */
const PRIVATE_PREFIXES = ["/admin", "/cash-payment", "/join", "/groups", "/order"];

export const metaPixelEnabled = /^\d{6,20}$/.test(PIXEL_ID);

/** May this page send Meta events? */
export function isTrackablePath(pathname: string, search = ""): boolean {
  const path = pathname.toLowerCase().replace(/\/+$/, "") || "/";
  if (PRIVATE_PREFIXES.some((p) => path === p || path.startsWith(`${p}/`))) return false;
  // Designing for a group carries the group's ID in the address.
  if (path === "/design" && new URLSearchParams(search).has("group")) return false;
  return true;
}

const trackableNow = () => typeof window !== "undefined" && isTrackablePath(window.location.pathname, window.location.search);

let initialised = false;

function ensureLoaded(): Fbq | null {
  if (!metaPixelEnabled || typeof window === "undefined") return null;
  if (initialised && window.fbq) return window.fbq;
  if (!window.fbq) {
    const fbq = function (...args: unknown[]) {
      if (fbq.callMethod) fbq.callMethod(...args);
      else fbq.queue.push(args);
    } as Fbq;
    fbq.push = fbq;
    fbq.loaded = true;
    fbq.version = "2.0";
    fbq.queue = [];
    // The SPA sends its own PageView per route; no automatic one on history changes.
    fbq.disablePushState = true;
    // fbevents.js drops every PageView after the first in one page load unless this is set; in a
    // single-page app each route is its own page. trackPageView() sends one per route change.
    fbq.allowDuplicatePageViews = true;
    window.fbq = fbq;
    if (!window._fbq) window._fbq = fbq;
    const script = document.createElement("script");
    script.async = true;
    script.src = "https://connect.facebook.net/en_US/fbevents.js";
    document.head.appendChild(script);
  }
  window.fbq("set", "autoConfig", false, PIXEL_ID);
  window.fbq("init", PIXEL_ID);
  initialised = true;
  return window.fbq;
}

function track(event: string, params?: Record<string, unknown>, eventID?: string) {
  if (!metaPixelEnabled || !trackableNow()) return;
  const fbq = ensureLoaded();
  if (!fbq) return;
  if (eventID) fbq("track", event, params ?? {}, { eventID });
  else if (params) fbq("track", event, params);
  else fbq("track", event);
}

const money = (value: number | null | undefined) => (typeof value === "number" && Number.isFinite(value) && value >= 0 ? Math.round(value) : null);

function withValue(base: Record<string, unknown>, value: number | null | undefined) {
  const v = money(value);
  return v === null ? base : { ...base, value: v, currency: CURRENCY };
}

/** One PageView per route change (the router calls this). */
let lastPageView = "";
export function trackPageView() {
  if (typeof window === "undefined") return;
  const key = window.location.pathname + window.location.search;
  if (key === lastPageView) return; // StrictMode / re-render repeats
  lastPageView = key;
  track("PageView");
}

/** The configurator was opened (one jacket at its starting price). */
let viewContentAt = 0;
export function trackViewContent(value: number | null) {
  const now = Date.now();
  if (now - viewContentAt < 2000) return; // StrictMode double mount
  viewContentAt = now;
  track("ViewContent", withValue({ content_ids: [CONTENT_ID], content_type: "product", content_name: "Graduation Jacket" }, value));
}

/** A designed jacket went into the cart (or waits for sign-in to go there). */
export function trackAddToCart(value: number | null, quantity = 1) {
  track("AddToCart", withValue({ content_ids: [CONTENT_ID], content_type: "product", contents: [{ id: CONTENT_ID, quantity }] }, value));
}

/** The checkout page opened with jackets in the cart. */
let checkoutAt = 0;
export function trackInitiateCheckout(value: number | null, numItems: number) {
  const now = Date.now();
  if (now - checkoutAt < 2000) return; // StrictMode double mount
  checkoutAt = now;
  track("InitiateCheckout", withValue({ content_ids: [CONTENT_ID], content_type: "product", num_items: numItems }, value));
}

async function hashId(id: string): Promise<string> {
  try {
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`jacketek-order:${id}`));
    return Array.from(new Uint8Array(digest).slice(0, 12), (b) => b.toString(16).padStart(2, "0")).join("");
  } catch {
    // No SubtleCrypto (old browser / insecure origin): a short non-reversible fold.
    let h = 2166136261;
    for (const c of `jacketek-order:${id}`) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0;
    return h.toString(16);
  }
}

function alreadyFired(eventId: string): boolean {
  try {
    const fired = JSON.parse(localStorage.getItem(FIRED_KEY) ?? "[]") as string[];
    if (fired.includes(eventId)) return true;
    localStorage.setItem(FIRED_KEY, JSON.stringify([eventId, ...fired].slice(0, 20)));
  } catch {
    /* storage blocked: the event still fires once from the submit handler */
  }
  return false;
}

/**
 * The server accepted the order (POST /api/orders succeeded). Called once
 * from checkout, before leaving the page; the event ID is stable per order
 * so Meta (and this device) never count it twice.
 */
export async function trackPurchase(order: { id: string; pricing: { total: number | null }; items: { quantity: number }[] }) {
  if (!metaPixelEnabled || !trackableNow()) return;
  const eventId = `purchase-${await hashId(order.id)}`;
  if (alreadyFired(eventId)) return;
  const numItems = order.items.reduce((n, i) => n + (Number.isFinite(i.quantity) ? i.quantity : 0), 0);
  track("Purchase", withValue({ content_ids: [CONTENT_ID], content_type: "product", num_items: numItems }, order.pricing.total), eventId);
}
