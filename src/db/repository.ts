import { db, type InspectionDatabase } from './database';
import type {
  AuditLog, DatabaseSnapshot, ImportHistory, ReleaseCertificate, ShipmentAggregate,
  ShipmentRecord, ShippingDocument, TransportPermit, WorkflowStatus,
} from '../domain/types';
import { canIssueLocalRelease } from '../domain/validation';
import { canIssuePermitForItem, getWorkflowStatus } from '../domain/workflow';
import { releaseSourceFingerprint, wholeAggregateFingerprint, registrationFingerprint } from '../domain/fingerprint';
import { DATABASE_SCHEMA_VERSION, APP_VERSION } from '../domain/constants';
import { makeId, makeLocalReference } from '../utils/id';
import { nowIso } from '../utils/date';
import { assertDepartmentEnabledForNewRecord } from '../services/departmentManagement';

function childTables(database: InspectionDatabase) {
  return [
    database.containers, database.shipmentItems, database.fieldInspections, database.containerInspections,
    database.itemInspections, database.warehouseInspections, database.sampleRecords, database.custodyEvents,
    database.laboratoryResults, database.releaseCertificates, database.transportPermits, database.shippingDocuments,
  ] as const;
}

function assertUnique(values: string[], label: string): void {
  if (new Set(values).size !== values.length) throw new Error(`توجد معرّفات مكررة في ${label}.`);
}

function assertAggregateRelations(aggregate: ShipmentAggregate): void {
  const shipmentId = aggregate.shipment.id;
  if (!shipmentId || !aggregate.shipment.localReference) throw new Error('معرّف الشحنة والمرجع المحلي مطلوبان.');
  if (!aggregate.fieldInspection || aggregate.fieldInspection.shipmentId !== shipmentId) throw new Error('سجل التفتيش الميداني غير مرتبط بالشحنة.');
  if (!aggregate.warehouseInspection || aggregate.warehouseInspection.shipmentId !== shipmentId) throw new Error('سجل المستودع غير مرتبط بالشحنة.');

  const containerIds = aggregate.containers.map((record) => record.id);
  const itemIds = aggregate.items.map((record) => record.id);
  const sampleIds = aggregate.samples.map((record) => record.id);
  assertUnique(containerIds, 'الحاويات');
  assertUnique(itemIds, 'الأصناف');
  assertUnique(sampleIds, 'العينات');
  const containerSet = new Set(containerIds);
  const itemSet = new Set(itemIds);
  const sampleSet = new Set(sampleIds);
  const containerNumbers = aggregate.containers.map((record) => record.containerNo.trim().toUpperCase()).filter(Boolean);
  assertUnique(containerNumbers, 'أرقام الحاويات');

  const allChildren: Array<{ shipmentId: string; id?: string; label: string }> = [
    ...aggregate.containers.map((row) => ({ shipmentId: row.shipmentId, id: row.id, label: 'الحاويات' })),
    ...aggregate.items.map((row) => ({ shipmentId: row.shipmentId, id: row.id, label: 'الأصناف' })),
    ...aggregate.containerInspections.map((row) => ({ shipmentId: row.shipmentId, id: row.id, label: 'فحوص الحاويات' })),
    ...aggregate.itemInspections.map((row) => ({ shipmentId: row.shipmentId, id: row.id, label: 'فحوص الأصناف' })),
    ...aggregate.samples.map((row) => ({ shipmentId: row.shipmentId, id: row.id, label: 'العينات' })),
    ...aggregate.custodyEvents.map((row) => ({ shipmentId: row.shipmentId, id: row.id, label: 'سلسلة الحيازة' })),
    ...aggregate.laboratoryResults.map((row) => ({ shipmentId: row.shipmentId, id: row.id, label: 'نتائج المختبر' })),
    ...aggregate.transportPermits.map((row) => ({ shipmentId: row.shipmentId, id: row.id, label: 'التصاريح' })),
    ...aggregate.shippingDocuments.map((row) => ({ shipmentId: row.shipmentId, id: row.id, label: 'المرفقات' })),
  ];
  for (const child of allChildren) if (child.shipmentId !== shipmentId) throw new Error(`أحد سجلات ${child.label} مرتبط بمعاملة مختلفة.`);
  for (const inspection of aggregate.containerInspections) if (!containerSet.has(inspection.containerId)) throw new Error('فحص حاوية يشير إلى حاوية غير موجودة.');
  for (const inspection of aggregate.itemInspections) if (!itemSet.has(inspection.itemId)) throw new Error('فحص صنف يشير إلى صنف غير موجود.');
  for (const item of aggregate.items) if (item.containerId && !containerSet.has(item.containerId)) throw new Error('الصنف مرتبط بحاوية غير موجودة.');
  for (const sample of aggregate.samples) if (!itemSet.has(sample.itemId)) throw new Error('العينة مرتبطة بصنف غير موجود.');
  for (const event of aggregate.custodyEvents) if (!sampleSet.has(event.sampleId)) throw new Error('حدث حيازة مرتبط بعينة غير موجودة.');
  for (const result of aggregate.laboratoryResults) {
    if (!itemSet.has(result.itemId)) throw new Error('نتيجة مختبر مرتبطة بصنف غير موجود.');
    if (result.sampleId && !sampleSet.has(result.sampleId)) throw new Error('نتيجة المختبر مرتبطة بعينة غير موجودة.');
  }
  for (const permit of aggregate.transportPermits) if (!itemSet.has(permit.itemId)) throw new Error('التصريح مرتبط بصنف غير موجود.');
  if (aggregate.releaseCertificate && aggregate.releaseCertificate.shipmentId !== shipmentId) throw new Error('سجل الإفراج غير مرتبط بالشحنة.');
}

