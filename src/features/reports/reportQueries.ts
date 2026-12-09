import type { InspectionDatabase } from '../../db/database';
import { db } from '../../db/database';
import type {
  ApplicationSetting, AuditLog, ContainerInspectionRecord, ContainerRecord, CustodyEvent,
  FieldInspectionRecord, ImportHistory, ItemInspectionRecord, LaboratoryResult, ReleaseCertificate,
  SampleRecord, ShipmentItem, ShipmentRecord, ShippingDocument, TransportPermit, WarehouseInspectionRecord,
} from '../../domain/types';
import {
  REPORT_SOURCE_CATALOG, REPORT_TABLE_NAMES,
  type ApplicationSettingMetadata, type ReportAnyTableRecord, type ReportDataFinding,
  type ReportDataset, type ReportSourceRef, type ReportSourceRowSummary,
  type ReportTableData, type ReportTableName, type ReportTableSummary, type ReportRowByTable,
  type ShippingDocumentMetadata,
} from './reportTypes';

function settingValueKind(value: unknown): ApplicationSettingMetadata['valueKind'] {
  if (value === null) return 'null';
  if (Array.isArray(value)) return 'array';
  switch (typeof value) {
    case 'undefined': return 'undefined';
    case 'boolean': return 'boolean';
    case 'number': return 'number';
    case 'string': return 'string';
    case 'object': return 'object';
    default: return 'undefined';
  }
}

function redactApplicationSetting(setting: ApplicationSetting): ApplicationSettingMetadata {
  return { key: setting.key, updatedAt: setting.updatedAt, valueKind: settingValueKind(setting.value) };
}

function redactShippingDocument(document: ShippingDocument): ShippingDocumentMetadata {
  const { blob: _blob, ...metadata } = document;
  return metadata;
}

type TableRow<T extends ReportTableName> = ReportRowByTable[T];

export function getReportTableRows<T extends ReportTableName>(dataset: ReportDataset, table: T): readonly TableRow<T>[] {
  return dataset.tables[table] as readonly TableRow<T>[];
}

export function reportSourceRefKey(ref: Pick<ReportSourceRef, 'table' | 'key'>): string {
  return JSON.stringify([ref.table, ref.key]);
}

export function createReportSourceRef<T extends ReportTableName>(table: T, row: TableRow<T>): ReportSourceRef {
  switch (table) {
    case 'shipments': {
      const record = row as ShipmentRecord;
      return { table, key: record.id, shipmentId: record.id };
    }
    case 'containers': {
      const record = row as ContainerRecord;
      return { table, key: record.id, shipmentId: record.shipmentId, containerId: record.id };
    }
    case 'shipmentItems': {
      const record = row as ShipmentItem;
      return { table, key: record.id, shipmentId: record.shipmentId, itemId: record.id, ...(record.containerId ? { containerId: record.containerId } : {}) };
    }
    case 'fieldInspections': {
      const record = row as FieldInspectionRecord;
      return { table, key: record.shipmentId, shipmentId: record.shipmentId };
    }
    case 'containerInspections': {
      const record = row as ContainerInspectionRecord;
      return { table, key: record.id, shipmentId: record.shipmentId, containerId: record.containerId };
    }
    case 'itemInspections': {
      const record = row as ItemInspectionRecord;
      return { table, key: record.id, shipmentId: record.shipmentId, itemId: record.itemId };
    }
    case 'warehouseInspections': {
      const record = row as WarehouseInspectionRecord;
      return { table, key: record.shipmentId, shipmentId: record.shipmentId };
    }
    case 'sampleRecords': {
      const record = row as SampleRecord;
      return { table, key: record.id, shipmentId: record.shipmentId, itemId: record.itemId, sampleId: record.id };
    }
    case 'custodyEvents': {
      const record = row as CustodyEvent;
      return { table, key: record.id, shipmentId: record.shipmentId, sampleId: record.sampleId };
    }
    case 'laboratoryResults': {
      const record = row as LaboratoryResult;
      return { table, key: record.id, shipmentId: record.shipmentId, itemId: record.itemId, ...(record.sampleId ? { sampleId: record.sampleId } : {}) };
    }
    case 'releaseCertificates': {
      const record = row as ReleaseCertificate;
      return { table, key: record.id, shipmentId: record.shipmentId };
    }
    case 'transportPermits': {
      const record = row as TransportPermit;
      return { table, key: record.id, shipmentId: record.shipmentId, itemId: record.itemId };
    }
    case 'shippingDocuments': {
      const record = row as ShippingDocumentMetadata;
      return { table, key: record.id, shipmentId: record.shipmentId };
    }
    case 'auditLogs': {
      const record = row as AuditLog;
      return { table, key: record.id, entityType: record.entityType, entityId: record.entityId };
    }
    case 'applicationSettings': {
      const record = row as ApplicationSettingMetadata;
      return { table, key: record.key };
    }
    case 'importHistory': {
      const record = row as ImportHistory;
      return { table, key: record.id };
    }
    default: throw new Error(`جدول تقارير غير مدعوم: ${String(table)}`);
  }
}

