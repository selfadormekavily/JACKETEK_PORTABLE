import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { isHydrationBoot } from "@/lib/hydration";
import { CartContext, type CartContextValue } from "./context";
import { normalizeChoices } from "@/features/configurator/model/config";
import { priceJacket } from "./pricing";
import { MAX_QUANTITY, PRODUCT, type CartItem } from "./types";

const STORAGE_KEY = "jacketek-cart-v1";

const newId = () =>
  typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `item-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;

function load(): CartItem[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const items = raw ? (JSON.parse(raw) as CartItem[]) : [];
    // Lines saved before today's choices and prices: brought to the offered
    // options (fixed materials, the five colours, black / silver snaps) and
    // re-priced, so the cart shows exactly what will be ordered.
    return Array.isArray(items) ? items.map(current) : [];
  } catch {
    return [];
  }
}

/** A cart line with today's choices and its price from the pricing rules (individual basis). */
function current(item: CartItem): CartItem {
  const config = item.config && typeof item.config === "object" ? normalizeChoices(item.config) : item.config;
  const unitPrice = priceJacket(config, "individual").unitPrice;
  return config === item.config && unitPrice === item.unitPrice ? item : { ...item, config, unitPrice };
}

function save(items: CartItem[]) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
  } catch {
    // Storage full (large embroidery uploads) or unavailable: keep the
    // cart in memory; try again without the display-only previews.
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(items.map((i) => ({ ...i, preview: null }))));
    } catch {
      /* in memory only */
    }
  }
}

/**
 * The cart: designed jackets waiting to be ordered. Lives above the
 * routes (so the configurator, cart and checkout share it) and is kept
 * in this browser's storage across reloads.
 */
export default function CartProvider({ children }: { children: ReactNode }) {
  // Hydrating a prerendered page: start empty like the server's HTML, then read storage right
  // after. Nothing is saved until the stored cart has been read, so it is never overwritten.
  const [items, setItems] = useState<CartItem[]>(() => (isHydrationBoot() ? [] : load()));
  const [loaded, setLoaded] = useState(() => !isHydrationBoot());
  useEffect(() => {
    if (loaded) return;
    setItems((early) => [...load(), ...early]); // keeps anything added in the first instant
    setLoaded(true);
  }, [loaded]);
  useEffect(() => {
    if (loaded) save(items);
  }, [items, loaded]);

  const add = useCallback<CartContextValue["add"]>(({ config, preview }) => {
    setItems((prev) => [
      ...prev,
      {
        id: newId(),
        productId: PRODUCT.id,
        productName: PRODUCT.name,
        // A deep copy: later edits in the configurator never change it.
        config: structuredClone(config),
        quantity: 1,
        unitPrice: priceJacket(config, "individual").unitPrice,
        preview,
        addedAt: new Date().toISOString(),
      },
    ]);
  }, []);

  const setQuantity = useCallback((id: string, quantity: number) => {
    const q = Math.min(MAX_QUANTITY, Math.max(1, Math.round(quantity)));
    setItems((prev) => prev.map((i) => (i.id === id ? { ...i, quantity: q } : i)));
  }, []);

  const remove = useCallback((id: string) => setItems((prev) => prev.filter((i) => i.id !== id)), []);
  const clear = useCallback(() => setItems([]), []);

  const value = useMemo<CartContextValue>(
    () => ({ items, count: items.reduce((n, i) => n + i.quantity, 0), add, setQuantity, remove, clear }),
    [items, add, setQuantity, remove, clear]
  );

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}
