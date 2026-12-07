/** English source: order confirmation (/order/:id). */
const order = {
  eyebrow: "Thank you",
  title: "Order placed",
  notFound: "We couldn't find this order. Orders can be opened on the device (or account) they were placed with.",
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
  /** The deposit's state: confirmed, awaiting cash at Book Center, under review (Qi Card) or rejected. */
  deposit: {
    confirmedTitle: "Deposit confirmed ✓",
    confirmedBody: "We've received your deposit of {amount}. Your order is confirmed and goes into production.",
    reviewTitle: "Transfer screenshot received — under review",
    reviewBody: "Your order is registered. We'll confirm your deposit of {amount} once we've checked the transfer, and contact you if anything's missing.",
    dueTitle: "Waiting for your deposit",
    dueBody: "Your order is registered. Pay the deposit of {amount} in cash at Book Center to confirm it.",
    rejectedTitle: "Your previous transfer screenshot was rejected. You can upload a new one for review.",
    rejectedReason: "Reason: {reason}",
    remaining: "Remaining on delivery",
    paidNow: "Deposit",
    status: "Deposit status",
    statusConfirmed: "Confirmed",
    statusReview: "Under review",
    statusDue: "Awaiting payment",
    statusRejected: "Rejected",
  },
  /** Cash at Book Center: the payment QR the cashier scans. */
  cash: {
    title: "Pay your deposit at Book Center",
    orderLabel: "Order",
    depositLabel: "Deposit to pay",
    qrAlt: "Payment QR code for order {order}",
    reference: "Payment reference",
    referenceHint: "If the QR can't be scanned, the cashier types this reference.",
    stepsTitle: "How to pay",
    step1: "Go to Book Center.",
    step2: "Show the QR code to the cashier.",
    step3: "Pay the deposit shown: {amount}.",
    step4: "The cashier confirms your payment right away.",
    waiting: "This page updates by itself once the cashier confirms.",
    keep: "Keep this page or take a screenshot of the code — you'll need it at the shop.",
  },
  /** A new Qi Card screenshot after a rejection. */
  resubmit: {
    title: "Upload a new transfer screenshot",
    send: "Send for review",
    sending: "Sending…",
    failed: "We couldn't send the screenshot. Please try again.",
    history: "Screenshots sent",
    sentAt: "Sent {date}",
    status: { PENDING: "Under review", APPROVED: "Approved", REJECTED: "Rejected" },
  },
};

export default order;