function groupRows<K extends string, T>(rows: readonly T[], keyFor: (row: T) => K | null | undefined): Map<K, T[]> {
  const grouped = new Map<K, T[]>();
  for (const row of rows) {
    const key = keyFor(row);
    if (key === null || key === undefined || key === '') continue;
    const bucket = grouped.get(key);
    if (bucket) bucket.push(row);
    else grouped.set(key, [row]);
  }
  return grouped;
}

function indexRows<T>(rows: readonly T[], keyFor: (row: T) => string): Map<string, T> {
  const indexed = new Map<string, T>();
  for (const row of rows) indexed.set(keyFor(row), row);
  return indexed;
}

function getPrimaryKey(table: ReportTableName, row: ReportAnyTableRecord): string {
  switch (table) {
    case 'fieldInspections': return (row as FieldInspectionRecord).shipmentId;
    case 'warehouseInspections': return (row as WarehouseInspectionRecord).shipmentId;
    case 'applicationSettings': return (row as ApplicationSettingMetadata).key;
    default: return (row as { id: string }).id;
  }
}

const auditEntityAliases: Readonly<Record<string, ReportTableName>> = {
  shipment: 'shipments', shipments: 'shipments',
  container: 'containers', containers: 'containers',
  item: 'shipmentItems', shipmentitem: 'shipmentItems', shipmentitems: 'shipmentItems',
  fieldinspection: 'fieldInspections', fieldinspections: 'fieldInspections',
  containerinspection: 'containerInspections', containerinspections: 'containerInspections',
  iteminspection: 'itemInspections', iteminspections: 'itemInspections',
  warehouseinspection: 'warehouseInspections', warehouseinspections: 'warehouseInspections',
  sample: 'sampleRecords', samplerecord: 'sampleRecords', samplerecords: 'sampleRecords',
  custodyevent: 'custodyEvents', custodyevents: 'custodyEvents',
  laboratoryresult: 'laboratoryResults', laboratoryresults: 'laboratoryResults',
  releasecertificate: 'releaseCertificates', releasecertificates: 'releaseCertificates',
  transportpermit: 'transportPermits', transportpermits: 'transportPermits',
  shippingdocument: 'shippingDocuments', shippingdocuments: 'shippingDocuments',
  import: 'importHistory', importhistory: 'importHistory',
  setting: 'applicationSettings', applicationsetting: 'applicationSettings', applicationsettings: 'applicationSettings',
};

function normalizeEntityType(value: string): string {
  return value.trim().toLowerCase().replace(/[\s_-]/g, '');
}

function findAuditTargetTable(entityType: string): ReportTableName | undefined {
  return auditEntityAliases[normalizeEntityType(entityType)];
}

function findAuditTargetKey(table: ReportTableName, entityId: string, indexes: ReadonlyMap<ReportTableName, ReadonlyMap<string, ReportAnyTableRecord>>): ReportAnyTableRecord | undefined {
  return indexes.get(table)?.get(entityId);
}

function getShipmentIdForRecord(table: ReportTableName, row: ReportAnyTableRecord): string | undefined {
  switch (table) {
    case 'shipments': return (row as ShipmentRecord).id;
    case 'containers': return (row as ContainerRecord).shipmentId;
    case 'shipmentItems': return (row as ShipmentItem).shipmentId;
    case 'fieldInspections': return (row as FieldInspectionRecord).shipmentId;
    case 'containerInspections': return (row as ContainerInspectionRecord).shipmentId;
    case 'itemInspections': return (row as ItemInspectionRecord).shipmentId;
    case 'warehouseInspections': return (row as WarehouseInspectionRecord).shipmentId;
    case 'sampleRecords': return (row as SampleRecord).shipmentId;
    case 'custodyEvents': return (row as CustodyEvent).shipmentId;
    case 'laboratoryResults': return (row as LaboratoryResult).shipmentId;
    case 'releaseCertificates': return (row as ReleaseCertificate).shipmentId;
    case 'transportPermits': return (row as TransportPermit).shipmentId;
    case 'shippingDocuments': return (row as ShippingDocumentMetadata).shipmentId;
    case 'auditLogs': return undefined;
    case 'applicationSettings':
    case 'importHistory': return undefined;
  }
}

