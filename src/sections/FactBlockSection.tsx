import { Inline } from "@/content/Inline";
import { fill } from "@/content/facts";
import type { FactBlock } from "@/content/sections";
import { useI18n } from "@/i18n/useI18n";
import type { ProductImage } from "@/seo/images";
import "@/styles/content.css";

/**
 * A visible fact block (homepage, Design page): an H2, a direct paragraph, a short list of facts
 * and links to the pages with the details. Plain HTML, prerendered.
 */
export default function FactBlockSection({
  block,
  id,
  className = "",
  images,
}: {
  block: Record<string, FactBlock>;
  id: string;
  className?: string;
  /** Product pictures shown under the lead (the Design page: the same ones its structured data names). */
  images?: readonly ProductImage[];
}) {
  const { locale } = useI18n();
  const b = block[locale];
  return (
    <section id={id} aria-labelledby={`${id}-h`} className={`jk-facts ${className}`}>
      <div className="jk-facts__inner">
        <h2 id={`${id}-h`} className="jk-content__h2">
          {fill(b.h2)}
        </h2>
        <p className="jk-content__lead">
          <Inline text={b.lead} />
        </p>
        {images && (
          <ul className="jk-facts__gallery">
            {images.map((img) => (
              <li key={img.src}>
                <img src={img.src} width={img.width} height={img.height} alt={img.alt[locale]} loading="lazy" decoding="async" />
              </li>
            ))}
          </ul>
        )}
        <dl className="jk-content__facts">
          {b.facts.map(([term, detail]) => (
            <div key={term}>
              <dt>{fill(term)}</dt>
              <dd>
                <Inline text={detail} />
              </dd>
            </div>
          ))}
        </dl>
        <nav aria-label={b.linksTitle} className="jk-facts__links">
          <p className="jk-label text-jk-muted">{b.linksTitle}</p>
          <ul>
            {b.links.map((l) => (
              <li key={l.to}>
                <Inline text={`[${l.label}](${l.to})`} />
              </li>
            ))}
          </ul>
        </nav>
      </div>
    </section>
  );
}
