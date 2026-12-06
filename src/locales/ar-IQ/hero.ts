import type { Messages } from "@/i18n/types";
import type en from "@/locales/en/hero";

/** Iraqi Arabic: hero. */
const hero: Messages<typeof en> = {
  storyAria: "حكاية JACKETEK",
  jacketAria: "جاكيت تخرّج من JACKETEK: جسم جوخ كحلي وردن جلد أوف وايت",
  side: {
    series: "السلسلة 01 — فارسيتي",
    class: "دفعة / 2027",
  },
  eyebrow: "جاكيتات تخرّج فاخرة، تنصنع إلك",
  wordmarkAlt: "JACKETEK",
  headline: "جاكيت تخرّجك، <accent>يتصمّم على ذوقك.</accent>",
  lede: "جوخ، جلد، واسمك مطرّز بخيط بارز — إنت تصمّمه، وإحنا نسوّيه بالطلب لدفعتك.",
  discover: "اكتشف أكثر",
  discoverAria: "انزل تحت حتى تشوف الأسعار ووقت التوصيل",
  preparingJacket: "دنجهّز جاكيتك",
  jacketName: "الفارسيتي — 01",
  colourwayAria: "الألوان",
  colourway: {
    navyOffWhite: "كحلي / أوف وايت",
    navyIvory: "كحلي / عاجي",
    maroonIvory: "عنّابي / عاجي",
    forestCamel: "أخضر غامق / جملي",
  },
  chaptersAria: "فصول الحكاية",
  compact: {
    eyebrow: "مطرّز — دفعة 2027",
    counter: "[ {current} / {total} ]",
  },
};

export default hero;
