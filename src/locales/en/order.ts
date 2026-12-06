/** English source: order confirmation (/order/:id). */
const order = {
  eyebrow: "Thank you",
  title: "Order placed",
  notFound: "We couldn't find this order on this device.",
  backHome: "Back to home",
  number: "Order number",
  thanks: "Thank you for your order.",
  prepare: "We'll prepare your jacket according to your selected customization.",
  /** <phone> marks the number (an LTR island). */
  callYou: "We'll call you on <phone>{phone}</phone> to arrange delivery to {area}, {city}.",
  summaryTitle: "Order summary",
  payment: "Payment",
  paymentMethod: {
    cod: "Cash on Delivery",
    card: "Card / Visa",
    CASH_PAYMENT_POINT: "Cash at Book Center",
    QI_CARD_TRANSFER: "Qi Card transfer",
  },
  /** The deposit's state: confirmed (cash code) or under review (Qi Card). */
  deposit: {
    confirmedTitle: "Deposit confirmed",
    confirmedBody: "We've received your deposit of {amount}. Your order is confirmed and goes into production.",
    reviewTitle: "Transfer screenshot received — under review",
    reviewBody: "Your order is registered. We'll confirm your deposit of {amount} once we've checked the transfer, and contact you if anything's missing.",
    remaining: "Remaining on delivery",
    paidNow: "Deposit",
    status: "Deposit status",
    statusConfirmed: "Confirmed",
    statusReview: "Under review",
  },
};

export default order;
