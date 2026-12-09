import { describe, expect, it } from 'vitest';
import { formatDate, formatDateTime, formatDateValue, formatNumber, formatYearMonth } from './format';

const easternDigits = /[\u0660-\u0669\u06f0-\u06f9]/u;

function expectWesternDigits(value: string) {
  expect(value).toMatch(/[0-9]/);
  expect(value).not.toMatch(easternDigits);
}

describe('central Western-digit display formatters', () => {
  it('uses latn digits with locale grouping and decimal precision', () => {
    expect(formatNumber(1_234_567.89, { maximumFractionDigits: 2 })).toBe('1,234,567.89');
    expect(formatNumber(-1234.75, { useGrouping: false, minimumFractionDigits: 2, maximumFractionDigits: 2 }).replace(/[\u200e\u200f]/gu, '')).toBe('-1234.75');
  });

  it('formats calendar dates, timestamps, and year-month values with Western digits', () => {
    const date = formatDate('2026-11-09');
    const timestamp = formatDateTime('2026-11-09T12:34:00.000Z');
    const month = formatYearMonth('2026-11');

    expect(date).toContain('2026');
    expect(timestamp).toContain('2026');
    expect(month).toContain('2026');
    expectWesternDigits(date);
    expectWesternDigits(timestamp);
    expectWesternDigits(month);
  });

  it('formats only date-shaped display values and preserves invalid source strings', () => {
    expect(formatDateValue('2026-11-09')).toContain('2026');
    expect(formatDateValue('2026-11')).toContain('2026');
    expect(formatDateValue('not-a-date-٠١')).toBe('not-a-date-٠١');
    expect(formatDateValue('')).toBe('غير مسجل');
  });

  it('does not mutate raw numeric or date values while formatting their presentation', () => {
    const stored = { quantity: 1234.75, invoiceDate: '2026-11-09', barcode: 'LOT-٠١٢٣' };
    const original = structuredClone(stored);

    expect(formatNumber(stored.quantity)).toBe('1,234.75');
    expect(formatDateValue(stored.invoiceDate)).toContain('2026');
    expect(stored).toEqual(original);
    expect(stored.quantity).toBe(1234.75);
    expect(stored.barcode).toBe('LOT-٠١٢٣');
  });
});
