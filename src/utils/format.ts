const LOCALE = 'ar-YE';

const numberFormatters = new Map<string, Intl.NumberFormat>();
const dateFormatters = new Map<string, Intl.DateTimeFormat>();

type FormatOptions = Intl.NumberFormatOptions | Intl.DateTimeFormatOptions;

function optionsKey(options: FormatOptions): string {
  return JSON.stringify(Object.entries(options).sort(([left], [right]) => left.localeCompare(right)));
}

function numberFormatter(options: Intl.NumberFormatOptions = {}): Intl.NumberFormat {
  const localizedOptions: Intl.NumberFormatOptions = { ...options, numberingSystem: 'latn' };
  const key = optionsKey(localizedOptions);
  let formatter = numberFormatters.get(key);
  if (!formatter) {
    formatter = new Intl.NumberFormat(LOCALE, localizedOptions);
    numberFormatters.set(key, formatter);
  }
  return formatter;
}

function dateFormatter(options: Intl.DateTimeFormatOptions): Intl.DateTimeFormat {
  const localizedOptions: Intl.DateTimeFormatOptions = { ...options, numberingSystem: 'latn' };
  const key = optionsKey(localizedOptions);
  let formatter = dateFormatters.get(key);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat(LOCALE, localizedOptions);
    dateFormatters.set(key, formatter);
  }
  return formatter;
}

/** Format a numeric value for UI text using Arabic locale conventions and Western digits. */
export function formatNumber(value: number, options: Intl.NumberFormatOptions = {}): string {
  return numberFormatter(options).format(value);
}

function parseDate(value: Date | string | number): Date | null {
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
  if (typeof value === 'number') {
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? null : date;
  }

  const text = value.trim();
  const yearMonth = /^(\d{4})-(\d{2})$/.exec(text);
  const yearMonthDay = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
  if (yearMonth || yearMonthDay) {
    const year = Number((yearMonth ?? yearMonthDay)![1]);
    const month = Number((yearMonth ?? yearMonthDay)![2]);
    const day = yearMonthDay ? Number(yearMonthDay[3]) : 15;
    const date = new Date(year, month - 1, day, 12, 0, 0, 0);
    if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) return null;
    return date;
  }

  const date = new Date(text);
  return Number.isNaN(date.getTime()) ? null : date;
}

const DATE_OPTIONS: Intl.DateTimeFormatOptions = { dateStyle: 'medium' };
const DATE_TIME_OPTIONS: Intl.DateTimeFormatOptions = { dateStyle: 'medium', timeStyle: 'short' };
const YEAR_MONTH_OPTIONS: Intl.DateTimeFormatOptions = { month: 'long', year: 'numeric' };

/** Format a date without a time component. Date-only ISO values are interpreted as calendar dates. */
export function formatDate(value: Date | string | number, fallback = '—'): string {
  const date = parseDate(value);
  return date ? dateFormatter(DATE_OPTIONS).format(date) : fallback;
}

/** Format a timestamp for local UI display. */
export function formatDateTime(value: Date | string | number, fallback = '—'): string {
  const date = parseDate(value);
  return date ? dateFormatter(DATE_TIME_OPTIONS).format(date) : fallback;
}

/** Format YYYY-MM values as a localized month and year. */
export function formatYearMonth(value: Date | string | number, fallback = '—'): string {
  const date = parseDate(value);
  return date ? dateFormatter(YEAR_MONTH_OPTIONS).format(date) : fallback;
}

/** Format date fields for display while leaving invalid source strings untouched. */
export function formatDateValue(value: string | null | undefined, fallback = 'غير مسجل'): string {
  if (!value?.trim()) return fallback;
  const text = value.trim();
  if (/^\d{4}-\d{2}$/.test(text)) return formatYearMonth(text, value);
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) return formatDate(text, value);

  const date = parseDate(text);
  if (!date) return value;
  return /(?:T|\s)\d{2}:\d{2}/.test(text) ? formatDateTime(date, value) : formatDate(date, value);
}
