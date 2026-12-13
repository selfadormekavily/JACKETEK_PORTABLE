import { Link, type LinkProps } from "react-router-dom";
import { useI18n } from "@/i18n/useI18n";

/** A Link in the page's language: public pages get /en in English (seo/routes.ts localizeHref). */
export default function LocaleLink({ to, ...rest }: LinkProps & { to: string }) {
  const { href } = useI18n();
  return <Link to={href(to)} {...rest} />;
}
