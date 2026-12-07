/** Central route paths, so links never hard-code URLs. */
export const ROUTES = {
  home: "/",
  design: "/design",
  cart: "/cart",
  checkout: "/checkout",
  /** Log in / create an account: /auth?returnTo=/cart&intent=add-to-cart */
  auth: "/auth",
  /** Confirmation for a placed order: /order/:orderId */
  order: "/order",
  /** The payment point cashier: /cash-payment (type a reference) and /cash-payment/verify/:token (from the QR) */
  cashPayment: "/cash-payment",
  /** Group orders: /groups (mine), /groups/:groupId (one group). */
  groups: "/groups",
  /** An invitation to a group: /join/:token */
  join: "/join",
  /** Protected order admin (not linked from the customer site). */
  admin: "/admin",
  /** The admin dashboard: all orders; /admin/orders/:orderId for one. */
  adminOrders: "/admin/orders",
  /** Deposits and the payment ledger. */
  adminPayments: "/admin/payments",
  /** Customer support inbox. */
  adminSupport: "/admin/support",
} as const;
