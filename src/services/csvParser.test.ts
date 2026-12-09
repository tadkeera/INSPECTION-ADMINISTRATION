import { describe, expect, it } from 'vitest';
import { parseCsv } from './csvParser';

describe('CSV parser', () => {
  it('handles BOM, quoted commas, escaped quotes and embedded new lines', () => {
    const csv = '\uFEFFitem_name,notes,qty\r\n"صنف، أول","سطر أول\nوسطر ثاني، قال ""جيد""",4';
    const parsed = parseCsv(csv);
    expect(parsed.headers).toEqual(['item_name', 'notes', 'qty']);
    expect(parsed.rows[0].values.item_name).toBe('صنف، أول');
    expect(parsed.rows[0].values.notes).toContain('وسطر ثاني');
    expect(parsed.rows[0].values.notes).toContain('"جيد"');
    expect(parsed.rows[0].values.qty).toBe('4');
    expect(parsed.rows[0].rowNumber).toBe(2);
  });

  it('keeps source row numbers aligned across CRLF and embedded quoted new lines', () => {
    const parsed = parseCsv('name,notes\r\nfirst,"line one\r\nline two"\r\nsecond,plain');
    expect(parsed.rows.map((row) => row.rowNumber)).toEqual([2, 4]);
  });

  it('maps Arabic header labels and reports inconsistent field counts', () => {
    const parsed = parseCsv('اسم الصنف,رقم التشغيلة\nدواء,LOT-1,extra');
    expect(parsed.headers).toEqual(['item_name', 'batch_no']);
    expect(parsed.rows[0].values.item_name).toBe('دواء');
    const fieldCountIssue = parsed.issues.find((issue) => issue.message.includes('عدد الحقول'));
    expect(fieldCountIssue?.message).toContain('(3)');
    expect(fieldCountIssue?.message).toContain('(2)');
    expect(fieldCountIssue?.message).not.toMatch(/[٠-٩]/u);
  });

  it('preserves digit-like identifiers and source numeric text for the import layer', () => {
    const parsed = parseCsv('رقم الفاتورة,رقم التشغيلة,إجمالي الكمية\nINV-٠٠١٢٣,LOT-٠٤٥٦,١٢٣٤٫٥');
    expect(parsed.rows[0].values.invoice_no).toBe('INV-٠٠١٢٣');
    expect(parsed.rows[0].values.batch_no).toBe('LOT-٠٤٥٦');
    expect(parsed.rows[0].values.total_qty).toBe('١٢٣٤٫٥');
  });

  it('reports an unclosed quoted value', () => {
    const parsed = parseCsv('name\n"broken');
    expect(parsed.issues.some((issue) => issue.message.includes('لم تُغلق'))).toBe(true);
  });
});
