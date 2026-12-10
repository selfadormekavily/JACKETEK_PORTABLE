import { useEffect, useState, type ReactNode } from "react";
import { Link, useParams } from "react-router-dom";
import AdminShell from "@/features/admin/AdminShell";
import PaymentReview from "@/features/admin/PaymentReview";
import ProductionTechPackPanel from "@/features/admin/ProductionTechPackPanel";
import { embroideryFileUrl, fetchOrder, type EmbroideryDesign, type LedgerEntry, type ReceiptEntry } from "@/features/admin/api";
import { formatPrice } from "@/features/cart/pricing";
import type { CashPayment, Order } from "@/features/cart/types";
import { describeDesign, describeEmbroidery, type DesignField } from "@/features/configurator";
import { getColour } from "@/features/configurator/model/catalog";
import type { JacketConfig } from "@/features/configurator/model/types";
import { DIGITIZING_STATUS } from "@/features/embroidery/types";
import { ROUTES } from "@/lib/routes";

/**
 * /admin/orders/:orderId — one order: customer, payment, the Production Tech Pack (active master,
 * R2-CHG07) and the jackets' design and embroidery files. The RFQ Tech Pack and the legacy production
 * drawing are no longer shown here; their server routes and files are kept for traceability only.
 */
export default function AdminOrderPage() {
  return (
    <AdminShell>
      <OrderDetail />
    </AdminShell>
  );
}

function OrderDetail() {
  const { orderId = "" } = useParams();
  const [data, setData] = useState<{
    order: Order;
    embroidery: EmbroideryDesign[];
    embroideryError: string | null;
    transactions: LedgerEntry[];
    receipts: ReceiptEntry[];
    cashPayment: CashPayment | null;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetchOrder(orderId).then(
      (r) => {
        setData({ order: r.order, embroidery: r.embroidery ?? [], embroideryError: r.embroideryError ?? null, transactions: r.transactions ?? [], receipts: r.receipts ?? [], cashPayment: r.cashPayment ?? null });
      },
      (err: Error) => setError(err.message)
    );
  }, [orderId]);

  const order = data?.order;

  return (
    <>
      <Link to={ROUTES.adminOrders} className="jk-label jk-link text-jk-ink">
        ← All orders
      </Link>
      {error && <p className="mt-8 text-[14px] text-jk-accent">{error}</p>}
      {!order && !error && <p className="jk-label mt-8 text-jk-muted">Loading…</p>}
      {order && data && (
        <div className="mt-8 max-w-[860px]">
          <div className="min-w-0">
            <p className="jk-label-xs text-jk-muted">Order</p>
            <h1 className="mt-1 text-[25px] font-medium tracking-[0.06em]">{order.id}</h1>
            <p className="mt-1 text-[13px] text-jk-muted">
              Placed {new Date(order.createdAt).toLocaleString("en-GB")} · <span className="capitalize">{order.status}</span>
            </p>

            <Section title="Customer and delivery">
              <Rows
                rows={[
                  { label: "Name", value: order.customer.fullName },
                  { label: "Primary phone", value: order.customer.phone },
                  { label: "Alternative phone", value: order.customer.phoneAlt ?? "—" },
                  { label: "City", value: order.delivery.city },
                  { label: "Area", value: order.delivery.area },
                  { label: "Full address", value: order.delivery.address },
                  { label: "Delivery notes", value: order.delivery.notes || "—" },
                ]}
              />
            </Section>

            <Section title="Payment and accounting">
              <PaymentReview order={order} transactions={data.transactions} receipts={data.receipts} cashPayment={data.cashPayment} />
            </Section>

            <div className="mt-10">
              <ProductionTechPackPanel orderId={order.id} />
            </div>

            {order.items.map((item, i) => {
              const config = item.customization;
              return (
                <Section key={i} title={order.items.length > 1 ? `Jacket ${i + 1} of ${order.items.length}` : "Jacket"}>
                  <Rows
                    rows={[
                      { label: "Product", value: item.productName },
                      { label: "Size", value: item.size ?? "—" },
                      { label: "Quantity", value: String(item.quantity) },
                      { label: "Unit price", value: formatPrice(item.unitPrice) },
                      { label: "Line total", value: formatPrice(item.lineTotal) },
                    ]}
                  />

                  {describeDesign(config).map((group) => (
                    <div key={group.title}>
                      <SubTitle>{group.title}</SubTitle>
                      <Rows rows={group.fields} />
                    </div>
                  ))}

                  <SubTitle>Embroidery ({config.embroidery.length})</SubTitle>
                  {config.embroidery.length === 0 ? (
                    <p className="py-2 text-[14px]">None</p>
                  ) : (
                    config.embroidery.map((e, j) => (
                      <div key={e.id} className="mt-3 flex gap-5 border border-[rgb(var(--t-head)/.12)] bg-jk-raised/60 p-4">
                        {e.kind === "image" && e.image && (
                          <img
                            src={e.image.src}
                            alt={`Embroidery artwork ${j + 1}`}
                            className="h-24 w-24 shrink-0 border border-[rgb(var(--t-head)/.12)] bg-white object-contain p-1"
                          />
                        )}
                        <div className="min-w-0 flex-1">
                          <p className="jk-label-xs text-jk-muted">Element {j + 1}</p>
                          <Rows rows={describeEmbroidery(e)} />
                        </div>
                      </div>
                    ))
                  )}

                  <DigitizedDesigns
                    orderId={order.id}
                    config={config}
                    designs={data.embroidery.filter((d) => d.line === i)}
                    error={data.embroideryError}
                  />

                </Section>
              );
            })}
          </div>

        </div>
      )}
    </>
  );
}