function auditShipmentId(
  entry: AuditLog,
  indexes: ReadonlyMap<ReportTableName, ReadonlyMap<string, ReportAnyTableRecord>>,
  shipmentsById: ReadonlyMap<string, ShipmentRecord>,
): string | undefined {
  const targetTable = findAuditTargetTable(entry.entityType);
  if (!targetTable) return undefined;
  const target = findAuditTargetKey(targetTable, entry.entityId, indexes);
  if (!target) return undefined;
  const shipmentId = getShipmentIdForRecord(targetTable, target);
  return shipmentId && shipmentsById.has(shipmentId) ? shipmentId : undefined;
}

function createIndexes(tables: ReportTableData): Map<ReportTableName, Map<string, ReportAnyTableRecord>> {
  const indexes = new Map<ReportTableName, Map<string, ReportAnyTableRecord>>();
  for (const table of REPORT_TABLE_NAMES) {
    const rows = tables[table] as readonly ReportAnyTableRecord[];
    indexes.set(table, indexRows(rows, (row) => getPrimaryKey(table, row)));
  }
  return indexes;
}

function collectFindings(tables: ReportTableData): ReportDataFinding[] {
  const findings: ReportDataFinding[] = [];
  const shipmentById = indexRows(tables.shipments, (row) => row.id);
  const containerById = indexRows(tables.containers, (row) => row.id);
  const itemById = indexRows(tables.shipmentItems, (row) => row.id);
  const sampleById = indexRows(tables.sampleRecords, (row) => row.id);
  const auditIndexes = createIndexes(tables);

  const broken = (
    table: ReportTableName,
    recordKey: string,
    relatedTable: ReportTableName,
    relatedKey: string,
    code: string,
    message: string,
  ) => findings.push({ kind: 'broken-link', severity: 'error', table, recordKey, relatedTable, relatedKey, code, message });

  for (const row of tables.containers) {
    if (!shipmentById.has(row.shipmentId)) broken('containers', row.id, 'shipments', row.shipmentId, 'container.shipment.missing', 'الحاوية تشير إلى معاملة غير موجودة.');
  }
  for (const row of tables.shipmentItems) {
    if (!shipmentById.has(row.shipmentId)) broken('shipmentItems', row.id, 'shipments', row.shipmentId, 'item.shipment.missing', 'الصنف يشير إلى معاملة غير موجودة.');
    if (row.containerId) {
      const container = containerById.get(row.containerId);
      if (!container) broken('shipmentItems', row.id, 'containers', row.containerId, 'item.container.missing', 'الصنف يشير إلى حاوية غير موجودة.');
      else if (container.shipmentId !== row.shipmentId) broken('shipmentItems', row.id, 'containers', row.containerId, 'item.container.cross-shipment', 'الصنف والحاوية مرتبطان بمعاملتين مختلفتين.');
    }
  }
  for (const row of tables.fieldInspections) {
    if (!shipmentById.has(row.shipmentId)) broken('fieldInspections', row.shipmentId, 'shipments', row.shipmentId, 'fieldInspection.shipment.missing', 'محضر التفتيش الميداني يشير إلى معاملة غير موجودة.');
  }
  for (const row of tables.containerInspections) {
    if (!shipmentById.has(row.shipmentId)) broken('containerInspections', row.id, 'shipments', row.shipmentId, 'containerInspection.shipment.missing', 'فحص الحاوية يشير إلى معاملة غير موجودة.');
    const container = containerById.get(row.containerId);
    if (!container) broken('containerInspections', row.id, 'containers', row.containerId, 'containerInspection.container.missing', 'فحص الحاوية يشير إلى حاوية غير موجودة.');
    else if (container.shipmentId !== row.shipmentId) broken('containerInspections', row.id, 'containers', row.containerId, 'containerInspection.container.cross-shipment', 'فحص الحاوية مرتبط بحاوية من معاملة أخرى.');
  }
  for (const row of tables.itemInspections) {
    if (!shipmentById.has(row.shipmentId)) broken('itemInspections', row.id, 'shipments', row.shipmentId, 'itemInspection.shipment.missing', 'فحص الصنف يشير إلى معاملة غير موجودة.');
    const item = itemById.get(row.itemId);
    if (!item) broken('itemInspections', row.id, 'shipmentItems', row.itemId, 'itemInspection.item.missing', 'فحص الصنف يشير إلى صنف غير موجود.');
    else if (item.shipmentId !== row.shipmentId) broken('itemInspections', row.id, 'shipmentItems', row.itemId, 'itemInspection.item.cross-shipment', 'فحص الصنف مرتبط بصنف من معاملة أخرى.');
  }
  for (const row of tables.warehouseInspections) {
    if (!shipmentById.has(row.shipmentId)) broken('warehouseInspections', row.shipmentId, 'shipments', row.shipmentId, 'warehouseInspection.shipment.missing', 'معاينة المستودع تشير إلى معاملة غير موجودة.');
  }
  for (const row of tables.sampleRecords) {
    if (!shipmentById.has(row.shipmentId)) broken('sampleRecords', row.id, 'shipments', row.shipmentId, 'sample.shipment.missing', 'العينة تشير إلى معاملة غير موجودة.');
    const item = itemById.get(row.itemId);
    if (!item) broken('sampleRecords', row.id, 'shipmentItems', row.itemId, 'sample.item.missing', 'العينة تشير إلى صنف غير موجود.');
    else if (item.shipmentId !== row.shipmentId) broken('sampleRecords', row.id, 'shipmentItems', row.itemId, 'sample.item.cross-shipment', 'العينة مرتبطة بصنف من معاملة أخرى.');
  }
  for (const row of tables.custodyEvents) {
    if (!shipmentById.has(row.shipmentId)) broken('custodyEvents', row.id, 'shipments', row.shipmentId, 'custody.shipment.missing', 'حدث الحيازة يشير إلى معاملة غير موجودة.');
    const sample = sampleById.get(row.sampleId);
    if (!sample) broken('custodyEvents', row.id, 'sampleRecords', row.sampleId, 'custody.sample.missing', 'حدث الحيازة يشير إلى عينة غير موجودة.');
    else if (sample.shipmentId !== row.shipmentId) broken('custodyEvents', row.id, 'sampleRecords', row.sampleId, 'custody.sample.cross-shipment', 'حدث الحيازة مرتبط بعينة من معاملة أخرى.');
  }
  for (const row of tables.laboratoryResults) {
    if (!shipmentById.has(row.shipmentId)) broken('laboratoryResults', row.id, 'shipments', row.shipmentId, 'lab.shipment.missing', 'النتيجة المخبرية تشير إلى معاملة غير موجودة.');
    const item = itemById.get(row.itemId);
    if (!item) broken('laboratoryResults', row.id, 'shipmentItems', row.itemId, 'lab.item.missing', 'النتيجة المخبرية تشير إلى صنف غير موجود.');
    else if (item.shipmentId !== row.shipmentId) broken('laboratoryResults', row.id, 'shipmentItems', row.itemId, 'lab.item.cross-shipment', 'النتيجة المخبرية مرتبطة بصنف من معاملة أخرى.');
    if (row.sampleId) {
      const sample = sampleById.get(row.sampleId);
      if (!sample) broken('laboratoryResults', row.id, 'sampleRecords', row.sampleId, 'lab.sample.missing', 'النتيجة المخبرية تشير إلى عينة غير موجودة.');
      else if (sample.shipmentId !== row.shipmentId || sample.itemId !== row.itemId) broken('laboratoryResults', row.id, 'sampleRecords', row.sampleId, 'lab.sample.mismatch', 'العينة المرتبطة بنتيجة المختبر لا تطابق المعاملة والصنف.');
    }
  }
  for (const row of tables.releaseCertificates) {
    if (!shipmentById.has(row.shipmentId)) broken('releaseCertificates', row.id, 'shipments', row.shipmentId, 'release.shipment.missing', 'سجل الإفراج المحلي يشير إلى معاملة غير موجودة.');
  }
  for (const row of tables.transportPermits) {
    if (!shipmentById.has(row.shipmentId)) broken('transportPermits', row.id, 'shipments', row.shipmentId, 'permit.shipment.missing', 'تصريح النقل المحلي يشير إلى معاملة غير موجودة.');
    const item = itemById.get(row.itemId);
    if (!item) broken('transportPermits', row.id, 'shipmentItems', row.itemId, 'permit.item.missing', 'تصريح النقل المحلي يشير إلى صنف غير موجود.');
    else if (item.shipmentId !== row.shipmentId) broken('transportPermits', row.id, 'shipmentItems', row.itemId, 'permit.item.cross-shipment', 'تصريح النقل المحلي مرتبط بصنف من معاملة أخرى.');
  }
  for (const row of tables.shippingDocuments) {
    if (!shipmentById.has(row.shipmentId)) broken('shippingDocuments', row.id, 'shipments', row.shipmentId, 'document.shipment.missing', 'المرفق يشير إلى معاملة غير موجودة.');
  }
  const fieldInspectionShipmentIds = new Set(tables.fieldInspections.map((row) => row.shipmentId));
  const warehouseInspectionShipmentIds = new Set(tables.warehouseInspections.map((row) => row.shipmentId));
  for (const row of tables.shipments) {
    if (!fieldInspectionShipmentIds.has(row.id)) {
      findings.push({ kind: 'missing-companion', severity: 'warning', table: 'shipments', recordKey: row.id, relatedTable: 'fieldInspections', relatedKey: row.id, code: 'shipment.fieldInspection.missing', message: 'لا يوجد سجل تفتيش ميداني مرتبط بهذه المعاملة.' });
    }
    if (!warehouseInspectionShipmentIds.has(row.id)) {
      findings.push({ kind: 'missing-companion', severity: 'warning', table: 'shipments', recordKey: row.id, relatedTable: 'warehouseInspections', relatedKey: row.id, code: 'shipment.warehouseInspection.missing', message: 'لا يوجد سجل معاينة مستودع مرتبط بهذه المعاملة.' });
    }
  }
  for (const row of tables.auditLogs) {
    const targetTable = findAuditTargetTable(row.entityType);
    if (!targetTable) {
      findings.push({ kind: 'unmapped-reference', severity: 'warning', table: 'auditLogs', recordKey: row.id, code: 'audit.entity.unmapped', message: `نوع الكيان «${row.entityType || 'غير محدد'}» غير مربوط بجدول معروف؛ لا يُعرض المرجع كارتباط سليم.` });
      continue;
    }
    if (!findAuditTargetKey(targetTable, row.entityId, auditIndexes)) {
      broken('auditLogs', row.id, targetTable, row.entityId, 'audit.entity.missing', 'حدث التدقيق يشير إلى سجل غير موجود في الجدول المرتبط.');
    }
  }
  return findings;
}

