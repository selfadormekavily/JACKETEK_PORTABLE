/**
 * JSON-LD for the public pages. Only types and fields the visible page supports:
 *   - OnlineStore (an Organization): home and About. No address (online business), no
 *     contactPoint (no public phone/e-mail approved yet), sameAs = official profiles only.
 *   - WebSite: home only, no SearchAction (the site has no search).
 *   - BreadcrumbList: every inner page (the breadcrumb is also visible on the page).
 *   - Product + Offer: /design, the page where the jacket is bought. Made to order; one Offer,
 *     the individual price anyone can buy a single jacket for, with the flat delivery fee in
 *     Iraq. The group price ({groupMin}+ jackets in one group order) is shown in the visible page
 *     only: Google's Product rules have no quantity-conditional price, and a second Offer could be
 *     shown as a single-jacket price (owner rule, 2026-12-14). No ratings or reviews (none exist).
 *     No return policy until the owner approves one.
 * FAQPage is not used: Google stopped showing FAQ rich results (May 2026); the FAQ stays as text.
 */
import type { Locale } from "@/i18n/config";
import { FACTS, fill } from "@/content/facts";
import { PAGE_META } from "@/content/meta";
import { breadcrumbTrail, pathFor, type PageId } from "@/seo/routes";
import { absoluteUrl, BRAND, LOGO_PATH, SAME_AS, SITE_URL } from "@/seo/site";
import { PRODUCT_IMAGES } from "@/seo/images";

type Json = Record<string, unknown>;

export const ORG_ID = `${SITE_URL}/#organization`;
export const WEBSITE_ID = `${SITE_URL}/#website`;

const ORG_DESCRIPTION: Record<Locale, string> = {
  "ar-IQ": "JACKETEK خدمة أونلاين لتصميم وطلب جاكيتات التخرج والسينيور بستايل الفارسيتي، بجسم جوخ وردون جلد وتطريز حسب الطلب، للطلاب بالعراق.",
  en: "JACKETEK is an online service for designing and ordering custom varsity-style senior and graduation jackets, with a wool melton body, leather sleeves and made-to-order embroidery, for students in Iraq.",
};

export function organization(locale: Locale): Json {
  return {
    "@type": "OnlineStore",
    "@id": ORG_ID,
    name: BRAND,
    url: `${SITE_URL}/`,
    logo: { "@type": "ImageObject", url: absoluteUrl(LOGO_PATH), width: 512, height: 512 },
    image: absoluteUrl(LOGO_PATH),
    description: ORG_DESCRIPTION[locale],
    areaServed: { "@type": "Country", name: "Iraq" },
    sameAs: [...SAME_AS],
  };
}

export function website(): Json {
  return {
    "@type": "WebSite",
    "@id": WEBSITE_ID,
    name: BRAND,
    url: `${SITE_URL}/`,
    inLanguage: ["ar-IQ", "en"],
    publisher: { "@id": ORG_ID },
  };
}

const PAGE_TYPE: Partial<Record<PageId, string>> = { about: "AboutPage", contact: "ContactPage" };

export function webPage(id: PageId, locale: Locale): Json {
  const meta = PAGE_META[locale][id];
  return {
    "@type": PAGE_TYPE[id] ?? "WebPage",
    "@id": `${absoluteUrl(pathFor(id, locale))}#webpage`,
    url: absoluteUrl(pathFor(id, locale)),
    name: fill(meta.title),
    description: fill(meta.description),
    inLanguage: locale,
    isPartOf: { "@id": WEBSITE_ID },
    ...(id === "about" || id === "home" ? { about: { "@id": ORG_ID } } : {}),
  };
}

export function breadcrumbList(id: PageId, locale: Locale): Json | null {
  const trail = breadcrumbTrail(id);
  if (trail.length < 2) return null;
  return {
    "@type": "BreadcrumbList",
    itemListElement: trail.map((p, i) => ({
      "@type": "ListItem",
      position: i + 1,
      name: PAGE_META[locale][p].name,
      item: absoluteUrl(pathFor(p, locale)),
    })),
  };
}

const PRODUCT_TEXT: Record<Locale, { name: string; description: string; material: string }> = {
  "ar-IQ": {
    name: "جاكيت فارسيتي مخصص من JACKETEK",
    description:
      "جاكيت تخرج وسينيور بستايل الفارسيتي ينصنع حسب الطلب: جسم جوخ صوف، ردون جلد، ياخة وأساور وحزام ريب، وكبسات. تختار ألوانه وتطريزه بنفسك بمصمّم الـ3D، بالقياسات {sizes}.",
    material: "جوخ صوف (الجسم)، جلد (الردون)",
  },
  en: {
    name: "JACKETEK Custom Varsity Jacket",
    description:
      "A made-to-order varsity-style senior and graduation jacket: wool melton body, leather sleeves, rib-knit collar, cuffs and waistband, and pressed snaps. You choose its colours and embroidery in the 3D designer, in sizes {sizes}.",
    material: "Wool melton (body), leather (sleeves)",
  },
};

export function product(locale: Locale): Json {
  const text = PRODUCT_TEXT[locale];
  const url = absoluteUrl(pathFor("design", locale));
  const shipping = {
    "@type": "OfferShippingDetails",
    shippingRate: { "@type": "MonetaryAmount", value: FACTS.deliveryFee, currency: "IQD" },
    shippingDestination: { "@type": "DefinedRegion", addressCountry: "IQ" },
    deliveryTime: {
      "@type": "ShippingDeliveryTime",
      // "Ready in about 1–1.5 months — an estimate from your order, not a fixed date."
      handlingTime: { "@type": "QuantitativeValue", minValue: 30, maxValue: 45, unitCode: "DAY" },
    },
  };
  return {
    "@type": "Product",
    "@id": `${url}#product`,
    name: text.name,
    description: fill(text.description),
    image: PRODUCT_IMAGES.map((img) => absoluteUrl(img.src)),
    brand: { "@type": "Brand", name: BRAND },
    material: text.material,
    offers: {
      "@type": "Offer",
      url,
      price: FACTS.individualPrice,
      priceCurrency: "IQD",
      // No `availability`: Google supports only InStock, PreOrder, BackOrder, etc. None describes a
      // released jacket made to each order (PreOrder = not yet released; BackOrder = out of stock),
      // and the property is recommended, not required. Owner rule 2026-12-14: omit, never force one.
      itemCondition: "https://schema.org/NewCondition",
      seller: { "@id": ORG_ID },
      shippingDetails: shipping,
    },
  };
}

/** Every JSON-LD node of a page, as one @graph document. */
export function structuredData(id: PageId, locale: Locale): Json {
  const nodes: (Json | null)[] = [webPage(id, locale), breadcrumbList(id, locale)];
  if (id === "home") nodes.push(website(), organization(locale));
  if (id === "about") nodes.push(organization(locale));
  if (id === "design") nodes.push(product(locale));
  return { "@context": "https://schema.org", "@graph": nodes.filter(Boolean) };
}
