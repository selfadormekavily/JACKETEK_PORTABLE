/**
 * The shape of a content page's copy (src/content/pages/*.ts). Text is plain strings with two
 * inline marks, rendered by content/Inline.tsx:
 *   [label](/path)   a link; public paths get the /en prefix in English automatically
 *   **words**        strong
 * and {placeholders} filled from content/facts.ts (prices, minimums, sizes, year).
 */
export type Block =
  | { p: string }
  | { ul: string[] }
  | { ol: string[] }
  | { dl: [term: string, detail: string][] }
  | { table: { caption?: string; head: string[]; rows: string[][] } }
  /** The live size chart (features/sizing, R2-CHG07), with a caption. */
  | { sizeChart: { caption: string } }
  /** A primary call to action. */
  | { cta: { label: string; to: string } };

export type Section = {
  id: string;
  h2: string;
  blocks: Block[];
  sub?: { id: string; h3: string; blocks: Block[] }[];
};

export type PageCopy = {
  h1: string;
  /** The first paragraph: a direct, quotable answer to what the page is about. */
  lead: string;
  sections: Section[];
  /** Questions answered on the page (visible). */
  faq?: { q: string; a: string }[];
  faqTitle?: string;
  /** Closing call to action. */
  cta?: { label: string; to: string; note?: string };
  /** Shown above the content: a legal draft under owner review. */
  draftNotice?: string;
  /** Related pages, linked at the end. */
  related?: { label: string; to: string }[];
  relatedTitle?: string;
};
