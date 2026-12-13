import { Fragment, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { fill } from "@/content/facts";
import { useI18n } from "@/i18n/useI18n";
import Ltr from "@/i18n/Ltr";

const TOKEN = /\[([^\]]+)\]\(([^)\s]+)\)|\*\*([^*]+)\*\*/g;

/**
 * Content text with its two marks: [label](href) and **strong**, placeholders filled. Internal
 * links are real <a href> (React Router Link), localized to the page's language; external links
 * open in a new tab.
 */
export function Inline({ text }: { text: string }) {
  const { href } = useI18n();
  const s = fill(text);
  const out: ReactNode[] = [];
  let last = 0;
  for (const m of s.matchAll(TOKEN)) {
    if (m.index! > last) out.push(withNumbers(s.slice(last, m.index), out.length));
    if (m[1] !== undefined) {
      const to = m[2];
      out.push(
        to.startsWith("/") ? (
          <Link key={out.length} to={href(to)} className="jk-content__link">
            {m[1]}
          </Link>
        ) : (
          <a key={out.length} href={to} className="jk-content__link" target="_blank" rel="noopener">
            {m[1]}
          </a>
        )
      );
    } else out.push(<strong key={out.length}>{m[3]}</strong>);
    last = m.index! + m[0].length;
  }
  if (last < s.length) out.push(withNumbers(s.slice(last), out.length));
  return <>{out}</>;
}

/** Plain text; prices like "100,000" and terms like "3D" stay left-to-right inside Arabic sentences. */
function withNumbers(text: string, key: number) {
  const parts = text.split(/(\d[\d,.]*\d[A-Za-z]*|\d[A-Za-z]*)/);
  return (
    <Fragment key={key}>
      {parts.map((part, i) => (i % 2 ? <Ltr key={i}>{part}</Ltr> : part))}
    </Fragment>
  );
}
