import { describe, expect, it } from 'vitest';
import { formatReportDetailValue, reportDetailDirection } from './reportPresentation';

const easternDigits = /[\u0660-\u0669\u06f0-\u06f9]/u;

describe('report presentation formatting', () => {
  it('formats numeric details and GPS coordinates with Western digits', () => {
    expect(formatReportDetailValue({ label: 'الكمية المسجلة', value: '١٬٢٣٤٫٥', sourceValue: 1234.5 })).toBe('1,234.5');
    expect(formatReportDetailValue({ label: 'الكمية / الوحدة', value: '١٬٢٣٤٫٥ صندوق', sourceValue: '١٬٢٣٤٫٥ صندوق' })).toBe('1,234.5 صندوق');
    expect(formatReportDetailValue({ label: 'الكمية المسجلة', value: '1234567.89123 صندوق', sourceValue: '1234567.89123 صندوق' })).toBe('1,234,567.891 صندوق');
    expect(formatReportDetailValue({ label: 'الصفوف (إجمالي/صالح/غير صالح/مكرر/مستورد)', value: '١٢٣٤ / ٤٢ / ٠ / ١ / ٤١', sourceValue: '١٢٣٤ / ٤٢ / ٠ / ١ / ٤١' })).toBe('1,234 / 42 / 0 / 1 / 41');
    expect(formatReportDetailValue({ label: 'GPS', value: '١٢٫٣٤٥٦٧٨, ٤٥٫٦٧٨٩١٢ · ±٢ متر', sourceValue: '١٢٫٣٤٥٦٧٨, ٤٥٫٦٧٨٩١٢ · ±٢ متر' })).toBe('12.345678, 45.678912 · ±2 متر');
  });

  it('formats only date fields and preserves identifier strings exactly', () => {
    const rawDate = '2026-11-09';
    const dateText = formatReportDetailValue({ label: 'تاريخ التسجيل', value: rawDate, sourceValue: rawDate });
    expect(dateText).toContain('2026');
    expect(dateText).not.toMatch(easternDigits);
    expect(formatReportDetailValue({ label: 'باركود', value: 'LOT-٠١٢٣', sourceValue: 'LOT-٠١٢٣' })).toBe('LOT-٠١٢٣');
    expect(formatReportDetailValue({ label: 'رقم الفاتورة', value: 'INV-٠٠١٢٣', sourceValue: 'INV-٠٠١٢٣' })).toBe('INV-٠٠١٢٣');
  });

  it('isolates technical references and numeric fields left-to-right', () => {
    expect(reportDetailDirection('الباركود')).toBe('ltr');
    expect(reportDetailDirection('الكمية المسجلة')).toBe('ltr');
    expect(reportDetailDirection('اسم الصنف')).toBe('auto');
  });

  it('does not attempt to format invalid or redacted text', () => {
    expect(formatReportDetailValue({ label: 'تاريخ التسجيل', value: 'not-a-date', sourceValue: 'not-a-date' })).toBe('not-a-date');
    expect(formatReportDetailValue({ label: 'المحتوى', value: 'Blob محجوب', sourceValue: 'Blob محجوب' })).toBe('Blob محجوب');
  });
});
