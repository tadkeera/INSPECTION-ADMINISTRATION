import type {
  AuditLog, ContainerInspectionRecord, FieldInspectionRecord, ImportHistory, ItemInspectionRecord,
  LaboratoryResult, ShipmentRecord, ShipmentItem, TransportPermit, WarehouseInspectionRecord,
} from '../../domain/types';
import {
  DEFAULT_REPORT_FILTERS, REPORT_DATE_SOURCES, REPORT_FILTER_FIELDS, REPORT_FILTER_PROFILES,
  type ReportFilterFieldDefinition, type ReportFilterFieldId, type ReportFilterProfileDefinition,
  type ReportFilterProfileId, type ReportFilters, type ReportRowByTable, type ReportSourceRef,
  type ReportTableName,
} from './reportTypes';
import {
  createReportSourceRef, getReportRowShipmentId, getReportRowsForShipment, getReportTableRows,
} from './reportQueries';
import type { ReportDataset } from './reportTypes';

export interface FilteredReportRows<T extends ReportTableName> {
  table: T;
  records: readonly ReportRowByTable[T][];
  sourceRefs: readonly ReportSourceRef[];
  appliedFilters: ReportFilters;
  profile: ReportFilterProfileId;
}

export class ReportFilterValidationError extends Error {
  readonly invalidFilterIds: readonly ReportFilterFieldId[];

  constructor(invalidFilterIds: readonly ReportFilterFieldId[], message: string) {
    super(message);
    this.name = 'ReportFilterValidationError';
    this.invalidFilterIds = invalidFilterIds;
  }
}

export function getReportFilterProfile(profileId: ReportFilterProfileId): ReportFilterProfileDefinition {
  const profile = REPORT_FILTER_PROFILES.find((candidate) => candidate.id === profileId);
  if (!profile) throw new Error(`ملف التصفية «${profileId}» غير معروف.`);
  return profile;
}

export function getReportFilterFields(profileId: ReportFilterProfileId): readonly ReportFilterFieldDefinition[] {
  const profile = getReportFilterProfile(profileId);
  return profile.fields.map((fieldId) => {
    const definition = REPORT_FILTER_FIELDS.find((field) => field.id === fieldId);
    if (!definition) throw new Error(`تعريف المرشح «${fieldId}» مفقود.`);
    return definition;
  });
}

export function getReportDateSourceOptions(profileId: ReportFilterProfileId) {
  const allowed = new Set(getReportFilterProfile(profileId).dateSources);
  return REPORT_DATE_SOURCES.filter((source) => allowed.has(source.id));
}

export function normalizeReportFilters(filters: Partial<ReportFilters> = {}): ReportFilters {
  return { ...DEFAULT_REPORT_FILTERS, ...filters, dateRange: filters.dateRange ?? null };
}

export function getActiveReportFilterIds(filtersInput: Partial<ReportFilters> = {}): ReportFilterFieldId[] {
  const filters = normalizeReportFilters(filtersInput);
  const active: ReportFilterFieldId[] = [];
  if (filters.search.trim()) active.push('search');
  if (filters.dateRange) active.push('dateRange');
  if (filters.department !== 'all') active.push('department');
  if (filters.workflowStatus !== 'all') active.push('workflowStatus');
  if (filters.entity.trim()) active.push('entity');
  if (filters.supplier.trim()) active.push('supplier');
  if (filters.countryOfOrigin.trim()) active.push('countryOfOrigin');
  if (filters.portOfDischarge.trim()) active.push('portOfDischarge');
  if (filters.inspector.trim()) active.push('inspector');
  if (filters.inspectionStatus !== 'all') active.push('inspectionStatus');
  if (filters.sealStatus !== 'all') active.push('sealStatus');
  if (filters.temperatureStatus !== 'all') active.push('temperatureStatus');
  if (filters.warehouseContext !== 'all') active.push('warehouseContext');
  if (filters.receiptStatus !== 'all') active.push('receiptStatus');
  if (filters.storageStatus !== 'all') active.push('storageStatus');
  if (filters.laboratoryStatus !== 'all') active.push('laboratoryStatus');
  if (filters.evaluationType !== 'all') active.push('evaluationType');
  if (filters.batchNo.trim()) active.push('batchNo');
  if (filters.itemName.trim()) active.push('itemName');
  if (filters.permitDestination.trim()) active.push('permitDestination');
  if (filters.auditEventType.trim()) active.push('auditEventType');
  if (filters.importStatus !== 'all') active.push('importStatus');
  return active;
}

