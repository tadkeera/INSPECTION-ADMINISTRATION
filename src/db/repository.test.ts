import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { db } from './database';
import { createEmptyAggregate, createEmptyItem } from '../domain/createAggregate';
import { completeStage } from '../domain/workflow';
import type { ShipmentAggregate } from '../domain/types';
import { issueLocalPermit, issueLocalRelease, saveAggregate } from './repository';
import { makeId } from '../utils/id';

beforeEach(async () => {
  await db.delete();
  await db.open();
});

afterEach(async () => {
  await db.delete();
});

function releaseEligibleAggregate(): ShipmentAggregate {
  let aggregate = createEmptyAggregate('medicines');
  aggregate.shipment.entityName = 'جهة اختبار الإفراج';
  aggregate.shipment.supplierName = 'مورد اختبار الإفراج';

  const item = createEmptyItem(aggregate.shipment.id);
  item.invoiceNo = 'INV-RELEASE-001';
  item.itemName = 'صنف مؤهل للاختبار';
  item.batchNo = 'BATCH-RELEASE-001';
  item.qtyPaid = 10;
  item.qtyBonus = 0;
  item.totalQty = 10;
  aggregate.items.push(item);
  aggregate.itemInspections.push({
    id: makeId('inspection'), shipmentId: aggregate.shipment.id, itemId: item.id,
    status: 'pending', actualQuantity: null, sampleCollected: null, notes: '',
  });
  aggregate.laboratoryResults.push({
    id: makeId('lab-result'), shipmentId: aggregate.shipment.id, itemId: item.id,
    sampleId: null, evaluationType: 'technical', status: 'conforming', testReference: 'LAB-RELEASE-001',
    procedure: '', testDate: '', evaluator: 'مختبر اختبار', notes: '',
  });
  aggregate.itemInspections[0] = {
    ...aggregate.itemInspections[0], status: 'conforming', actualQuantity: item.totalQty,
    sampleCollected: false,
  };

  aggregate = completeStage(aggregate, 1);
  aggregate.fieldInspection.inspectorName = 'مفتش اختبار';
  aggregate.fieldInspection.representativeName = 'ممثل اختبار';
  aggregate = completeStage(aggregate, 2);
  aggregate.warehouseInspection.arrivalDate = '2026-12-09';
  aggregate.warehouseInspection.receiptConfirmed = true;
  aggregate.warehouseInspection.temporarySealIntact = true;
  aggregate.warehouseInspection.storageCompliant = true;
  aggregate.warehouseInspection.receivedQuantities[item.id] = item.totalQty;
  aggregate = completeStage(aggregate, 3);
  return completeStage(aggregate, 4);
}

describe('local release persistence and fail-closed guard', () => {
  it('refuses release for an incomplete draft and writes no certificate', async () => {
    const draft = createEmptyAggregate('medicines');
    await saveAggregate(draft);

    await expect(issueLocalRelease(draft.shipment.id)).rejects.toThrow();
    expect(await db.releaseCertificates.count()).toBe(0);
    expect(await db.shipments.get(draft.shipment.id)).toMatchObject({ workflowStatus: 'draft' });
  });

  it('creates one explicitly local certificate only after validated stages and prevents duplicates', async () => {
    const aggregate = releaseEligibleAggregate();
    const saved = await saveAggregate(aggregate);

    await expect(issueLocalPermit(saved.shipment.id, {
      itemId: saved.items[0].id, destination: 'وجهة اختبار', quantity: 1, purpose: 'قبل الإفراج',
    })).rejects.toThrow('يجب إنشاء سجل الإفراج المحلي أولاً.');
    expect(await db.transportPermits.count()).toBe(0);

    const certificate = await issueLocalRelease(saved.shipment.id);
    expect(certificate).toMatchObject({
      shipmentId: saved.shipment.id,
      status: 'issued_local',
      disclaimer: expect.stringContaining('غير رسمي'),
    });
    expect(await db.releaseCertificates.get(certificate.id)).toEqual(certificate);
    expect(await db.releaseCertificates.where('shipmentId').equals(saved.shipment.id).count()).toBe(1);
    expect(await db.shipments.get(saved.shipment.id)).toMatchObject({
      workflowStatus: 'released_local',
      workflow: { stage5: { dependsOnHash: expect.any(String) } },
    });

    const permit = await issueLocalPermit(saved.shipment.id, {
      itemId: saved.items[0].id, destination: 'وجهة اختبار', quantity: 10, purpose: 'نقل محلي للاختبار',
    });
    expect(permit).toMatchObject({
      shipmentId: saved.shipment.id, itemId: saved.items[0].id, status: 'issued_local',
      destination: 'وجهة اختبار', quantity: 10, unit: saved.items[0].uom,
    });
    await expect(issueLocalPermit(saved.shipment.id, {
      itemId: saved.items[0].id, destination: 'وجهة اختبار', quantity: 0.01, purpose: 'تجاوز الكمية',
    })).rejects.toThrow('الكمية المطلوبة تتجاوز الكمية المتبقية للتصريح.');
    expect(await db.transportPermits.count()).toBe(1);

    await expect(issueLocalRelease(saved.shipment.id)).rejects.toThrow('يوجد سجل إفراج محلي لهذه المعاملة بالفعل.');
    expect(await db.releaseCertificates.where('shipmentId').equals(saved.shipment.id).count()).toBe(1);
  });
});