async function aggregateInsideTransaction(database: InspectionDatabase, shipmentId: string): Promise<ShipmentAggregate | null> {
  const shipment = await database.shipments.get(shipmentId);
  if (!shipment) return null;
  const [containers, items, fieldInspection, containerInspections, itemInspections, warehouseInspection,
    samples, custodyEvents, laboratoryResults, releaseCertificate, transportPermits, shippingDocuments] = await Promise.all([
    database.containers.where('shipmentId').equals(shipmentId).toArray(),
    database.shipmentItems.where('shipmentId').equals(shipmentId).toArray(),
    database.fieldInspections.get(shipmentId),
    database.containerInspections.where('shipmentId').equals(shipmentId).toArray(),
    database.itemInspections.where('shipmentId').equals(shipmentId).toArray(),
    database.warehouseInspections.get(shipmentId),
    database.sampleRecords.where('shipmentId').equals(shipmentId).toArray(),
    database.custodyEvents.where('shipmentId').equals(shipmentId).toArray(),
    database.laboratoryResults.where('shipmentId').equals(shipmentId).toArray(),
    database.releaseCertificates.where('shipmentId').equals(shipmentId).first(),
    database.transportPermits.where('shipmentId').equals(shipmentId).toArray(),
    database.shippingDocuments.where('shipmentId').equals(shipmentId).toArray(),
  ]);
  if (!fieldInspection || !warehouseInspection) throw new Error('تعذّر تحميل سجلات المراحل المرتبطة بهذه المعاملة.');
  return {
    shipment, containers, items, fieldInspection, containerInspections, itemInspections,
    warehouseInspection, samples, custodyEvents, laboratoryResults, releaseCertificate: releaseCertificate ?? null,
    transportPermits, shippingDocuments,
  };
}

function audit(action: string, entityType: string, entityId: string, summary: string): AuditLog {
  return { id: makeId('audit'), timestamp: nowIso(), action, entityType, entityId, summary };
}

