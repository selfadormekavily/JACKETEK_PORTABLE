import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import AdminShell from "@/features/admin/AdminShell";
import { METHOD_LABEL, STATUS_LABEL } from "@/features/admin/paymentLabels";
import { formatPrice } from "@/features/cart/pricing";
import {
  ApiError,
  fetchSupportThread,
  fetchSupportThreads,
  replySupport,
  setSupportStatus,
  type SupportMessage,
  type SupportThreadRow,
} from "@/features/admin/api";
import { ROUTES } from "@/lib/routes";

const POLL_MS = 10_000;
const when = (iso: string) =>
  new Date(iso).toLocaleString("en-GB", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });

const who = (t: Pick<SupportThreadRow, "customer" | "orderId" | "orderVerified">) =>
  t.customer.name ?? t.customer.orderName ?? (t.orderId && t.orderVerified ? `Guest · ${t.orderId}` : "Guest");

/**
 * /admin/support — the support inbox: conversations (open first, newest
 * first) with the customer / order, the latest message and unread counts;
 * open one to read and reply. Polls while the page is open (no websocket).
 * Messages are plain text, rendered as text.
 */
export default function AdminSupportPage() {
  return (
    <AdminShell>
      <Inbox />
    </AdminShell>
  );
}

function Inbox() {
  const [threads, setThreads] = useState<SupportThreadRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);

  const load = useCallback(() => {
    fetchSupportThreads().then(
      (r) => {
        setThreads(r.threads);
        setError(null);
      },
      (err: Error) => setError(err.message)
    );
  }, []);
  useEffect(() => {
    load();
    const id = setInterval(() => document.visibilityState === "visible" && load(), POLL_MS);
    return () => clearInterval(id);
  }, [load]);

  return (
    <>
      <div className="flex flex-wrap items-baseline justify-between gap-4">
        <h1 className="text-[25px] font-medium uppercase tracking-[0.13em]">Support</h1>
        {threads && <p className="jk-label text-jk-muted">{threads.filter((t) => t.status === "OPEN").length} open</p>}
      </div>
      {error && <p className="mt-6 text-[14px] text-jk-accent">{error}</p>}
      {!threads && !error && <p className="jk-label mt-8 text-jk-muted">Loading…</p>}
      {threads?.length === 0 && <p className="jk-body mt-8">No conversations yet. Messages from the website's support button appear here.</p>}
      {threads && threads.length > 0 && (
        <div className="mt-8 grid gap-6 lg:grid-cols-[360px_minmax(0,1fr)]">
          <ul className="flex flex-col border-t border-jk-ink" aria-label="Conversations">
            {threads.map((t) => (
              <li key={t.id}>
                <button
                  type="button"
                  onClick={() => setOpenId(t.id)}
                  className={`jk-dashed-bottom flex w-full flex-col gap-1 px-3 py-3 text-left transition-colors hover:bg-jk-raised ${openId === t.id ? "bg-jk-raised" : ""}`}
                  data-testid="support-thread"
                >
                  <span className="flex items-center justify-between gap-3">
                    <span className={`truncate text-[14px] ${t.unread ? "font-semibold" : ""}`}>{who(t)}</span>
                    <span className="shrink-0 text-[12px] text-jk-muted">{when(t.updatedAt)}</span>
                  </span>
                  <span className="flex items-center gap-2">
                    <span className="truncate text-[13px] text-jk-muted" dir="auto">
                      {t.last ? `${t.last.sender === "ADMIN" ? "You: " : ""}${t.last.message}` : "—"}
                    </span>
                    {t.unread > 0 && <span className="ms-auto shrink-0 rounded-full bg-jk-crimson px-2 text-[11px] font-bold text-jk-paper">{t.unread}</span>}
                  </span>
                  <span className="text-[11.5px] uppercase tracking-[0.1em] text-jk-muted">
                    {t.status === "OPEN" ? "Open" : "Closed"}
                    {t.orderId ? ` · ${t.orderId}${t.orderVerified ? " ✓" : " (unverified)"}` : ""}
                  </span>
                </button>
              </li>
            ))}
          </ul>
          <div className="min-w-0">{openId ? <Thread key={openId} id={openId} onChange={load} /> : <p className="text-[14px] text-jk-muted">Choose a conversation.</p>}</div>
        </div>
      )}
    </>
  );
}

