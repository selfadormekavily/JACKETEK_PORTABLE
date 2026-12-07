import type { Messages } from "@/i18n/types";
import type en from "@/locales/en/support";

/** Iraqi Arabic: the support chat. */
const support: Messages<typeof en> = {
  open: "الدعم الفني",
  openUnread: "الدعم الفني — رد جديد",
  close: "سكّر محادثة الدعم",
  title: "دعم جاكيتك",
  subtitle: "اسألنا أي شي عن جاكيتك أو طلبك. نرد عليك هنا.",
  empty: "هلا بيك! شلون نگدر نساعدك؟ اكتب سؤالك جوّه — عن التصميم، القياسات، الدفع أو التوصيل.",
  placeholder: "اكتب رسالتك…",
  send: "إرسال",
  you: "إنت",
  team: "جاكيتك",
  orderRef: "بخصوص الطلب {order}",
  linkLabel: "بخصوص طلب (اختياري)",
  noOrder: "بدون طلب — سؤال عام",
  orderOption: "{order} · {date}",
  error: "ما گدرنا ندز رسالتك. حاول مرة ثانية.",
  newReply: "رد جديد من جاكيتك",
};

export default support;