export function validateReportFilters(
  filtersInput: Partial<ReportFilters>,
  profileId: ReportFilterProfileId,
): ReportFilters {
  const filters = normalizeReportFilters(filtersInput);
  const profile = getReportFilterProfile(profileId);
  const allowed = new Set(profile.fields);
  const invalid = getActiveReportFilterIds(filters).filter((id) => !allowed.has(id));
  if (filters.dateRange && !profile.dateSources.includes(filters.dateRange.source)) invalid.push('dateRange');
  if (invalid.length) {
    const labels = [...new Set(invalid)].map((id) => REPORT_FILTER_FIELDS.find((field) => field.id === id)?.label ?? 'الفترة الزمنية');
    throw new ReportFilterValidationError([...new Set(invalid)], `مرشحات غير متاحة في تقرير ${profile.label}: ${labels.join('، ')}.`);
  }
  if ((filters.dateRange?.from && !isCalendarDate(filters.dateRange.from))
    || (filters.dateRange?.to && !isCalendarDate(filters.dateRange.to))) {
    throw new ReportFilterValidationError(['dateRange'], 'يجب إدخال تاريخ صالح بصيغة سنة-شهر-يوم.');
  }
  if (filters.dateRange?.from && filters.dateRange.to && filters.dateRange.from > filters.dateRange.to) {
    throw new ReportFilterValidationError(['dateRange'], 'بداية الفترة الزمنية يجب ألا تتجاوز نهايتها.');
  }
  return filters;
}

function normalizeSearch(value: string): string {
  return value.trim().toLocaleLowerCase();
}

function isCalendarDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  const candidate = new Date(Date.UTC(year, month - 1, day));
  return Number.isFinite(candidate.getTime()) && candidate.toISOString().slice(0, 10) === value;
}

function searchableText(value: unknown, output: string[], depth = 0): void {
  if (depth > 2 || value === null || value === undefined) return;
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
    output.push(String(value));
    return;
  }
  if (Array.isArray(value)) {
    for (const entry of value) searchableText(entry, output, depth + 1);
    return;
  }
  if (typeof value === 'object' && !(value instanceof Blob)) {
    for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
      if (key === 'blob' || key === 'value') continue;
      searchableText(entry, output, depth + 1);
    }
  }
}

function rowSearchMatches(
  table: ReportTableName,
  row: ReportRowByTable[ReportTableName],
  shipment: ShipmentRecord | undefined,
  dataset: ReportDataset,
  term: string,
): boolean {
  if (!term) return true;
  const values: string[] = [];
  searchableText(row, values);
  if (shipment && table !== 'shipments') searchableText(shipment, values);
  const itemId = 'itemId' in row ? row.itemId : undefined;
  if (itemId) {
    const item = dataset.relations.itemsById.get(itemId);
    if (item) searchableText(item, values);
  }
  const containerId = 'containerId' in row ? row.containerId : undefined;
  if (containerId) {
    const container = dataset.relations.containersById.get(containerId);
    if (container) searchableText(container, values);
  }
  return values.some((value) => normalizeSearch(value).includes(term));
}

function matchesContains(value: string | null | undefined, expected: string): boolean {
  if (!expected.trim()) return true;
  return normalizeSearch(value ?? '').includes(normalizeSearch(expected));
}

function getReportItems(
  table: ReportTableName,
  row: ReportRowByTable[ReportTableName],
  shipmentId: string | undefined,
  dataset: ReportDataset,
): readonly ShipmentItem[] {
  if (table === 'shipmentItems') return [row as ShipmentItem];
  if ('itemId' in row) {
    const item = dataset.relations.itemsById.get(row.itemId);
    return item ? [item] : [];
  }
  if (!shipmentId) return [];
  return dataset.relations.itemsByShipmentId.get(shipmentId) ?? [];
}

function itemInspectionRowsFor(
  itemId: string,
  table: ReportTableName,
  row: ReportRowByTable[ReportTableName],
  dataset: ReportDataset,
): readonly ItemInspectionRecord[] {
  if (table === 'itemInspections') return (row as ItemInspectionRecord).itemId === itemId ? [row as ItemInspectionRecord] : [];
  return dataset.relations.itemInspectionsByItemId.get(itemId) ?? [];
}

