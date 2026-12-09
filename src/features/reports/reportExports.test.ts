import { afterEach, describe, expect, it } from 'vitest';
import { InspectionDatabase } from '../../db/database';
import type { ShipmentItem, ShipmentRecord, ShippingDocument } from '../../domain/types';
import { DEFAULT_REPORT_FILTERS } from './reportTypes';
import { createReportEngine } from './reportEngine';
import { buildReportModule, REPORT_MODULES, type ReportModuleModel } from './reportCatalog';
import { formatReportDetailValue } from './reportPresentation';
import {
  buildDefaultReportExportEntries, buildReportAnalysisDocument, buildReportAnalysisJsonBlob,
  buildReportCsvBlob, createReportExportEntry, escapeSpreadsheetCell, getReportFilterMetadata,
  makeFilteredReportCsvFilename,
} from './reportExports';

let openDatabases: InspectionDatabase[] = [];

afterEach(async () => {
  for (const database of openDatabases) {
    const name = database.name;
    database.close();
    await new Promise<void>((resolve) => {
      const request = indexedDB.deleteDatabase(name);
      request.onsuccess = () => resolve();
      request.onerror = () => resolve();
      request.onblocked = () => resolve();
    });
  }
  openDatabases = [];
});

async function createDatabase(): Promise<InspectionDatabase> {
  const database = new InspectionDatabase(`report-exports-test-${Date.now()}-${Math.random()}`);
  openDatabases.push(database);
  await database.open();
  return database;
}

function readBlob(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(reader.error ?? new Error('Failed to read test Blob.'));
    reader.readAsText(blob);
  });
}

function readBlobBytes(blob: Blob): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(new Uint8Array(reader.result as ArrayBuffer));
    reader.onerror = () => reject(reader.error ?? new Error('Failed to read test Blob bytes.'));
    reader.readAsArrayBuffer(blob);
  });
}

function makeShipment(id: string, department: ShipmentRecord['department'], localReference: string): ShipmentRecord {
  return {
    id,
    localReference,
    externalReference: `EXT-${id}`,
    department,
    submissionDate: '2026-11-10',
    entityName: `Entity ${id}`,
    licenseNo: `LIC-${id}`,
    supplierName: `Supplier ${id}`,
    countryOfOrigin: 'Yemen',
    portOfDischarge: 'Aden',
    customsDecNo: '',
    approvalNo: '',
    lcNumber: '',
    bankName: '',
    qualityCert: '',
    calibrationReq: '',
    materialCategory: '',
    precursorControl: '',
    cotoRef: '',
    mohMemoNo: '',
    mohMemoDate: '',
    ncgsRef: '',
    clearingAgent: '',
    nonCommercialPledge: false,
    inspectionRoute: '',
    routeNotes: '',
    workflowStatus: 'draft',
    workflow: {},
    createdAt: '2026-11-01T10:00:00.000Z',
    updatedAt: '2026-11-10T10:00:00.000Z',
  };
}

function makeShipmentItem(id: string, shipmentId: string): ShipmentItem {
  return {
    id, shipmentId, invoiceNo: 'INV-٠٠١٢٣', invoiceDate: '2026-11-08', billOfLadingNo: 'BL-1', containerId: null,
    materialCode: 'M-1', hsCode: 'HS-1', itemName: 'Test item', uom: 'box', batchNo: 'LOT-٠٠٤٢',
    qtyPaid: 1234567.89123, qtyBonus: 0, totalQty: 1234567.89123, handlingUnits: null, grossWeightKg: null, netWeightKg: null,
    unitPriceUsd: null, manufacturingDate: '', expiryDate: '', storageCondition: '', deviceClass: '',
    sterilizationStatus: '', pharmacopoeia: '', coaNo: '', assayPurity: '', drumsCount: '',
  };
}

