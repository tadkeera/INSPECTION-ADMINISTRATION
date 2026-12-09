import { describe, expect, it } from 'vitest';
import { createEmptyAggregate, createEmptyItem } from '../domain/createAggregate';
import { buildShipmentExportCsv } from './csvExport';

function readBlobBytes(blob: Blob): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(new Uint8Array(reader.result as ArrayBuffer));
    reader.onerror = () => reject(reader.error ?? new Error('Failed to read test Blob bytes.'));
    reader.readAsArrayBuffer(blob);
  });
}

describe('transaction CSV export source values', () => {
  it('exports stored quantities and technical identifiers without display formatting', async () => {
    const aggregate = createEmptyAggregate('medicines');
    const item = createEmptyItem(aggregate.shipment.id);
    item.invoiceNo = 'INV-٠٠١٢٣';
    item.itemName = 'صنف تصدير اختبار';
    item.batchNo = 'LOT-٠٠٤٢';
    item.qtyPaid = 1234.75;
    item.qtyBonus = 0.25;
    item.totalQty = 1235;
    aggregate.items.push(item);

    const original = structuredClone(item);
    const bytes = await readBlobBytes(buildShipmentExportCsv([aggregate]));
    const csv = new TextDecoder('utf-8').decode(bytes);

    expect([...bytes.slice(0, 3)]).toEqual([0xEF, 0xBB, 0xBF]);
    expect(csv).toContain('"INV-٠٠١٢٣"');
    expect(csv).toContain('"LOT-٠٠٤٢"');
    expect(csv).toContain('"1234.75"');
    expect(csv).toContain('"0.25"');
    expect(csv).toContain('"1235"');
    expect(csv).not.toContain('"1,234.75"');
    expect(item).toEqual(original);
  });
});
