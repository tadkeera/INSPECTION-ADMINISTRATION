import { describe, expect, it } from 'vitest';
import { createEmptyAggregate, createEmptyItem } from './createAggregate';
import { calculateRecommendedSampleCount } from './calculations';
import { completeStage } from './workflow';
import { canIssueLocalRelease, isStage1Complete, validateStage1, validateStage4 } from './validation';
import { makeId } from '../utils/id';

function stageOneReady() {
  const aggregate = createEmptyAggregate('medicines');
  aggregate.shipment.entityName = 'جهة اختبار';
  aggregate.shipment.supplierName = 'مورد اختبار';
  const item = createEmptyItem(aggregate.shipment.id);
  item.invoiceNo = 'INV-1';
  item.itemName = 'صنف اختبار';
  item.batchNo = 'B-1';
  item.qtyPaid = 10;
  item.qtyBonus = 2;
  item.totalQty = 12;
  aggregate.items.push(item);
  aggregate.itemInspections.push({ id: makeId('check'), shipmentId: aggregate.shipment.id, itemId: item.id, status: 'pending', actualQuantity: null, sampleCollected: null, notes: '' });
  aggregate.laboratoryResults.push({ id: makeId('lab'), shipmentId: aggregate.shipment.id, itemId: item.id, sampleId: null, evaluationType: 'unset', status: 'pending', testReference: '', procedure: '', testDate: '', evaluator: '', notes: '' });
  return aggregate;
}

describe('regulatory domain rules', () => {
  it('preserves the √N + 1 sampling formula and a minimum of two', () => {
    expect(calculateRecommendedSampleCount(0)).toBe(2);
    expect(calculateRecommendedSampleCount(1)).toBe(2);
    expect(calculateRecommendedSampleCount(3)).toBe(3);
    expect(calculateRecommendedSampleCount(8)).toBe(4);
  });

  it('starts with no business records and rejects incomplete registration', () => {
    const aggregate = createEmptyAggregate();
    expect(aggregate.items).toHaveLength(0);
    expect(aggregate.containers).toHaveLength(0);
    expect(validateStage1(aggregate).valid).toBe(false);
  });

  it('uses Western digits in validation messages without rewriting technical identifiers', () => {
    const aggregate = createEmptyAggregate();
    const item = createEmptyItem(aggregate.shipment.id);
    item.batchNo = 'LOT-٠١٢٣';
    aggregate.items.push(item);

    const result = validateStage1(aggregate);
    expect(result.errors.some((error) => error.includes('الصنف 1:'))).toBe(true);
    expect(result.errors.join(' ')).not.toMatch(/[٠-٩]/u);
    expect(aggregate.items[0].batchNo).toBe('LOT-٠١٢٣');
  });

  it('keeps the sample-wait mark separate from laboratory results and release eligibility', () => {
    const aggregate = stageOneReady();
    const originalLabResult = structuredClone(aggregate.laboratoryResults[0]);
    aggregate.itemInspections[0].sampleCollected = true;

    expect(aggregate.samples).toHaveLength(0);
    expect(aggregate.laboratoryResults).toEqual([originalLabResult]);
    expect(validateStage4(aggregate).errors.some((error) => error.includes('سجّل نتيجة فحص'))).toBe(true);
    expect(canIssueLocalRelease(aggregate).valid).toBe(false);
  });

  it('blocks stage one when total quantity is inconsistent', () => {
    const aggregate = stageOneReady();
    aggregate.items[0].totalQty = 99;
    expect(validateStage1(aggregate).errors.some((error) => error.includes('الإجمالي'))).toBe(true);
  });

  it('requires a valid release path and blocks a seized batch', () => {
    const aggregate = stageOneReady();
    aggregate.itemInspections[0].status = 'seized';
    aggregate.itemInspections[0].actualQuantity = 12;
    aggregate.itemInspections[0].notes = 'تحريز للاختبار';
    aggregate.fieldInspection.inspectorName = 'مفتش';
    aggregate.fieldInspection.representativeName = 'ممثل';
    aggregate.fieldInspection.seizureReason = 'ملاحظة اختبار';
    expect(canIssueLocalRelease(aggregate).valid).toBe(false);
    expect(canIssueLocalRelease(aggregate).errors.some((error) => error.includes('محرزة'))).toBe(true);
  });

  it('does not allow skipping required stage data through a completion button', () => {
    const aggregate = stageOneReady();
    expect(() => completeStage(aggregate, 1)).not.toThrow();
    expect(() => completeStage(createEmptyAggregate(), 1)).toThrow();
  });

  it('keeps a completed stage one valid until registration data changes', () => {
    const completed = completeStage(stageOneReady(), 1);
    expect(isStage1Complete(completed)).toBe(true);
    completed.shipment.entityName = 'جهة معدلة';
    expect(isStage1Complete(completed)).toBe(false);
  });

  it('allows a complete, persisted inspection path and fails closed on a seized batch', () => {
    let aggregate = stageOneReady();
    aggregate.itemInspections[0] = { ...aggregate.itemInspections[0], status: 'conforming', actualQuantity: 12, sampleCollected: false };
    aggregate.laboratoryResults[0] = { ...aggregate.laboratoryResults[0], evaluationType: 'technical', status: 'conforming', testReference: 'REF-1', evaluator: 'مقيم' };
    aggregate = completeStage(aggregate, 1);
    aggregate.fieldInspection.inspectorName = 'مفتش';
    aggregate.fieldInspection.representativeName = 'ممثل';
    aggregate = completeStage(aggregate, 2);
    aggregate.warehouseInspection.arrivalDate = '2026-12-09';
    aggregate.warehouseInspection.receiptConfirmed = true;
    aggregate.warehouseInspection.temporarySealIntact = true;
    aggregate.warehouseInspection.storageCompliant = true;
    aggregate.warehouseInspection.receivedQuantities[aggregate.items[0].id] = 12;
    aggregate = completeStage(aggregate, 3);
    aggregate = completeStage(aggregate, 4);
    expect(canIssueLocalRelease(aggregate).valid).toBe(true);
    aggregate.itemInspections[0] = { ...aggregate.itemInspections[0], status: 'seized', notes: 'قرار تحريز' };
    expect(canIssueLocalRelease(aggregate).valid).toBe(false);
  });
});
