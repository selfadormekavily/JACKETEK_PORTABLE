import Nav from "@/components/Nav";
import { DESIGN_ABOUT } from "@/content/sections";
import { PRODUCT_IMAGES } from "@/seo/images";
import { useCatalogNames } from "@/i18n/useCatalogNames";
import { useI18n } from "@/i18n/useI18n";
import { lazyPage } from "@/lib/hydration";
import FactBlockSection from "@/sections/FactBlockSection";

/** The configurator: its own chunk (Three.js and the 3D jacket load with it, never on other pages). */
export const DesignPage = lazyPage(() => import("@/pages/DesignPage"));

/**
 * /design and /en/design. In the browser: the configurator. In the prerendered HTML: the same
 * page's text without the 3D configurator: its heading (the configurator panel's own H1) and
 * the "design your jacket online" facts the live page also shows below the configurator. The
 * browser renders the configurator over it ("replace" mode in seo/routes.ts).
 */
export default function DesignRoute() {
  if (typeof window === "undefined") return <DesignPrerender />;
  return <DesignPage />;
}

function DesignPrerender() {
  const { t } = useI18n();
  const names = useCatalogNames();
  return (
    <>
      <Nav variant="page" />
      <main className="jk-design-prerender">
        <div className="jk-design-prerender__stage" aria-hidden="true" />
        <header className="jk-design-prerender__head">
          <h1 className="jk-label text-jk-ink">
            {names.product()}
            <span className="jk-cfg-panel__collection">
              {" "}
              {t("configurator.collection")} · {t("configurator.madeToOrder")}
            </span>
          </h1>
        </header>
        <FactBlockSection block={DESIGN_ABOUT} id="design-about" className="jk-facts--design" images={PRODUCT_IMAGES} />
      </main>
    </>
  );
}
