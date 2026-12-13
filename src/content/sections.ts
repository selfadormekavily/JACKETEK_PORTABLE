/**
 * Short, quotable fact blocks shown on the homepage (below the story) and on the Design page
 * (below the configurator): what JACKETEK is and what the designer does, in visible HTML, so
 * people and search engines get the facts without the 3D scene. Same rules as content/pages.
 */
import type { Locale } from "@/i18n/config";

export type FactBlock = {
  h2: string;
  lead: string;
  facts: [term: string, detail: string][];
  linksTitle: string;
  links: { label: string; to: string }[];
};

export const HOME_FACTS: Record<Locale, FactBlock> = {
  "ar-IQ": {
    h2: "جاكيتات تخرّج تصمّمها بنفسك",
    lead:
      "JACKETEK خدمة أونلاين لتصميم وطلب جاكيتات التخرّج والسينيور بستايل الفارسيتي، للطلاب بالعراق. تصمّم جاكيتك على موديل 3D، الألوان والكبسات والتطريز، وينصنع حسب الطلب.",
    facts: [
      ["الخامات", "جسم جوخ صوف، ردون جلد، ياخة وأساور وحزام ريب، وكبسات."],
      ["الألوان", "{colours} ألوان، للجسم والردون والريب كل واحد بروحه."],
      ["التطريز", "اسمك، سنة الدفعة، شعار مدرستك أو تصميم جاهز، بـ{zones} مناطق."],
      ["القياسات", "{sizes}، بقصّة فارسيتي واسعة."],
      ["السعر", "{individual} دينار للجاكيت، و{group} دينار للجاكيت بالطلب الجماعي من {groupMin} أو أكثر."],
      ["الوقت والتوصيل", "تقريباً شهر إلى شهر ونص من الطلب؛ التوصيل {delivery} دينار، والباقي يندفع عند الاستلام بعد عربون {deposit}%."],
    ],
    linksTitle: "اعرف أكثر",
    links: [
      { label: "جاكيتات السينيور", to: "/senior-jackets" },
      { label: "الطلب الجماعي للدفعة", to: "/group-orders" },
      { label: "التطريز", to: "/embroidery" },
      { label: "دليل المقاسات", to: "/size-guide" },
      { label: "طريقة الطلب", to: "/how-it-works" },
      { label: "الأسئلة الشائعة", to: "/faq" },
    ],
  },
  en: {
    h2: "Graduation jackets you design yourself",
    lead:
      "JACKETEK is an online service for designing and ordering custom senior and graduation jackets in the varsity style, for students in Iraq. You design your jacket on a 3D model (colours, snaps and embroidery) and it is made to order.",
    facts: [
      ["Materials", "Wool melton body, leather sleeves, rib-knit collar, cuffs and waistband, pressed snaps."],
      ["Colours", "{colours} colours, chosen separately for the body, the sleeves and the rib trim."],
      ["Embroidery", "Your name, the class year, your school crest or a ready-made design, in {zones} areas."],
      ["Sizes", "{sizes}, in a relaxed varsity fit."],
      ["Price", "{individual} IQD per jacket; {group} IQD each in a group order of {groupMin}+."],
      ["Time and delivery", "About 1–1.5 months from your order; delivery {delivery} IQD; a {deposit}% deposit, the rest on delivery."],
    ],
    linksTitle: "Learn more",
    links: [
      { label: "Senior jackets", to: "/senior-jackets" },
      { label: "Group orders for your class", to: "/group-orders" },
      { label: "Embroidery", to: "/embroidery" },
      { label: "Size guide", to: "/size-guide" },
      { label: "How it works", to: "/how-it-works" },
      { label: "FAQ", to: "/faq" },
    ],
  },
};

export const DESIGN_ABOUT: Record<Locale, FactBlock> = {
  "ar-IQ": {
    h2: "صمّم جاكيت السينيور مالتك أونلاين",
    lead:
      "اختار لون الجسم والردون والريب من {colours} ألوان، ولون الكبسات أسود أو فضّي، وبعدين ضيف تطريز (اسمك، سنة دفعتك، شعار مدرستك، أو تصميم جاهز) بأي وحدة من المناطق الـ{zones}. اختار قياسك بأداة اعرف قياسك، وضيف الجاكيت للسلّة.",
    facts: [
      ["الجاكيت الواحد", "{individual} دينار."],
      ["الطلب الجماعي", "{group} دينار للجاكيت من {groupMin} جاكيتات أو أكثر بنفس المجموعة."],
      ["أماكن الردن المدفوعة", "{surcharge} دينار لكل مكان، ويطلعلك المبلغ قبل ما تضيف للسلّة."],
      ["الدفع", "عربون {deposit}% كاش أو بكي كارد، والباقي عند الاستلام؛ التوصيل {delivery} دينار."],
      ["مدة التجهيز", "ينسوّى حسب الطلب، وياخذ تقريباً شهر إلى شهر ونص من تاريخ طلبك (تقدير، مو موعد ثابت)."],
    ],
    linksTitle: "قبل ما تبدي",
    links: [
      { label: "دليل المقاسات", to: "/size-guide" },
      { label: "التطريز", to: "/embroidery" },
      { label: "الخامات", to: "/materials" },
      { label: "الطلب الجماعي", to: "/group-orders" },
    ],
  },
  en: {
    h2: "Design your own senior jacket online",
    lead:
      "Choose the colour of the body, the sleeves and the rib trim from {colours} colours, and black or silver snaps. Then add embroidery (your name, your class year, your school logo or a ready-made design) in any of the {zones} areas. Pick your size with the size finder and add the jacket to your cart.",
    facts: [
      ["One jacket", "{individual} IQD."],
      ["Group order", "{group} IQD per jacket from {groupMin} jackets in the same group."],
      ["Paid sleeve positions", "{surcharge} IQD each, shown before you add the jacket to the cart."],
      ["Payment", "A {deposit}% deposit in cash or by Qi Card, the rest on delivery; delivery {delivery} IQD."],
      ["Making time", "Made to order: about 1–1.5 months from your order (an estimate, not a fixed date)."],
    ],
    linksTitle: "Before you start",
    links: [
      { label: "Size guide", to: "/size-guide" },
      { label: "Embroidery", to: "/embroidery" },
      { label: "Materials", to: "/materials" },
      { label: "Group orders", to: "/group-orders" },
    ],
  },
};
