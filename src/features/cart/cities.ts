/**
 * Iraq's governorates, offered as suggestions at checkout (anything can still
 * be typed) — Baghdad first, where most orders come from. `value` is what
 * the order records — the usual English name, in every language; the shown
 * name comes from `checkout.cities.<key>`. Orders placed with the earlier
 * (Jordanian) suggestions keep their city exactly as recorded.
 */
export const CITIES = [
  { key: "Baghdad", value: "Baghdad" },
  { key: "Basra", value: "Basra" },
  { key: "Erbil", value: "Erbil" },
  { key: "Sulaymaniyah", value: "Sulaymaniyah" },
  { key: "Najaf", value: "Najaf" },
  { key: "Karbala", value: "Karbala" },
  { key: "Mosul", value: "Mosul" },
  { key: "Kirkuk", value: "Kirkuk" },
  { key: "Duhok", value: "Duhok" },
  { key: "Anbar", value: "Anbar" },
  { key: "Diyala", value: "Diyala" },
  { key: "Wasit", value: "Wasit" },
  { key: "Babil", value: "Babil" },
  { key: "Maysan", value: "Maysan" },
  { key: "DhiQar", value: "Dhi Qar" },
  { key: "Muthanna", value: "Muthanna" },
  { key: "Qadisiyah", value: "Qadisiyah" },
  { key: "SalahAlDin", value: "Salah al-Din" },
] as const;

export type CityKey = (typeof CITIES)[number]["key"];

/** Arabic letters compared without vowel marks/shadda or tatweel. */
const bare = (s: string) => s.trim().replace(/[ً-ْـ]/g, "");

/**
 * What to record for a typed city: a suggested city chosen by its shown
 * (e.g. Arabic) name becomes its usual English name, so orders stay
 * consistent for the team; anything else is kept as typed.
 */
export function cityValue(typed: string, shownName: (key: CityKey) => string): string {
  const b = bare(typed);
  return CITIES.find((c) => bare(shownName(c.key)) === b)?.value ?? typed;
}

/** The key of a recorded city value ("Dhi Qar" → "DhiQar"), for showing it localized; undefined for anything else (e.g. older orders). */
export function cityKey(value: string): CityKey | undefined {
  const v = value.trim().toLowerCase();
  return CITIES.find((c) => c.value.toLowerCase() === v)?.key;
}