function Thread({ id, onChange }: { id: string; onChange: () => void }) {
  const [data, setData] = useState<Awaited<ReturnType<typeof fetchSupportThread>> | null>(null);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const end = useRef<HTMLDivElement>(null);

  const load = useCallback(() => {
    fetchSupportThread(id).then(setData, (err: Error) => setError(err.message));
  }, [id]);
  useEffect(() => {
    load();
    const t = setInterval(() => document.visibilityState === "visible" && load(), POLL_MS);
    return () => clearInterval(t);
  }, [load]);
  useEffect(() => {
    end.current?.scrollIntoView({ block: "end" });
  }, [data?.messages.length]);

  async function send(e: FormEvent) {
    e.preventDefault();
    if (!text.trim()) return;
    setBusy(true);
    setError(null);
    try {
      const m: SupportMessage = await replySupport(id, text);
      setData((d) => (d ? { ...d, messages: [...d.messages, m] } : d));
      setText("");
      onChange();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Couldn't send.");
    } finally {
      setBusy(false);
    }
  }

  async function toggle() {
    if (!data) return;
    const status = data.thread.status === "OPEN" ? "CLOSED" : "OPEN";
    await setSupportStatus(id, status);
    setData({ ...data, thread: { ...data.thread, status } });
    onChange();
  }

  if (!data) return <p className="jk-label text-jk-muted">{error ?? "Loading…"}</p>;
  const c = data.thread.customer;
  return (
    <section className="flex h-[min(640px,70vh)] flex-col border border-[rgb(var(--t-head)/.16)] bg-jk-raised/60" aria-label="Conversation">
      <header className="flex flex-wrap items-start justify-between gap-3 border-b border-[rgb(var(--t-head)/.14)] px-4 py-3">
        <div className="min-w-0 text-[13px]">
          <p className="text-[15px] font-semibold">{who(data.thread)}</p>
          <p className="text-jk-muted">
            {c.kind === "account" ? "Account" : "Guest (this browser)"}
            {c.phone || c.orderPhone ? ` · ${c.phone ?? c.orderPhone}` : ""}
            {c.email ? ` · ${c.email}` : ""}
          </p>
          {data.thread.order ? (
            <p className="text-jk-muted" data-testid="support-verified-order">
              <span className="font-semibold text-jk-ink">✓ Verified order</span> (placed by this customer):{" "}
              <Link to={`${ROUTES.adminOrders}/${data.thread.order.id}`} className="underline underline-offset-4">
                {data.thread.order.id}
              </Link>
              {` · ${formatPrice(data.thread.order.total)} · ${METHOD_LABEL[data.thread.order.paymentMethod] ?? data.thread.order.paymentMethod} · ${STATUS_LABEL[data.thread.order.paymentStatus] ?? data.thread.order.paymentStatus}`}
            </p>
          ) : (
            data.thread.orderId &&
            !data.thread.orderVerified && (
              <p className="text-jk-muted">
                Order number typed in an older message (not verified):{" "}
                <Link to={`${ROUTES.adminOrders}/${data.thread.orderId}`} className="underline underline-offset-4">
                  {data.thread.orderId}
                </Link>
              </p>
            )
          )}
        </div>
        <button type="button" onClick={toggle} className="min-h-9 border border-[rgb(var(--t-head)/.3)] px-3 text-[12.5px]">
          {data.thread.status === "OPEN" ? "Mark closed" : "Reopen"}
        </button>
      </header>
      <div className="flex flex-1 flex-col gap-2 overflow-y-auto px-4 py-4">
        {data.messages.map((m) => (
          <div
            key={m.id}
            className={`max-w-[80%] whitespace-pre-wrap px-3 py-2 text-[14px] leading-[1.5] [overflow-wrap:anywhere] ${
              m.sender === "ADMIN" ? "self-end bg-jk-navy text-jk-paper" : "self-start border border-[rgb(var(--t-head)/.16)] bg-jk-paper"
            }`}
            dir="auto"
          >
            {m.message}
            <span className="mt-1 block text-[11px] opacity-60">{when(m.createdAt)}</span>
          </div>
        ))}
        <div ref={end} />
      </div>
      <form onSubmit={send} className="flex gap-2 border-t border-[rgb(var(--t-head)/.14)] p-3">
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          maxLength={2000}
          rows={2}
          placeholder="Reply…"
          dir="auto"
          className="min-h-[44px] flex-1 resize-none border border-[rgb(var(--t-head)/.22)] bg-jk-paper px-3 py-2 text-[14px]"
          aria-label="Reply"
        />
        <button type="submit" disabled={busy || !text.trim()} className="jk-btn-primary min-h-11 px-5">
          Send
        </button>
      </form>
      {error && <p className="px-4 pb-3 text-[13px] text-jk-accent">{error}</p>}
    </section>
  );
}
