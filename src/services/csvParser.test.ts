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
    expect(parsed.issues.some((issue) => issue.message.includes('عدد الحقول'))).toBe(true);
  });

  it('reports an unclosed quoted value', () => {
    const parsed = parseCsv('name\n"broken');
    expect(parsed.issues.some((issue) => issue.message.includes('لم تُغلق'))).toBe(true);
  });
});