export async function saveAggregate(aggregate: ShipmentAggregate, database: InspectionDatabase = db): Promise<ShipmentAggregate> {
  assertAggregateRelations(aggregate);
  const saved = structuredClone(aggregate);
  const now = nowIso();
  saved.shipment = {
    ...saved.shipment,
    updatedAt: now,
    workflowStatus: getWorkflowStatus(saved),
  };

  await database.transaction('rw', [...childTables(database), database.shipments, database.auditLogs, database.applicationSettings], async () => {
    const existing = await aggregateInsideTransaction(database, saved.shipment.id);
    if (!existing) await assertDepartmentEnabledForNewRecord(saved.shipment.department, database);
    if (existing?.releaseCertificate && wholeAggregateFingerprint(existing) !== wholeAggregateFingerprint(saved)) {
      throw new Error('المعاملة مقفلة بعد إنشاء سجل الإفراج المحلي؛ لا يمكن تعديلها.');
    }
    const duplicateReference = await database.shipments.where('localReference').equals(saved.shipment.localReference).first();
    if (duplicateReference && duplicateReference.id !== saved.shipment.id) throw new Error('المرجع المحلي مستخدم في معاملة أخرى.');

    await database.shipments.put(saved.shipment);
    await database.containers.where('shipmentId').equals(saved.shipment.id).delete();
    await database.shipmentItems.where('shipmentId').equals(saved.shipment.id).delete();
    await database.fieldInspections.delete(saved.shipment.id);
    await database.containerInspections.where('shipmentId').equals(saved.shipment.id).delete();
    await database.itemInspections.where('shipmentId').equals(saved.shipment.id).delete();
    await database.warehouseInspections.delete(saved.shipment.id);
    await database.sampleRecords.where('shipmentId').equals(saved.shipment.id).delete();
    await database.custodyEvents.where('shipmentId').equals(saved.shipment.id).delete();
    await database.laboratoryResults.where('shipmentId').equals(saved.shipment.id).delete();
    await database.releaseCertificates.where('shipmentId').equals(saved.shipment.id).delete();
    await database.transportPermits.where('shipmentId').equals(saved.shipment.id).delete();
    await database.shippingDocuments.where('shipmentId').equals(saved.shipment.id).delete();

    if (saved.containers.length) await database.containers.bulkAdd(saved.containers);
    if (saved.items.length) await database.shipmentItems.bulkAdd(saved.items);
    await database.fieldInspections.put(saved.fieldInspection);
    if (saved.containerInspections.length) await database.containerInspections.bulkAdd(saved.containerInspections);
    if (saved.itemInspections.length) await database.itemInspections.bulkAdd(saved.itemInspections);
    await database.warehouseInspections.put(saved.warehouseInspection);
    if (saved.samples.length) await database.sampleRecords.bulkAdd(saved.samples);
    if (saved.custodyEvents.length) await database.custodyEvents.bulkAdd(saved.custodyEvents);
    if (saved.laboratoryResults.length) await database.laboratoryResults.bulkAdd(saved.laboratoryResults);
    if (saved.releaseCertificate) await database.releaseCertificates.add(saved.releaseCertificate);
    if (saved.transportPermits.length) await database.transportPermits.bulkAdd(saved.transportPermits);
    if (saved.shippingDocuments.length) await database.shippingDocuments.bulkAdd(saved.shippingDocuments);

    if (!existing) {
      await database.auditLogs.add(audit('create_local_draft', 'shipment', saved.shipment.id, 'إنشاء مسودة محلية جديدة.'));
    }
  });
  return saved;
}

export async function getAggregate(shipmentId: string): Promise<ShipmentAggregate | null> {
  return aggregateInsideTransaction(db, shipmentId);
}

export async function listShipments(): Promise<ShipmentRecord[]> {
  return db.shipments.orderBy('updatedAt').reverse().toArray();
}

export async function getShipmentCount(): Promise<number> {
  return db.shipments.count();
}

export async function listAuditLogs(shipmentId?: string): Promise<AuditLog[]> {
  const logs = shipmentId
    ? await db.auditLogs.where('[entityType+entityId]').equals(['shipment', shipmentId]).toArray()
    : await db.auditLogs.orderBy('timestamp').reverse().limit(200).toArray();
  return logs.sort((a, b) => b.timestamp.localeCompare(a.timestamp));
}

export async function appendAuditLog(entry: Omit<AuditLog, 'id' | 'timestamp'>): Promise<void> {
  await db.auditLogs.add({ ...entry, id: makeId('audit'), timestamp: nowIso() });
}

export async function recordImport(history: ImportHistory): Promise<void> {
  await db.importHistory.add(history);
}

export async function listImportHistory(): Promise<ImportHistory[]> {
  return db.importHistory.orderBy('createdAt').reverse().limit(100).toArray();
}

