import auth from "@/locales/en/auth";
import cart from "@/locales/en/cart";
import cashier from "@/locales/en/cashier";
import catalog from "@/locales/en/catalog";
import checkout from "@/locales/en/checkout";
import configurator from "@/locales/en/configurator";
import group from "@/locales/en/group";
import { account, common, footer, language, meta, nav, notFound, seo } from "@/locales/en/core";
import hero from "@/locales/en/hero";
import offer from "@/locales/en/offer";
import order from "@/locales/en/order";
import serverErrors from "@/locales/en/serverErrors";
import story from "@/locales/en/story";
import studies from "@/locales/en/studies";
import support from "@/locales/en/support";

/** English — the source locale. Every key is defined here first. */
const en = {
  meta,
  common,
  language,
  nav,
  account,
  footer,
  notFound,
  seo,
  hero,
  story,
  offer,
  studies,
  catalog,
  configurator,
  auth,
  cart,
  group,
  checkout,
  order,
  support,
  cashier,
  serverErrors,
};

export type EnMessages = typeof en;
export default en;