function buildRelations(tables: ReportTableData): ReportDataset['relations'] {
  const shipmentsById = indexRows(tables.shipments, (row) => row.id);
  const containersById = indexRows(tables.containers, (row) => row.id);
  const itemsById = indexRows(tables.shipmentItems, (row) => row.id);
  const samplesById = indexRows(tables.sampleRecords, (row) => row.id);
  const auditIndexes = createIndexes(tables);

  const auditLogsByShipmentId = new Map<string, AuditLog[]>();
  const auditShipmentIdByLogId = new Map<string, string>();
  for (const entry of tables.auditLogs) {
    const shipmentId = auditShipmentId(entry, auditIndexes, shipmentsById);
    if (!shipmentId) continue;
    auditShipmentIdByLogId.set(entry.id, shipmentId);
    const bucket = auditLogsByShipmentId.get(shipmentId);
    if (bucket) bucket.push(entry);
    else auditLogsByShipmentId.set(shipmentId, [entry]);
  }

  return {
    shipmentsById,
    containersById,
    itemsById,
    samplesById,
    shipmentsByDepartment: groupRows(tables.shipments, (row) => row.department),
    containersByShipmentId: groupRows(tables.containers, (row) => row.shipmentId),
    itemsByShipmentId: groupRows(tables.shipmentItems, (row) => row.shipmentId),
    fieldInspectionsByShipmentId: indexRows(tables.fieldInspections, (row) => row.shipmentId),
    containerInspectionsByShipmentId: groupRows(tables.containerInspections, (row) => row.shipmentId),
    containerInspectionsByContainerId: groupRows(tables.containerInspections, (row) => row.containerId),
    itemInspectionsByShipmentId: groupRows(tables.itemInspections, (row) => row.shipmentId),
    itemInspectionsByItemId: groupRows(tables.itemInspections, (row) => row.itemId),
    warehouseInspectionsByShipmentId: indexRows(tables.warehouseInspections, (row) => row.shipmentId),
    samplesByShipmentId: groupRows(tables.sampleRecords, (row) => row.shipmentId),
    samplesByItemId: groupRows(tables.sampleRecords, (row) => row.itemId),
    custodyEventsByShipmentId: groupRows(tables.custodyEvents, (row) => row.shipmentId),
    custodyEventsBySampleId: groupRows(tables.custodyEvents, (row) => row.sampleId),
    laboratoryResultsByShipmentId: groupRows(tables.laboratoryResults, (row) => row.shipmentId),
    laboratoryResultsByItemId: groupRows(tables.laboratoryResults, (row) => row.itemId),
    releaseCertificatesByShipmentId: groupRows(tables.releaseCertificates, (row) => row.shipmentId),
    transportPermitsByShipmentId: groupRows(tables.transportPermits, (row) => row.shipmentId),
    transportPermitsByItemId: groupRows(tables.transportPermits, (row) => row.itemId),
    shippingDocumentsByShipmentId: groupRows(tables.shippingDocuments, (row) => row.shipmentId),
    auditLogsByEntity: groupRows(tables.auditLogs, (row) => JSON.stringify([row.entityType, row.entityId])),
    auditLogsByShipmentId,
    auditShipmentIdByLogId,
  };
}