export async function deleteShipment(shipmentId: string): Promise<void> {
  await db.transaction('rw', [...childTables(db), db.shipments, db.auditLogs], async () => {
    const certificate = await db.releaseCertificates.where('shipmentId').equals(shipmentId).first();
    if (certificate) throw new Error('لا يمكن حذف معاملة لها سجل إفراج محلي؛ احتفظ بها في الأرشيف المحلي.');
    await db.shipments.delete(shipmentId);
    await db.containers.where('shipmentId').equals(shipmentId).delete();
    await db.shipmentItems.where('shipmentId').equals(shipmentId).delete();
    await db.fieldInspections.delete(shipmentId);
    await db.containerInspections.where('shipmentId').equals(shipmentId).delete();
    await db.itemInspections.where('shipmentId').equals(shipmentId).delete();
    await db.warehouseInspections.delete(shipmentId);
    await db.sampleRecords.where('shipmentId').equals(shipmentId).delete();
    await db.custodyEvents.where('shipmentId').equals(shipmentId).delete();
    await db.laboratoryResults.where('shipmentId').equals(shipmentId).delete();
    await db.transportPermits.where('shipmentId').equals(shipmentId).delete();
    await db.shippingDocuments.where('shipmentId').equals(shipmentId).delete();
    await db.auditLogs.add(audit('delete_local_draft', 'shipment', shipmentId, 'حذف مسودة محلية بعد تأكيد المستخدم.'));
  });
}

export interface NewPermitInput {
  itemId: string;
  destination: string;
  quantity: number;
  purpose: string;
}

export async function issueLocalRelease(shipmentId: string): Promise<ReleaseCertificate> {
  let issued!: ReleaseCertificate;
  await db.transaction('rw', [db.shipments, db.containers, db.shipmentItems, db.fieldInspections,
    db.containerInspections, db.itemInspections, db.warehouseInspections, db.sampleRecords,
    db.custodyEvents, db.laboratoryResults, db.releaseCertificates, db.transportPermits,
    db.shippingDocuments, db.auditLogs], async () => {
      const aggregate = await aggregateInsideTransaction(db, shipmentId);
      if (!aggregate) throw new Error('المعاملة غير موجودة.');
      if (aggregate.releaseCertificate) throw new Error('يوجد سجل إفراج محلي لهذه المعاملة بالفعل.');
      const eligibility = canIssueLocalRelease(aggregate);
      if (!eligibility.valid) throw new Error(eligibility.errors.join('\n'));
      const createdAt = nowIso();
      const certificateNo = makeLocalReference('LOCAL-REL');
      const qrPayload = JSON.stringify({
        version: 1,
        type: 'local-regulatory-record',
        localReference: aggregate.shipment.localReference,
        certificateNo,
        createdAt,
      });
      issued = {
        id: makeId('release'),
        shipmentId,
        certificateNo,
        createdAt,
        status: 'issued_local',
        qrPayload,
        sourceFingerprint: releaseSourceFingerprint(aggregate),
        disclaimer: 'سجل محلي غير رسمي، غير موقع تشفيرياً، ولا يوفر تحققاً خارجياً.',
      };
      const workflow = {
        ...aggregate.shipment.workflow,
        stage5: {
          completedAt: createdAt,
          snapshotHash: releaseSourceFingerprint(aggregate),
          dependsOnHash: aggregate.shipment.workflow.stage4?.snapshotHash ?? '',
        },
      };
      await db.releaseCertificates.add(issued);
      await db.shipments.update(shipmentId, { workflow, workflowStatus: 'released_local', updatedAt: createdAt });
      await db.auditLogs.add(audit('issue_local_release', 'shipment', shipmentId, `إنشاء سجل إفراج محلي ${certificateNo}.`));
    });
  return issued;
}