describe('local report exports', () => {
  it('keeps report export detail payloads separate from UI-only presentation values', async () => {
    const originalDetail = { label: 'الكمية المسجلة', value: '١٬٢٣٤٫٥ صندوق', sourceValue: 1234.5 };
    const model: ReportModuleModel = {
      id: 'executive', title: 'تقرير اختبار', description: 'اختبار التصدير',
      sections: [{ id: 'source', title: 'المصدر', rows: [{ title: 'سجل', subtitle: 'مرجع 001', details: [originalDetail] }] }],
    };
    const entry = createReportExportEntry(model, DEFAULT_REPORT_FILTERS);
    const csv = await readBlob(buildReportCsvBlob([entry], '2026-11-09T10:00:00.000Z', 'test'));
    const analysis = JSON.stringify(buildReportAnalysisDocument([entry], '2026-11-09T10:00:00.000Z', 'test', '2026-11-09T10:00:00.000Z'));

    expect(csv).toContain('١٬٢٣٤٫٥ صندوق');
    expect(analysis).toContain('١٬٢٣٤٫٥ صندوق');
    expect(csv).not.toContain('sourceValue');
    expect(analysis).not.toContain('sourceValue');
    expect(originalDetail.sourceValue).toBe(1234.5);
  });

  it('keeps canonical numeric values and technical identifiers in report exports while formatting only the view', async () => {
    const database = await createDatabase();
    const shipment = makeShipment('shipment-source-values', 'medicines', 'LOCAL-SOURCE-VALUES');
    const item = makeShipmentItem('item-source-values', shipment.id);
    await database.shipments.add(shipment);
    await database.shipmentItems.add(item);

    const dataset = await createReportEngine(database).loadDataset();
    const model = buildReportModule(dataset, 'registration', DEFAULT_REPORT_FILTERS);
    const row = model.sections.find((section) => section.id === 'registration-items')?.rows?.find((candidate) => candidate.sourceRef?.key === item.id);
    const quantityDetail = row?.details.find((detail) => detail.label === 'الكمية المسجلة');
    expect(quantityDetail).toMatchObject({ value: '1234567.89123 box', sourceValue: '1234567.89123 box' });
    expect(formatReportDetailValue(quantityDetail!)).toBe('1,234,567.891 box');

    const entry = createReportExportEntry(model, DEFAULT_REPORT_FILTERS);
    const csv = await readBlob(buildReportCsvBlob([entry], dataset.capturedAt, 'source values'));
    const analysis = JSON.stringify(buildReportAnalysisDocument([entry], dataset.capturedAt));
    expect(csv).toContain('1234567.89123 box');
    expect(analysis).toContain('1234567.89123 box');
    expect(csv).toContain('LOT-٠٠٤٢');
    expect(analysis).toContain('INV-٠٠١٢٣');
    expect(analysis).not.toContain('sourceValue');
    expect(await database.shipmentItems.get(item.id)).toMatchObject({ totalQty: 1234567.89123, batchNo: 'LOT-٠٠٤٢', invoiceNo: 'INV-٠٠١٢٣' });
  });

  it('describes applied filter fields in the filename without exposing their values', () => {
    const filters = { ...DEFAULT_REPORT_FILTERS, entity: 'مورد حساس/لا تعرضه' };
    const filename = makeFilteredReportCsvFilename('registration', filters, new Date(2026, 10, 1));
    expect(filename).toMatch(/registration-filtered-1-entity-2026-11-01.csv$/);
    expect(filename).not.toContain('مورد حساس');
    expect(filename).not.toContain('لا تعرضه');
  });

  it('quotes every CSV cell and neutralizes formula-like text without changing numeric values', () => {
    expect(escapeSpreadsheetCell('=1+1')).toBe('"\'=1+1"');
    expect(escapeSpreadsheetCell('  @SUM(A1:A2)')).toBe('"\'  @SUM(A1:A2)"');
    expect(escapeSpreadsheetCell('-20')).toBe('"\'-20"');
    expect(escapeSpreadsheetCell(-20)).toBe('"-20"');
    expect(escapeSpreadsheetCell('a,"b"\nc')).toBe('"a,""b""\nc"');
  });

  it('builds all 13 modules independently using default filters, and keeps department scopes distinct', async () => {
    const database = await createDatabase();
    await database.shipments.bulkAdd([
      makeShipment('shipment-medicines', 'medicines', '=1+1'),
      makeShipment('shipment-supplies', 'medical_supplies', 'LOCAL-SUPPLIES-1'),
    ]);
    await database.applicationSettings.add({ key: 'private-setting', value: 'sensitive-setting-value', updatedAt: '2026-11-11T10:00:00.000Z' });
    const blobDocument: ShippingDocument = {
      id: 'document-with-blob',
      shipmentId: 'shipment-medicines',
      name: 'secret-document.txt',
      mimeType: 'text/plain',
      sizeBytes: 22,
      addedAt: '2026-11-11T10:00:00.000Z',
      blob: new Blob(['sensitive-blob-content'], { type: 'text/plain' }),
    };
    await database.shippingDocuments.add(blobDocument);

    const dataset = await createReportEngine(database).loadDataset();
    const entries = buildDefaultReportExportEntries(dataset);
    expect(entries).toHaveLength(13);
    expect(entries.map(({ model }) => model.id)).toEqual(REPORT_MODULES.map(({ id }) => id));
    expect(entries.every(({ filters }) => filters !== DEFAULT_REPORT_FILTERS && filters.department === 'all' && filters.search === '' && filters.dateRange === null)).toBe(true);

    const medicineReport = entries.find(({ model }) => model.id === 'department-medicines');
    const supplyReport = entries.find(({ model }) => model.id === 'department-medical-supplies');
    expect(medicineReport).toBeDefined();
    expect(supplyReport).toBeDefined();
    expect(medicineReport?.model.sections.flatMap((section) => section.metrics ?? []).some((metric) => metric.sourceRefs.some((ref) => ref.key === 'shipment-medicines'))).toBe(true);
    expect(medicineReport?.model.sections.flatMap((section) => section.metrics ?? []).some((metric) => metric.sourceRefs.some((ref) => ref.key === 'shipment-supplies'))).toBe(false);
    expect(supplyReport?.model.sections.flatMap((section) => section.metrics ?? []).some((metric) => metric.sourceRefs.some((ref) => ref.key === 'shipment-supplies'))).toBe(true);
    expect(getReportFilterMetadata('department-medical-supplies', DEFAULT_REPORT_FILTERS).summary).toContain('المستلزمات الطبية');

    const csvBlob = buildReportCsvBlob(entries, dataset.capturedAt, 'all modules');
    const csv = await readBlob(csvBlob);
    expect([...(await readBlobBytes(csvBlob)).slice(0, 3)]).toEqual([0xEF, 0xBB, 0xBF]);
    expect(csv).toContain('department-medicines');
    expect(csv).toContain('department-medical-supplies');
    expect(csv).toContain(',"\'=1+1",');
    expect(csv).not.toContain(',"=1+1",');

    const analysis = buildReportAnalysisDocument(entries, dataset.capturedAt, 'analytics only', '2026-11-18T00:00:00.000Z');
    const analysisText = JSON.stringify(analysis);
    expect(analysis.modules).toHaveLength(13);
    expect(analysis.disclaimer).toContain('ليس نسخة احتياطية');
    expect(analysisText).not.toContain('sensitive-setting-value');
    expect(analysisText).not.toContain('sensitive-blob-content');
    expect(analysisText).not.toContain('"blob"');
    expect(await readBlob(buildReportAnalysisJsonBlob(entries, dataset.capturedAt))).toContain('inspection-report-analysis');
  });

  it('exports only the report model built with applied filters and records its exact filter metadata', async () => {
    const database = await createDatabase();
    await database.shipments.bulkAdd([
      makeShipment('shipment-medicines', 'medicines', 'LOCAL-MED-1'),
      makeShipment('shipment-supplies', 'medical_supplies', 'LOCAL-SUPPLIES-1'),
    ]);
    const dataset = await createReportEngine(database).loadDataset();
    const filters = { ...DEFAULT_REPORT_FILTERS, department: 'medical_supplies' as const };
    const model = buildReportModule(dataset, 'executive', filters);
    const sourceMetrics = model.sections.flatMap((section) => section.metrics ?? []).filter((metric) => metric.id === 'executive.shipments');
    expect(sourceMetrics[0]?.value).toBe(1);
    expect(sourceMetrics[0]?.sourceRefs.map((ref) => ref.key)).toEqual(['shipment-supplies']);

    const csv = await readBlob(buildReportCsvBlob([createReportExportEntry(model, filters)], dataset.capturedAt, 'filtered result'));
    expect(csv).toContain('medical_supplies');
    expect(csv).toContain('shipment-supplies');
    expect(csv).not.toContain('shipment-medicines');
    const metadata = getReportFilterMetadata('executive', filters);
    expect(metadata.mode).toBe('filtered');
    expect(metadata.activeFilters).toEqual([{ id: 'department', label: 'القسم', value: 'medical_supplies' }]);
  });
});
