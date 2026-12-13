/**
 * Public product images (public/images/), rendered from the website's own 3D jacket
 * (rendered with the local tool C:/JACKETEK_TOOLS/seo/browser/render-images.mjs from the configurator). Descriptive file names, real pixel sizes, alt text per
 * language. Used on the pages, in Product structured data, in the image sitemap and for sharing.
 */
import type { Locale } from "@/i18n/config";

export type ProductImage = { src: string; width: number; height: number; alt: Record<Locale, string> };

export const PRODUCT_IMAGES: readonly ProductImage[] = [
  {
    src: "/images/custom-varsity-jacket-dark-navy-soya-milk-front.jpg",
    width: 1200,
    height: 1200,
    alt: {
      "ar-IQ": "جاكيت تخرج فارسيتي من JACKETEK، جسم جوخ كحلي غامق وردون جلد أوف وايت، من قدّام",
      en: "JACKETEK varsity graduation jacket, dark navy wool melton body with soya milk leather sleeves, front view",
    },
  },
  {
    src: "/images/custom-varsity-jacket-burgundy-soya-milk-front.jpg",
    width: 1200,
    height: 1200,
    alt: {
      "ar-IQ": "جاكيت سينيور من JACKETEK، جسم جوخ عنّابي وردون جلد أوف وايت، من قدّام",
      en: "JACKETEK senior jacket, burgundy wool melton body with soya milk leather sleeves, front view",
    },
  },
  {
    src: "/images/custom-varsity-jacket-black-gray-front.jpg",
    width: 1200,
    height: 1200,
    alt: {
      "ar-IQ": "جاكيت فارسيتي من JACKETEK، جسم جوخ أسود وردون جلد رصاصي، من قدّام",
      en: "JACKETEK varsity jacket, black wool melton body with gray leather sleeves, front view",
    },
  },
];