export async function issueLocalPermit(shipmentId: string, input: NewPermitInput): Promise<TransportPermit> {
  let issued!: TransportPermit;
  await db.transaction('rw', [db.shipments, db.containers, db.shipmentItems, db.fieldInspections,
    db.containerInspections, db.itemInspections, db.warehouseInspections, db.sampleRecords,
    db.custodyEvents, db.laboratoryResults, db.releaseCertificates, db.transportPermits,
    db.shippingDocuments, db.auditLogs], async () => {
      const aggregate = await aggregateInsideTransaction(db, shipmentId);
      if (!aggregate) throw new Error('المعاملة غير موجودة.');
      if (!aggregate.releaseCertificate) throw new Error('يجب إنشاء سجل الإفراج المحلي أولاً.');
      if (!canIssuePermitForItem(aggregate, input.itemId)) throw new Error('هذه التشغيلة غير مؤهلة للتصريح أو عليها حظر رقابي.');
      if (!input.destination.trim()) throw new Error('جهة/وجهة النقل مطلوبة.');
      if (!Number.isFinite(input.quantity) || input.quantity <= 0) throw new Error('كمية التصريح يجب أن تكون أكبر من صفر.');
      const item = aggregate.items.find((record) => record.id === input.itemId);
      if (!item) throw new Error('الصنف غير موجود.');
      const previousPermits = await db.transportPermits.where('[shipmentId+itemId]').equals([shipmentId, input.itemId]).toArray();
      const alreadyPermitted = previousPermits.reduce((sum, permit) => sum + permit.quantity, 0);
      if (alreadyPermitted + input.quantity > item.totalQty) throw new Error('الكمية المطلوبة تتجاوز الكمية المتبقية للتصريح.');
      const issuedAt = nowIso();
      issued = {
        id: makeId('permit'),
        shipmentId,
        itemId: item.id,
        permitNo: makeLocalReference('LOCAL-TRN'),
        issuedAt,
        destination: input.destination.trim(),
        quantity: input.quantity,
        unit: item.uom,
        purpose: input.purpose.trim(),
        status: 'issued_local',
      };
      await db.transportPermits.add(issued);
      await db.auditLogs.add(audit('issue_local_transport_permit', 'shipment', shipmentId, `إنشاء تصريح نقل محلي ${issued.permitNo}.`));
    });
  return issued;
}

export async function getSetting<T = unknown>(key: string): Promise<T | undefined> {
  const setting = await db.applicationSettings.get(key);
  return setting?.value as T | undefined;
}

export async function setSetting(key: string, value: unknown): Promise<void> {
  await db.applicationSettings.put({ key, value, updatedAt: nowIso() });
}

export async function getAllRows<T>(tableName: keyof InspectionDatabase): Promise<T[]> {
  const table = db.table(tableName as string);
  return table.toArray() as Promise<T[]>;
}

export async function clearAllBusinessTables(database: InspectionDatabase = db): Promise<void> {
  await database.transaction('rw', database.tables, async () => {
    for (const table of database.tables) await table.clear();
  });
}

export function newAuditLog(action: string, entityType: string, entityId: string, summary: string): AuditLog {
  return audit(action, entityType, entityId, summary);
}

export function makeEmptyImportHistory(
  filename: string,
  department: ImportHistory['department'],
  totalRows: number,
  validRows: number,
  invalidRows: number,
  duplicateRows: number,
  importedRows: number,
): ImportHistory {
  return {
    id: makeId('import'),
    createdAt: nowIso(),
    filename,
    department,
    totalRows,
    validRows,
    invalidRows,
    duplicateRows,
    importedRows,
    status: importedRows === 0 ? 'failed' : (invalidRows || duplicateRows ? 'completed_with_skips' : 'completed'),
  };
}

