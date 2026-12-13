/**
 * English source: site-wide strings (titles, nav, account menu, language
 * switch, footer, 404, shared states). English is the source locale.
 */
export const meta = {
  title: {
    default: "JACKETEK — Custom Graduation Jackets",
    auth: "Log in — JACKETEK",
    design: "Design Your Jacket — JACKETEK",
    cart: "Your Cart — JACKETEK",
    checkout: "Checkout — JACKETEK",
    orderConfirmed: "Order Confirmed — JACKETEK",
    cashPayment: "Cash Payment — JACKETEK",
    notFound: "Page not found — JACKETEK",
    groups: "Group Orders — JACKETEK",
    group: "Group Order — JACKETEK",
    join: "Join a Group Order — JACKETEK",
  },
};

export const common = {
  loading: "Loading",
  loadingProgress: "Loading {percent}%",
  optional: "Optional",
  none: "None",
  edit: "Edit",
  remove: "Remove",
  close: "Close",
  back: "Back",
  genericError: "Something went wrong. Please try again.",
};

export const language = {
  label: "Language",
  switchAria: "Choose language",
  switchTo: "Switch to {language}",
};

export const nav = {
  home: "Home",
  design: "Design",
  cart: "Cart",
  cartCountAria: { one: "{count} item", other: "{count} items" },
  homeAria: "JACKETEK home",
  collection: "Collection 27 — Graduation",
  primaryAria: "Primary",
  menu: "Menu",
  menuDialogAria: "Menu",
  closeMenuAria: "Close menu",
};

export const account = {
  logIn: "Log in",
  logInOrCreate: "Log in or create an account",
  signedInAs: "Signed in as",
  signedIn: "Signed in",
  logOut: "Log out",
  myGroups: "Group orders",
  menuAria: "Account",
};

export const footer = {
  brand: "JACKETEK",
  tagline: "Designed for <accent>your year.</accent>",
  columns: { explore: "Explore", help: "Help", studio: "JACKETEK" },
  links: {
    home: "Home",
    design: "Design your jacket",
    contact: "Contact",
    instagram: "Instagram",
    cart: "Cart",
  },
  copyright: "© {year} JACKETEK",
  small: "Custom graduation jackets",
};

/** SEO and content pages (pages/ContentPage, the homepage facts block). */
export const seo = {
  breadcrumbAria: "Breadcrumb",
};

export const notFound = {
  eyebrow: "Page not found",
  title: "This page <accent>doesn't exist.</accent>",
  cta: "Return home",
};