/** Read every v1 table in one Dexie readonly transaction; no per-shipment N+1 queries and no writes. */
export async function loadReportDataset(database: InspectionDatabase = db): Promise<ReportDataset> {
  const tableData = await database.transaction('r', database.tables, async () => {
    const [shipments, containers, shipmentItems, fieldInspections, containerInspections,
      itemInspections, warehouseInspections, sampleRecords, custodyEvents, laboratoryResults,
      releaseCertificates, transportPermits, shippingDocuments, auditLogs, applicationSettings, importHistory] = await Promise.all([
      database.shipments.toArray(),
      database.containers.toArray(),
      database.shipmentItems.toArray(),
      database.fieldInspections.toArray(),
      database.containerInspections.toArray(),
      database.itemInspections.toArray(),
      database.warehouseInspections.toArray(),
      database.sampleRecords.toArray(),
      database.custodyEvents.toArray(),
      database.laboratoryResults.toArray(),
      database.releaseCertificates.toArray(),
      database.transportPermits.toArray(),
      database.shippingDocuments.toArray(),
      database.auditLogs.toArray(),
      database.applicationSettings.toArray(),
      database.importHistory.toArray(),
    ]);
    return {
      shipments,
      containers,
      shipmentItems,
      fieldInspections,
      containerInspections,
      itemInspections,
      warehouseInspections,
      sampleRecords,
      custodyEvents,
      laboratoryResults,
      releaseCertificates,
      transportPermits,
      shippingDocuments: shippingDocuments.map(redactShippingDocument),
      auditLogs,
      applicationSettings: applicationSettings.map(redactApplicationSetting),
      importHistory,
    } satisfies ReportTableData;
  });
  return {
    capturedAt: new Date().toISOString(),
    tables: tableData,
    relations: buildRelations(tableData),
    findings: collectFindings(tableData),
  };
}

