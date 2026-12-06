import type { Messages } from "@/i18n/types";
import type en from "@/locales/en/order";

/** Iraqi Arabic: order confirmation. */
const order: Messages<typeof en> = {
  eyebrow: "شكراً إلك",
  title: "تم تسجيل طلبك",
  notFound: "ما لگينا هذا الطلب على هذا الجهاز.",
  backHome: "ارجع للرئيسية",
  number: "رقم الطلب",
  thanks: "شكراً على طلبك.",
  prepare: "راح نجهّز جاكيتك حسب التفاصيل اللي اخترتها.",
  callYou: "راح نتصل بيك على <phone>{phone}</phone> حتى نرتّب التوصيل إلى {area}، {city}.",
  summaryTitle: "ملخّص الطلب",
  payment: "الدفع",
  paymentMethod: {
    cod: "الدفع عند الاستلام",
    card: "بطاقة / Visa",
    CASH_PAYMENT_POINT: "كاش في Book Center",
    QI_CARD_TRANSFER: "تحويل Qi Card",
  },
  deposit: {
    confirmedTitle: "تم تأكيد العربون",
    confirmedBody: "استلمنا عربونك {amount}. طلبك تأكّد وراح يدخل التصنيع.",
    reviewTitle: "تم استلام صورة التحويل وهي قيد المراجعة",
    reviewBody: "طلبك انسجل. راح نأكّد عربونك {amount} بعد ما نراجع التحويل، ونتواصل وياك إذا ناقص شي.",
    remaining: "المتبقي عند الاستلام",
    paidNow: "العربون",
    status: "حالة العربون",
    statusConfirmed: "مؤكّد",
    statusReview: "قيد المراجعة",
  },
};

export default order;