function laboratoryRowsFor(
  itemId: string,
  table: ReportTableName,
  row: ReportRowByTable[ReportTableName],
  dataset: ReportDataset,
): readonly LaboratoryResult[] {
  if (table === 'laboratoryResults') return (row as LaboratoryResult).itemId === itemId ? [row as LaboratoryResult] : [];
  return dataset.relations.laboratoryResultsByItemId.get(itemId) ?? [];
}

function permitRowsFor(
  itemId: string,
  table: ReportTableName,
  row: ReportRowByTable[ReportTableName],
  dataset: ReportDataset,
): readonly TransportPermit[] {
  if (table === 'transportPermits') return (row as TransportPermit).itemId === itemId ? [row as TransportPermit] : [];
  return dataset.relations.transportPermitsByItemId.get(itemId) ?? [];
}

function matchesItemFilters(
  item: ShipmentItem,
  table: ReportTableName,
  row: ReportRowByTable[ReportTableName],
  filters: ReportFilters,
  dataset: ReportDataset,
): boolean {
  if (!matchesContains(item.batchNo, filters.batchNo) || !matchesContains(item.itemName, filters.itemName)) return false;

  if (filters.inspectionStatus !== 'all') {
    const matches = itemInspectionRowsFor(item.id, table, row, dataset).some((inspection) => inspection.status === filters.inspectionStatus);
    if (!matches) return false;
  }
  if (filters.laboratoryStatus !== 'all' || filters.evaluationType !== 'all') {
    const matches = laboratoryRowsFor(item.id, table, row, dataset).some((result) =>
      (filters.laboratoryStatus === 'all' || result.status === filters.laboratoryStatus)
      && (filters.evaluationType === 'all' || result.evaluationType === filters.evaluationType));
    if (!matches) return false;
  }
  if (filters.permitDestination.trim()) {
    const matches = permitRowsFor(item.id, table, row, dataset).some((permit) => matchesContains(permit.destination, filters.permitDestination));
    if (!matches) return false;
  }
  return true;
}

function matchesBoolean(actual: boolean | null, expected: ReportFilters['receiptStatus']): boolean {
  if (expected === 'all') return true;
  if (actual === null) return expected === 'unknown';
  return actual ? expected === 'yes' : expected === 'no';
}

function getContainerInspections(
  table: ReportTableName,
  row: ReportRowByTable[ReportTableName],
  shipmentId: string | undefined,
  dataset: ReportDataset,
): readonly ContainerInspectionRecord[] {
  if (table === 'containerInspections') return [row as ContainerInspectionRecord];
  if (!shipmentId) return [];
  return dataset.relations.containerInspectionsByShipmentId.get(shipmentId) ?? [];
}

function getWarehouseInspection(
  table: ReportTableName,
  row: ReportRowByTable[ReportTableName],
  shipmentId: string | undefined,
  dataset: ReportDataset,
): WarehouseInspectionRecord | undefined {
  if (table === 'warehouseInspections') return row as WarehouseInspectionRecord;
  return shipmentId ? dataset.relations.warehouseInspectionsByShipmentId.get(shipmentId) : undefined;
}

function matchesShipmentFields(shipment: ShipmentRecord | undefined, filters: ReportFilters): boolean {
  if (filters.entity.trim() && !matchesContains(shipment?.entityName, filters.entity)) return false;
  if (filters.supplier.trim() && !matchesContains(shipment?.supplierName, filters.supplier)) return false;
  if (filters.countryOfOrigin.trim() && !matchesContains(shipment?.countryOfOrigin, filters.countryOfOrigin)) return false;
  if (filters.portOfDischarge.trim() && !matchesContains(shipment?.portOfDischarge, filters.portOfDischarge)) return false;
  return true;
}

function dateOnly(value: unknown): string | null {
  if (typeof value !== 'string' || !value.trim()) return null;
  const text = value.trim();
  const datePrefix = text.match(/^\d{4}-\d{2}-\d{2}/)?.[0];
  if (datePrefix) return isCalendarDate(datePrefix) ? datePrefix : null;
  const parsed = Date.parse(text);
  return Number.isNaN(parsed) ? null : new Date(parsed).toISOString().slice(0, 10);
}