export async function importAggregateTransaction(aggregate: ShipmentAggregate, history: ImportHistory, database: InspectionDatabase = db): Promise<void> {
  assertAggregateRelations(aggregate);
  await database.transaction('rw', [...childTables(database), database.shipments, database.auditLogs, database.importHistory, database.applicationSettings], async () => {
    await assertDepartmentEnabledForNewRecord(aggregate.shipment.department, database);
    const duplicate = await database.shipments.where('localReference').equals(aggregate.shipment.localReference).first();
    if (duplicate) throw new Error('يوجد مرجع محلي مطابق بالفعل.');
    await database.shipments.add(aggregate.shipment);
    if (aggregate.containers.length) await database.containers.bulkAdd(aggregate.containers);
    if (aggregate.items.length) await database.shipmentItems.bulkAdd(aggregate.items);
    await database.fieldInspections.add(aggregate.fieldInspection);
    if (aggregate.containerInspections.length) await database.containerInspections.bulkAdd(aggregate.containerInspections);
    if (aggregate.itemInspections.length) await database.itemInspections.bulkAdd(aggregate.itemInspections);
    await database.warehouseInspections.add(aggregate.warehouseInspection);
    if (aggregate.samples.length) await database.sampleRecords.bulkAdd(aggregate.samples);
    if (aggregate.custodyEvents.length) await database.custodyEvents.bulkAdd(aggregate.custodyEvents);
    if (aggregate.laboratoryResults.length) await database.laboratoryResults.bulkAdd(aggregate.laboratoryResults);
    if (aggregate.shippingDocuments.length) await database.shippingDocuments.bulkAdd(aggregate.shippingDocuments);
    await database.importHistory.add(history);
    await database.auditLogs.add(audit('csv_import', 'shipment', aggregate.shipment.id, `استيراد ${history.importedRows} صفوف من ملف CSV.`));
  });
}

export async function exportDatabaseSnapshot(database: InspectionDatabase = db): Promise<DatabaseSnapshot> {
  const [shipments, containers, shipmentItems, fieldInspections, containerInspections, itemInspections,
    warehouseInspections, sampleRecords, custodyEvents, laboratoryResults, releaseCertificates,
    transportPermits, shippingDocuments, auditLogs, applicationSettings, importHistory] = await Promise.all([
    database.shipments.toArray(), database.containers.toArray(), database.shipmentItems.toArray(),
    database.fieldInspections.toArray(), database.containerInspections.toArray(), database.itemInspections.toArray(),
    database.warehouseInspections.toArray(), database.sampleRecords.toArray(), database.custodyEvents.toArray(),
    database.laboratoryResults.toArray(), database.releaseCertificates.toArray(), database.transportPermits.toArray(),
    database.shippingDocuments.toArray(), database.auditLogs.toArray(), database.applicationSettings.toArray(), database.importHistory.toArray(),
  ]);
  const documents = await Promise.all(shippingDocuments.map(async ({ blob, ...metadata }) => ({
    ...metadata,
    blobBase64: await blobToBase64(blob),
  })));
  return {
    format: 'med-inspection-local-backup',
    schemaVersion: DATABASE_SCHEMA_VERSION,
    applicationVersion: APP_VERSION,
    createdAt: nowIso(),
    tables: {
      shipments, containers, shipmentItems, fieldInspections, containerInspections, itemInspections,
      warehouseInspections, sampleRecords, custodyEvents, laboratoryResults, releaseCertificates,
      transportPermits, shippingDocuments: documents, auditLogs, applicationSettings, importHistory,
    },
  };
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result ?? '');
      resolve(result.includes(',') ? result.slice(result.indexOf(',') + 1) : result);
    };
    reader.onerror = () => reject(reader.error ?? new Error('تعذّر قراءة مرفق للنسخ الاحتياطي.'));
    reader.readAsDataURL(blob);
  });
}

function base64ToBlob(base64: string, mimeType: string): Blob {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return new Blob([bytes], { type: mimeType || 'application/octet-stream' });
}

const TABLE_NAMES = [
  'shipments', 'containers', 'shipmentItems', 'fieldInspections', 'containerInspections',
  'itemInspections', 'warehouseInspections', 'sampleRecords', 'custodyEvents', 'laboratoryResults',
  'releaseCertificates', 'transportPermits', 'shippingDocuments', 'auditLogs', 'applicationSettings', 'importHistory',
] as const;

type RestoreMode = 'merge' | 'replace';

