import logo from "@/assets/brand/jacketek-logo.webp";

type WordmarkProps = {
  className?: string;
  /** Phones: a smaller logo (27px tall). */
  compact?: boolean;
  /** Tight bars (beside the configurator panel): a little smaller (30px). */
  tagOnly?: boolean;
};

/**
 * The JACKETEK logo: the embroidered wordmark (navy thread, the crimson-edged
 * varsity "J", the graduation cap), cut out of its background
 * (assets/brand/jacketek-logo.webp, 490 × 144 — sharp up to ~4× at 34px).
 * Brand art: never mirrored, the same in every language. Decorative here —
 * the link around it carries the accessible name.
 */
export default function Wordmark({ className = "", compact = false, tagOnly = false }: WordmarkProps) {
  return (
    <img
      src={logo}
      alt=""
      width={490}
      height={144}
      draggable={false}
      decoding="async"
      className={`jk-logo ${compact ? "jk-logo--compact" : tagOnly ? "jk-logo--tag" : ""} ${className}`}
      data-testid="brand-logo"
    />
  );
}
