import type { TKey } from "@/i18n/context";
import { useCatalogNames } from "@/i18n/useCatalogNames";
import { useI18n } from "@/i18n/useI18n";
import { FIXED_MATERIALS, getMaterial } from "../../model/catalog";
import type { MaterialZone } from "../../model/types";
import { OptionGroup } from "../ui";

const LABELS: Record<MaterialZone, TKey> = {
  body: "configurator.material.bodyLabel",
  sleeves: "configurator.material.sleevesLabel",
};

/**
 * The material of one zone — fixed, not a choice: the body is always wool
 * melton (جوخ), the sleeves always leather (FIXED_MATERIALS). Shown in the
 * material card's place so the customer sees what their jacket is made of.
 */
export default function MaterialPanel({ zone }: { zone: MaterialZone }) {
  const { t } = useI18n();
  const names = useCatalogNames();
  const material = getMaterial(FIXED_MATERIALS[zone]);
  const name = names.material(material.id, material.name);

  return (
    <OptionGroup label={t(LABELS[zone])} value={name}>
      <div
        className="jk-label jk-seg-cell flex w-full items-center justify-between gap-3 border border-[rgb(var(--t-head)/.22)] bg-jk-raised p-[15px] text-jk-crimson shadow-[inset_0_0_0_1.5px_rgb(var(--t-link))]"
        data-testid={`material-${zone}`}
      >
        <span>{name}</span>
        <span className="text-[10px] tracking-normal text-jk-muted normal-case">{t("configurator.material.fixed")}</span>
      </div>
      <p className="text-[13px] leading-[1.5] text-jk-muted">{names.materialDescription(material.id, material.description)}</p>
    </OptionGroup>
  );
}