function validateSnapshotShape(snapshot: unknown): asserts snapshot is DatabaseSnapshot {
  if (!snapshot || typeof snapshot !== 'object') throw new Error('ملف النسخة الاحتياطية ليس كائناً JSON صالحاً.');
  const candidate = snapshot as Partial<DatabaseSnapshot>;
  if (candidate.format !== 'med-inspection-local-backup') throw new Error('صيغة النسخة الاحتياطية غير معروفة.');
  if (candidate.schemaVersion !== DATABASE_SCHEMA_VERSION) throw new Error('إصدار مخطط النسخة لا يطابق هذا الإصدار من التطبيق.');
  if (!candidate.tables || typeof candidate.tables !== 'object') throw new Error('جداول النسخة الاحتياطية مفقودة.');
  for (const tableName of TABLE_NAMES) {
    const rows = (candidate.tables as Record<string, unknown>)[tableName];
    if (!Array.isArray(rows)) throw new Error(`جدول ${tableName} مفقود أو غير صالح.`);
  }
}

function validateSnapshotRelations(snapshot: DatabaseSnapshot): void {
  const shipmentIds = new Set(snapshot.tables.shipments.map((row) => row.id));
  assertUnique(snapshot.tables.shipments.map((row) => row.id), 'الشحنات في النسخة');
  assertUnique(snapshot.tables.shipments.map((row) => row.localReference), 'المراجع المحلية في النسخة');
  for (const shipmentId of shipmentIds) {
    if (!snapshot.tables.fieldInspections.some((row) => row.shipmentId === shipmentId)) throw new Error('النسخة تفتقد سجل التفتيش الميداني لمعاملة.');
    if (!snapshot.tables.warehouseInspections.some((row) => row.shipmentId === shipmentId)) throw new Error('النسخة تفتقد سجل المستودع لمعاملة.');
  }
  const checkRows = (rows: Array<{ shipmentId: string }>, label: string) => {
    for (const row of rows) if (!shipmentIds.has(row.shipmentId)) throw new Error(`توجد علاقة مكسورة في ${label}.`);
  };
  checkRows(snapshot.tables.containers, 'الحاويات');
  checkRows(snapshot.tables.shipmentItems, 'الأصناف');
  checkRows(snapshot.tables.fieldInspections, 'التفتيش الميداني');
  checkRows(snapshot.tables.containerInspections, 'فحوص الحاويات');
  checkRows(snapshot.tables.itemInspections, 'فحوص الأصناف');
  checkRows(snapshot.tables.warehouseInspections, 'المستودعات');
  checkRows(snapshot.tables.sampleRecords, 'العينات');
  checkRows(snapshot.tables.custodyEvents, 'سلسلة الحيازة');
  checkRows(snapshot.tables.laboratoryResults, 'نتائج المختبر');
  checkRows(snapshot.tables.releaseCertificates, 'سجلات الإفراج');
  checkRows(snapshot.tables.transportPermits, 'التصاريح');
  checkRows(snapshot.tables.shippingDocuments, 'المرفقات');

  const itemIds = new Set(snapshot.tables.shipmentItems.map((row) => row.id));
  const containerIds = new Set(snapshot.tables.containers.map((row) => row.id));
  const sampleIds = new Set(snapshot.tables.sampleRecords.map((row) => row.id));
  for (const item of snapshot.tables.shipmentItems) if (item.containerId && !containerIds.has(item.containerId)) throw new Error('الصنف يشير إلى حاوية غير موجودة في النسخة.');
  for (const row of snapshot.tables.itemInspections) if (!itemIds.has(row.itemId)) throw new Error('فحص صنف يشير إلى صنف غير موجود في النسخة.');
  for (const row of snapshot.tables.sampleRecords) if (!itemIds.has(row.itemId)) throw new Error('عينة تشير إلى صنف غير موجود في النسخة.');
  for (const row of snapshot.tables.custodyEvents) if (!sampleIds.has(row.sampleId)) throw new Error('حدث حيازة يشير إلى عينة غير موجودة في النسخة.');
  for (const row of snapshot.tables.laboratoryResults) {
    if (!itemIds.has(row.itemId)) throw new Error('نتيجة مختبر تشير إلى صنف غير موجود في النسخة.');
    if (row.sampleId && !sampleIds.has(row.sampleId)) throw new Error('نتيجة مختبر تشير إلى عينة غير موجودة في النسخة.');
  }
  for (const row of snapshot.tables.containerInspections) if (!containerIds.has(row.containerId)) throw new Error('فحص يشير إلى حاوية غير موجودة في النسخة.');
}

