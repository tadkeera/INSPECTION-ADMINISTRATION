import { describe, expect, it } from 'vitest';
import { parseCsv } from './csvParser';
import { buildImportPreview } from './csvImport';

describe('CSV import presentation and source values', () => {
  it('formats duplicate row references for display while preserving imported identifiers and numbers', () => {
    const parsed = parseCsv([
      'entity_name,supplier_name,invoice_no,item_name,batch_no,qty_paid,qty_bonus,total_qty',
      'جهة الاختبار,مورد الاختبار,INV-٠٠١٢٣,دواء,LOT-٠٠٤٥٦,12.5,0,12.5',
      'جهة الاختبار,مورد الاختبار,INV-٠٠١٢٣,دواء,LOT-٠٠٤٥٦,12.5,0,12.5',
    ].join('\n'));

    const preview = buildImportPreview(parsed, 'medicines');
    const duplicateIssue = preview.rowIssues.find((issue) => issue.field === 'duplicate');

    expect(preview.aggregate.items).toHaveLength(1);
    expect(preview.aggregate.items[0]).toMatchObject({ invoiceNo: 'INV-٠٠١٢٣', batchNo: 'LOT-٠٠٤٥٦', qtyPaid: 12.5, totalQty: 12.5 });
    expect(preview.duplicateRowNumbers).toEqual([3]);
    expect(duplicateIssue?.message).toContain('الصف 2');
    expect(duplicateIssue?.message).not.toMatch(/[٠-٩]/u);
  });
});
