import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { applyDocumentLocale, DEFAULT_LOCALE, LOCALES, readStoredLocale, storeLocale, type Locale } from "@/i18n/config";
import { I18nContext, type I18nValue } from "@/i18n/context";
import { interpolate, isPluralForms, lookup, selectPlural } from "@/i18n/format";
import type { Vars } from "@/i18n/types";
import { MESSAGES } from "@/locales";
import { localeForPath, localizeHref, twinPath } from "@/seo/routes";

/**
 * The locale for the whole customer site.
 *
 * Public pages take their language from the URL (Arabic at the root, English under /en — see
 * seo/routes.ts), so every URL has exactly one language for visitors and search engines alike;
 * the language switch moves to the same page's twin URL. Private application routes (cart,
 * checkout, account, groups, admin…) keep the saved preference and switch in place, as before.
 * Switching never touches the cart, session, configurator state or saved draft (their own
 * providers/storage); /design and /en/design are one route, so the configurator stays mounted.
 *
 * Must sit inside the router. `initialLocale` is the server render's (prerender) preference.
 */
export default function I18nProvider({ children, initialLocale }: { children: ReactNode; initialLocale?: Locale }) {
  const { pathname, search, hash } = useLocation();
  const navigate = useNavigate();
  const urlLocale = localeForPath(pathname);
  const [preference, setPreference] = useState<Locale>(() =>
    initialLocale ?? (typeof window === "undefined" ? DEFAULT_LOCALE : readStoredLocale())
  );
  const locale: Locale = urlLocale ?? preference;

  useEffect(() => applyDocumentLocale(locale), [locale]);

  // A public page in a language becomes the preference for the private pages that follow.
  useEffect(() => {
    if (urlLocale && urlLocale !== preference) {
      storeLocale(urlLocale);
      setPreference(urlLocale);
    }
  }, [urlLocale, preference]);

  const setLocale = useCallback(
    (next: Locale) => {
      storeLocale(next);
      setPreference(next);
      if (urlLocale && next !== urlLocale) navigate(`${twinPath(pathname, next)}${search}${hash}`, { replace: false });
    },
    [urlLocale, pathname, search, hash, navigate]
  );

  const value = useMemo<I18nValue>(() => {
    const own = MESSAGES[locale];
    const source = MESSAGES.en;
    const lang = LOCALES[locale].htmlLang;
    const raw = (key: string) => {
      const v = lookup(own, key);
      return v === undefined ? lookup(source, key) : v;
    };
    const tMaybe = (key: string, vars?: Vars) => {
      const v = raw(key);
      return typeof v === "string" ? interpolate(v, vars) : undefined;
    };
    return {
      locale,
      dir: LOCALES[locale].dir,
      isRtl: LOCALES[locale].dir === "rtl",
      setLocale,
      href: (to: string) => localizeHref(to, locale),
      tMaybe,
      t: (key, vars) => tMaybe(key, vars) ?? key,
      tp: (key, count, vars) => {
        const v = raw(key);
        if (!isPluralForms(v)) return key;
        return interpolate(selectPlural(v, count, lang), { count, ...vars });
      },
    };
  }, [locale, setLocale]);

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}
