import { useCallback, useEffect, useId, useRef, useState, type FormEvent } from "react";
import { useLocation } from "react-router-dom";
import { localizeServerMessage } from "@/i18n/serverErrors";
import { useI18n } from "@/i18n/useI18n";
import { ROUTES } from "@/lib/routes";

/**
 * Support chat: a small floating button (bottom, the reading end) that
 * opens a compact panel; phones under 480px get a bottom sheet. The
 * conversation lives on the server (server/support.mjs) — tied to the
 * customer's account, or to this browser for guests — and arrives by
 * polling: every 6 s while the panel is open, every 60 s for the unread dot
 * once a conversation exists. Messages are plain text, rendered as text.
 * An order can be linked (optional): only orders the server says this
 * customer placed are offered, and the server checks the choice again.
 */
type Message = { id: string; sender: "CUSTOMER" | "ADMIN"; message: string; createdAt: string; readAt: string | null };
type Thread = { id: string; status: "OPEN" | "CLOSED"; orderId: string | null };
type OwnOrder = { id: string; createdAt: string; total: number | null; paymentStatus: string | null };

const OPEN_POLL = 6_000;
const IDLE_POLL = 60_000;
const MAX = 2000;
const STARTED_KEY = "jacketek-support-started";

async function api<T>(path: string, body?: unknown): Promise<T> {
  const res = await fetch(`/api/support${path}`, {
    method: body === undefined ? "GET" : "POST",
    credentials: "same-origin",
    headers: body === undefined ? {} : { "Content-Type": "application/json", "X-JACKETEK-Auth": "1" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = (await res.json().catch(() => null)) as (T & { error?: string }) | null;
  if (!res.ok || !data) throw new Error(data?.error ?? "");
  return data;
}

export default function SupportWidget() {
  const { pathname } = useLocation();
  const i18n = useI18n();
  const { t, isRtl } = i18n;
  const [open, setOpen] = useState(false);
  const [thread, setThread] = useState<Thread | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [unread, setUnread] = useState(0);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [known, setKnown] = useState(() => localStorage.getItem(STARTED_KEY) === "1");
  const [orders, setOrders] = useState<OwnOrder[]>([]);
  /** The order chosen in the picker ("" = none); undefined until the customer touches it. */
  const [chosen, setChosen] = useState<string | undefined>(undefined);
  const body = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const fab = useRef<HTMLButtonElement>(null);
  const panelId = useId();

  // Not on the admin pages, nor on the payment point's cashier page.
  const hidden = pathname.startsWith(ROUTES.admin) || pathname.startsWith(ROUTES.cashPayment);
  // Pages with a sticky bottom bar on phones: the button sits above it.
  const raised = pathname === ROUTES.checkout || pathname === ROUTES.cart;
  // The configurator: beside its panel on desktops the button moves to the jacket's
  // side (never over "Add to cart"); on phones and tablets, where the panel and its
  // Back / Next bar fill the lower screen, it steps aside entirely (styles/payments.css).
  const onStage = pathname === ROUTES.design;

  const refresh = useCallback(async () => {
    try {
      const r = await api<{ thread: Thread | null; messages: Message[]; unread: number }>("");
      setThread(r.thread);
      setMessages(r.messages);
      setUnread(r.unread);
      if (r.thread) {
        localStorage.setItem(STARTED_KEY, "1");
        setKnown(true);
      }
    } catch {
      /* offline: try again on the next tick */
    }
  }, []);

  // Once on load (a signed-in customer may already have a conversation), then by state.
  useEffect(() => {
    if (!hidden) refresh();
  }, [hidden, refresh]);
  useEffect(() => {
    if (hidden || (!open && !known)) return;
    const id = setInterval(() => document.visibilityState === "visible" && refresh(), open ? OPEN_POLL : IDLE_POLL);
    return () => clearInterval(id);
  }, [open, known, hidden, refresh]);

  // The customer's own orders (from the server), when the panel opens.
  useEffect(() => {
    if (!open) return;
    api<{ orders: OwnOrder[] }>("/orders")
      .then((r) => setOrders(r.orders))
      .catch(() => setOrders([]));
  }, [open]);

  // Replies shown in the open panel are read.
  useEffect(() => {
    if (open && unread > 0) {
      setUnread(0);
      api("/read", {}).catch(() => undefined);
    }
  }, [open, unread]);
  useEffect(() => {
    if (open) body.current?.scrollTo({ top: body.current.scrollHeight });
  }, [open, messages.length]);
  useEffect(() => {
    if (!open) return;
    input.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        fab.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  async function send(e?: FormEvent) {
    e?.preventDefault();
    const message = text.trim();
    if (!message || sending) return;
    setSending(true);
    setError(null);
    try {
      const r = await api<{ thread: Thread; message: Message }>("/messages", chosen === undefined ? { message } : { message, orderId: chosen || null });
      setThread(r.thread);
      setMessages((m) => [...m, r.message]);
      setText("");
      localStorage.setItem(STARTED_KEY, "1");
      setKnown(true);
    } catch (err) {
      setError(err instanceof Error && err.message ? localizeServerMessage(err.message, i18n) : t("support.error"));
    } finally {
      setSending(false);
    }
  }

  async function link(orderId: string) {
    setChosen(orderId);
    setError(null);
    if (!thread) return; // sent with the first message
    try {
      const r = await api<{ thread: Thread }>("/order", { orderId: orderId || null });
      setThread(r.thread);
    } catch (err) {
      setError(err instanceof Error && err.message ? localizeServerMessage(err.message, i18n) : t("support.error"));
    }
  }

  if (hidden) return null;
  const selected = chosen ?? thread?.orderId ?? "";
  const time = (iso: string) => new Date(iso).toLocaleTimeString(isRtl ? "ar-IQ-u-nu-latn" : "en-GB", { hour: "2-digit", minute: "2-digit" });

  return (
    <>
      {open && (
        <section
          id={panelId}
          role="dialog"
          aria-modal="false"
          aria-labelledby={`${panelId}-title`}
          className={`jk-support-panel ${raised ? "jk-support-panel--raised" : ""} ${onStage ? "jk-support-panel--stage" : ""}`}
          data-testid="support-panel"
        >
          <header className="jk-support-panel__head">
            <div className="min-w-0">
              <p id={`${panelId}-title`} className="text-[15px] font-semibold">
                {t("support.title")}
              </p>
              <p className="mt-[2px] text-[12px] leading-[1.4] opacity-80">{t("support.subtitle")}</p>
            </div>
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                fab.current?.focus();
              }}
              aria-label={t("support.close")}
              className="grid h-9 w-9 shrink-0 place-items-center text-[22px] leading-none"
            >
              ×
            </button>
          </header>
          <div ref={body} className="jk-support-panel__body" aria-live="polite" aria-relevant="additions">
            {messages.length === 0 && <p className="jk-support-msg jk-support-msg--theirs">{t("support.empty")}</p>}
            {thread?.orderId && messages.length > 0 && (
              <p className="self-center text-[11.5px] text-jk-muted">{t("support.orderRef", { order: thread.orderId })}</p>
            )}
            {messages.map((m) => (
              <p key={m.id} className={`jk-support-msg ${m.sender === "CUSTOMER" ? "jk-support-msg--mine" : "jk-support-msg--theirs"}`} dir="auto">
                <span className="sr-only">{m.sender === "CUSTOMER" ? t("support.you") : t("support.team")}: </span>
                {m.message}
                <span className="jk-support-msg__time" dir="ltr">
                  {time(m.createdAt)}
                </span>
              </p>
            ))}
          </div>
          {orders.length > 0 && (
            <label className="jk-support-panel__order">
              <span>{t("support.linkLabel")}</span>
              <select value={selected} onChange={(e) => link(e.target.value)} data-testid="support-order">
                <option value="">{t("support.noOrder")}</option>
                {orders.map((o) => (
                  <option key={o.id} value={o.id}>
                    {/* An isolated left-to-right run: the order number and date keep their order in Arabic too. */}
                    {`⁦${t("support.orderOption", { order: o.id, date: new Date(o.createdAt).toLocaleDateString("en-GB") })}⁩`}
                  </option>
                ))}
              </select>
            </label>
          )}
          {error && (
            <p role="alert" className="px-4 pb-2 text-[12.5px] text-jk-accent">
              {error}
            </p>
          )}
          <form className="jk-support-panel__form" onSubmit={send}>
            <textarea
              ref={input}
              className="jk-support-panel__input"
              value={text}
              maxLength={MAX}
              rows={1}
              dir="auto"
              placeholder={t("support.placeholder")}
              aria-label={t("support.placeholder")}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  send();
                }
              }}
              data-testid="support-input"
            />
            <button type="submit" className="jk-support-send" disabled={sending || !text.trim()} aria-label={t("support.send")} data-testid="support-send">
              <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M4 12h14M13 6l6 6-6 6" />
              </svg>
            </button>
          </form>
        </section>
      )}
      <button
        ref={fab}
        type="button"
        className={`jk-support-fab ${raised ? "jk-support-fab--raised" : ""} ${onStage ? "jk-support-fab--stage" : ""}`}
        aria-label={unread ? t("support.openUnread") : t("support.open")}
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        onClick={() => setOpen((o) => !o)}
        data-testid="support-fab"
      >
        {open ? (
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
            <path d="M6 6l12 12M18 6 6 18" />
          </svg>
        ) : (
          <svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M4.5 6.5A2 2 0 0 1 6.5 4.5h11a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H10l-4.5 3.5v-3.5h0a1 1 0 0 1-1-1z" />
            <path d="M8.5 10.5h7" strokeDasharray="1.6 1.8" />
          </svg>
        )}
        {unread > 0 && !open && (
          <span className="jk-support-fab__dot" aria-hidden="true">
            {unread > 9 ? "9+" : unread}
          </span>
        )}
      </button>
    </>
  );
}
