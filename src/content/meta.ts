/**
 * Titles, meta descriptions and breadcrumb names of the public pages, per language.
 *
 * One primary search intent per page (see C:\JACKETEK_TOOLS\seo\SEO_AUDIT_AND_PLAN_2026-12-12.md
 * §3) so pages don't compete with each other. Arabic is written for Iraqi readers, not
 * translated word for word. Every claim must be true today: prices and the delivery fee come
 * from features/cart/pricing.ts through the placeholders below, never typed.
 *
 * Placeholders: {individual} {group} {groupMin} {delivery} {year}
 */
import type { Locale } from "@/i18n/config";
import type { PageId } from "@/seo/routes";

export type PageMeta = {
  /** <title>, also og:title. Brand last, after " | ". */
  title: string;
  /** Meta description, also og:description. ~120–160 characters. */
  description: string;
  /** Breadcrumb / link name. */
  name: string;
};

export const PAGE_META: Record<Locale, Record<PageId, PageMeta>> = {
  "ar-IQ": {
    home: {
      title: "جاكيتات تخرج وسينيور بتصميمك | JACKETEK",
      description:
        "صمّم جاكيت التخرج مالتك أونلاين: جسم جوخ، ردون جلد، وتطريز اسمك وشعارك. طلب فردي بـ{individual} دينار أو طلب جماعي للدفعة بـ{group} دينار للجاكيت.",
      name: "الرئيسية",
    },
    design: {
      title: "صمّم جاكيت سينيور أونلاين بالـ3D | JACKETEK",
      description:
        "صمّم جاكيت السينيور مالتك خطوة بخطوة على جاكيت 3D: اختار الألوان، الكبسات والتطريز بعشر مناطق، وشوف السعر قبل ما تطلب. يبدأ من {individual} دينار.",
      name: "صمّم جاكيتك",
    },
    senior: {
      title: "جاكيت سينيور بتصميمك وبتطريز اسمك | JACKETEK",
      description:
        "جاكيت سينيور على ذوقك لسنة التخرج: جوخ وجلد، خمس ألوان، واسمك وسنة دفعتك مطرّزة. اطلبه لوحدك أو ويّا صفّك، والتوصيل داخل العراق.",
      name: "جاكيتات سينيور",
    },
    varsity: {
      title: "جاكيت فارسيتي وبيسبول مخصص | JACKETEK",
      description:
        "شنو جاكيت الفارسيتي؟ الفرق بينه وبين جاكيت البيسبول والليترمان، ومن شنو ينصنع، وشلون تصمّم جاكيت فارسيتي بجسم جوخ وردون جلد وتطريز.",
      name: "جاكيتات فارسيتي",
    },
    groupOrders: {
      title: "جاكيتات تخرج للدفعة — طلب جماعي | JACKETEK",
      description:
        "اطلبوا جاكيتات التخرج سوا: واحد يفتح طلب جماعي ويشارك الرابط، وكل واحد يصمّم جاكيته. من {groupMin} جاكيتات أو أكثر يصير سعر الجاكيت {group} دينار.",
      name: "الطلبات الجماعية",
    },
    embroidery: {
      title: "تطريز جاكيت التخرج: أسماء وشعارات وباتشات | JACKETEK",
      description:
        "شلون يصير التطريز على جاكيت JACKETEK: عشر مناطق على الصدر والظهر والردون، اسمك أو كتابة بخطوط عربية وإنكليزية، شعار مدرستك، أو تصاميم جاهزة.",
      name: "التطريز",
    },
    materials: {
      title: "خامات الجاكيت: جسم جوخ وردون جلد | JACKETEK",
      description:
        "من شنو ينصنع جاكيت JACKETEK: جسم جوخ صوف، ردون جلد، ياخة وأساور وحزام ريب محبوك، وكبسات. شكل كل خامة وملمسها وشلون تهتم بيها.",
      name: "الخامات",
    },
    sizeGuide: {
      title: "مقاسات جاكيت التخرج وطريقة القياس | JACKETEK",
      description:
        "جدول قياسات جاكيت JACKETEK من S إلى XL بالسنتيمتر: الصدر، الكتف، الطول والردن، وشلون تقيس جسمك وتختار القياس المناسب للقصّة الواسعة.",
      name: "دليل المقاسات",
    },
    howItWorks: {
      title: "طريقة الطلب والعربون والتوصيل | JACKETEK",
      description:
        "خطوات طلب جاكيت التخرج من JACKETEK: التصميم، عربون 50% كاش أو بكي كارد، التصنيع خلال شهر إلى شهر ونص تقريباً، والتوصيل بـ{delivery} دينار.",
      name: "طريقة الطلب",
    },
    faq: {
      title: "أسئلة شائعة عن جاكيتات التخرج | JACKETEK",
      description:
        "أجوبة واضحة عن جاكيتات JACKETEK: السعر، الطلب الجماعي، القياسات، الخامات، التطريز، رفع الشعار، الدفع ووقت التجهيز والتوصيل.",
      name: "الأسئلة الشائعة",
    },
    about: {
      title: "عن JACKETEK — جاكيتات تخرج مخصصة في العراق",
      description:
        "JACKETEK خدمة أونلاين لتصميم وطلب جاكيتات التخرج والسينيور بستايل الفارسيتي في العراق. شنو نسوّي، شلون ينطلب الجاكيت، وشلون تتواصل ويّانا.",
      name: "عن JACKETEK",
    },
    contact: {
      title: "تواصل ويّا JACKETEK",
      description:
        "تواصل ويّا فريق JACKETEK من المحادثة الموجودة بكل صفحات الموقع أو من حسابنا الرسمي على إنستغرام jacketek.iq.",
      name: "تواصل ويّانا",
    },
    privacy: {
      title: "سياسة الخصوصية (مسودة) | JACKETEK",
      description: "مسودة سياسة الخصوصية لموقع JACKETEK — تحت مراجعة المالك.",
      name: "الخصوصية",
    },
    terms: {
      title: "الشروط والأحكام (مسودة) | JACKETEK",
      description: "مسودة شروط استخدام موقع JACKETEK والطلب — تحت مراجعة المالك.",
      name: "الشروط",
    },
    returns: {
      title: "سياسة الإرجاع والاسترداد (مسودة) | JACKETEK",
      description: "مسودة سياسة الإرجاع والاسترداد لطلبات JACKETEK — تحت مراجعة المالك.",
      name: "الإرجاع والاسترداد",
    },
  },
  en: {
    home: {
      title: "Custom Senior & Graduation Jackets in Iraq | JACKETEK",
      description:
        "Design your graduation jacket online: wool melton body, leather sleeves, your name embroidered. {individual} IQD each, or {group} IQD in groups of {groupMin}+.",
      name: "Home",
    },
    design: {
      title: "Design Your Own Varsity Jacket in 3D | JACKETEK",
      description:
        "Design your senior jacket step by step on a 3D jacket: colours, snaps and embroidery in ten areas, with the price shown before you order. From {individual} IQD.",
      name: "Design your jacket",
    },
    senior: {
      title: "Custom Senior Jackets with Your Name | JACKETEK",
      description:
        "A senior jacket made for your graduating year: wool melton and leather, five colours, your name and class year embroidered. Order on your own or with your class.",
      name: "Senior jackets",
    },
    varsity: {
      title: "Custom Varsity & Letterman Jackets | JACKETEK",
      description:
        "What a varsity jacket is, how it differs from baseball and letterman jackets, and how to design your own with a wool melton body and leather sleeves.",
      name: "Varsity jackets",
    },
    groupOrders: {
      title: "Senior Jacket Group Orders for Your Class | JACKETEK",
      description:
        "Order senior jackets together: one person starts a group order and shares the link, everyone designs their own jacket. At {groupMin}+ jackets each one is {group} IQD.",
      name: "Group orders",
    },
    embroidery: {
      title: "Senior Jacket Embroidery: Names, Logos & Patches | JACKETEK",
      description:
        "Embroidery on a JACKETEK jacket: {zones} areas on the chest, back and sleeves; names in Arabic and English fonts; your school logo or ready-made designs.",
      name: "Embroidery",
    },
    materials: {
      title: "Varsity Jacket Materials: Wool Melton & Leather | JACKETEK",
      description:
        "What a JACKETEK jacket is made of: wool melton body, leather sleeves, rib-knit collar, cuffs and waistband, and snaps. How each looks, and how to care for it.",
      name: "Materials",
    },
    sizeGuide: {
      title: "Senior Jacket Size Guide & How to Measure | JACKETEK",
      description:
        "The JACKETEK size chart from {firstSize} to {lastSize} in cm and inches: chest, shoulder, length and sleeve, and how to choose your size for the relaxed fit.",
      name: "Size guide",
    },
    howItWorks: {
      title: "How to Order, Deposit & Delivery | JACKETEK",
      description:
        "How ordering a JACKETEK jacket works: design, a 50% deposit in cash or by Qi Card, production in about 1–1.5 months, then delivery for {delivery} IQD.",
      name: "How it works",
    },
    faq: {
      title: "Senior & Graduation Jacket FAQ | JACKETEK",
      description:
        "Straight answers about JACKETEK jackets: price, group orders, sizes, materials, embroidery, uploading a logo, payment, production time and delivery.",
      name: "FAQ",
    },
    about: {
      title: "About JACKETEK | Custom Graduation Jackets, Iraq",
      description:
        "JACKETEK is an online service for custom varsity-style senior and graduation jackets in Iraq: what we make, how ordering works and how to reach us.",
      name: "About JACKETEK",
    },
    contact: {
      title: "Contact JACKETEK",
      description: "Reach the JACKETEK team through the chat on every page of the site, or on our official Instagram, jacketek.iq.",
      name: "Contact",
    },
    privacy: {
      title: "Privacy Policy (draft) | JACKETEK",
      description: "Draft privacy policy for jacketek.com — under owner review.",
      name: "Privacy",
    },
    terms: {
      title: "Terms (draft) | JACKETEK",
      description: "Draft terms of use and ordering for jacketek.com — under owner review.",
      name: "Terms",
    },
    returns: {
      title: "Returns & Refund Policy (draft) | JACKETEK",
      description: "Draft returns and refund policy for JACKETEK orders — under owner review.",
      name: "Returns & refunds",
    },
  },
};
