import { orderAmounts, PRICING, sumKnown } from "./pricing";
import type { CartItem, CustomerDetails, DeliveryDetails, Order } from "./types";

/** Cart totals (unknown while any price isn't configured). */
export function cartTotals(items: CartItem[]) {
  const subtotal = sumKnown(items.map((i) => (i.unitPrice === null ? null : i.unitPrice * i.quantity)));
  const delivery = items.length ? PRICING.deliveryFee : 0;
  return { subtotal, delivery, total: sumKnown([subtotal, delivery]) };
}

/** Checkout amounts: total with delivery, the 50 % deposit and the rest (null while the cart is empty or unpriced). */
export function checkoutAmounts(items: CartItem[]) {
  const { subtotal } = cartTotals(items);
  return items.length && subtotal !== null ? orderAmounts(subtotal) : null;
}

/** What checkout sends: the server prices everything again and gives the order its ID. */
export type OrderRequest = {
  items: Order["items"];
  customer: Required<CustomerDetails>;
  delivery: DeliveryDetails;
  payment: { method: "CASH_PAYMENT_POINT"; code: string } | { method: "QI_CARD_TRANSFER"; receipt: { dataUrl: string } };
};

/**
 * Builds the order request from the cart and the checkout form. Every line
 * keeps its complete customisation (a deep copy of the configurator's design).
 */
export function buildOrder(items: CartItem[], customer: Required<CustomerDetails>, delivery: DeliveryDetails, payment: OrderRequest["payment"]): OrderRequest {
  return {
    items: items.map((i) => ({
      productId: i.productId,
      productName: i.productName,
      size: i.config.size,
      quantity: i.quantity,
      unitPrice: i.unitPrice,
      lineTotal: i.unitPrice === null ? null : i.unitPrice * i.quantity,
      customization: structuredClone(i.config),
    })),
    customer: { fullName: customer.fullName.trim(), phone: customer.phone.trim(), phoneAlt: customer.phoneAlt.trim() },
    delivery: {
      city: delivery.city.trim(),
      area: delivery.area.trim(),
      address: delivery.address.trim(),
      notes: delivery.notes.trim(),
    },
    payment,
  };
}