function hasItemFilter(filters: ReportFilters): boolean {
  return Boolean(filters.batchNo.trim() || filters.itemName.trim() || filters.inspectionStatus !== 'all'
    || filters.laboratoryStatus !== 'all' || filters.evaluationType !== 'all' || filters.permitDestination.trim());
}

function rowsForDateFilter(
  dataset: ReportDataset,
  targetTable: ReportTableName,
  targetRow: ReportRowByTable[ReportTableName],
  sourceTable: ReportTableName,
  shipmentId: string | undefined,
  filters: ReportFilters,
): readonly Record<string, unknown>[] {
  if (sourceTable === targetTable) return [targetRow as Record<string, unknown>];
  if (!shipmentId) return [];
  let sourceRows = getReportRowsForShipment(dataset, sourceTable, shipmentId) as readonly Record<string, unknown>[];

  if (sourceTable === 'sampleRecords' && 'sampleId' in targetRow && (targetRow as { sampleId?: string | null }).sampleId) {
    const sampleId = (targetRow as { sampleId: string }).sampleId;
    sourceRows = sourceRows.filter((source) => source.id === sampleId);
  }
  if (sourceTable === 'containers' && 'containerId' in targetRow && (targetRow as { containerId?: string | null }).containerId) {
    const containerId = (targetRow as { containerId: string }).containerId;
    sourceRows = sourceRows.filter((source) => source.id === containerId);
  }

  if (hasItemFilter(filters) && ['shipmentItems', 'itemInspections', 'sampleRecords', 'custodyEvents', 'laboratoryResults', 'transportPermits'].includes(sourceTable)) {
    const matchingItemIds = new Set(getReportItems(targetTable, targetRow, shipmentId, dataset)
      .filter((item) => matchesItemFilters(item, targetTable, targetRow, filters, dataset))
      .map((item) => item.id));
    if (sourceTable === 'shipmentItems') return sourceRows.filter((source) => matchingItemIds.has(String(source.id)));
    if (sourceTable === 'itemInspections') {
      return sourceRows.filter((source) => matchingItemIds.has(String(source.itemId))
        && (filters.inspectionStatus === 'all' || source.status === filters.inspectionStatus));
    }
    if (sourceTable === 'laboratoryResults') {
      return sourceRows.filter((source) => matchingItemIds.has(String(source.itemId))
        && (filters.laboratoryStatus === 'all' || source.status === filters.laboratoryStatus)
        && (filters.evaluationType === 'all' || source.evaluationType === filters.evaluationType));
    }
    if (sourceTable === 'transportPermits') {
      return sourceRows.filter((source) => matchingItemIds.has(String(source.itemId))
        && matchesContains(String(source.destination ?? ''), filters.permitDestination));
    }
    const sampleIds = new Set([...matchingItemIds].flatMap((itemId) => (dataset.relations.samplesByItemId.get(itemId) ?? []).map((sample) => sample.id)));
    if (sourceTable === 'sampleRecords') return sourceRows.filter((source) => matchingItemIds.has(String(source.itemId)) && (!('sampleId' in targetRow) || sampleIds.has(String(source.id))));
    return sourceRows.filter((source) => sampleIds.has(String(source.sampleId)));
  }
  if (sourceTable === 'shipmentItems' && 'itemId' in targetRow) {
    const itemId = (targetRow as { itemId: string }).itemId;
    return sourceRows.filter((source) => source.id === itemId);
  }
  return sourceRows;
}

function matchesDateRange(
  table: ReportTableName,
  row: ReportRowByTable[ReportTableName],
  shipmentId: string | undefined,
  filters: ReportFilters,
  dataset: ReportDataset,
): boolean {
  const range = filters.dateRange;
  if (!range) return true;
  const source = REPORT_DATE_SOURCES.find((candidate) => candidate.id === range.source);
  if (!source) return false;
  const sourceRows = rowsForDateFilter(dataset, table, row, source.table, shipmentId, filters);
  if (!sourceRows.length) return false;
  return sourceRows.some((sourceRow) => {
    const day = dateOnly(sourceRow[source.field]);
    if (!day) return false;
    if (range.from && day < range.from) return false;
    if (range.to && day > range.to) return false;
    return true;
  });
}

