import { formatDateValue, formatNumber } from '../../utils/format';
import type { ReportDisplayRow } from './reportCatalog';

type ReportDetail = ReportDisplayRow['details'][number];

const dateDetailLabels = new Set([
  'آخر تحديث', 'أضيف في', 'الوقت', 'وقت الحدث', 'وقت الالتقاط', 'التاريخ', 'التاريخ / الحالة',
  'التاريخ / المقيم', 'تاريخ الاستيراد', 'تاريخ التسجيل', 'تاريخ السحب', 'تاريخ الوصول', 'الإجراء / التاريخ',
]);

const numericDetailLabels = new Set([
  'أصناف مرتبطة', 'الإحداثيات', 'GPS', 'دقة GPS (متر)', 'الحرارة المطلوبة °C', 'الحرارة المقاسة °C',
  'حرارة المستودع °C', 'النوع / الحرارة المطلوبة °C', 'المطلوب / المقاس °C', 'فرق المقاس − المطلوب °C',
  'المسجلة / الفعلية', 'فرق الفعلية − المسجلة', 'التخزين / حرارة المستودع', 'الكمية المسجلة',
  'الكمية المستلمة', 'الفرق مستلم − مسجل', 'الكمية', 'الكمية / الوحدة', 'الكمية الفعلية',
  'الكمية الكلية المسجلة', 'الكمية المصرح بها', 'إجمالي التصاريح المحلية', 'المتبقي المحسوب', 'التصاريح المرتبطة',
  'العبوات / الوزن الإجمالي والصافي كغ', 'نوع MIME / الحجم', 'الصفوف (إجمالي/صالح/غير صالح/مكرر/مستورد)',
  'إجمالي الصفوف', 'صالحة', 'غير صالحة', 'مكررة', 'مستوردة',
]);

const ltrDetailLabels = new Set([
  'المعاملة', 'المرجع الخارجي', 'مرجع السجل', 'رقم الفاتورة', 'مرجع الفاتورة', 'الباركود', 'باركود',
  'الختم', 'بوليصة الشحن', 'الختم / بوليصة الشحن', 'الحاوية', 'رقم العينة المسجل', 'العينة المرتبطة',
  'العينة', 'رمز المادة / HS', 'COTO', 'الإعفاء NCGS', 'COTO / الإعفاء', 'COA', 'نوع MIME / الحجم',
  'الإحداثيات', 'GPS', 'المصدر', 'الجدول',
]);

const westernizeDigits = (value: string): string => value
  .replace(/[٠-٩]/gu, (digit) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(digit)))
  .replace(/[۰-۹]/gu, (digit) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(digit)))
  .replace(/٬/gu, ',')
  .replace(/٫/gu, '.');

function isIsoDateValue(value: string): boolean {
  return /^\d{4}-\d{2}(?:-\d{2})?(?:T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?)?$/u.test(value.trim());
}

function formatNumericTokens(value: string): string {
  const western = westernizeDigits(value);
  const numericToken = /(^|[^\p{L}\p{N}_])([+-]?\d+(?:,\d{3})*(?:\.\d+)?(?:[eE][+-]?\d+)?)(?=$|[^\p{L}\p{N}_])/gu;
  return western.replace(numericToken, (_match, prefix: string, token: string) => {
    const number = Number(token.replace(/,/gu, ''));
    return Number.isFinite(number) ? `${prefix}${formatNumber(number, { maximumFractionDigits: 3 })}` : `${prefix}${token}`;
  });
}

function formatCoordinateText(value: string): string {
  const western = westernizeDigits(value);
  const match = /^\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)([\s\S]*)$/u.exec(western);
  if (!match) return western;
  return `${formatNumber(Number(match[1]), { useGrouping: false, maximumFractionDigits: 6 })}, ${formatNumber(Number(match[2]), { useGrouping: false, maximumFractionDigits: 6 })}${formatNumericTokens(match[3])}`;
}

/** Apply presentation-only formatting to report detail values; serialized model values remain unchanged. */
export function formatReportDetailValue(detail: ReportDetail): string {
  const raw = detail.sourceValue;
  if (typeof raw === 'number') {
    return Number.isFinite(raw) ? formatNumber(raw, { maximumFractionDigits: 3 }) : detail.value;
  }
  if (typeof raw === 'boolean') return raw ? 'نعم' : 'لا';
  if (raw === null || raw === undefined || raw === '') return detail.value;
  if (typeof raw !== 'string') return detail.value;

  if (dateDetailLabels.has(detail.label) && isIsoDateValue(raw)) return formatDateValue(raw, detail.value);
  if (!numericDetailLabels.has(detail.label)) return detail.value;
  if (detail.label === 'GPS' || detail.label === 'الإحداثيات') return formatCoordinateText(raw);
  if (detail.label === 'نوع MIME / الحجم') {
    const separator = raw.lastIndexOf(' / ');
    return separator < 0 ? raw : `${raw.slice(0, separator + 3)}${formatNumericTokens(raw.slice(separator + 3))}`;
  }
  if (detail.label === 'النوع / الحرارة المطلوبة °C' || detail.label === 'التخزين / حرارة المستودع') {
    const separator = raw.lastIndexOf(' / ');
    return separator < 0 ? formatNumericTokens(raw) : `${raw.slice(0, separator + 3)}${formatNumericTokens(raw.slice(separator + 3))}`;
  }
  return formatNumericTokens(raw);
}

/** Keep mixed-script references and numeric strings isolated from the surrounding RTL report text. */
export function reportDetailDirection(label: string): 'ltr' | 'auto' {
  const technicalReference = /^(?:مرجع|رقم(?:\s|\/)|رمز|الباركود|باركود|بوليصة|الحاوية|التشغيلة|الختم|COTO|NCGS|COA|HS|MIME)/u.test(label);
  return numericDetailLabels.has(label) || ltrDetailLabels.has(label) || technicalReference ? 'ltr' : 'auto';
}
