/** Admin wording for payment methods / statuses (the admin is English-only). */
export const METHOD_LABEL: Record<string, string> = {
  CASH_PAYMENT_POINT: "Cash · Book Center",
  QI_CARD_TRANSFER: "Qi Card transfer",
  CASH_ON_DELIVERY: "Cash on delivery",
  cod: "Cash on delivery (legacy)",
  card: "Card / Visa (legacy)",
};
export const STATUS_LABEL: Record<string, string> = {
  UNPAID: "Unpaid",
  DEPOSIT_PENDING: "Deposit pending review",
  DEPOSIT_PAID: "Deposit paid",
  FULLY_PAID: "Fully paid",
  PAYMENT_REJECTED: "Payment rejected",
  "due-on-delivery": "Due on delivery (legacy)",
  pending: "Pending (legacy)",
};