/** Resolve multiple drill-down references with a single pass per table instead of N lookups. */
export function resolveReportSourceRefs(
  dataset: ReportDataset,
  refs: readonly ReportSourceRef[],
): ReadonlyMap<string, ReportAnyTableRecord> {
  const wanted = new Map<ReportTableName, Set<string>>();
  for (const ref of refs) {
    const keys = wanted.get(ref.table) ?? new Set<string>();
    keys.add(ref.key);
    wanted.set(ref.table, keys);
  }
  const resolved = new Map<string, ReportAnyTableRecord>();
  for (const [table, keys] of wanted) {
    for (const row of getReportTableRows(dataset, table) as readonly ReportAnyTableRecord[]) {
      const key = getPrimaryKey(table, row);
      if (keys.has(key)) resolved.set(reportSourceRefKey({ table, key }), row);
    }
  }
  return resolved;
}

function indexFindings(dataset: ReportDataset): ReadonlyMap<string, readonly ReportDataFinding[]> {
  const indexed = new Map<string, ReportDataFinding[]>();
  for (const finding of dataset.findings) {
    const key = reportSourceRefKey({ table: finding.table, key: finding.recordKey });
    const bucket = indexed.get(key);
    if (bucket) bucket.push(finding);
    else indexed.set(key, [finding]);
  }
  return indexed;
}

function findingsForRef(indexed: ReadonlyMap<string, readonly ReportDataFinding[]>, ref: ReportSourceRef): readonly ReportDataFinding[] {
  return indexed.get(reportSourceRefKey(ref)) ?? [];
}

export function getReportRowShipmentId(dataset: ReportDataset, table: ReportTableName, row: ReportAnyTableRecord): string | undefined {
  if (table === 'shipments') return (row as ShipmentRecord).id;
  if (table === 'auditLogs') return dataset.relations.auditShipmentIdByLogId.get((row as AuditLog).id);
  return getShipmentIdForRecord(table, row);
}

