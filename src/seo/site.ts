/**
 * Public facts about the business that every SEO surface repeats: the canonical host, the brand
 * name as it is written everywhere, the logo and the official profiles.
 *
 * Only verified values belong here. `sameAs` lists official profiles only (owner-confirmed
 * 2026-12-13: Instagram jacketek.iq). The Facebook page URL is not recorded anywhere in the
 * project yet, so it is left out until the owner gives it; no TikTok account is confirmed.
 */
export const SITE_URL = "https://jacketek.com";

/** The one spelling of the brand (titles, schema, Open Graph, logo alt). */
export const BRAND = "JACKETEK";

/** Square brand icon (512 × 512, public/): Organization logo and the default share image fallback. */
export const LOGO_PATH = "/icon-512.png";

/** Default share image (1200 × 630), public/. */
export const OG_IMAGE = { path: "/og/jacketek-og-default.jpg", width: 1200, height: 630 } as const;

export const SOCIAL_PROFILES = {
  instagram: "https://www.instagram.com/jacketek.iq/",
} as const;

export const SAME_AS: readonly string[] = Object.values(SOCIAL_PROFILES);

/** Absolute URL on the canonical host. */
export const absoluteUrl = (path: string) => `${SITE_URL}${path.startsWith("/") ? path : `/${path}`}`;

/**
 * The season the copy talks about ("Class of 2027"). One constant, updated once a year, so no
 * permanent year pages are needed.
 */
export const CLASS_YEAR = 2027;
