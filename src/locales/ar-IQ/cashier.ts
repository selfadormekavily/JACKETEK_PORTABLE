import type { Messages } from "@/i18n/types";
import type en from "@/locales/en/cashier";

/** صفحة كاشير نقطة الدفع (/cash-payment/…) — تنفتح بمسح رمز QR مالت الزبون. */
const cashier: Messages<typeof en> = {
  title: "دفع كاش",
  loading: "جاري تحميل الدفعة…",
  order: "الطلب",
  customer: "الزبون",
  phone: "الهاتف الأساسي",
  total: "إجمالي الطلب",
  deposit: "العربون المطلوب",
  remaining: "المتبقي بعد العربون",
  point: "نقطة الدفع",
  status: "حالة الدفع الحالية",
  statusLabel: {
    UNPAID: "غير مدفوع",
    DEPOSIT_PENDING: "العربون قيد المراجعة",
    DEPOSIT_PAID: "العربون مدفوع",
    FULLY_PAID: "مدفوع بالكامل",
    PAYMENT_REJECTED: "الدفع مرفوض",
  },
  collect: "استلم هذا المبلغ بالضبط كاش، وبعدين أكّد برمز نقطة الدفع.",
  pinLabel: "رمز تأكيد نقطة الدفع",
  continue: "تأكيد استلام العربون",
  reviewTitle: "تم استلام:",
  reviewOrder: "للطلب:",
  confirm: "تأكيد استلام العربون",
  confirming: "جاري التأكيد…",
  back: "رجوع",
  pinMissing: "اكتب رمز التأكيد.",
  doneTitle: "تم تأكيد استلام العربون ✓",
  doneBody: "تم استلام {amount} للطلب {order}.",
  alreadyTitle: "تم تأكيد العربون مسبقاً",
  confirmedAmount: "المبلغ المؤكَّد",
  confirmedAt: "وقت التأكيد",
  invalidTitle: "رمز الدفع غير صالح",
  invalidBody: "رابط أو رمز الدفع هذا غير صالح. اطلب من الزبون يعرض رمز QR مرة ثانية، أو اكتب رمز الدفع.",
  notPayableTitle: "لا يمكن تأكيد هذا الدفع حالياً",
  notPayableBody: "اطلب من الزبون يتواصل ويا JACKETEK.",
  manualTitle: "اكتب رمز الدفع",
  manualHint: "مكتوب تحت رمز QR مالت الزبون، مثل PAY-7K3M9Q.",
  manualLabel: "رمز الدفع",
  manualFind: "ابحث عن الدفعة",
  manualLink: "ما يشتغل المسح؟ اكتب رمز الدفع",
  error: "صار خطأ. تأكّد من الاتصال وحاول مرة ثانية.",
};

export default cashier;
