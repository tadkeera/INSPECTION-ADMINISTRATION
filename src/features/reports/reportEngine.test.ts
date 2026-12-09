import { afterEach, describe, expect, it, vi } from 'vitest';
import { InspectionDatabase } from '../../db/database';
import type {
  AuditLog, ContainerInspectionRecord, ContainerRecord, CustodyEvent, FieldInspectionRecord,
  ImportHistory, ItemInspectionRecord, LaboratoryResult, ReleaseCertificate, SampleRecord,
  ShipmentItem, ShipmentRecord, ShippingDocument, TransportPermit, WarehouseInspectionRecord,
} from '../../domain/types';
import { DEFAULT_REPORT_FILTERS, REPORT_SOURCE_CATALOG, REPORT_TABLE_NAMES } from './reportTypes';
import { createReportEngine } from './reportEngine';
import { buildReportModule, buildSourceTableRows, REPORT_MODULES } from './reportCatalog';
import { buildReportChartSpecs } from './reportChartsModel';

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
  const database = new InspectionDatabase(`reports-test-${Date.now()}-${Math.random()}`);
  openDatabases.push(database);
  await database.open();
  return database;
}

function makeShipment(id: string, overrides: Partial<ShipmentRecord> = {}): ShipmentRecord {
  return {
    id,
    localReference: `LOCAL-${id}`,
    externalReference: `EXT-${id}`,
    department: 'medicines',
    submissionDate: '2026-11-10',
    entityName: `Entity ${id}`,
    licenseNo: 'LIC-1',
    supplierName: 'Supplier One',
    countryOfOrigin: 'Yemen',
    portOfDischarge: 'Aden',
    customsDecNo: 'CUS-1',
    approvalNo: 'APP-1',
    lcNumber: 'LC-1',
    bankName: 'Bank',
    qualityCert: 'QC-1',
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
    ...overrides,
  };
}

function makeContainer(id: string, shipmentId: string): ContainerRecord {
  return { id, shipmentId, containerNo: `CONT-${id}`, sealNo: `SEAL-${id}`, billOfLadingNo: 'BL-1', containerType: 'standard', requiredTempC: null, notes: '' };
}

function makeItem(id: string, shipmentId: string, overrides: Partial<ShipmentItem> = {}): ShipmentItem {
  return {
    id, shipmentId, invoiceNo: 'INV-1', invoiceDate: '2026-11-08', billOfLadingNo: 'BL-1', containerId: null,
    materialCode: 'M-1', hsCode: 'HS-1', itemName: `Item ${id}`, uom: 'box', batchNo: `BATCH-${id}`,
    qtyPaid: 10, qtyBonus: 0, totalQty: 10, handlingUnits: null, grossWeightKg: null, netWeightKg: null,
    unitPriceUsd: null, manufacturingDate: '', expiryDate: '', storageCondition: '', deviceClass: '',
    sterilizationStatus: '', pharmacopoeia: '', coaNo: '', assayPurity: '', drumsCount: '', ...overrides,
  };
}

function makeFieldInspection(shipmentId: string): FieldInspectionRecord {
  return { shipmentId, inspectorName: 'Inspector A', representativeName: 'Representative A', gps: null, notes: '', seizureNo: '', seizureReason: '', seizureLocation: '', temporarySealNo: '', updatedAt: '2026-11-10T10:00:00.000Z' };
}

function makeWarehouseInspection(shipmentId: string): WarehouseInspectionRecord {
  return { shipmentId, context: 'licensed_importer_warehouse', arrivalDate: '2026-11-12', receiptConfirmed: true, temporarySealIntact: true, storageCompliant: true, warehouseTempC: null, distributionPlanVerified: null, quarantineZoneAssigned: null, receivedQuantities: {}, notes: '', updatedAt: '2026-11-12T10:00:00.000Z' };
}

function makeAudit(id: string, entityType: string, entityId: string): AuditLog {
  return { id, timestamp: '2026-11-13T10:00:00.000Z', action: 'record_update', entityType, entityId, summary: 'Local record changed' };
}

async function addCompleteShipment(database: InspectionDatabase, shipment: ShipmentRecord): Promise<void> {
  await database.shipments.add(shipment);
  await database.fieldInspections.add(makeFieldInspection(shipment.id));
  await database.warehouseInspections.add(makeWarehouseInspection(shipment.id));
}

