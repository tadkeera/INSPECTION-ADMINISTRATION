import type {
  DepartmentId, ShipmentRecord, WorkflowStatus,
} from '../../domain/types';
import { DEPARTMENTS } from '../../domain/departments';
import { getCurrentDepartmentDisplayName } from '../../domain/departmentManagementRegistry';
import {
  type ReportAggregate, type ReportCountAggregate, type ReportDataFinding,
  type ReportDataset, type ReportSourceRef, type ReportSourceRefGroup,
  type ReportTableName, type ReportRowByTable,
} from './reportTypes';
import { REPORT_SOURCE_CATALOG, REPORT_TABLE_NAMES } from './reportTypes';
import {
  createReportSourceRef, getReportTableRows, resolveReportSourceRefs, reportSourceRefKey,
} from './reportQueries';

export const WORKFLOW_STATUS_LABELS: Readonly<Record<WorkflowStatus, string>> = {
  draft: 'مسودة',
  registration_complete: 'اكتمل التسجيل',
  field_complete: 'اكتمل التفتيش الميداني',
  warehouse_complete: 'اكتمل الوصول والاستلام',
  laboratory_complete: 'اكتمل المختبر/التقييم الفني',
  released_local: 'أُصدر سجل إفراج محلي',
  archived_local: 'أرشيف محلي',
};

export const DEPARTMENT_REPORT_LABELS: Readonly<Record<DepartmentId, string>> = {
  medicines: DEPARTMENTS.medicines.name,
  medical_supplies: DEPARTMENTS.medical_supplies.name,
  raw_materials: DEPARTMENTS.raw_materials.name,
  organizations: DEPARTMENTS.organizations.name,
};

export function getDepartmentReportLabel(department: DepartmentId): string {
  return getCurrentDepartmentDisplayName(department);
}

export function countReportTable<T extends ReportTableName>(
  dataset: ReportDataset,
  table: T,
  rows: readonly ReportRowByTable[T][] = getReportTableRows(dataset, table),
): ReportCountAggregate {
  const definition = REPORT_SOURCE_CATALOG.find((source) => source.table === table);
  return {
    id: `table.${table}.count`,
    label: `عدد ${definition?.label ?? table}`,
    value: rows.length,
    unit: 'سجل',
    sourceRefs: rows.map((row) => createReportSourceRef(table, row)),
  };
}

/** Build a per-table inventory; values remain separate by entity kind and never mix record units. */
export function countAllReportTables(dataset: ReportDataset): ReportCountAggregate[] {
  return REPORT_TABLE_NAMES.map((table) => countReportTable(dataset, table));
}

export interface GroupCountOptions<T extends ReportTableName> {
  table: T;
  rows?: readonly ReportRowByTable[T][];
  dimensionKey: string;
  dimensionLabel: string;
  getKey: (row: ReportRowByTable[T]) => string | null | undefined;
  getLabel?: (key: string) => string;
  unit?: string;
  missingKey?: string | null;
  missingLabel?: string;
}

export function groupReportRowsBy<T extends ReportTableName>(
  dataset: ReportDataset,
  options: GroupCountOptions<T>,
): ReportSourceRefGroup[] {
  const rows = options.rows ?? getReportTableRows(dataset, options.table);
  const groups = new Map<string, ReportRowByTable[T][]>();
  for (const row of rows) {
    const rawKey = options.getKey(row);
    const key = rawKey === null || rawKey === undefined || rawKey === ''
      ? options.missingKey ?? '__missing__'
      : rawKey;
    if (key === null) continue;
    const bucket = groups.get(key);
    if (bucket) bucket.push(row);
    else groups.set(key, [row]);
  }
  return [...groups.entries()].map(([key, groupRows]) => ({
    dimensionKey: key,
    dimensionLabel: options.dimensionLabel,
    label: key === '__missing__'
      ? options.missingLabel ?? 'غير محدد في السجلات'
      : options.getLabel?.(key) ?? key,
    value: groupRows.length,
    unit: options.unit ?? 'سجل',
    sourceRefs: groupRows.map((row) => createReportSourceRef(options.table, row)),
  })).sort((a, b) => b.value - a.value || a.label.localeCompare(b.label, 'ar'));
}

export function groupShipmentsByDepartment(
  dataset: ReportDataset,
  rows: readonly ShipmentRecord[] = dataset.tables.shipments,
): ReportSourceRefGroup[] {
  return groupReportRowsBy(dataset, {
    table: 'shipments', rows, dimensionKey: 'department', dimensionLabel: 'القسم',
    getKey: (row) => row.department,
    getLabel: (key) => getDepartmentReportLabel(key as DepartmentId),
    unit: 'معاملة',
  });
}