/** Return the indexed rows associated with a shipment; this is a map lookup, not a per-row DB query. */
export function getReportRowsForShipment(dataset: ReportDataset, table: ReportTableName, shipmentId: string): readonly ReportAnyTableRecord[] {
  switch (table) {
    case 'shipments': {
      const row = dataset.relations.shipmentsById.get(shipmentId);
      return row ? [row] : [];
    }
    case 'containers': return dataset.relations.containersByShipmentId.get(shipmentId) ?? [];
    case 'shipmentItems': return dataset.relations.itemsByShipmentId.get(shipmentId) ?? [];
    case 'fieldInspections': {
      const row = dataset.relations.fieldInspectionsByShipmentId.get(shipmentId);
      return row ? [row] : [];
    }
    case 'containerInspections': return dataset.relations.containerInspectionsByShipmentId.get(shipmentId) ?? [];
    case 'itemInspections': return dataset.relations.itemInspectionsByShipmentId.get(shipmentId) ?? [];
    case 'warehouseInspections': {
      const row = dataset.relations.warehouseInspectionsByShipmentId.get(shipmentId);
      return row ? [row] : [];
    }
    case 'sampleRecords': return dataset.relations.samplesByShipmentId.get(shipmentId) ?? [];
    case 'custodyEvents': return dataset.relations.custodyEventsByShipmentId.get(shipmentId) ?? [];
    case 'laboratoryResults': return dataset.relations.laboratoryResultsByShipmentId.get(shipmentId) ?? [];
    case 'releaseCertificates': return dataset.relations.releaseCertificatesByShipmentId.get(shipmentId) ?? [];
    case 'transportPermits': return dataset.relations.transportPermitsByShipmentId.get(shipmentId) ?? [];
    case 'shippingDocuments': return dataset.relations.shippingDocumentsByShipmentId.get(shipmentId) ?? [];
    case 'auditLogs': return dataset.relations.auditLogsByShipmentId.get(shipmentId) ?? [];
    case 'applicationSettings':
    case 'importHistory': return [];
  }
}

function rowLabels(table: ReportTableName, row: ReportAnyTableRecord): { primaryLabel: string; secondaryLabel: string } {
  switch (table) {
    case 'shipments': {
      const record = row as ShipmentRecord;
      return { primaryLabel: record.localReference || record.id, secondaryLabel: record.entityName || record.externalReference || 'معاملة محلية' };
    }
    case 'containers': {
      const record = row as ContainerRecord;
      return { primaryLabel: record.containerNo || record.id, secondaryLabel: record.sealNo || record.containerType || 'حاوية' };
    }
    case 'shipmentItems': {
      const record = row as ShipmentItem;
      return { primaryLabel: record.itemName || record.materialCode || record.id, secondaryLabel: record.batchNo || record.invoiceNo || 'صنف' };
    }
    case 'fieldInspections': {
      const record = row as FieldInspectionRecord;
      return { primaryLabel: record.inspectorName || 'محضر تفتيش ميداني', secondaryLabel: record.shipmentId };
    }
    case 'containerInspections': {
      const record = row as ContainerInspectionRecord;
      return { primaryLabel: record.id, secondaryLabel: record.containerId };
    }
    case 'itemInspections': {
      const record = row as ItemInspectionRecord;
      return { primaryLabel: record.id, secondaryLabel: record.itemId };
    }
    case 'warehouseInspections': {
      const record = row as WarehouseInspectionRecord;
      return { primaryLabel: 'معاينة مستودع', secondaryLabel: record.arrivalDate || record.shipmentId };
    }
    case 'sampleRecords': {
      const record = row as SampleRecord;
      return { primaryLabel: record.sampleNo || record.barcode || record.id, secondaryLabel: record.itemId };
    }
    case 'custodyEvents': {
      const record = row as CustodyEvent;
      return { primaryLabel: record.occurredAt || record.id, secondaryLabel: `${record.fromName} ← ${record.toName}`.trim() };
    }
    case 'laboratoryResults': {
      const record = row as LaboratoryResult;
      return { primaryLabel: record.testReference || record.id, secondaryLabel: record.testDate || record.itemId };
    }
    case 'releaseCertificates': {
      const record = row as ReleaseCertificate;
      return { primaryLabel: record.certificateNo || record.id, secondaryLabel: record.createdAt };
    }
    case 'transportPermits': {
      const record = row as TransportPermit;
      return { primaryLabel: record.permitNo || record.id, secondaryLabel: record.destination };
    }
    case 'shippingDocuments': {
      const record = row as ShippingDocumentMetadata;
      return { primaryLabel: record.name || record.id, secondaryLabel: record.addedAt };
    }
    case 'auditLogs': {
      const record = row as AuditLog;
      return { primaryLabel: record.action, secondaryLabel: `${record.entityType}: ${record.entityId}` };
    }
    case 'applicationSettings': {
      const record = row as ApplicationSettingMetadata;
      return { primaryLabel: record.key, secondaryLabel: `قيمة مخفية · ${record.valueKind}` };
    }
    case 'importHistory': {
      const record = row as ImportHistory;
      return { primaryLabel: record.filename, secondaryLabel: `${record.status} · ${record.createdAt}` };
    }
  }
}