/**
 * Embroidery production (prototype): for every uploaded image, the original
 * artwork next to its auto-digitized stitch preview, the stitch data, and
 * the DST / metadata downloads. Placement on the jacket: the Production Tech Pack.
 */
function DigitizedDesigns({
  orderId,
  config,
  designs,
  error,
}: {
  orderId: string;
  config: JacketConfig;
  designs: EmbroideryDesign[];
  error: string | null;
}) {
  // Images, and text set in a library font (digitized from its drawn lettering).
  const images = config.embroidery.filter((e) => (e.kind === "image" && e.image) || (e.kind === "text" && e.textStyle && e.text.trim()));
  if (!images.length) return null;
  const ground = getColour(config.colours.body).hex;
  return (
    <>
      <SubTitle>Embroidery production — auto-digitized</SubTitle>
      <p className="border border-jk-accent px-3 py-2 text-[13px] font-medium text-jk-accent">{DIGITIZING_STATUS}</p>
      {error && <p className="mt-2 text-[13px] text-jk-accent">{error}</p>}
      {designs.map((d) => {
        const el = config.embroidery.find((e) => e.id === d.elementId);
        const src = el?.image?.original?.src ?? el?.image?.src;
        const m = d.metadata;
        return (
          <div key={d.designId} className="mt-3 border border-[rgb(var(--t-head)/.12)] bg-jk-raised/60 p-4">
            <p className="jk-label-xs text-jk-muted">{d.designId}</p>
            <div className="mt-3 grid grid-cols-2 gap-4">
              <figure>
                {src && <img src={src} alt="Original artwork" className="aspect-square w-full border border-[rgb(var(--t-head)/.12)] bg-white object-contain p-2" />}
                <figcaption className="jk-label-xs mt-2 text-jk-muted">Original artwork (source)</figcaption>
              </figure>
              <figure>
                <img
                  src={embroideryFileUrl(orderId, d.designId, "preview.svg")}
                  alt="Digitized embroidery preview"
                  className="aspect-square w-full border border-[rgb(var(--t-head)/.12)] object-contain p-2"
                  style={{ background: ground }}
                />
                <figcaption className="jk-label-xs mt-2 text-jk-muted">Digitized embroidery (stitch file)</figcaption>
              </figure>
            </div>
            <Rows
              rows={[
                { label: "Stitches", value: `${m.stitchCount.toLocaleString("en-US")} · ${m.threads.length} colours · ${m.trims} trims · ${m.jumps} jumps` },
                { label: "Stitch field", value: `${(m.widthMm / 10).toFixed(1)} × ${(m.heightMm / 10).toFixed(1)} cm (as sewn, ${m.rotationDeg}° applied)` },
                { label: "Design size", value: `${(m.designWidthMm / 10).toFixed(1)} × ${(m.designHeightMm / 10).toFixed(1)} cm` },
                { label: "Stitch types", value: (["fill", "satin", "running", "underlay"] as const).filter((t) => m.stitchTypes[t]).map((t) => `${t} ${m.stitchTypes[t]}`).join(" · ") },
                { label: "Threads", value: m.threads.map((t) => `${t.hex} (${t.types.join("/")})`).join(", ") },
                {
                  label: "Placement",
                  value: !m.placement
                    ? "—"
                    : m.placement.belowSpCm != null
                      ? `${m.placement.zoneName}, centred on the sleeve's outer side, ${m.placement.belowSpCm} cm below the shoulder point`
                      : `${m.placement.zoneName}, ${m.placement.fromCentreCm} cm from centre, ${m.placement.belowHpsCm} cm below HPS`,
                },
                ...(m.warnings.length ? [{ label: "Warnings", value: m.warnings.join(" ") }] : []),
              ]}
            />
            <div className="mt-3 flex gap-6">
              <a href={embroideryFileUrl(orderId, d.designId, "design.dst")} download className="jk-label jk-link text-jk-ink">Download DST</a>
              <a href={embroideryFileUrl(orderId, d.designId, "metadata.json")} download className="jk-label jk-link text-jk-ink">Metadata JSON</a>
            </div>
          </div>
        );
      })}
      {designs.length < images.length && !error && <p className="mt-2 text-[13px] text-jk-muted">Some artwork isn't digitized yet — reload the page.</p>}
      <p className="mt-2 text-[12px] text-jk-muted">Placement on the jacket: see the Production Tech Pack.</p>
    </>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mt-10">
      <h2 className="jk-label border-b border-jk-ink pb-2">{title}</h2>
      <div className="mt-2">{children}</div>
    </section>
  );
}

function SubTitle({ children }: { children: ReactNode }) {
  return <h3 className="jk-label-xs mt-6 text-jk-ink">{children}</h3>;
}

function Rows({ rows }: { rows: DesignField[] }) {
  return (
    <dl>
      {rows.map(({ label, value, hex }) => (
        <div key={label} className="jk-dashed-bottom grid grid-cols-[minmax(120px,200px)_1fr] gap-4 py-2">
          <dt className="jk-label-xs leading-[22px] text-jk-muted">{label}</dt>
          <dd className="flex items-center gap-2 whitespace-pre-line text-[14px] leading-[22px] [overflow-wrap:anywhere]">
            {hex && <span aria-hidden="true" className="inline-block h-3.5 w-3.5 shrink-0 rounded-full border border-[rgb(var(--t-head)/.2)]" style={{ background: hex }} />}
            {value}
          </dd>
        </div>
      ))}
    </dl>
  );
}
