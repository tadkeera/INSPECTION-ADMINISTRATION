import { afterEach, describe, expect, it } from 'vitest';
import { InspectionDatabase } from '../db/database';
import { createEmptyAggregate, createEmptyItem } from '../domain/createAggregate';
import { exportDatabaseSnapshot, restoreDatabaseSnapshot, saveAggregate } from '../db/repository';
import { makeId } from '../utils/id';

const localDb = new InspectionDatabase('BackupRestoreTestDB');

afterEach(async () => {
  await localDb.delete();
  await localDb.open();
});

describe('local backup and restoration', () => {
  it('exports and restores related shipment/item/container records', async () => {
    const aggregate = createEmptyAggregate('medicines');
    aggregate.shipment.entityName = 'جهة اختبار';
    aggregate.shipment.supplierName = 'مورد اختبار';
    const container = { id: makeId('container'), shipmentId: aggregate.shipment.id, containerNo: 'TEST-BOX-1', sealNo: 'S-1', billOfLadingNo: 'BL-1', containerType: '', requiredTempC: null, notes: '' };
    aggregate.containers.push(container);
    const item = createEmptyItem(aggregate.shipment.id);
    item.containerId = container.id;
    item.itemName = 'عنصر اختبار';
    item.invoiceNo = 'INV-1';
    item.batchNo = 'LOT-1';
    item.qtyPaid = 5;
    item.totalQty = 5;
    aggregate.items.push(item);
    aggregate.containerInspections.push({ id: makeId('ci'), shipmentId: aggregate.shipment.id, containerId: container.id, sealStatus: 'pending', actualTempC: null, temperatureStatus: 'pending', notes: '' });
    aggregate.itemInspections.push({ id: makeId('ii'), shipmentId: aggregate.shipment.id, itemId: item.id, status: 'pending', actualQuantity: null, sampleCollected: null, notes: '' });
    aggregate.laboratoryResults.push({ id: makeId('lab'), shipmentId: aggregate.shipment.id, itemId: item.id, sampleId: null, evaluationType: 'unset', status: 'pending', testReference: '', procedure: '', testDate: '', evaluator: '', notes: '' });
    await saveAggregateTo(localDb, aggregate);

    const snapshot = await exportDatabaseSnapshot(localDb);
    const serializedSnapshot = JSON.parse(JSON.stringify(snapshot)) as typeof snapshot;
    const targetDb = new InspectionDatabase('BackupRestoreTargetDB');
    await targetDb.delete();
    await targetDb.open();
    const preexisting = createEmptyAggregate('medicines');
    preexisting.shipment.entityName = 'بيانات قديمة';
    preexisting.shipment.supplierName = 'مورد قديم';
    await saveAggregateTo(targetDb, preexisting);
    const restored = await restoreDatabaseSnapshot(serializedSnapshot, 'replace', targetDb);
    expect(restored).toEqual({ restoredShipments: 1, skippedShipments: 0 });
    expect(await targetDb.shipments.count()).toBe(1);
    expect(await targetDb.shipments.get(preexisting.shipment.id)).toBeUndefined();
    expect(await targetDb.shipments.get(aggregate.shipment.id)).toMatchObject({ entityName: 'جهة اختبار', supplierName: 'مورد اختبار' });
    expect(await targetDb.shipmentItems.get(item.id)).toMatchObject({ itemName: 'عنصر اختبار', batchNo: 'LOT-1', containerId: container.id });
    expect(await targetDb.containers.get(container.id)).toMatchObject({ containerNo: 'TEST-BOX-1', sealNo: 'S-1' });
    const merged = await restoreDatabaseSnapshot(serializedSnapshot, 'merge', targetDb);
    expect(merged).toEqual({ restoredShipments: 0, skippedShipments: 1 });
    expect(await targetDb.shipmentItems.count()).toBe(1);
    await targetDb.delete();
  });

  it('rejects a corrupted backup before changing existing records', async () => {
    const aggregate = createEmptyAggregate();
    aggregate.shipment.entityName = 'جهة محفوظة';
    aggregate.shipment.supplierName = 'مورد محفوظ';
    await saveAggregateTo(localDb, aggregate);
    const malformed = { format: 'med-inspection-local-backup', schemaVersion: 1, tables: { shipments: [] } };
    await expect(restoreDatabaseSnapshot(malformed, 'replace', localDb)).rejects.toThrow();
    expect(await localDb.shipments.count()).toBe(1);
    expect((await localDb.shipments.toArray())[0].entityName).toBe('جهة محفوظة');
  });
});

async function saveAggregateTo(database: InspectionDatabase, aggregate: ReturnType<typeof createEmptyAggregate>) {
  const { db } = await import('../db/database');
  const original = db;
  if (database === original) return saveAggregate(aggregate);
  // The transaction implementation accepts only the application database by default; seed through tables for isolated backup tests.
  await database.transaction('rw', database.tables, async () => {
    await database.shipments.add(aggregate.shipment);
    await database.fieldInspections.add(aggregate.fieldInspection);
    await database.warehouseInspections.add(aggregate.warehouseInspection);
    if (aggregate.containers.length) await database.containers.bulkAdd(aggregate.containers);
    if (aggregate.items.length) await database.shipmentItems.bulkAdd(aggregate.items);
    if (aggregate.containerInspections.length) await database.containerInspections.bulkAdd(aggregate.containerInspections);
    if (aggregate.itemInspections.length) await database.itemInspections.bulkAdd(aggregate.itemInspections);
    if (aggregate.laboratoryResults.length) await database.laboratoryResults.bulkAdd(aggregate.laboratoryResults);
  });
}