function relationshipStateForRef(
  dataset: ReportDataset,
  ref: ReportSourceRef,
  resolved: ReadonlyMap<string, ReportAnyTableRecord>,
  findingIndex: ReadonlyMap<string, readonly ReportDataFinding[]>,
  auditById: ReadonlyMap<string, AuditLog>,
): ReportSourceRowSummary['relationshipState'] {
  if (ref.table === 'shipments') return 'root';
  if (ref.table === 'applicationSettings' || ref.table === 'importHistory') return 'independent';
  const findings = findingsForRef(findingIndex, ref);
  if (findings.some((finding) => finding.kind === 'broken-link')) return 'broken';
  if (findings.some((finding) => finding.kind === 'unmapped-reference')) return 'unmapped';
  if (ref.table === 'auditLogs') {
    const log = auditById.get(ref.key);
    if (!log) return 'broken';
    const targetTable = findAuditTargetTable(log.entityType);
    if (!targetTable) return 'unmapped';
    const targetRef = { table: targetTable, key: log.entityId } as ReportSourceRef;
    const target = resolved.get(reportSourceRefKey(targetRef));
    if (!target) return 'broken';
    if (targetTable === 'applicationSettings' || targetTable === 'importHistory') return 'independent';
    if (findingsForRef(findingIndex, targetRef).some((finding) => finding.kind === 'broken-link')) return 'broken';
    const linkedShipmentId = getShipmentIdForRecord(targetTable, target);
    return linkedShipmentId && dataset.relations.shipmentsById.has(linkedShipmentId) ? 'linked' : 'broken';
  }
  return ref.shipmentId ? (dataset.relations.shipmentsById.has(ref.shipmentId) ? 'linked' : 'broken') : 'independent';
}

/** Build safe row-level drill-down views with one table pass per batch. Blob payloads and setting values are never exposed. */
export function describeReportSourceRefs(dataset: ReportDataset, refs: readonly ReportSourceRef[]): (ReportSourceRowSummary | null)[] {
  const auditById = new Map(dataset.tables.auditLogs.map((entry) => [entry.id, entry]));
  const relatedRefs: ReportSourceRef[] = [];
  for (const ref of refs) {
    if (ref.table !== 'auditLogs') continue;
    const entry = auditById.get(ref.key);
    const targetTable = entry ? findAuditTargetTable(entry.entityType) : undefined;
    if (entry && targetTable) relatedRefs.push({ table: targetTable, key: entry.entityId });
  }
  const resolved = resolveReportSourceRefs(dataset, [...refs, ...relatedRefs]);
  const findingIndex = indexFindings(dataset);
  return refs.map((ref) => {
    const row = resolved.get(reportSourceRefKey(ref));
    if (!row) return null;
    const labels = rowLabels(ref.table, row);
    const shipmentId = getReportRowShipmentId(dataset, ref.table, row);
    const shipment = shipmentId ? dataset.relations.shipmentsById.get(shipmentId) : undefined;
    const state = relationshipStateForRef(dataset, ref, resolved, findingIndex, auditById);
    return {
      sourceRef: ref,
      ...labels,
      relationshipLabel: shipment
        ? `المعاملة ${shipment.localReference || shipment.id}`
        : state === 'independent' ? 'سجل مستقل' : state === 'unmapped' ? 'مرجع غير محدد' : 'رابط غير سليم',
      relationshipState: state,
      ...(shipmentId ? { relatedShipmentId: shipmentId } : {}),
      findings: findingsForRef(findingIndex, ref),
    };
  });
}

/** Build a safe row-level drill-down view; use describeReportSourceRefs for a batch. */
export function describeReportSourceRef(dataset: ReportDataset, ref: ReportSourceRef): ReportSourceRowSummary | null {
  return describeReportSourceRefs(dataset, [ref])[0] ?? null;
}

export function summarizeReportTables(dataset: ReportDataset): ReportTableSummary[] {
  return REPORT_SOURCE_CATALOG.map((definition) => {
    const rows = getReportTableRows(dataset, definition.table);
    const findings = dataset.findings.filter((finding) => finding.table === definition.table || finding.relatedTable === definition.table);
    const affectedRows = new Set(dataset.findings.filter((finding) => finding.table === definition.table).map((finding) => finding.recordKey));
    return {
      table: definition.table,
      label: definition.label,
      area: definition.area,
      recordCount: rows.length,
      recordsWithFindings: affectedRows.size,
      findings,
    };
  });
}

export function isKnownReportTableName(value: string): value is ReportTableName {
  return (REPORT_TABLE_NAMES as readonly string[]).includes(value);
}