export function groupShipmentsByWorkflowStatus(
  dataset: ReportDataset,
  rows: readonly ShipmentRecord[] = dataset.tables.shipments,
): ReportSourceRefGroup[] {
  return groupReportRowsBy(dataset, {
    table: 'shipments', rows, dimensionKey: 'workflowStatus', dimensionLabel: 'حالة سير العمل',
    getKey: (row) => row.workflowStatus,
    getLabel: (key) => WORKFLOW_STATUS_LABELS[key as WorkflowStatus] ?? key,
    unit: 'معاملة',
  });
}

export function groupShipmentItemsByDepartment(
  dataset: ReportDataset,
  rows: readonly ReportRowByTable['shipmentItems'][] = dataset.tables.shipmentItems,
): ReportSourceRefGroup[] {
  return groupReportRowsBy(dataset, {
    table: 'shipmentItems', rows, dimensionKey: 'department', dimensionLabel: 'القسم',
    getKey: (item) => dataset.relations.shipmentsById.get(item.shipmentId)?.department ?? null,
    getLabel: (key) => getDepartmentReportLabel(key as DepartmentId),
    unit: 'صنف',
  });
}

/** Sum one explicit numeric measure; callers must supply its unit and the measure's source rows. */
export function sumReportRows<T extends ReportTableName>(options: {
  dataset: ReportDataset;
  table: T;
  rows?: readonly ReportRowByTable[T][];
  id: string;
  label: string;
  unit: string;
  getValue: (row: ReportRowByTable[T]) => number | null | undefined;
}): ReportAggregate {
  const rows = options.rows ?? getReportTableRows(options.dataset, options.table);
  let value = 0;
  const sourceRefs: ReportSourceRef[] = [];
  for (const row of rows) {
    const amount = options.getValue(row);
    if (typeof amount !== 'number' || !Number.isFinite(amount)) continue;
    value += amount;
    sourceRefs.push(createReportSourceRef(options.table, row));
  }
  return { id: options.id, label: options.label, value, unit: options.unit, sourceRefs };
}

export function summarizeFindingCounts(dataset: ReportDataset): ReportSourceRefGroup[] {
  const findingRefs = dataset.findings.map((finding) => ({
    finding,
    ref: sourceRefForFinding(dataset, finding),
  }));
  const grouped = new Map<string, { label: string; refs: ReportSourceRef[] }>();
  for (const entry of findingRefs) {
    const key = entry.finding.kind;
    const label = key === 'broken-link' ? 'روابط مكسورة'
      : key === 'missing-companion' ? 'سجل مصاحب مفقود'
        : 'مرجع غير مربوط';
    const group = grouped.get(key) ?? { label, refs: [] };
    if (entry.ref) group.refs.push(entry.ref);
    grouped.set(key, group);
  }
  return [...grouped.entries()].map(([dimensionKey, group]) => ({
    dimensionKey,
    dimensionLabel: 'سلامة البيانات',
    label: group.label,
    value: dataset.findings.filter((finding) => finding.kind === dimensionKey).length,
    unit: 'ملاحظة بيانات',
    sourceRefs: deduplicateRefs(group.refs),
  })).sort((a, b) => b.value - a.value || a.label.localeCompare(b.label, 'ar'));
}

function sourceRefForFinding(dataset: ReportDataset, finding: ReportDataFinding): ReportSourceRef | null {
  const rows = getReportTableRows(dataset, finding.table) as readonly ReportRowByTable[ReportTableName][];
  const row = rows.find((candidate) => {
    if (finding.table === 'fieldInspections' || finding.table === 'warehouseInspections') {
      return (candidate as { shipmentId: string }).shipmentId === finding.recordKey;
    }
    if (finding.table === 'applicationSettings') return (candidate as { key: string }).key === finding.recordKey;
    return (candidate as { id?: string }).id === finding.recordKey;
  });
  return row ? createReportSourceRef(finding.table, row) : null;
}

function deduplicateRefs(refs: readonly ReportSourceRef[]): ReportSourceRef[] {
  const unique = new Map<string, ReportSourceRef>();
  for (const ref of refs) unique.set(reportSourceRefKey(ref), ref);
  return [...unique.values()];
}

/** Resolve the exact raw records represented by a metric, preserving source-table identity. */
export function resolveAggregateSources(
  dataset: ReportDataset,
  aggregate: Pick<ReportAggregate, 'sourceRefs'>,
) {
  return resolveReportSourceRefs(dataset, aggregate.sourceRefs);
}