export function prepareSnapshotForRestore(raw: unknown): DatabaseSnapshot {
  validateSnapshotShape(raw);
  const snapshot = structuredClone(raw);
  validateSnapshotRelations(snapshot);
  for (const document of snapshot.tables.shippingDocuments) {
    if (typeof document.blobBase64 !== 'string') throw new Error('محتوى مرفق في النسخة غير صالح.');
    try { atob(document.blobBase64); } catch { throw new Error('ترميز مرفق في النسخة غير صالح.'); }
  }
  return snapshot;
}

export async function restoreDatabaseSnapshot(raw: unknown, mode: RestoreMode, database: InspectionDatabase = db): Promise<{ restoredShipments: number; skippedShipments: number }> {
  const snapshot = prepareSnapshotForRestore(raw);
  const docRows: ShippingDocument[] = snapshot.tables.shippingDocuments.map(({ blobBase64, ...metadata }) => ({
    ...metadata,
    blob: base64ToBlob(blobBase64, metadata.mimeType),
  }));
  const rowsByTable: Record<string, unknown[]> = {
    ...snapshot.tables,
    shippingDocuments: docRows,
  };
  const shipmentIds = snapshot.tables.shipments.map((row) => row.id);
  let restoredShipments = shipmentIds.length;
  let skippedShipments = 0;

  await database.transaction('rw', database.tables, async () => {
    if (mode === 'replace') {
      for (const table of database.tables) await table.clear();
    } else {
      const existingShipments = await database.shipments.toArray();
      const existingIds = new Set(existingShipments.map((row) => row.id));
      const existingRefs = new Set(existingShipments.map((row) => row.localReference));
      const skipIds = new Set(snapshot.tables.shipments
        .filter((row) => existingIds.has(row.id) || existingRefs.has(row.localReference))
        .map((row) => row.id));
      skippedShipments = skipIds.size;
      restoredShipments = shipmentIds.length - skippedShipments;
      for (const shipment of snapshot.tables.shipments) {
        if (!skipIds.has(shipment.id) && existingRefs.has(shipment.localReference)) throw new Error('تعارض مرجع محلي أثناء الدمج.');
      }
      for (const tableName of TABLE_NAMES) {
        const table = database.table(tableName);
        const rows = rowsByTable[tableName] as Array<Record<string, unknown>>;
        if (tableName === 'applicationSettings') {
          const existing = new Set((await table.toArray()).map((row: Record<string, unknown>) => row.key));
          const filtered = rows.filter((row) => !existing.has(row.key));
          if (filtered.length) await table.bulkAdd(filtered);
          continue;
        }
        if (tableName === 'importHistory' || tableName === 'auditLogs') {
          const existing = new Set((await table.toArray()).map((row: Record<string, unknown>) => row.id));
          const filtered = rows.filter((row) => !existing.has(row.id) && (!row.shipmentId || !skipIds.has(String(row.shipmentId))) && (!row.entityId || !skipIds.has(String(row.entityId))));
          if (filtered.length) await table.bulkAdd(filtered);
          continue;
        }
        const filtered = tableName === 'shipments'
          ? rows.filter((row) => !skipIds.has(String(row.id ?? '')))
          : rows.filter((row) => !skipIds.has(String(row.shipmentId ?? '')));
        if (filtered.length) await table.bulkAdd(filtered);
      }
    }
    if (mode === 'replace') {
      for (const tableName of TABLE_NAMES) {
        const rows = rowsByTable[tableName];
        if (rows.length) await database.table(tableName).bulkAdd(rows);
      }
    }
  });
  return { restoredShipments, skippedShipments };
}

export async function getLocalIntegritySummary(): Promise<{ shipments: number; items: number; containers: number; certificates: number }> {
  const [shipments, items, containers, certificates] = await Promise.all([
    db.shipments.count(), db.shipmentItems.count(), db.containers.count(), db.releaseCertificates.count(),
  ]);
  return { shipments, items, containers, certificates };
}

export function initialWorkflowStatus(shipment: ShipmentRecord): WorkflowStatus {
  return shipment.workflowStatus ?? 'draft';
}

export function getRegistrationSnapshotHash(aggregate: ShipmentAggregate): string {
  return registrationFingerprint(aggregate);
}
