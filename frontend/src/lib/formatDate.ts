/**
 * Browser-independent RU/KK date formatter.
 * Chromium on Windows often lacks Kazakh (`kk-KZ`) ICU month tables and falls
 * back to ugly ISO-like strings ("M12 8" / "2026 M12 8"). Using explicit month
 * tables guarantees crisp Kazakh and Russian dates everywhere.
 */

const MONTHS_RU_LONG = [
  "января",
  "февраля",
  "марта",
  "апреля",
  "мая",
  "июня",
  "июля",
  "августа",
  "сентября",
  "октября",
  "ноября",
  "декабря",
] as const;

const MONTHS_RU_SHORT = [
  "янв.",
  "февр.",
  "мар.",
  "апр.",
  "мая",
  "июн.",
  "июл.",
  "авг.",
  "сент.",
  "окт.",
  "нояб.",
  "дек.",
] as const;

const MONTHS_KK_LONG = [
  "қаңтар",
  "ақпан",
  "наурыз",
  "сәуір",
  "мамыр",
  "маусым",
  "шілде",
  "тамыз",
  "қыркүйек",
  "қазан",
  "қараша",
  "желтоқсан",
] as const;

const MONTHS_KK_SHORT = [
  "қаң.",
  "ақп.",
  "нау.",
  "сәу.",
  "мам.",
  "мау.",
  "шіл.",
  "там.",
  "қыр.",
  "қаз.",
  "қар.",
  "жел.",
] as const;

export function formatLocalizedDate(
  iso: string,
  lang: string,
  opts: { shortMonth?: boolean; withYear?: boolean } = {},
): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  const day = date.getDate();
  const monthIdx = date.getMonth();
  const year = date.getFullYear();

  const isKk = lang === "kk";
  const month = isKk
    ? (opts.shortMonth ? MONTHS_KK_SHORT : MONTHS_KK_LONG)[monthIdx]
    : (opts.shortMonth ? MONTHS_RU_SHORT : MONTHS_RU_LONG)[monthIdx];

  if (opts.withYear) {
    return isKk ? `${day} ${month} ${year} ж.` : `${day} ${month} ${year} г.`;
  }
  return `${day} ${month}`;
}