function matchesSpecializedFilters(
  table: ReportTableName,
  row: ReportRowByTable[ReportTableName],
  shipmentId: string | undefined,
  filters: ReportFilters,
  dataset: ReportDataset,
): boolean {
  if (filters.inspector.trim()) {
    const inspection: FieldInspectionRecord | undefined = table === 'fieldInspections'
      ? row as FieldInspectionRecord
      : shipmentId ? dataset.relations.fieldInspectionsByShipmentId.get(shipmentId) : undefined;
    if (!matchesContains(inspection?.inspectorName, filters.inspector) && !matchesContains(inspection?.representativeName, filters.inspector)) return false;
  }

  if (filters.sealStatus !== 'all' || filters.temperatureStatus !== 'all') {
    const matches = getContainerInspections(table, row, shipmentId, dataset).some((inspection) =>
      (filters.sealStatus === 'all' || inspection.sealStatus === filters.sealStatus)
      && (filters.temperatureStatus === 'all' || inspection.temperatureStatus === filters.temperatureStatus));
    if (!matches) return false;
  }

  if (filters.warehouseContext !== 'all' || filters.receiptStatus !== 'all' || filters.storageStatus !== 'all') {
    const inspection = getWarehouseInspection(table, row, shipmentId, dataset);
    if (!inspection) return false;
    if (filters.warehouseContext !== 'all' && inspection.context !== filters.warehouseContext) return false;
    if (!matchesBoolean(inspection.receiptConfirmed, filters.receiptStatus)) return false;
    if (!matchesBoolean(inspection.storageCompliant, filters.storageStatus)) return false;
  }

  if (filters.batchNo.trim() || filters.itemName.trim() || filters.inspectionStatus !== 'all'
    || filters.laboratoryStatus !== 'all' || filters.evaluationType !== 'all' || filters.permitDestination.trim()) {
    const items = getReportItems(table, row, shipmentId, dataset);
    if (!items.some((item) => matchesItemFilters(item, table, row, filters, dataset))) return false;
  }

  if (filters.auditEventType.trim()) {
    const logs = table === 'auditLogs'
      ? [row as AuditLog]
      : shipmentId ? dataset.relations.auditLogsByShipmentId.get(shipmentId) ?? [] : [];
    if (!logs.some((log) => matchesContains(log.action, filters.auditEventType) || matchesContains(log.entityType, filters.auditEventType))) return false;
  }

  if (filters.importStatus !== 'all') {
    if (table !== 'importHistory' || (row as ImportHistory).status !== filters.importStatus) return false;
  }
  return true;
}

function matchesDepartment(
  table: ReportTableName,
  row: ReportRowByTable[ReportTableName],
  shipment: ShipmentRecord | undefined,
  department: ReportFilters['department'],
): boolean {
  if (department === 'all') return true;
  if (table === 'importHistory') return (row as ImportHistory).department === department;
  return shipment?.department === department;
}

/** Filter any table in memory using the same validated filter model and its context-specific profile. */
export function filterReportTable<T extends ReportTableName>(
  dataset: ReportDataset,
  table: T,
  filtersInput: Partial<ReportFilters> = {},
  profileId: ReportFilterProfileId = 'executive',
): FilteredReportRows<T> {
  const filters = validateReportFilters(filtersInput, profileId);
  const searchTerm = normalizeSearch(filters.search);
  const records = getReportTableRows(dataset, table).filter((record) => {
    const row = record as ReportRowByTable[ReportTableName];
    const shipmentId = getReportRowShipmentId(dataset, table, row);
    const shipment = shipmentId ? dataset.relations.shipmentsById.get(shipmentId) : undefined;

    if (!matchesDepartment(table, row, shipment, filters.department)) return false;
    if (filters.workflowStatus !== 'all' && shipment?.workflowStatus !== filters.workflowStatus) return false;
    if (!matchesShipmentFields(shipment, filters)) return false;
    if (!matchesDateRange(table, row, shipmentId, filters, dataset)) return false;
    if (!rowSearchMatches(table, row, shipment, dataset, searchTerm)) return false;
    if (!matchesSpecializedFilters(table, row, shipmentId, filters, dataset)) return false;
    return true;
  });
  return {
    table,
    records,
    sourceRefs: records.map((row) => createReportSourceRef(table, row)),
    appliedFilters: filters,
    profile: profileId,
  };
}