describe('local report engine foundation', () => {
  it('reads all Dexie v1 tables in one dataset and redacts binary/settings payloads without writing', async () => {
    const database = await createDatabase();
    const shipment = makeShipment('s-1');
    await addCompleteShipment(database, shipment);
    const container = makeContainer('c-1', shipment.id);
    const item = makeItem('i-1', shipment.id, { containerId: container.id });
    await database.containers.add(container);
    await database.shipmentItems.add(item);
    const containerInspection: ContainerInspectionRecord = { id: 'ci-1', shipmentId: shipment.id, containerId: container.id, sealStatus: 'intact', actualTempC: 5, temperatureStatus: 'compliant', notes: '' };
    const itemInspection: ItemInspectionRecord = { id: 'ii-1', shipmentId: shipment.id, itemId: item.id, status: 'conforming', actualQuantity: 10, sampleCollected: false, notes: '' };
    const sample: SampleRecord = { id: 'sample-1', shipmentId: shipment.id, itemId: item.id, sampleNo: 'S-1', barcode: 'BC-1', quantity: 1, unit: 'unit', collectedAt: '2026-11-12T08:00:00.000Z', collectedBy: 'Inspector A', sealNo: 'S-1', notes: '' };
    const custody: CustodyEvent = { id: 'custody-1', shipmentId: shipment.id, sampleId: sample.id, occurredAt: '2026-11-12T09:00:00.000Z', fromName: 'A', toName: 'B', sealNo: 'S-1', notes: '' };
    const result: LaboratoryResult = { id: 'lab-1', shipmentId: shipment.id, itemId: item.id, sampleId: sample.id, evaluationType: 'laboratory', status: 'conforming', testReference: 'T-1', procedure: 'P-1', testDate: '2026-11-13', evaluator: 'Lab A', notes: '' };
    const certificate: ReleaseCertificate = { id: 'rel-1', shipmentId: shipment.id, certificateNo: 'REL-1', createdAt: '2026-11-14T10:00:00.000Z', status: 'issued_local', qrPayload: 'local-only', sourceFingerprint: 'hash', disclaimer: 'local' };
    const permit: TransportPermit = { id: 'permit-1', shipmentId: shipment.id, itemId: item.id, permitNo: 'TRN-1', issuedAt: '2026-11-15T10:00:00.000Z', destination: 'Aden', quantity: 1, unit: 'box', purpose: 'delivery', status: 'issued_local' };
    const document: ShippingDocument = { id: 'doc-1', shipmentId: shipment.id, name: 'invoice.pdf', mimeType: 'application/pdf', sizeBytes: 3, addedAt: '2026-11-08T10:00:00.000Z', blob: new Blob(['abc'], { type: 'application/pdf' }) };
    const history: ImportHistory = { id: 'import-1', createdAt: '2026-11-16T10:00:00.000Z', filename: 'items.csv', department: 'medicines', totalRows: 2, validRows: 2, invalidRows: 0, duplicateRows: 0, importedRows: 2, status: 'completed' };
    await database.containerInspections.add(containerInspection);
    await database.itemInspections.add(itemInspection);
    await database.sampleRecords.add(sample);
    await database.custodyEvents.add(custody);
    await database.laboratoryResults.add(result);
    await database.releaseCertificates.add(certificate);
    await database.transportPermits.add(permit);
    await database.shippingDocuments.add(document);
    await database.auditLogs.add(makeAudit('audit-1', 'shipment', shipment.id));
    await database.applicationSettings.add({ key: 'private.setting', value: 'secret-value', updatedAt: '2026-11-17T10:00:00.000Z' });
    await database.importHistory.add(history);

    const engine = createReportEngine(database);
    const dataset = await engine.loadDataset();

    expect(Object.keys(dataset.tables)).toHaveLength(16);
    expect(REPORT_TABLE_NAMES).toHaveLength(16);
    expect(REPORT_SOURCE_CATALOG.map((entry) => entry.table)).toEqual(expect.arrayContaining([...REPORT_TABLE_NAMES]));
    expect(dataset.tables.shipments).toHaveLength(1);
    expect(dataset.tables.containers).toHaveLength(1);
    expect(dataset.tables.shipmentItems).toHaveLength(1);
    expect(dataset.tables.fieldInspections).toHaveLength(1);
    expect(dataset.tables.containerInspections).toHaveLength(1);
    expect(dataset.tables.itemInspections).toHaveLength(1);
    expect(dataset.tables.warehouseInspections).toHaveLength(1);
    expect(dataset.tables.sampleRecords).toHaveLength(1);
    expect(dataset.tables.custodyEvents).toHaveLength(1);
    expect(dataset.tables.laboratoryResults).toHaveLength(1);
    expect(dataset.tables.releaseCertificates).toHaveLength(1);
    expect(dataset.tables.transportPermits).toHaveLength(1);
    expect(dataset.tables.shippingDocuments[0]).not.toHaveProperty('blob');
    expect(dataset.tables.shippingDocuments[0].sizeBytes).toBe(3);
    expect(dataset.tables.auditLogs).toHaveLength(1);
    expect(dataset.tables.applicationSettings[0]).toEqual({ key: 'private.setting', updatedAt: '2026-11-17T10:00:00.000Z', valueKind: 'string' });
    expect(dataset.tables.applicationSettings[0]).not.toHaveProperty('value');
    expect(dataset.tables.importHistory).toHaveLength(1);
    expect(dataset.findings).toEqual([]);

    expect((await database.shippingDocuments.get(document.id))?.sizeBytes).toBe(3);
    expect(await database.shippingDocuments.count()).toBe(1);
    expect((await database.applicationSettings.get('private.setting'))?.value).toBe('secret-value');
    expect(await database.shipments.count()).toBe(1);
  });

  it('indexes relationships and reports missing, cross-shipment, and unmapped references as findings', async () => {
    const database = await createDatabase();
    await database.shipments.bulkAdd([makeShipment('s-1'), makeShipment('s-2')]);
    await database.containers.add(makeContainer('c-1', 's-1'));
    await database.shipmentItems.add(makeItem('i-2', 's-2', { containerId: 'c-1' }));
    await database.containerInspections.add({ id: 'ci-2', shipmentId: 's-2', containerId: 'c-1', sealStatus: 'broken', actualTempC: null, temperatureStatus: 'pending', notes: '' });
    await database.itemInspections.add({ id: 'ii-missing', shipmentId: 's-2', itemId: 'not-here', status: 'seized', actualQuantity: null, sampleCollected: null, notes: '' });
    await database.sampleRecords.add({ id: 'sample-missing-item', shipmentId: 's-2', itemId: 'not-here', sampleNo: '', barcode: '', quantity: 1, unit: 'unit', collectedAt: '', collectedBy: '', sealNo: '', notes: '' });
    await database.custodyEvents.add({ id: 'custody-missing', shipmentId: 's-2', sampleId: 'missing-sample', occurredAt: '', fromName: '', toName: '', sealNo: '', notes: '' });
    await database.laboratoryResults.add({ id: 'lab-missing', shipmentId: 's-2', itemId: 'missing-item', sampleId: 'missing-sample', evaluationType: 'laboratory', status: 'pending', testReference: '', procedure: '', testDate: '', evaluator: '', notes: '' });
    await database.releaseCertificates.add({ id: 'rel-orphan', shipmentId: 'no-shipment', certificateNo: 'R', createdAt: '', status: 'issued_local', qrPayload: '', sourceFingerprint: '', disclaimer: '' });
    await database.transportPermits.add({ id: 'permit-orphan', shipmentId: 's-2', itemId: 'missing-item', permitNo: 'P', issuedAt: '', destination: '', quantity: 1, unit: 'unit', purpose: '', status: 'issued_local' });
    await database.shippingDocuments.add({ id: 'doc-orphan', shipmentId: 'no-shipment', name: 'x', mimeType: 'text/plain', sizeBytes: 0, addedAt: '', blob: new Blob([]) });
    await database.auditLogs.bulkAdd([makeAudit('audit-orphan', 'shipment', 'no-shipment'), makeAudit('audit-unknown', 'unknown_entity', 'x')]);

    const dataset = await createReportEngine(database).loadDataset();
    const codes = new Set(dataset.findings.map((finding) => finding.code));
    expect(codes).toContain('item.container.cross-shipment');
    expect(codes).toContain('containerInspection.container.cross-shipment');
    expect(codes).toContain('itemInspection.item.missing');
    expect(codes).toContain('sample.item.missing');
    expect(codes).toContain('custody.sample.missing');
    expect(codes).toContain('lab.sample.missing');
    expect(codes).toContain('release.shipment.missing');
    expect(codes).toContain('permit.item.missing');
    expect(codes).toContain('document.shipment.missing');
    expect(codes).toContain('audit.entity.missing');
    expect(codes).toContain('audit.entity.unmapped');
    expect(dataset.findings).toContainEqual(expect.objectContaining({ code: 'shipment.fieldInspection.missing', table: 'shipments', recordKey: 's-2' }));

    const brokenItem = dataset.tables.shipmentItems[0];
    const itemSummary = createReportEngine(database).describeSource(dataset, { table: 'shipmentItems', key: brokenItem.id, shipmentId: 's-2', itemId: brokenItem.id, containerId: 'c-1' });
    expect(itemSummary?.relationshipState).toBe('broken');
    const unknownAudit = dataset.tables.auditLogs.find((entry) => entry.id === 'audit-unknown');
    expect(createReportEngine(database).describeSource(dataset, { table: 'auditLogs', key: unknownAudit!.id, entityType: unknownAudit!.entityType, entityId: unknownAudit!.entityId })?.relationshipState).toBe('unmapped');
    const orphanRelease = dataset.tables.releaseCertificates[0];
    expect(createReportEngine(database).describeSource(dataset, { table: 'releaseCertificates', key: orphanRelease.id, shipmentId: orphanRelease.shipmentId })?.relationshipState).toBe('broken');
  });

  it('applies contextual filters centrally and rejects filters/date fields outside the selected profile', async () => {
    const database = await createDatabase();
    const s1 = makeShipment('s-1', { department: 'medicines', submissionDate: '2026-11-10', workflowStatus: 'draft' });
    const s2 = makeShipment('s-2', { department: 'raw_materials', submissionDate: '2026-12-02', workflowStatus: 'field_complete' });
    await addCompleteShipment(database, s1);
    await addCompleteShipment(database, s2);
    const itemA = makeItem('item-a', s1.id, { itemName: 'Alpha Medicine', batchNo: 'A-1', invoiceDate: '2026-12-20' });
    const itemB = makeItem('item-b', s1.id, { itemName: 'Beta Medicine', batchNo: 'B-2', invoiceDate: '2026-11-08' });
    await database.shipmentItems.bulkAdd([itemA, itemB]);
    await database.laboratoryResults.add({ id: 'lab-b', shipmentId: s1.id, itemId: itemB.id, sampleId: null, evaluationType: 'laboratory', status: 'conforming', testReference: '', procedure: '', testDate: '2026-11-20', evaluator: '', notes: '' });
    await database.importHistory.add({ id: 'import-1', createdAt: '2026-11-16T10:00:00.000Z', filename: 'med.csv', department: 'medicines', totalRows: 10, validRows: 9, invalidRows: 1, duplicateRows: 0, importedRows: 9, status: 'completed_with_skips' });

    const shipmentRead = vi.spyOn(database.shipments, 'toArray');
    const engine = createReportEngine(database);
    const dataset = await engine.loadDataset();
    expect(shipmentRead).toHaveBeenCalledTimes(1);
    const executive = engine.filterTable(dataset, 'shipments', {
      department: 'medicines', workflowStatus: 'draft',
      dateRange: { source: 'shipments.submissionDate', from: '2026-11-01', to: '2026-11-30' },
    }, 'executive');
    expect(executive.records.map((row) => row.id)).toEqual(['s-1']);
    expect(executive.sourceRefs).toEqual([{ table: 'shipments', key: 's-1', shipmentId: 's-1' }]);

    const invoiceDateFilter = engine.filterTable(dataset, 'shipments', {
      dateRange: { source: 'shipmentItems.invoiceDate', from: '2026-11-08', to: '2026-11-08' },
    }, 'registration');
    expect(invoiceDateFilter.records.map((row) => row.id)).toEqual(['s-1']);
    const noCrossItemDateMatch = engine.filterTable(dataset, 'shipments', {
      batchNo: 'A-1', dateRange: { source: 'shipmentItems.invoiceDate', from: '2026-11-01', to: '2026-11-30' },
    }, 'department');
    expect(noCrossItemDateMatch.records).toHaveLength(0);
    expect(() => engine.filterTable(dataset, 'shipments', {
      dateRange: { source: 'shipments.submissionDate', from: '2026-02-30', to: '2026-03-01' },
    }, 'executive')).toThrow(/تاريخ صالح/);

    const noCrossItemMatch = engine.filterTable(dataset, 'shipments', {
      batchNo: 'A-1', laboratoryStatus: 'conforming',
    }, 'laboratory');
    expect(noCrossItemMatch.records).toHaveLength(0);
    const matchingLabItem = engine.filterTable(dataset, 'shipmentItems', {
      batchNo: 'B-2', laboratoryStatus: 'conforming',
    }, 'laboratory');
    expect(matchingLabItem.records.map((row) => row.id)).toEqual(['item-b']);

    expect(() => engine.filterTable(dataset, 'shipments', { supplier: 'Supplier' }, 'executive')).toThrow(/مرشحات غير متاحة/);
    expect(() => engine.filterTable(dataset, 'shipments', {
      dateRange: { source: 'auditLogs.timestamp', from: '2026-11-01', to: '2026-11-30' },
    }, 'registration')).toThrow(/مرشحات غير متاحة/);

    const importRows = engine.filterTable(dataset, 'importHistory', { importStatus: 'completed_with_skips' }, 'imports');
    expect(importRows.records.map((row) => row.id)).toEqual(['import-1']);
    expect(shipmentRead).toHaveBeenCalledTimes(1);
  });

  it('keeps table counts and status groups separately typed and resolves aggregate refs to real rows', async () => {
    const database = await createDatabase();
    const s1 = makeShipment('s-1', { department: 'medicines', workflowStatus: 'draft' });
    const s2 = makeShipment('s-2', { department: 'raw_materials', workflowStatus: 'released_local' });
    await addCompleteShipment(database, s1);
    await addCompleteShipment(database, s2);
    await database.shipmentItems.bulkAdd([makeItem('i-1', s1.id), makeItem('i-2', s2.id)]);
    await database.itemInspections.add({ id: 'ii-1', shipmentId: s1.id, itemId: 'i-1', status: 'seized', actualQuantity: 0, sampleCollected: false, notes: '' });

    const engine = createReportEngine(database);
    const dataset = await engine.loadDataset();
    const summaries = engine.tableSummaries(dataset);
    expect(summaries).toHaveLength(16);
    expect(summaries.find((summary) => summary.table === 'shipments')?.recordCount).toBe(2);
    expect(summaries.find((summary) => summary.table === 'shipmentItems')?.recordCount).toBe(2);

    const shipmentCount = engine.countTable(dataset, 'shipments');
    const itemCount = engine.countTable(dataset, 'shipmentItems');
    expect(shipmentCount.value).toBe(2);
    expect(itemCount.value).toBe(2);
    expect(shipmentCount.unit).toBe('سجل');
    expect(itemCount.sourceRefs.every((ref) => ref.table === 'shipmentItems')).toBe(true);

    const byDepartment = engine.groupBy(dataset, {
      table: 'shipments', dimensionKey: 'department', dimensionLabel: 'القسم', getKey: (row) => row.department, unit: 'معاملة',
    });
    expect(byDepartment).toEqual(expect.arrayContaining([
      expect.objectContaining({ dimensionKey: 'medicines', value: 1, sourceRefs: [{ table: 'shipments', key: 's-1', shipmentId: 's-1' }] }),
      expect.objectContaining({ dimensionKey: 'raw_materials', value: 1, sourceRefs: [{ table: 'shipments', key: 's-2', shipmentId: 's-2' }] }),
    ]));

    const seized = engine.groupBy(dataset, {
      table: 'itemInspections', dimensionKey: 'status', dimensionLabel: 'الحالة', getKey: (row) => row.status,
    });
    expect(seized[0]).toMatchObject({ dimensionKey: 'seized', value: 1, unit: 'سجل' });
    expect(seized[0].sourceRefs[0]).toMatchObject({ table: 'itemInspections', key: 'ii-1', itemId: 'i-1' });
    const resolved = engine.resolveSources(dataset, seized[0].sourceRefs);
    expect(resolved.get(JSON.stringify(['itemInspections', 'ii-1']))).toMatchObject({ id: 'ii-1', status: 'seized' });

    const auditLink = await database.auditLogs.add(makeAudit('audit-linked', 'shipment', s1.id));
    expect(auditLink).toBeDefined();
  });

  it('builds the full local report catalog with resolvable references and department-safe fields', async () => {
    const database = await createDatabase();
    const medicines = makeShipment('s-med', {
      department: 'medicines', licenseNo: 'MED-LICENSE', lcNumber: 'MED-LC-ONLY', bankName: 'MED-BANK-ONLY',
      qualityCert: '', calibrationReq: '', materialCategory: '', precursorControl: '', cotoRef: '',
    });
    const supplies = makeShipment('s-supply', {
      department: 'medical_supplies', licenseNo: 'SUPPLY-LICENSE', qualityCert: 'SUPPLY-QC', calibrationReq: 'SUPPLY-CALIBRATION',
      lcNumber: 'MED-LC-MUST-NOT-LEAK', bankName: 'MED-BANK-MUST-NOT-LEAK', materialCategory: '', precursorControl: '', cotoRef: '',
    });
    const rawMaterials = makeShipment('s-raw', {
      department: 'raw_materials', licenseNo: 'FACTORY-LICENSE', materialCategory: 'API', precursorControl: 'controlled',
      lcNumber: 'MED-LC-MUST-NOT-LEAK', bankName: 'MED-BANK-MUST-NOT-LEAK', qualityCert: '', calibrationReq: '', cotoRef: '',
    });
    const organizations = makeShipment('s-org', {
      department: 'organizations', licenseNo: 'ORG-AGREEMENT', cotoRef: 'ORG-COTO', ncgsRef: 'ORG-NCGS', mohMemoNo: 'ORG-MOH-MEMO',
      clearingAgent: 'ORG-AGENT', nonCommercialPledge: true, lcNumber: 'MED-LC-MUST-NOT-LEAK', bankName: 'MED-BANK-MUST-NOT-LEAK',
      qualityCert: '', calibrationReq: '', materialCategory: '', precursorControl: '',
    });
    const shipments = [medicines, supplies, rawMaterials, organizations];
    await database.shipments.bulkAdd(shipments);
    await database.fieldInspections.bulkAdd(shipments.map((shipment) => makeFieldInspection(shipment.id)));

    const medicineItem = makeItem('i-med', medicines.id, {
      containerId: 'c-med', itemName: 'Medicine item', storageCondition: '2–8 °C', pharmacopoeia: 'USP',
    });
    const supplyItem = makeItem('i-supply', supplies.id, { itemName: 'Medical device', deviceClass: 'Class II', sterilizationStatus: 'Sterile' });
    const rawItem = makeItem('i-raw', rawMaterials.id, {
      itemName: 'Raw API', pharmacopoeia: 'BP', coaNo: 'RAW-COA', assayPurity: '99%', drumsCount: '4', grossWeightKg: 125, netWeightKg: 120,
      storageCondition: 'MED-STORAGE-MUST-NOT-LEAK', deviceClass: 'MED-DEVICE-MUST-NOT-LEAK',
    });
    const organizationItem = makeItem('i-org', organizations.id, { itemName: 'Aid supply', storageCondition: 'MED-STORAGE-MUST-NOT-LEAK', coaNo: 'RAW-COA-MUST-NOT-LEAK' });
    await database.shipmentItems.bulkAdd([medicineItem, supplyItem, rawItem, organizationItem]);

    const container = makeContainer('c-med', medicines.id);
    await database.containers.add(container);
    await database.containerInspections.add({ id: 'ci-med', shipmentId: medicines.id, containerId: container.id, sealStatus: 'intact', actualTempC: 5, temperatureStatus: 'compliant', notes: '' });
    await database.itemInspections.add({ id: 'ii-med', shipmentId: medicines.id, itemId: medicineItem.id, status: 'conforming', actualQuantity: 10, sampleCollected: true, notes: '' });
    await database.warehouseInspections.bulkAdd([
      { ...makeWarehouseInspection(medicines.id), receivedQuantities: { [medicineItem.id]: 9 } },
      makeWarehouseInspection(supplies.id),
      { ...makeWarehouseInspection(rawMaterials.id), context: 'factory_quarantine_warehouse', quarantineZoneAssigned: true, distributionPlanVerified: null },
      { ...makeWarehouseInspection(organizations.id), context: 'humanitarian_organization_warehouse', distributionPlanVerified: true, quarantineZoneAssigned: null },
    ]);

    const sample: SampleRecord = { id: 'sample-med', shipmentId: medicines.id, itemId: medicineItem.id, sampleNo: 'S-MED', barcode: 'BC-MED', quantity: 1, unit: 'unit', collectedAt: '2026-11-12T08:00:00.000Z', collectedBy: 'Inspector A', sealNo: 'SEAL-SAMPLE', notes: '' };
    await database.sampleRecords.add(sample);
    await database.custodyEvents.add({ id: 'custody-med', shipmentId: medicines.id, sampleId: sample.id, occurredAt: '2026-11-12T09:00:00.000Z', fromName: 'Inspector A', toName: 'Lab A', sealNo: 'SEAL-SAMPLE', notes: '' });
    await database.laboratoryResults.add({ id: 'lab-med', shipmentId: medicines.id, itemId: medicineItem.id, sampleId: sample.id, evaluationType: 'laboratory', status: 'conforming', testReference: 'TEST-MED', procedure: 'Procedure', testDate: '2026-11-13', evaluator: 'Lab A', notes: '' });
    await database.laboratoryResults.add({ id: 'lab-cross-item', shipmentId: medicines.id, itemId: rawItem.id, sampleId: null, evaluationType: 'technical', status: 'conforming', testReference: 'CROSS-TEST', procedure: 'Procedure', testDate: '2026-11-13', evaluator: 'Lab A', notes: '' });
    await database.releaseCertificates.add({ id: 'rel-med', shipmentId: medicines.id, certificateNo: 'REL-MED', createdAt: '2026-11-14T10:00:00.000Z', status: 'issued_local', qrPayload: 'local-only', sourceFingerprint: 'hash', disclaimer: 'local only' });
    await database.transportPermits.add({ id: 'permit-med', shipmentId: medicines.id, itemId: medicineItem.id, permitNo: 'PERMIT-MED', issuedAt: '2026-11-15T10:00:00.000Z', destination: 'Aden', quantity: 2, unit: 'box', purpose: 'local transport', status: 'issued_local' });
    await database.shippingDocuments.add({ id: 'doc-med', shipmentId: medicines.id, name: 'invoice.pdf', mimeType: 'application/pdf', sizeBytes: 3, addedAt: '2026-11-08T10:00:00.000Z', blob: new Blob(['PRIVATE-BLOB-PAYLOAD'], { type: 'application/pdf' }) });
    await database.auditLogs.add(makeAudit('audit-med', 'shipment', medicines.id));
    await database.applicationSettings.add({ key: 'private.setting', value: 'PRIVATE-SETTING-VALUE', updatedAt: '2026-11-17T10:00:00.000Z' });
    await database.importHistory.add({ id: 'import-med', createdAt: '2026-11-16T10:00:00.000Z', filename: 'medicines.csv', department: 'medicines', totalRows: 2, validRows: 2, invalidRows: 0, duplicateRows: 0, importedRows: 2, status: 'completed' });

    const engine = createReportEngine(database);
    const dataset = await engine.loadDataset();
    const models = REPORT_MODULES.map((definition) => buildReportModule(dataset, definition.id, DEFAULT_REPORT_FILTERS));
    expect(models).toHaveLength(13);
    expect(new Set(models.map((model) => model.id)).size).toBe(13);
    expect(models.every((model) => model.sections.length > 0)).toBe(true);

    const detailsFor = (moduleId: 'department-medicines' | 'department-medical-supplies' | 'department-raw-materials' | 'department-organizations', sectionId: string) => {
      const model = models.find((entry) => entry.id === moduleId)!;
      const row = model.sections.find((section) => section.id === sectionId)?.rows?.[0];
      expect(row).toBeDefined();
      return row!.details.map((detail) => detail.label);
    };
    const medicineFields = detailsFor('department-medicines', 'medicines-items');
    expect(medicineFields).toEqual(expect.arrayContaining(['شرط التخزين', 'الاعتماد / البنك']));
    expect(medicineFields).not.toEqual(expect.arrayContaining(['تصنيف الجهاز', 'فئة المادة', 'COTO / الإعفاء', 'COA']));
    const supplyFields = detailsFor('department-medical-supplies', 'medical_supplies-items');
    expect(supplyFields).toEqual(expect.arrayContaining(['تصنيف الجهاز', 'التعقيم', 'المعايرة', 'شهادة الجودة']));
    expect(supplyFields).not.toEqual(expect.arrayContaining(['الاعتماد / البنك', 'فئة المادة', 'COTO / الإعفاء', 'COA']));
    const rawFields = detailsFor('department-raw-materials', 'raw_materials-items');
    expect(rawFields).toEqual(expect.arrayContaining(['فئة المادة', 'ضبط السلائف', 'الدستور', 'COA', 'النقاوة']));
    expect(rawFields).not.toEqual(expect.arrayContaining(['شرط التخزين', 'تصنيف الجهاز', 'COTO / الإعفاء', 'الاعتماد / البنك']));
    const organizationFields = detailsFor('department-organizations', 'organizations-items');
    expect(organizationFields).toEqual(expect.arrayContaining(['COTO / الإعفاء', 'مذكرة الوزارة', 'المخلص / التعهد', 'خطة التوزيع']));
    expect(organizationFields).not.toEqual(expect.arrayContaining(['الاعتماد / البنك', 'فئة المادة', 'تصنيف الجهاز', 'شرط التخزين']));

    const warehouseRows = models.find((model) => model.id === 'warehouse')!.sections.find((section) => section.id === 'warehouse-records')!.rows!;
    const rawWarehouse = warehouseRows.find((row) => row.title === rawMaterials.localReference)!;
    expect(rawWarehouse.details.map((detail) => detail.label)).toContain('منطقة الحجر بالمصنع');
    expect(rawWarehouse.details.map((detail) => detail.label)).not.toContain('خطة التوزيع');
    const organizationWarehouse = warehouseRows.find((row) => row.title === organizations.localReference)!;
    expect(organizationWarehouse.details.map((detail) => detail.label)).toContain('خطة التوزيع');
    expect(organizationWarehouse.details.map((detail) => detail.label)).not.toContain('منطقة الحجر بالمصنع');

    const awaitingMetric = models.find((model) => model.id === 'laboratory')!.sections.find((section) => section.id === 'laboratory-counts')!.metrics!.find((metric) => metric.id === 'laboratory.awaiting')!;
    expect(awaitingMetric.value).toBe(3);
    expect(awaitingMetric.sourceRefs.some((ref) => ref.table === 'laboratoryResults' && ref.key === 'lab-cross-item')).toBe(false);

    const registrationRows = models.find((model) => model.id === 'registration')!.sections.find((section) => section.id === 'registration-shipments')!.rows!;
    const rawRegistration = registrationRows.find((row) => row.title === rawMaterials.localReference)!;
    expect(rawRegistration.details.map((detail) => detail.label)).toContain('رقم الترخيص الصناعي للمصنع');
    expect(rawRegistration.details.map((detail) => detail.label)).not.toContain('الاعتماد المستندي / البنك');

    const tableRows = REPORT_TABLE_NAMES.flatMap((table) => {
      const rows = buildSourceTableRows(dataset, table);
      expect(rows.length).toBeGreaterThan(0);
      expect(rows.every((row) => row.sourceRef?.table === table && row.tableName === table)).toBe(true);
      return rows;
    });
    expect(new Set(tableRows.map((row) => row.sourceRef!.table))).toEqual(new Set(REPORT_TABLE_NAMES));
    expect(tableRows.length).toBeGreaterThan(REPORT_TABLE_NAMES.length);
    const rawSourceRow = tableRows.find((row) => row.sourceRef?.key === rawItem.id)!;
    expect(rawSourceRow.details.map((detail) => detail.label)).toContain('COA');
    expect(rawSourceRow.details.map((detail) => detail.label)).not.toContain('الاعتماد / البنك');
    const documentSourceRow = tableRows.find((row) => row.sourceRef?.key === 'doc-med')!;
    expect(documentSourceRow.details.find((detail) => detail.label === 'المحتوى')?.value).toContain('Blob غير محمّل');
    expect(JSON.stringify(documentSourceRow)).not.toContain('PRIVATE-BLOB-PAYLOAD');
    const settingSourceRow = tableRows.find((row) => row.sourceRef?.key === 'private.setting')!;
    expect(JSON.stringify(settingSourceRow)).not.toContain('PRIVATE-SETTING-VALUE');

    const integritySection = models.find((model) => model.id === 'data-integrity')!.sections.find((section) => section.id === 'integrity-tables')!;
    const shipmentSourceMetric = integritySection.metrics!.find((metric) => metric.id === 'shipments.recordCount')!;
    expect(shipmentSourceMetric).toMatchObject({ value: 4, unit: 'سجل' });
    expect(shipmentSourceMetric.sourceRefs.map((ref) => ref.key).sort()).toEqual(shipments.map((shipment) => shipment.id).sort());

    const allRefs = models.flatMap((model) => model.sections.flatMap((section) => [
      ...(section.metrics ?? []).flatMap((metric) => metric.sourceRefs),
      ...(section.rows ?? []).flatMap((row) => row.sourceRef ? [row.sourceRef] : []),
    ]));
    const resolved = engine.resolveSources(dataset, allRefs);
    expect(allRefs.length).toBeGreaterThan(20);
    expect(allRefs.every((ref) => resolved.has(JSON.stringify([ref.table, ref.key])))).toBe(true);
  });

  it('builds chart categories from the applied report filters and retains the exact contributing records', async () => {
    const database = await createDatabase();
    const selected = makeShipment('chart-selected', { department: 'medicines' });
    const excluded = makeShipment('chart-excluded', { department: 'raw_materials' });
    await database.shipments.bulkAdd([selected, excluded]);

    const engine = createReportEngine(database);
    const dataset = await engine.loadDataset();
    const filters = { ...DEFAULT_REPORT_FILTERS, department: 'medicines' as const };
    const model = buildReportModule(dataset, 'registration', filters);
    const chart = buildReportChartSpecs(model).find((spec) => spec.id === 'registration-departments');

    expect(chart).toBeDefined();
    expect(chart!.metrics).toHaveLength(1);
    expect(chart!.metrics[0]).toMatchObject({ label: 'قسم الأدوية البشرية', value: 1, unit: 'معاملة' });
    expect(chart!.metrics[0].sourceRefs).toEqual([{ table: 'shipments', key: selected.id, shipmentId: selected.id }]);
    const sources = engine.resolveSources(dataset, chart!.metrics[0].sourceRefs);
    expect([...sources.keys()]).toEqual([JSON.stringify(['shipments', selected.id])]);
    expect([...sources.keys()]).not.toContain(JSON.stringify(['shipments', excluded.id]));

    const distribution = model.sections.find((section) => section.id === 'registration-distribution')!;
    expect(distribution.metrics).toEqual(chart!.metrics);
  });
});
