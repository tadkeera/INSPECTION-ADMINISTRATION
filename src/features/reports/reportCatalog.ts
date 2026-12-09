import type {
  ReportAggregate, ReportDataset, ReportFilterProfileId,
  ReportFilters, ReportSourceRef, ReportTableName, ReportRowByTable,
} from './reportTypes';
import type {
  DepartmentId, ShipmentAggregate, ShipmentItem, ShipmentRecord, ShippingDocument, WarehouseContext, WorkflowStatus,
} from '../../domain/types';
import { DEPARTMENTS, warehouseContextLabel } from '../../domain/departments';
import { getCurrentDepartmentDisplayName, getCurrentDepartmentShortName } from '../../domain/departmentManagementRegistry';
import { getQuantityDiscrepancy } from '../../domain/calculations';
import { getReleaseBlockers, isStage1Complete, isStage2Complete, isStage3Complete, isStage4Complete, validateStage1 } from '../../domain/validation';
import { canIssuePermitForItem } from '../../domain/workflow';
import { filterReportTable } from './reportFilters';
import { createReportSourceRef, getReportTableRows, reportSourceRefKey, resolveReportSourceRefs, summarizeReportTables } from './reportQueries';
import {
  WORKFLOW_STATUS_LABELS, getDepartmentReportLabel, groupReportRowsBy,
} from './reportAggregations';

export type ReportModuleId =
  | 'executive' | 'registration' | 'field-inspection' | 'warehouse' | 'laboratory' | 'release'
  | 'department-medicines' | 'department-medical-supplies' | 'department-raw-materials' | 'department-organizations'
  | 'audit' | 'imports' | 'data-integrity';

export interface ReportModuleDefinition {
  id: ReportModuleId;
  label: string;
  group: 'overview' | 'workflow' | 'departments' | 'governance' | 'integrity';
  profile: ReportFilterProfileId | null;
  department?: DepartmentId;
}

export const REPORT_MODULES: readonly ReportModuleDefinition[] = [
  { id: 'executive', label: 'النظرة التنفيذية', group: 'overview', profile: 'executive' },
  { id: 'registration', label: 'التسجيل والشحن', group: 'workflow', profile: 'registration' },
  { id: 'field-inspection', label: 'التفتيش الميداني', group: 'workflow', profile: 'field-inspection' },
  { id: 'warehouse', label: 'الوصول والمستودعات', group: 'workflow', profile: 'warehouse' },
  { id: 'laboratory', label: 'العينات والمختبر', group: 'workflow', profile: 'laboratory' },
  { id: 'release', label: 'الإفراج والنقل المحلي', group: 'workflow', profile: 'release' },
  { id: 'department-medicines', label: 'الأدوية', group: 'departments', profile: 'department', department: 'medicines' },
  { id: 'department-medical-supplies', label: 'المستلزمات الطبية', group: 'departments', profile: 'department', department: 'medical_supplies' },
  { id: 'department-raw-materials', label: 'المواد الخام', group: 'departments', profile: 'department', department: 'raw_materials' },
  { id: 'department-organizations', label: 'المنظمات', group: 'departments', profile: 'department', department: 'organizations' },
  { id: 'audit', label: 'سجل التدقيق', group: 'governance', profile: 'audit' },
  { id: 'imports', label: 'سجل الاستيراد', group: 'governance', profile: 'imports' },
  { id: 'data-integrity', label: 'مصادر البيانات وسلامتها', group: 'integrity', profile: null },
];

export interface ReportMetricRow extends ReportAggregate {
  explanation?: string;
  tone?: 'neutral' | 'warning' | 'danger' | 'success';
}

export interface ReportDisplayRow {
  sourceRef?: ReportSourceRef;
  sourceRefs?: readonly ReportSourceRef[];
  tableName?: ReportTableName;
  title: string;
  subtitle: string;
  details: readonly { label: string; value: string; sourceValue?: unknown }[];
  tone?: 'neutral' | 'warning' | 'danger' | 'success';
}

export interface ReportSectionModel {
  id: string;
  title: string;
  description?: string;
  metrics?: readonly ReportMetricRow[];
  rows?: readonly ReportDisplayRow[];
  emptyMessage?: string;
}

export interface ReportModuleModel {
  id: ReportModuleId;
  title: string;
  description: string;
  sections: readonly ReportSectionModel[];
}

function displayValue(value: unknown, missing = 'غير مسجل'): string {
  if (value === null || value === undefined || value === '') return missing;
  if (typeof value === 'boolean') return value ? 'نعم' : 'لا';
  // Keep report-model/export values canonical; reportPresentation formats the source value for UI only.
  if (typeof value === 'number') return Number.isFinite(value) ? String(value) : 'قيمة غير صالحة';
  return String(value);
}

function isoDate(value: string | null | undefined): string {
  if (!value?.trim()) return 'غير مسجل';
  return value;
}

function reportRow<T extends ReportTableName>(
  table: T,
  row: ReportRowByTable[T],
  title: string,
  subtitle: string,
  details: readonly { label: string; value: unknown; missing?: string }[],
  tone?: ReportDisplayRow['tone'],
  relatedRefs: readonly ReportSourceRef[] = [],
): ReportDisplayRow {
  const sourceRef = createReportSourceRef(table, row);
  const sourceRefs = [...new Map([sourceRef, ...relatedRefs].map((ref) => [reportSourceRefKey(ref), ref])).values()];
  return {
    sourceRef,
    sourceRefs,
    tableName: table,
    title: title || 'سجل بلا عنوان مسجل',
    subtitle: subtitle || '—',
    details: details.map(({ label, value, missing }) => ({ label, value: displayValue(value, missing), sourceValue: value })),
    ...(tone ? { tone } : {}),
  };
}

function countMetric<T extends ReportTableName>(
  table: T,
  rows: readonly ReportRowByTable[T][],
  id: string,
  label: string,
  unit: string,
  explanation?: string,
  tone?: ReportMetricRow['tone'],
): ReportMetricRow {
  return {
    id, label, value: rows.length, unit,
    sourceRefs: rows.map((row) => createReportSourceRef(table, row)),
    ...(explanation ? { explanation } : {}),
    ...(tone ? { tone } : {}),
  };
}

function metricFromRefs(
  id: string,
  label: string,
  value: number,
  unit: string,
  sourceRefs: readonly ReportSourceRef[],
  explanation?: string,
  tone?: ReportMetricRow['tone'],
): ReportMetricRow {
  return { id, label, value, unit, sourceRefs, ...(explanation ? { explanation } : {}), ...(tone ? { tone } : {}) };
}

function groupedMetrics<T extends ReportTableName>(
  dataset: ReportDataset,
  table: T,
  rows: readonly ReportRowByTable[T][],
  dimensionKey: string,
  dimensionLabel: string,
  getKey: (row: ReportRowByTable[T]) => string | null | undefined,
  getLabel?: (key: string) => string,
  unit = 'سجل',
): ReportMetricRow[] {
  return groupReportRowsBy(dataset, {
    table, rows, dimensionKey, dimensionLabel, getKey, getLabel, unit,
  }).map((group) => ({
    id: `${table}.${dimensionKey}.${group.dimensionKey}`,
    label: group.label,
    value: group.value,
    unit: group.unit,
    sourceRefs: group.sourceRefs,
  }));
}

function safeDateMonth(value: string): string | null {
  const match = value.match(/^(\d{4})-(\d{2})/);
  if (!match) return null;
  const monthNumber = Number(match[2]);
  return monthNumber >= 1 && monthNumber <= 12 ? `${match[1]}-${match[2]}` : null;
}

function monthlyMetrics(rows: readonly ShipmentRecord[]): ReportMetricRow[] {
  const groups = new Map<string, ShipmentRecord[]>();
  for (const shipment of rows) {
    const month = safeDateMonth(shipment.submissionDate);
    if (!month) continue;
    const bucket = groups.get(month);
    if (bucket) bucket.push(shipment);
    else groups.set(month, [shipment]);
  }
  return [...groups.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([month, shipments]) => ({
    id: `shipments.submissionMonth.${month}`,
    label: month,
    value: shipments.length,
    unit: 'معاملة مسجلة',
    sourceRefs: shipments.map((shipment) => createReportSourceRef('shipments', shipment)),
  }));
}

function distinctBatches(items: readonly ShipmentItem[]): ReportMetricRow {
  const groups = new Map<string, ShipmentItem[]>();
  for (const item of items) {
    const batchNo = item.batchNo.trim();
    if (!batchNo) continue;
    const key = JSON.stringify([item.shipmentId, batchNo.toLocaleLowerCase()]);
    const bucket = groups.get(key);
    if (bucket) bucket.push(item);
    else groups.set(key, [item]);
  }
  const refs = [...groups.values()].flatMap((rows) => rows.map((row) => createReportSourceRef('shipmentItems', row)));
  return metricFromRefs(
    'shipmentItems.distinctBatches', 'أرقام التشغيلات المسجلة المميزة', groups.size, 'تشغيلة', refs,
    'يُميّز رقم التشغيلة داخل المعاملة؛ الصفوف التي لا تحمل رقم تشغيلة لا تدخل في هذا العدد.',
  );
}

function groupedQuantityMetrics(items: readonly ShipmentItem[]): ReportMetricRow[] {
  const byUnit = new Map<string, ShipmentItem[]>();
  for (const item of items) {
    if (!Number.isFinite(item.totalQty) || item.totalQty < 0) continue;
    const unit = item.uom.trim();
    if (!unit) continue;
    const bucket = byUnit.get(unit);
    if (bucket) bucket.push(item);
    else byUnit.set(unit, [item]);
  }
  const metrics = [...byUnit.entries()].sort(([a], [b]) => a.localeCompare(b, 'ar')).map(([unit, rows]) => metricFromRefs(
    `shipmentItems.totalQuantity.${unit}`, `إجمالي الكميات بوحدة ${unit}`,
    rows.reduce((sum, row) => sum + row.totalQty, 0), unit,
    rows.map((row) => createReportSourceRef('shipmentItems', row)),
    'جُمعت الكميات ذات الوحدة المسجلة نفسها فقط؛ لم تُخلط وحدات مختلفة.',
  ));
  return metrics;
}

function buildShipmentAggregate(dataset: ReportDataset, shipment: ShipmentRecord): ShipmentAggregate | null {
  const fieldInspection = dataset.relations.fieldInspectionsByShipmentId.get(shipment.id);
  const warehouseInspection = dataset.relations.warehouseInspectionsByShipmentId.get(shipment.id);
  if (!fieldInspection || !warehouseInspection) return null;
  const shippingDocuments = dataset.relations.shippingDocumentsByShipmentId.get(shipment.id) ?? [];
  return {
    shipment,
    containers: [...(dataset.relations.containersByShipmentId.get(shipment.id) ?? [])],
    items: [...(dataset.relations.itemsByShipmentId.get(shipment.id) ?? [])],
    fieldInspection,
    containerInspections: [...(dataset.relations.containerInspectionsByShipmentId.get(shipment.id) ?? [])],
    itemInspections: [...(dataset.relations.itemInspectionsByShipmentId.get(shipment.id) ?? [])],
    warehouseInspection,
    samples: [...(dataset.relations.samplesByShipmentId.get(shipment.id) ?? [])],
    custodyEvents: [...(dataset.relations.custodyEventsByShipmentId.get(shipment.id) ?? [])],
    laboratoryResults: [...(dataset.relations.laboratoryResultsByShipmentId.get(shipment.id) ?? [])],
    releaseCertificate: dataset.relations.releaseCertificatesByShipmentId.get(shipment.id)?.[0] ?? null,
    transportPermits: [...(dataset.relations.transportPermitsByShipmentId.get(shipment.id) ?? [])],
    // Fingerprints and stage validators use only document metadata; Blob payloads remain redacted.
    shippingDocuments: shippingDocuments as unknown as ShippingDocument[],
  };
}

function filtered<T extends ReportTableName>(
  dataset: ReportDataset,
  table: T,
  filters: ReportFilters,
  profile: ReportFilterProfileId,
): readonly ReportRowByTable[T][] {
  return filterReportTable(dataset, table, filters, profile).records;
}

function shipmentSourceRefs(dataset: ReportDataset, shipmentId: string): ReportSourceRef[] {
  const refs: ReportSourceRef[] = [];
  const shipment = dataset.relations.shipmentsById.get(shipmentId);
  if (shipment) refs.push(createReportSourceRef('shipments', shipment));
  const fieldInspection = dataset.relations.fieldInspectionsByShipmentId.get(shipmentId);
  if (fieldInspection) refs.push(createReportSourceRef('fieldInspections', fieldInspection));
  const warehouseInspection = dataset.relations.warehouseInspectionsByShipmentId.get(shipmentId);
  if (warehouseInspection) refs.push(createReportSourceRef('warehouseInspections', warehouseInspection));
  for (const row of dataset.relations.containersByShipmentId.get(shipmentId) ?? []) refs.push(createReportSourceRef('containers', row));
  for (const row of dataset.relations.itemsByShipmentId.get(shipmentId) ?? []) refs.push(createReportSourceRef('shipmentItems', row));
  for (const row of dataset.relations.containerInspectionsByShipmentId.get(shipmentId) ?? []) refs.push(createReportSourceRef('containerInspections', row));
  for (const row of dataset.relations.itemInspectionsByShipmentId.get(shipmentId) ?? []) refs.push(createReportSourceRef('itemInspections', row));
  for (const row of dataset.relations.samplesByShipmentId.get(shipmentId) ?? []) refs.push(createReportSourceRef('sampleRecords', row));
  for (const row of dataset.relations.custodyEventsByShipmentId.get(shipmentId) ?? []) refs.push(createReportSourceRef('custodyEvents', row));
  for (const row of dataset.relations.laboratoryResultsByShipmentId.get(shipmentId) ?? []) refs.push(createReportSourceRef('laboratoryResults', row));
  for (const row of dataset.relations.releaseCertificatesByShipmentId.get(shipmentId) ?? []) refs.push(createReportSourceRef('releaseCertificates', row));
  for (const row of dataset.relations.transportPermitsByShipmentId.get(shipmentId) ?? []) refs.push(createReportSourceRef('transportPermits', row));
  for (const row of dataset.relations.shippingDocumentsByShipmentId.get(shipmentId) ?? []) refs.push(createReportSourceRef('shippingDocuments', row));
  for (const row of dataset.relations.auditLogsByShipmentId.get(shipmentId) ?? []) refs.push(createReportSourceRef('auditLogs', row));
  return refs;
}

function itemSourceRefs(dataset: ReportDataset, itemId: string): ReportSourceRef[] {
  const item = dataset.relations.itemsById.get(itemId);
  const refs: ReportSourceRef[] = [];
  if (!item) return refs;
  refs.push(createReportSourceRef('shipmentItems', item));
  const shipment = dataset.relations.shipmentsById.get(item.shipmentId);
  if (shipment) refs.push(createReportSourceRef('shipments', shipment));
  if (item.containerId) {
    const container = dataset.relations.containersById.get(item.containerId);
    if (container?.shipmentId === item.shipmentId) refs.push(createReportSourceRef('containers', container));
  }
  for (const row of dataset.relations.itemInspectionsByItemId.get(itemId) ?? []) {
    if (row.shipmentId === item.shipmentId && row.itemId === itemId) refs.push(createReportSourceRef('itemInspections', row));
  }
  for (const row of dataset.relations.samplesByItemId.get(itemId) ?? []) {
    if (row.shipmentId !== item.shipmentId || row.itemId !== itemId) continue;
    refs.push(createReportSourceRef('sampleRecords', row));
    for (const event of dataset.relations.custodyEventsBySampleId.get(row.id) ?? []) {
      if (event.shipmentId === item.shipmentId && event.sampleId === row.id) refs.push(createReportSourceRef('custodyEvents', event));
    }
  }
  for (const row of dataset.relations.laboratoryResultsByItemId.get(itemId) ?? []) {
    if (row.shipmentId === item.shipmentId && row.itemId === itemId) refs.push(createReportSourceRef('laboratoryResults', row));
  }
  for (const row of dataset.relations.transportPermitsByItemId.get(itemId) ?? []) {
    if (row.shipmentId === item.shipmentId && row.itemId === itemId) refs.push(createReportSourceRef('transportPermits', row));
  }
  return refs;
}

function linkedItem(dataset: ReportDataset, itemId: string, shipmentId: string): ShipmentItem | undefined {
  const item = dataset.relations.itemsById.get(itemId);
  return item?.shipmentId === shipmentId ? item : undefined;
}

function linkedSample(dataset: ReportDataset, sampleId: string | null | undefined, itemId: string, shipmentId: string) {
  const sample = sampleId ? dataset.relations.samplesById.get(sampleId) : undefined;
  return sample?.shipmentId === shipmentId && sample.itemId === itemId ? sample : undefined;
}

function registrationErrors(dataset: ReportDataset, rows: readonly ShipmentRecord[]): ReportDisplayRow[] {
  return rows.flatMap((shipment) => {
    // validateStage1 currently reads only shipment, containers, and items; use those real rows from the shared snapshot.
    const validationInput = {
      shipment,
      containers: [...(dataset.relations.containersByShipmentId.get(shipment.id) ?? [])],
      items: [...(dataset.relations.itemsByShipmentId.get(shipment.id) ?? [])],
    } as ShipmentAggregate;
    const result = validateStage1(validationInput);
    if (result.valid) return [];
    return [reportRow('shipments', shipment, shipment.localReference, 'نواقص حسب قواعد المرحلة الأولى الحالية', [
      { label: 'الجهة', value: shipment.entityName },
      { label: 'المورد', value: shipment.supplierName },
      { label: 'القسم', value: getCurrentDepartmentDisplayName(shipment.department) },
      { label: 'نواقص التحقق', value: result.errors.join('؛ ') },
    ], 'warning', shipmentSourceRefs(dataset, shipment.id))];
  });
}

function moduleDefinition(id: ReportModuleId): ReportModuleDefinition {
  const definition = REPORT_MODULES.find((entry) => entry.id === id);
  if (!definition) throw new Error(`وحدة التقرير «${id}» غير معروفة.`);
  return definition;
}

function effectiveFilters(definition: ReportModuleDefinition, filters: ReportFilters): ReportFilters {
  return definition.department ? { ...filters, department: definition.department } : filters;
}

function buildExecutiveReport(dataset: ReportDataset, filters: ReportFilters): ReportModuleModel {
  const shipments = filtered(dataset, 'shipments', filters, 'executive');
  const items = filtered(dataset, 'shipmentItems', filters, 'executive');
  const containers = filtered(dataset, 'containers', filters, 'executive');
  const containerInspections = filtered(dataset, 'containerInspections', filters, 'executive');
  const itemInspections = filtered(dataset, 'itemInspections', filters, 'executive');
  const labResults = filtered(dataset, 'laboratoryResults', filters, 'executive');
  const samples = filtered(dataset, 'sampleRecords', filters, 'executive');
  const permits = filtered(dataset, 'transportPermits', filters, 'executive').filter((row) => dataset.relations.shipmentsById.has(row.shipmentId));
  const certificates = filtered(dataset, 'releaseCertificates', filters, 'executive').filter((row) => dataset.relations.shipmentsById.has(row.shipmentId));

  const completedStages = [
    { stage: 1, label: 'المرحلة 1 · التسجيل', test: isStage1Complete },
    { stage: 2, label: 'المرحلة 2 · التفتيش الميداني', test: isStage2Complete },
    { stage: 3, label: 'المرحلة 3 · الوصول والمستودع', test: isStage3Complete },
    { stage: 4, label: 'المرحلة 4 · المختبر/التقييم الفني', test: isStage4Complete },
  ].map(({ stage, label, test }) => {
    const rows = shipments.filter((shipment) => {
      const aggregate = buildShipmentAggregate(dataset, shipment);
      return Boolean(aggregate && test(aggregate));
    });
    return metricFromRefs(`stage.${stage}.complete`, label, rows.length, 'معاملة مكتملة وفق قواعد المرحلة الحالية', rows.flatMap((row) => shipmentSourceRefs(dataset, row.id)), 'يشير المصدر إلى المعاملات وسجلاتها المرتبطة التي اجتازت validator المرحلة الحالية.');
  });
  const draft = shipments.filter((row) => row.workflowStatus === 'draft');
  const inProgress = shipments.filter((row) => !['draft', 'released_local', 'archived_local'].includes(row.workflowStatus));
  const archived = shipments.filter((row) => row.workflowStatus === 'archived_local');
  const pendingItemInspections = itemInspections.filter((row) => row.status === 'pending');
  const pendingContainerInspections = containerInspections.filter((row) => row.sealStatus === 'pending' || row.temperatureStatus === 'pending');
  const nonconformingItems = itemInspections.filter((row) => row.status === 'nonconforming');
  const seizedItems = itemInspections.filter((row) => row.status === 'seized');
  const pendingLab = labResults.filter((row) => row.status === 'pending');
  const attentionRows = shipments.flatMap((shipment) => {
    const aggregate = buildShipmentAggregate(dataset, shipment);
    const blockers = aggregate ? getReleaseBlockers(aggregate) : dataset.findings
      .filter((finding) => finding.table === 'shipments' && finding.recordKey === shipment.id)
      .map((finding) => finding.message);
    if (!blockers.length) return [];
    return [reportRow('shipments', shipment, shipment.localReference, 'تتطلب مراجعة وفق التحقق المحلي', [
      { label: 'الجهة', value: shipment.entityName },
      { label: 'القسم', value: getCurrentDepartmentShortName(shipment.department) },
      { label: 'الحالة المسجلة', value: WORKFLOW_STATUS_LABELS[shipment.workflowStatus] },
      { label: 'أسباب الانتباه', value: blockers.join('؛ ') },
    ], 'warning', shipmentSourceRefs(dataset, shipment.id))];
  });
  const recentActivity = filtered(dataset, 'auditLogs', filters, 'executive')
    .slice()
    .sort((a, b) => b.timestamp.localeCompare(a.timestamp))
    .slice(0, 20)
    .map((entry) => reportRow('auditLogs', entry, entry.action, `${entry.entityType} · ${entry.entityId}`, [
      { label: 'الوقت', value: entry.timestamp },
      { label: 'الكيان', value: entry.entityType },
      { label: 'مرجع السجل', value: entry.entityId },
      { label: 'ملخص الحدث', value: entry.summary },
    ]));

  return {
    id: 'executive',
    title: 'النظرة التنفيذية',
    description: 'ملخصات من سجلات IndexedDB الفعلية. كل عدد وتوزيع يفتح مصادره؛ الرسوم مشتقة من النتائج نفسها ولا تحتوي قيماً ثابتة.',
    sections: [
      {
        id: 'executive-lifecycle', title: 'مؤشرات دورة العمل',
        description: 'تُعدّ المعاملات والأصناف والحاويات كلٌ من جدوله؛ اكتمال المراحل 1–4 يُحسب بالـ validators والبصمات الحالية.',
        metrics: [
          countMetric('shipments', shipments, 'executive.shipments', 'المعاملات المسجلة', 'معاملة'),
          countMetric('shipmentItems', items, 'executive.items', 'سجلات الأصناف', 'صنف/سجل'),
          distinctBatches(items),
          countMetric('containers', containers, 'executive.containers', 'الحاويات المسجلة', 'حاوية'),
          countMetric('shipments', draft, 'executive.drafts', 'المسودات', 'معاملة'),
          countMetric('shipments', inProgress, 'executive.inProgress', 'معاملات قيد المراحل', 'معاملة'),
          ...completedStages,
          countMetric('releaseCertificates', certificates, 'executive.localReleases', 'سجلات الإفراج المحلي المرتبطة', 'سجل إفراج', 'تُعدّ السجلات المرتبطة بمعاملة موجودة فقط.', 'success'),
          countMetric('shipments', archived, 'executive.archived', 'حالات الأرشفة المحلية المسجلة', 'معاملة', 'يُعرض ما هو محفوظ فعلاً؛ لا توجد عملية أرشفة جديدة في هذه المرحلة.'),
          countMetric('itemInspections', pendingItemInspections, 'executive.pendingItemInspections', 'فحوص أصناف بحالة «قيد الانتظار»', 'فحص'),
          countMetric('containerInspections', pendingContainerInspections, 'executive.pendingContainerInspections', 'فحوص حاويات غير محسومة', 'فحص'),
          countMetric('itemInspections', nonconformingItems, 'executive.nonconformingItems', 'أصناف غير مطابقة ميدانياً', 'فحص صنف', undefined, 'danger'),
          countMetric('itemInspections', seizedItems, 'executive.seizedItems', 'أصناف محرزة', 'فحص صنف', undefined, 'danger'),
          countMetric('laboratoryResults', pendingLab, 'executive.pendingLab', 'نتائج مختبر/فني معلقة', 'نتيجة'),
          countMetric('sampleRecords', samples, 'executive.samples', 'العينات المسجلة', 'عينة'),
          countMetric('transportPermits', permits, 'executive.localPermits', 'تصاريح النقل المحلية المرتبطة', 'تصريح', 'لا تُعدّ التصاريح اليتيمة ضمن تصاريح المعاملات.'),
        ],
      },
      {
        id: 'executive-distribution', title: 'توزيع المعاملات حسب القسم',
        metrics: groupedMetrics(dataset, 'shipments', shipments, 'department', 'القسم', (row) => row.department, (key) => getDepartmentReportLabel(key as DepartmentId), 'معاملة'),
      },
      {
        id: 'executive-status', title: 'توزيع الحالة المسجلة لسير العمل',
        metrics: groupedMetrics(dataset, 'shipments', shipments, 'workflowStatus', 'حالة سير العمل', (row) => row.workflowStatus, (key) => WORKFLOW_STATUS_LABELS[key as WorkflowStatus] ?? key, 'معاملة'),
      },
      {
        id: 'executive-trend', title: 'المعاملات حسب شهر تاريخ التسجيل',
        description: 'يعتمد هذا العرض على shipments.submissionDate؛ القيم ذات التاريخ غير القابل للقراءة لا تُنسب إلى شهر مصطنع.',
        metrics: monthlyMetrics(shipments),
      },
      {
        id: 'executive-inspections', title: 'نتائج التفتيش الميداني',
        metrics: groupedMetrics(dataset, 'itemInspections', itemInspections, 'status', 'نتيجة فحص الصنف', (row) => row.status, undefined, 'فحص صنف'),
      },
      {
        id: 'executive-laboratory', title: 'نتائج المختبر والتقييم الفني',
        metrics: groupedMetrics(dataset, 'laboratoryResults', labResults, 'status', 'نتيجة المختبر/الفني', (row) => row.status, undefined, 'نتيجة'),
      },
      { id: 'executive-attention', title: 'معاملات تتطلب الانتباه', description: 'الأسباب من قواعد الإصدار المحلية الحالية أو من سجل نقص مصاحب؛ لا يستنتج التقرير مطابقة من بيانات ناقصة.', rows: attentionRows, emptyMessage: 'لا توجد نتائج انتباه ضمن المرشحات الحالية.' },
      { id: 'executive-activity', title: 'النشاط المحلي الأخير', description: 'يعرض ملخص الأحداث كما خُزنت. لا يعرض أو يخترع مستخدماً مصادقاً.', rows: recentActivity, emptyMessage: 'لا توجد أحداث تدقيق محفوظة ضمن النتائج.' },
    ],
  };
}

function buildRegistrationReport(dataset: ReportDataset, filters: ReportFilters): ReportModuleModel {
  const shipments = filtered(dataset, 'shipments', filters, 'registration');
  const containers = filtered(dataset, 'containers', filters, 'registration');
  const items = filtered(dataset, 'shipmentItems', filters, 'registration');
  const missing = registrationErrors(dataset, shipments);
  const shipmentRows = shipments.map((row) => reportRow('shipments', row, row.localReference, row.externalReference || 'لا يوجد مرجع خارجي', [
    { label: 'تاريخ التسجيل', value: isoDate(row.submissionDate) },
    { label: 'الجهة', value: row.entityName },
    { label: 'المورد', value: row.supplierName },
    { label: 'القسم', value: getCurrentDepartmentShortName(row.department) },
    { label: 'المنشأ / المنفذ', value: `${displayValue(row.countryOfOrigin)} / ${displayValue(row.portOfDischarge)}` },
    { label: DEPARTMENTS[row.department].licenseLabel, value: row.licenseNo },
    { label: 'الموافقة / البيان الجمركي', value: `${displayValue(row.approvalNo)} / ${displayValue(row.customsDecNo)}` },
    ...(row.department === 'medicines' ? [{ label: 'الاعتماد المستندي / البنك', value: `${displayValue(row.lcNumber)} / ${displayValue(row.bankName)}` }] : []),
    { label: 'حالة سير العمل', value: WORKFLOW_STATUS_LABELS[row.workflowStatus] },
  ]));
  const containerRows = containers.map((row) => {
    const linkedItems = dataset.relations.itemsByShipmentId.get(row.shipmentId)?.filter((item) => item.containerId === row.id) ?? [];
    return reportRow('containers', row, row.containerNo, `المعاملة ${dataset.relations.shipmentsById.get(row.shipmentId)?.localReference ?? row.shipmentId}`, [
      { label: 'الختم', value: row.sealNo },
      { label: 'بوليصة الشحن', value: row.billOfLadingNo },
      { label: 'نوع الحاوية', value: row.containerType },
      { label: 'الحرارة المطلوبة °C', value: row.requiredTempC },
      { label: 'أصناف مرتبطة', value: linkedItems.length },
    ], undefined, linkedItems.map((item) => createReportSourceRef('shipmentItems', item)));
  });
  const itemRows = items.map((row) => reportRow('shipmentItems', row, row.itemName, `التشغيلة ${row.batchNo || 'غير مسجلة'} · ${row.invoiceNo || 'فاتورة غير مسجلة'}`, [
    { label: 'المعاملة', value: dataset.relations.shipmentsById.get(row.shipmentId)?.localReference ?? row.shipmentId },
    { label: 'الكمية المسجلة', value: `${displayValue(row.totalQty)} ${row.uom || ''}`.trim() },
    { label: 'الفاتورة / التاريخ', value: `${displayValue(row.invoiceNo)} / ${isoDate(row.invoiceDate)}` },
    { label: 'التصنيع / الانتهاء', value: `${isoDate(row.manufacturingDate)} / ${isoDate(row.expiryDate)}` },
    { label: 'رمز المادة / HS', value: `${displayValue(row.materialCode)} / ${displayValue(row.hsCode)}` },
    { label: 'الحاوية', value: row.containerId ? dataset.relations.containersById.get(row.containerId)?.containerNo ?? row.containerId : 'غير مرتبطة بحاوية' },
  ]));
  const quantityMetrics = groupedQuantityMetrics(items);
  return {
    id: 'registration', title: 'تقارير التسجيل والشحن',
    description: 'الكيانات والمراجع والحاويات والأصناف والتواريخ مأخوذة من سجلات التسجيل الفعلية؛ التحقق يستخدم قواعد المرحلة الأولى نفسها.',
    sections: [
      { id: 'registration-counts', title: 'حجم التسجيل', metrics: [
        countMetric('shipments', shipments, 'registration.shipments', 'المعاملات المطابقة', 'معاملة'),
        countMetric('containers', containers, 'registration.containers', 'الحاويات المسجلة', 'حاوية'),
        countMetric('shipmentItems', items, 'registration.items', 'سجلات الأصناف', 'صنف/سجل'),
        distinctBatches(items),
        ...quantityMetrics,
        countMetric('shipments', shipments.filter((row) => !row.submissionDate), 'registration.missingSubmissionDate', 'معاملات بلا تاريخ تسجيل', 'معاملة', 'غياب التاريخ لا يُعوّض بتاريخ آخر.', 'warning'),
      ] },
      { id: 'registration-distribution', title: 'توزيع المعاملات حسب القسم', metrics: groupedMetrics(dataset, 'shipments', shipments, 'department', 'القسم', (row) => row.department, (key) => getDepartmentReportLabel(key as DepartmentId), 'معاملة') },
      { id: 'registration-shipments', title: 'المعاملات المسجلة', rows: shipmentRows, emptyMessage: 'لا توجد معاملات مطابقة.' },
      { id: 'registration-containers', title: 'الحاويات', rows: containerRows, emptyMessage: 'لا توجد حاويات مطابقة.' },
      { id: 'registration-items', title: 'الأصناف والتشغيلات والفواتير', rows: itemRows, emptyMessage: 'لا توجد سجلات أصناف مطابقة.' },
      { id: 'registration-incomplete', title: 'نواقص التسجيل حسب التحقق الحالي', description: 'يُستدعى validateStage1 على بيانات المعاملة والأصناف والحاويات المحفوظة دون تغيير قواعدها.', rows: missing, emptyMessage: 'لا توجد نواقص تحقق في المعاملات المطابقة.' },
    ],
  };
}

function buildFieldInspectionReport(dataset: ReportDataset, filters: ReportFilters): ReportModuleModel {
  const fields = filtered(dataset, 'fieldInspections', filters, 'field-inspection');
  const containers = filtered(dataset, 'containerInspections', filters, 'field-inspection');
  const itemChecks = filtered(dataset, 'itemInspections', filters, 'field-inspection');
  const fieldRows = fields.map((row) => {
    const shipment = dataset.relations.shipmentsById.get(row.shipmentId);
    const gps = row.gps;
    return reportRow('fieldInspections', row, shipment?.localReference ?? row.shipmentId, `المفتش ${row.inspectorName || 'غير مسجل'}`, [
      { label: 'الممثل', value: row.representativeName },
      { label: 'حالة إحداثيات GPS', value: gps ? 'مسجلة' : 'غير مسجلة' },
      { label: 'الإحداثيات', value: gps ? `${gps.latitude}, ${gps.longitude}` : 'غير متاحة' },
      { label: 'دقة GPS (متر)', value: gps?.accuracyMeters ?? null },
      { label: 'وقت الالتقاط', value: gps?.capturedAt ?? null },
      { label: 'رقم/سبب التحريز', value: `${displayValue(row.seizureNo)} / ${displayValue(row.seizureReason)}` },
      { label: 'ملاحظات', value: row.notes },
    ]);
  });
  const containerRows = containers.map((row) => {
    const candidate = dataset.relations.containersById.get(row.containerId);
    const container = candidate?.shipmentId === row.shipmentId ? candidate : undefined;
    const required = container?.requiredTempC;
    const actual = row.actualTempC;
    const canCompare = typeof required === 'number' && Number.isFinite(required) && typeof actual === 'number' && Number.isFinite(actual);
    return reportRow('containerInspections', row, container?.containerNo ?? row.containerId, `المعاملة ${dataset.relations.shipmentsById.get(row.shipmentId)?.localReference ?? row.shipmentId}`, [
      { label: 'حالة الختم المسجلة', value: row.sealStatus },
      { label: 'المطلوب / المقاس °C', value: `${displayValue(required)} / ${displayValue(actual)}` },
      { label: 'فرق المقاس − المطلوب °C', value: canCompare ? actual! - required! : 'غير محسوب؛ إحدى القيم غير متاحة أو غير صالحة' },
      { label: 'حالة المطابقة المسجلة', value: row.temperatureStatus },
      { label: 'ملاحظات', value: row.notes },
    ], row.sealStatus === 'broken' || row.temperatureStatus === 'noncompliant' ? 'danger' : undefined, container ? [createReportSourceRef('containers', container)] : []);
  });
  const itemRows = itemChecks.map((row) => {
    const item = linkedItem(dataset, row.itemId, row.shipmentId);
    const registered = item?.totalQty;
    const actual = row.actualQuantity;
    const validQuantities = typeof registered === 'number' && Number.isFinite(registered) && registered >= 0
      && typeof actual === 'number' && Number.isFinite(actual) && actual >= 0;
    return reportRow('itemInspections', row, item?.itemName ?? row.itemId, `التشغيلة ${item?.batchNo || 'غير مسجلة'}`, [
      { label: 'نتيجة الفحص المسجلة', value: row.status },
      { label: 'المسجلة / الفعلية', value: `${displayValue(registered)} / ${displayValue(actual)}` },
      { label: 'فرق الفعلية − المسجلة', value: validQuantities ? getQuantityDiscrepancy(registered!, actual!) : 'غير محسوب؛ إحدى الكميتين غير متاحة أو غير صالحة' },
      { label: 'جمع عينة', value: row.sampleCollected },
      { label: 'ملاحظات', value: row.notes },
    ], row.status === 'seized' || row.status === 'nonconforming' ? 'danger' : undefined, item ? [createReportSourceRef('shipmentItems', item)] : []);
  });
  const seizures = itemChecks.filter((row) => row.status === 'seized').map((row) => {
    const item = linkedItem(dataset, row.itemId, row.shipmentId);
    return reportRow('itemInspections', row, item?.itemName ?? row.itemId, `رقم التشغيلة ${item?.batchNo || 'غير مسجل'}`, [
      { label: 'المعاملة', value: dataset.relations.shipmentsById.get(row.shipmentId)?.localReference ?? row.shipmentId },
      { label: 'النتيجة', value: row.status },
      { label: 'ملاحظة الفحص', value: row.notes },
    ], 'danger', item ? [createReportSourceRef('shipmentItems', item)] : []);
  });
  return {
    id: 'field-inspection', title: 'تقارير التفتيش الميداني',
    description: 'يعرض الحالة المدخلة وقيم المقارنة المتاحة فقط؛ لا يستنتج مطابقة أو مخالفة عند غياب البيانات.',
    sections: [
      { id: 'field-counts', title: 'حجم الفحوص ونتائجها', metrics: [
        countMetric('fieldInspections', fields, 'field.inspections', 'محاضر التفتيش الميداني', 'محضر'),
        countMetric('containerInspections', containers, 'field.containerChecks', 'فحوص الحاويات', 'فحص'),
        ...groupedMetrics(dataset, 'containerInspections', containers, 'sealStatus', 'حالة الختم', (row) => row.sealStatus, undefined, 'فحص حاوية'),
        ...groupedMetrics(dataset, 'containerInspections', containers, 'temperatureStatus', 'حالة الحرارة المسجلة', (row) => row.temperatureStatus, undefined, 'فحص حاوية'),
        ...groupedMetrics(dataset, 'itemInspections', itemChecks, 'status', 'نتيجة فحص الصنف', (row) => row.status, undefined, 'فحص صنف'),
      ] },
      { id: 'field-reports', title: 'محاضر التفتيش والمفتشون وGPS المسجل', rows: fieldRows, emptyMessage: 'لا توجد محاضر تفتيش مطابقة.' },
      { id: 'container-comparisons', title: 'مقارنة درجات حرارة الحاويات', description: 'فرق المقاس ناقص المطلوب، ولا يحسب إلا إذا كانت القيمتان رقميتين محدودتين؛ حالة المطابقة هي المدخلة المحفوظة.', rows: containerRows, emptyMessage: 'لا توجد فحوص حاويات مطابقة.' },
      { id: 'item-inspections', title: 'نتائج الأصناف والكميات الفعلية', rows: itemRows, emptyMessage: 'لا توجد فحوص أصناف مطابقة.' },
      { id: 'seizures', title: 'الأصناف المحرزة', rows: seizures, emptyMessage: 'لا توجد أصناف محرزة ضمن النتائج.' },
    ],
  };
}

function boolLabel(value: boolean | null | undefined): string {
  if (value === true) return 'نعم';
  if (value === false) return 'لا';
  return 'غير محدد في السجل';
}

function buildWarehouseReport(dataset: ReportDataset, filters: ReportFilters): ReportModuleModel {
  const inspections = filtered(dataset, 'warehouseInspections', filters, 'warehouse');
  const items = filtered(dataset, 'shipmentItems', filters, 'warehouse');
  const inspectionRows = inspections.map((row) => {
    const shipment = dataset.relations.shipmentsById.get(row.shipmentId);
    const department = shipment ? DEPARTMENTS[shipment.department] : undefined;
    const contextDetails = row.context === 'humanitarian_organization_warehouse'
      ? [{ label: 'خطة التوزيع', value: boolLabel(row.distributionPlanVerified) }]
      : row.context === 'factory_quarantine_warehouse'
        ? [{ label: 'منطقة الحجر بالمصنع', value: boolLabel(row.quarantineZoneAssigned) }]
        : [];
    return reportRow('warehouseInspections', row, shipment?.localReference ?? row.shipmentId, department?.shortName ?? warehouseContextLabel(row.context), [
      { label: 'سياق المستودع', value: warehouseContextLabel(row.context) },
      { label: 'تاريخ الوصول', value: isoDate(row.arrivalDate) },
      { label: 'تأكيد الاستلام', value: boolLabel(row.receiptConfirmed) },
      { label: 'سلامة الختم المؤقت', value: boolLabel(row.temporarySealIntact) },
      { label: 'مطابقة التخزين', value: boolLabel(row.storageCompliant) },
      { label: 'حرارة المستودع °C', value: row.warehouseTempC },
      ...contextDetails,
      { label: 'ملاحظات', value: row.notes },
    ], row.receiptConfirmed === false || row.storageCompliant === false ? 'warning' : undefined, shipment ? [createReportSourceRef('shipments', shipment)] : []);
  });
  const quantityRows = items.map((item) => {
    const inspection = dataset.relations.warehouseInspectionsByShipmentId.get(item.shipmentId);
    const received = inspection?.receivedQuantities[item.id];
    const valid = typeof item.totalQty === 'number' && Number.isFinite(item.totalQty) && item.totalQty >= 0
      && typeof received === 'number' && Number.isFinite(received) && received >= 0;
    return reportRow('shipmentItems', item, item.itemName, `المعاملة ${dataset.relations.shipmentsById.get(item.shipmentId)?.localReference ?? item.shipmentId} · ${item.batchNo || 'تشغيلة غير مسجلة'}`, [
      { label: 'الكمية المسجلة', value: `${displayValue(item.totalQty)} ${item.uom || ''}`.trim() },
      { label: 'الكمية المستلمة', value: received === null || received === undefined ? 'غير مسجلة في حقل الاستلام' : `${displayValue(received)} ${item.uom || ''}`.trim() },
      { label: 'الفرق مستلم − مسجل', value: valid ? `${getQuantityDiscrepancy(item.totalQty, received!)} ${item.uom || ''}`.trim() : 'غير محسوب؛ بيانات الاستلام/التسجيل ناقصة أو غير صالحة' },
      { label: 'سياق المستودع', value: inspection ? warehouseContextLabel(inspection.context) : 'لا يوجد سجل معاينة مستودع' },
      { label: 'ملاحظات المعاينة', value: inspection?.notes ?? null },
    ], !inspection || received === null || received === undefined ? 'warning' : undefined, inspection ? [createReportSourceRef('warehouseInspections', inspection)] : []);
  });
  const missingInspectionRows = filtered(dataset, 'shipments', filters, 'warehouse')
    .filter((shipment) => !dataset.relations.warehouseInspectionsByShipmentId.has(shipment.id))
    .map((shipment) => reportRow('shipments', shipment, shipment.localReference, 'معاينة المستودع غير موجودة', [
      { label: 'القسم', value: getCurrentDepartmentShortName(shipment.department) },
      { label: 'الجهة', value: shipment.entityName },
      { label: 'المعلومة', value: 'لا يوجد سجل warehouseInspections مرتبط؛ لم يُستنتج الاستلام أو التخزين.' },
    ], 'danger'));
  return {
    id: 'warehouse', title: 'تقارير الوصول والاستلام والمستودعات',
    description: 'تُعرض متطلبات المستودع بحسب السياق المحفوظ. حقول الحجر وخطة التوزيع لا تُعرض إلا عند انطباق سياقها.',
    sections: [
      { id: 'warehouse-counts', title: 'توزيع سياقات المستودعات', metrics: [
        countMetric('warehouseInspections', inspections, 'warehouse.inspections', 'معاينات المستودعات', 'معاينة'),
        ...groupedMetrics(dataset, 'warehouseInspections', inspections, 'context', 'سياق المستودع', (row) => row.context, (key) => warehouseContextLabel(key as WarehouseContext), 'معاينة'),
      ] },
      { id: 'warehouse-records', title: 'سجلات الوصول والاستلام', rows: inspectionRows, emptyMessage: 'لا توجد معاينات مستودعات مطابقة.' },
      { id: 'warehouse-quantities', title: 'الكميات المسجلة مقابل المستلمة', description: 'الفروق تظهر فقط عند وجود كميتين رقميتين غير سالبتين؛ القيمة الناقصة لا تُفسر على أنها صفر.', rows: quantityRows, emptyMessage: 'لا توجد أصناف مطابقة للمقارنة.' },
      { id: 'warehouse-missing', title: 'سجلات معاينة مستودع مفقودة', rows: missingInspectionRows, emptyMessage: 'كل المعاملات المطابقة لها سجل معاينة مستودع.' },
    ],
  };
}

function buildLaboratoryReport(dataset: ReportDataset, filters: ReportFilters): ReportModuleModel {
  const samples = filtered(dataset, 'sampleRecords', filters, 'laboratory');
  const custodyEvents = filtered(dataset, 'custodyEvents', filters, 'laboratory')
    .slice().sort((a, b) => a.occurredAt.localeCompare(b.occurredAt));
  const results = filtered(dataset, 'laboratoryResults', filters, 'laboratory');
  const items = filtered(dataset, 'shipmentItems', filters, 'laboratory');
  const sampleRows = samples.map((row) => {
    const item = linkedItem(dataset, row.itemId, row.shipmentId);
    return reportRow('sampleRecords', row, row.sampleNo || row.id, `الصنف ${item?.itemName ?? row.itemId} · التشغيلة ${item?.batchNo || 'غير مسجلة'}`, [
      { label: 'باركود', value: row.barcode },
      { label: 'تاريخ السحب', value: isoDate(row.collectedAt) },
      { label: 'سحب بواسطة', value: row.collectedBy },
      { label: 'الكمية', value: `${displayValue(row.quantity)} ${row.unit}`.trim() },
      { label: 'الختم', value: row.sealNo },
      { label: 'المعاملة', value: dataset.relations.shipmentsById.get(row.shipmentId)?.localReference ?? row.shipmentId },
    ], undefined, itemSourceRefs(dataset, row.itemId));
  });
  const custodyRows = custodyEvents.map((row) => {
    const sampleCandidate = dataset.relations.samplesById.get(row.sampleId);
    const sample = sampleCandidate?.shipmentId === row.shipmentId ? sampleCandidate : undefined;
    return reportRow('custodyEvents', row, `${row.fromName || 'جهة غير مسجلة'} ← ${row.toName || 'جهة غير مسجلة'}`, `العينة ${sample?.sampleNo ?? row.sampleId}`, [
      { label: 'وقت الحدث', value: isoDate(row.occurredAt) },
      { label: 'من', value: row.fromName },
      { label: 'إلى', value: row.toName },
      { label: 'الختم', value: row.sealNo },
      { label: 'ملاحظات', value: row.notes },
    ], undefined, sample ? itemSourceRefs(dataset, sample.itemId) : []);
  });
  const resultRows = results.map((row) => {
    const item = linkedItem(dataset, row.itemId, row.shipmentId);
    const sample = linkedSample(dataset, row.sampleId, row.itemId, row.shipmentId);
    return reportRow('laboratoryResults', row, row.testReference || row.id, `${row.evaluationType} · ${row.status}`, [
      { label: 'المعاملة', value: dataset.relations.shipmentsById.get(row.shipmentId)?.localReference ?? row.shipmentId },
      { label: 'الصنف / التشغيلة', value: `${item?.itemName ?? row.itemId} / ${item?.batchNo || 'غير مسجلة'}` },
      { label: 'نوع التقييم', value: row.evaluationType },
      { label: 'النتيجة المسجلة', value: row.status },
      { label: 'العينة المرتبطة', value: sample?.sampleNo ?? (row.sampleId ? row.sampleId : null) },
      { label: 'الإجراء / التاريخ', value: `${displayValue(row.procedure)} / ${isoDate(row.testDate)}` },
      { label: 'المقيّم', value: row.evaluator },
      { label: 'ملاحظات', value: row.notes },
    ], row.status === 'nonconforming' ? 'danger' : row.status === 'pending' ? 'warning' : undefined, itemSourceRefs(dataset, row.itemId));
  });
  const awaiting = items.filter((item) => {
    const linkedResults = (dataset.relations.laboratoryResultsByItemId.get(item.id) ?? [])
      .filter((result) => result.itemId === item.id && result.shipmentId === item.shipmentId);
    return !linkedResults.some((result) => result.status !== 'pending' && result.evaluationType !== 'unset');
  });
  const awaitingRows = awaiting.map((item) => {
    const linkedResults = (dataset.relations.laboratoryResultsByItemId.get(item.id) ?? [])
      .filter((result) => result.itemId === item.id && result.shipmentId === item.shipmentId);
    const pendingResult = linkedResults[0];
    return reportRow('shipmentItems', item, item.itemName, `التشغيلة ${item.batchNo || 'غير مسجلة'}`, [
      { label: 'المعاملة', value: dataset.relations.shipmentsById.get(item.shipmentId)?.localReference ?? item.shipmentId },
      { label: 'التقييم', value: pendingResult ? `${pendingResult.evaluationType} · ${pendingResult.status}` : 'لا توجد نتيجة مرتبطة بالصنف' },
      { label: 'سبب الإدراج', value: pendingResult ? 'النتيجة معلقة أو نوع التقييم غير محدد' : 'لا توجد نتيجة مخبرية/فنية مرتبطة' },
    ], 'warning', itemSourceRefs(dataset, item.id));
  });
  const laboratoryWithoutSample = results.filter((result) => {
    if (result.evaluationType !== 'laboratory') return false;
    const sample = result.sampleId ? dataset.relations.samplesById.get(result.sampleId) : undefined;
    return !sample || sample.itemId !== result.itemId || sample.shipmentId !== result.shipmentId;
  }).map((row) => reportRow('laboratoryResults', row, row.testReference || row.id, 'تقييم مخبري دون عينة مطابقة مرتبطة', [
    { label: 'الصنف', value: linkedItem(dataset, row.itemId, row.shipmentId)?.itemName ?? row.itemId },
    { label: 'رقم العينة المسجل', value: row.sampleId ?? null },
    { label: 'النتيجة', value: row.status },
  ], 'danger', itemSourceRefs(dataset, row.itemId)));
  const labResultsWithoutCustody = results.filter((result) => {
    if (result.evaluationType !== 'laboratory') return false;
    const sample = linkedSample(dataset, result.sampleId, result.itemId, result.shipmentId);
    return !sample || !(dataset.relations.custodyEventsBySampleId.get(sample.id) ?? [])
      .some((event) => event.sampleId === sample.id && event.shipmentId === result.shipmentId);
  }).map((row) => reportRow('laboratoryResults', row, row.testReference || row.id, 'عينة تقييم مخبري بلا حدث حيازة', [
    { label: 'العينة', value: row.sampleId ?? null },
    { label: 'المعاملة', value: dataset.relations.shipmentsById.get(row.shipmentId)?.localReference ?? row.shipmentId },
    { label: 'الإجراء', value: row.procedure },
  ], 'warning', itemSourceRefs(dataset, row.itemId)));
  return {
    id: 'laboratory', title: 'تقارير العينات وسلسلة الحيازة والمختبر',
    description: 'تُفصل العينات والأحداث والنتائج. متطلبات العينة والحيازة تُراجع فقط للتقييم المخبري وفق قواعد التحقق الحالية.',
    sections: [
      { id: 'laboratory-counts', title: 'أعداد العينات والنتائج', metrics: [
        countMetric('sampleRecords', samples, 'laboratory.samples', 'العينات المسجلة', 'عينة'),
        ...groupedMetrics(dataset, 'laboratoryResults', results, 'status', 'حالة النتيجة', (row) => row.status, undefined, 'نتيجة'),
        ...groupedMetrics(dataset, 'laboratoryResults', results, 'evaluationType', 'نوع التقييم', (row) => row.evaluationType, (key) => key === 'laboratory' ? 'مختبري' : key === 'technical' ? 'فني' : 'غير محدد', 'تقييم'),
        metricFromRefs('laboratory.awaiting', 'أصناف تنتظر نتيجة مكتملة', awaiting.length, 'صنف', awaiting.flatMap((row) => itemSourceRefs(dataset, row.id)), 'يشمل الصنف بلا نتيجة أو المرتبط بنتيجة معلقة/نوع تقييم غير محدد؛ المصادر تتضمن صف الصنف والنتائج المرتبطة إن وجدت.', 'warning'),
      ] },
      { id: 'laboratory-samples', title: 'سجلات العينات', rows: sampleRows, emptyMessage: 'لا توجد عينات مطابقة.' },
      { id: 'laboratory-custody', title: 'تسلسل أحداث الحيازة', description: 'الترتيب بحسب occurredAt؛ لا يُعاد بناء أحداث غير محفوظة.', rows: custodyRows, emptyMessage: 'لا توجد أحداث حيازة مطابقة.' },
      { id: 'laboratory-results', title: 'النتائج المخبرية والتقييمات الفنية', rows: resultRows, emptyMessage: 'لا توجد نتائج مطابقة.' },
      { id: 'laboratory-awaiting', title: 'أصناف تنتظر التقييم', rows: awaitingRows, emptyMessage: 'لا توجد أصناف تنتظر التقييم.' },
      { id: 'laboratory-no-sample', title: 'التقييمات المخبرية بلا عينة مرتبطة', rows: laboratoryWithoutSample, emptyMessage: 'لا توجد نتيجة تقييم مخبري بلا عينة مطابقة.' },
      { id: 'laboratory-no-custody', title: 'التقييمات المخبرية بلا سلسلة حيازة', rows: labResultsWithoutCustody, emptyMessage: 'كل النتائج المخبرية المطابقة لها حدث حيازة مسجل للعينة.' },
    ],
  };
}

function buildReleaseReport(dataset: ReportDataset, filters: ReportFilters): ReportModuleModel {
  const shipments = filtered(dataset, 'shipments', filters, 'release');
  const certificates = filtered(dataset, 'releaseCertificates', filters, 'release');
  const permits = filtered(dataset, 'transportPermits', filters, 'release');
  const items = filtered(dataset, 'shipmentItems', filters, 'release');
  const certificateRows = certificates.map((row) => reportRow('releaseCertificates', row, row.certificateNo, `إفراج محلي · ${isoDate(row.createdAt)}`, [
    { label: 'المعاملة', value: dataset.relations.shipmentsById.get(row.shipmentId)?.localReference ?? row.shipmentId },
    { label: 'الحالة', value: 'محلي · غير رسمي' },
    { label: 'تنبيه السجل', value: row.disclaimer },
  ], 'warning', shipmentSourceRefs(dataset, row.shipmentId)));
  const permitRows = permits.map((row) => {
    const item = linkedItem(dataset, row.itemId, row.shipmentId);
    return reportRow('transportPermits', row, row.permitNo, `تصريح محلي · ${isoDate(row.issuedAt)}`, [
      { label: 'المعاملة', value: dataset.relations.shipmentsById.get(row.shipmentId)?.localReference ?? row.shipmentId },
      { label: 'الصنف / التشغيلة', value: item ? `${item.itemName} / ${item.batchNo}` : row.itemId },
      { label: 'الوجهة', value: row.destination },
      { label: 'الكمية المصرح بها', value: `${displayValue(row.quantity)} ${row.unit}`.trim() },
      { label: 'الغرض', value: row.purpose },
      { label: 'التوصيف', value: 'سجل محلي غير رسمي' },
    ], 'warning', itemSourceRefs(dataset, row.itemId));
  });
  const decisions = shipments.map((shipment) => {
    const aggregate = buildShipmentAggregate(dataset, shipment);
    if (!aggregate) {
      const reasons = dataset.findings.filter((finding) => finding.table === 'shipments' && finding.recordKey === shipment.id).map((finding) => finding.message);
      return { shipment, blockers: reasons.length ? reasons : ['سجلات المراحل المطلوبة للتقييم غير مكتملة.'], eligible: false };
    }
    const blockers = getReleaseBlockers(aggregate);
    return { shipment, blockers, eligible: blockers.length === 0 };
  });
  const releasedShipmentIds = new Set(certificates.filter((row) => dataset.relations.shipmentsById.has(row.shipmentId)).map((row) => row.shipmentId));
  const eligible = decisions.filter((decision) => decision.eligible && !releasedShipmentIds.has(decision.shipment.id)).map((decision) => decision.shipment);
  const blocked = decisions.filter((decision) => !decision.eligible && !releasedShipmentIds.has(decision.shipment.id));
  const decisionRows = blocked.map(({ shipment, blockers }) => reportRow('shipments', shipment, shipment.localReference, 'غير مؤهل حالياً للإفراج المحلي وفق القواعد الحالية', [
    { label: 'الجهة', value: shipment.entityName },
    { label: 'الحالة المسجلة', value: WORKFLOW_STATUS_LABELS[shipment.workflowStatus] },
    { label: 'أسباب الحجب', value: blockers.join('؛ ') },
  ], 'danger', shipmentSourceRefs(dataset, shipment.id)));
  const eligibilityRows = eligible.map((shipment) => reportRow('shipments', shipment, shipment.localReference, 'مستوفٍ لقواعد الإفراج المحلية الحالية', [
    { label: 'الجهة', value: shipment.entityName },
    { label: 'القسم', value: getCurrentDepartmentShortName(shipment.department) },
    { label: 'الحالة', value: WORKFLOW_STATUS_LABELS[shipment.workflowStatus] },
    { label: 'قيد مهم', value: 'الأهلية لا تنشئ شهادة ولا تعني اعتماداً تنظيمياً.' },
  ], 'success', shipmentSourceRefs(dataset, shipment.id)));
  const quantityRows: ReportDisplayRow[] = items.map((item) => {
    const itemPermits = dataset.relations.transportPermitsByItemId.get(item.id) ?? [];
    const referencesValid = itemPermits.every((permit) => permit.shipmentId === item.shipmentId
      && Number.isFinite(permit.quantity) && permit.quantity > 0 && permit.unit === item.uom);
    const itemValid = Number.isFinite(item.totalQty) && item.totalQty >= 0;
    const permitted = referencesValid ? itemPermits.reduce((sum, permit) => sum + permit.quantity, 0) : null;
    const remaining = itemValid && permitted !== null ? item.totalQty - permitted : null;
    return reportRow('shipmentItems', item, item.itemName, `التشغيلة ${item.batchNo || 'غير مسجلة'}`, [
      { label: 'المعاملة', value: dataset.relations.shipmentsById.get(item.shipmentId)?.localReference ?? item.shipmentId },
      { label: 'الكمية الكلية المسجلة', value: `${displayValue(item.totalQty)} ${item.uom}`.trim() },
      { label: 'إجمالي التصاريح المحلية', value: permitted === null ? 'غير محسوب بسبب بيانات تصريح غير صالحة' : `${displayValue(permitted)} ${item.uom}`.trim() },
      { label: 'المتبقي المحسوب', value: remaining === null ? 'غير محسوب؛ تحقق من الكميات والوحدات والروابط' : `${displayValue(remaining)} ${item.uom}`.trim() },
      { label: 'التصاريح المرتبطة', value: itemPermits.length },
    ], remaining !== null && remaining < 0 ? 'danger' : undefined, itemSourceRefs(dataset, item.id));
  });
  const nonEligibleItems = items.filter((item) => {
    const shipment = dataset.relations.shipmentsById.get(item.shipmentId);
    const aggregate = shipment ? buildShipmentAggregate(dataset, shipment) : null;
    return !aggregate || !canIssuePermitForItem(aggregate, item.id);
  }).map((item) => {
    const inspection = (dataset.relations.itemInspectionsByItemId.get(item.id) ?? []).find((entry) => entry.shipmentId === item.shipmentId);
    const lab = (dataset.relations.laboratoryResultsByItemId.get(item.id) ?? []).find((entry) => entry.shipmentId === item.shipmentId);
    return reportRow('shipmentItems', item, item.itemName, `التشغيلة ${item.batchNo || 'غير مسجلة'}`, [
      { label: 'المعاملة', value: dataset.relations.shipmentsById.get(item.shipmentId)?.localReference ?? item.shipmentId },
      { label: 'حالة التفتيش المسجلة', value: inspection?.status ?? null },
      { label: 'نتيجة المختبر المسجلة', value: lab?.status ?? null },
      { label: 'قيد', value: 'عدم الأهلية حسب دالة canIssuePermitForItem وقواعد المجال الحالية؛ لا يُستنتج رفض نهائي.' },
    ], 'warning', shipmentSourceRefs(dataset, item.shipmentId));
  });
  return {
    id: 'release', title: 'تقارير الإفراج المحلي وتصاريح النقل',
    description: 'السجلات المحلية موصوفة بوضوح بأنها غير رسمية. حساب الأهلية وأسباب الحجب يعتمد قواعد المجال الحالية دون إصدار سجلات جديدة.',
    sections: [
      { id: 'release-counts', title: 'سجلات الإفراج والتصاريح والأهلية', metrics: [
        countMetric('releaseCertificates', certificates.filter((row) => dataset.relations.shipmentsById.has(row.shipmentId)), 'release.certificates', 'سجلات الإفراج المحلي المرتبطة', 'سجل محلي'),
        metricFromRefs('release.eligible', 'معاملات مستوفية حالياً لقواعد الإفراج', eligible.length, 'معاملة', eligible.flatMap((shipment) => shipmentSourceRefs(dataset, shipment.id)), 'عدد المعاملات المستوفية لقواعد المجال؛ المصدر يتضمن سجلات كل معاملة التي أسهمت في التقييم.'),
        metricFromRefs('release.blocked', 'معاملات محجوبة حالياً', blocked.length, 'معاملة', blocked.flatMap(({ shipment }) => shipmentSourceRefs(dataset, shipment.id)), 'أسباب الحجب محسوبة بدوال المجال المحلية الحالية؛ المصدر يتضمن سجلات كل معاملة.', 'danger'),
        countMetric('transportPermits', permits.filter((row) => dataset.relations.shipmentsById.has(row.shipmentId) && dataset.relations.itemsById.has(row.itemId)), 'release.permits', 'تصاريح نقل محلية مرتبطة', 'تصريح'),
      ] },
      { id: 'release-certificates', title: 'سجلات الإفراج المحلية', description: 'لا تصف هذه السجلات أو رموز QR بأنها رسمية أو موقعة أو قابلة للتحقق الخارجي.', rows: certificateRows, emptyMessage: 'لا توجد سجلات إفراج محلية مطابقة.' },
      { id: 'release-permits', title: 'تصاريح النقل المحلية', rows: permitRows, emptyMessage: 'لا توجد تصاريح محلية مطابقة.' },
      { id: 'release-eligibility', title: 'معاملات مستوفية لقواعد الإفراج الحالية', rows: eligibilityRows, emptyMessage: 'لا توجد معاملات مستوفية حالياً.' },
      { id: 'release-blocked', title: 'المعاملات وأسباب الحجب', rows: decisionRows, emptyMessage: 'لا توجد معاملات محجوبة ضمن النتائج.' },
      { id: 'release-remaining', title: 'الكميات المتبقية للتصريح بحسب الصنف', rows: quantityRows, emptyMessage: 'لا توجد أصناف مطابقة لحساب الكمية.' },
      { id: 'release-items-ineligible', title: 'الأصناف غير المؤهلة للتصريح وفق القواعد الحالية', rows: nonEligibleItems, emptyMessage: 'لا توجد أصناف غير مؤهلة ضمن النتائج.' },
    ],
  };
}

function departmentDetails(department: DepartmentId, shipment: ShipmentRecord, item?: ShipmentItem, warehouse?: ReturnType<ReportDataset['relations']['warehouseInspectionsByShipmentId']['get']>) {
  const details: Array<{ label: string; value: unknown }> = [];
  if (!item) {
    details.push({ label: 'المعاملة', value: shipment.localReference }, { label: 'الجهة', value: shipment.entityName }, { label: 'المورد', value: shipment.supplierName }, { label: DEPARTMENTS[department].licenseLabel, value: shipment.licenseNo });
    switch (department) {
      case 'medicines': details.push({ label: 'الاعتماد / البنك', value: `${displayValue(shipment.lcNumber)} / ${displayValue(shipment.bankName)}` }); break;
      case 'medical_supplies': details.push({ label: 'شهادة الجودة', value: shipment.qualityCert }, { label: 'متطلبات المعايرة', value: shipment.calibrationReq }); break;
      case 'raw_materials': details.push({ label: 'فئة المادة', value: shipment.materialCategory }, { label: 'ضبط السلائف', value: shipment.precursorControl }); break;
      case 'organizations': details.push({ label: 'COTO', value: shipment.cotoRef }, { label: 'الإعفاء NCGS', value: shipment.ncgsRef }, { label: 'مذكرة الوزارة', value: `${displayValue(shipment.mohMemoNo)} / ${displayValue(shipment.mohMemoDate)}` }, { label: 'المخلص', value: shipment.clearingAgent }, { label: 'تعهد غير تجاري', value: shipment.nonCommercialPledge }); break;
    }
    if (warehouse?.context === 'humanitarian_organization_warehouse') details.push({ label: 'خطة التوزيع', value: warehouse.distributionPlanVerified });
    if (warehouse?.context === 'factory_quarantine_warehouse') details.push({ label: 'منطقة الحجر', value: warehouse.quarantineZoneAssigned });
    return details;
  }
  details.push({ label: 'المعاملة', value: shipment.localReference }, { label: 'الصنف / التشغيلة', value: `${item.itemName} / ${item.batchNo}` }, { label: 'الكمية / الوحدة', value: `${displayValue(item.totalQty)} ${item.uom}`.trim() });
  switch (department) {
    case 'medicines': details.push({ label: 'شرط التخزين', value: item.storageCondition }, { label: 'التصنيع / الانتهاء', value: `${isoDate(item.manufacturingDate)} / ${isoDate(item.expiryDate)}` }, { label: 'مرجع الفاتورة', value: `${displayValue(item.invoiceNo)} / ${isoDate(item.invoiceDate)}` }, { label: 'الاعتماد / البنك', value: `${displayValue(shipment.lcNumber)} / ${displayValue(shipment.bankName)}` }); break;
    case 'medical_supplies': details.push({ label: 'تصنيف الجهاز', value: item.deviceClass }, { label: 'التعقيم', value: item.sterilizationStatus }, { label: 'المعايرة', value: shipment.calibrationReq }, { label: 'شهادة الجودة', value: shipment.qualityCert }); break;
    case 'raw_materials': details.push({ label: 'فئة المادة', value: shipment.materialCategory }, { label: 'ضبط السلائف', value: shipment.precursorControl }, { label: 'الدستور', value: item.pharmacopoeia }, { label: 'COA', value: item.coaNo }, { label: 'النقاوة', value: item.assayPurity }, { label: 'العبوات / الوزن الإجمالي والصافي كغ', value: `${displayValue(item.drumsCount)} / ${displayValue(item.grossWeightKg)} / ${displayValue(item.netWeightKg)}` }); break;
    case 'organizations': details.push({ label: 'COTO / الإعفاء', value: `${displayValue(shipment.cotoRef)} / ${displayValue(shipment.ncgsRef)}` }, { label: 'مذكرة الوزارة', value: `${displayValue(shipment.mohMemoNo)} / ${displayValue(shipment.mohMemoDate)}` }, { label: 'المخلص / التعهد', value: `${displayValue(shipment.clearingAgent)} / ${displayValue(shipment.nonCommercialPledge)}` }, { label: 'خطة التوزيع', value: warehouse?.context === 'humanitarian_organization_warehouse' ? warehouse.distributionPlanVerified : 'غير منطبقة على السياق المسجل' }); break;
  }
  return details;
}

export function buildSourceTableRows(dataset: ReportDataset, table: ReportTableName): ReportDisplayRow[] {
  return getReportTableRows(dataset, table).map((row) => {
    switch (table) {
      case 'shipments': {
        const shipment = row as ReportRowByTable['shipments'];
        return reportRow(table, shipment, shipment.localReference, getCurrentDepartmentShortName(shipment.department), [
          { label: 'المرجع الخارجي', value: shipment.externalReference },
          { label: 'تاريخ التسجيل', value: isoDate(shipment.submissionDate) },
          { label: 'الجهة / المورد', value: `${displayValue(shipment.entityName)} / ${displayValue(shipment.supplierName)}` },
          { label: 'المنشأ / المنفذ', value: `${displayValue(shipment.countryOfOrigin)} / ${displayValue(shipment.portOfDischarge)}` },
          ...departmentDetails(shipment.department, shipment, undefined, dataset.relations.warehouseInspectionsByShipmentId.get(shipment.id)),
          { label: 'الحالة', value: WORKFLOW_STATUS_LABELS[shipment.workflowStatus] },
        ], undefined, shipmentSourceRefs(dataset, shipment.id));
      }
      case 'containers': {
        const container = row as ReportRowByTable['containers'];
        const containerItems = (dataset.relations.itemsByShipmentId.get(container.shipmentId) ?? []).filter((item) => item.containerId === container.id);
        const relatedRefs: ReportSourceRef[] = [
          ...(dataset.relations.shipmentsById.get(container.shipmentId) ? [createReportSourceRef('shipments', dataset.relations.shipmentsById.get(container.shipmentId)!)] : []),
          ...containerItems.map((item) => createReportSourceRef('shipmentItems', item)),
          ...(dataset.relations.containerInspectionsByContainerId.get(container.id) ?? []).map((inspection) => createReportSourceRef('containerInspections', inspection)),
        ];
        return reportRow(table, container, container.containerNo, `المعاملة ${dataset.relations.shipmentsById.get(container.shipmentId)?.localReference ?? container.shipmentId}`, [
          { label: 'الختم / بوليصة الشحن', value: `${displayValue(container.sealNo)} / ${displayValue(container.billOfLadingNo)}` },
          { label: 'النوع / الحرارة المطلوبة °C', value: `${displayValue(container.containerType)} / ${displayValue(container.requiredTempC)}` },
          { label: 'ملاحظات', value: container.notes },
        ], undefined, relatedRefs);
      }
      case 'shipmentItems': {
        const item = row as ReportRowByTable['shipmentItems'];
        const shipment = dataset.relations.shipmentsById.get(item.shipmentId);
        return reportRow(table, item, item.itemName, `التشغيلة ${item.batchNo || 'غير مسجلة'} · ${shipment ? getCurrentDepartmentShortName(shipment.department) : item.shipmentId}`,
          shipment ? departmentDetails(shipment.department, shipment, item, dataset.relations.warehouseInspectionsByShipmentId.get(item.shipmentId)) : [
            { label: 'رقم الفاتورة', value: item.invoiceNo }, { label: 'رمز المادة / HS', value: `${item.materialCode} / ${item.hsCode}` },
            { label: 'الكمية / الوحدة', value: `${displayValue(item.totalQty)} ${item.uom}` },
          ], undefined, itemSourceRefs(dataset, item.id));
      }
      case 'fieldInspections': {
        const inspection = row as ReportRowByTable['fieldInspections'];
        return reportRow(table, inspection, dataset.relations.shipmentsById.get(inspection.shipmentId)?.localReference ?? inspection.shipmentId, inspection.inspectorName, [
          { label: 'الممثل', value: inspection.representativeName }, { label: 'GPS', value: inspection.gps ? `${inspection.gps.latitude}, ${inspection.gps.longitude} · ±${displayValue(inspection.gps.accuracyMeters)} م` : null },
          { label: 'التحريز', value: `${displayValue(inspection.seizureNo)} / ${displayValue(inspection.seizureReason)}` }, { label: 'ملاحظات', value: inspection.notes },
        ], undefined, shipmentSourceRefs(dataset, inspection.shipmentId));
      }
      case 'containerInspections': {
        const inspection = row as ReportRowByTable['containerInspections'];
        const containerCandidate = dataset.relations.containersById.get(inspection.containerId);
        const container = containerCandidate?.shipmentId === inspection.shipmentId ? containerCandidate : undefined;
        return reportRow(table, inspection, container?.containerNo ?? inspection.containerId, `المعاملة ${dataset.relations.shipmentsById.get(inspection.shipmentId)?.localReference ?? inspection.shipmentId}`, [
          { label: 'الختم', value: inspection.sealStatus }, { label: 'الحرارة المقاسة °C', value: inspection.actualTempC },
          { label: 'حالة الحرارة المسجلة', value: inspection.temperatureStatus }, { label: 'ملاحظات', value: inspection.notes },
        ], undefined, container ? [createReportSourceRef('containers', container)] : []);
      }
      case 'itemInspections': {
        const inspection = row as ReportRowByTable['itemInspections'];
        const item = linkedItem(dataset, inspection.itemId, inspection.shipmentId);
        return reportRow(table, inspection, item?.itemName ?? inspection.itemId, `التشغيلة ${item?.batchNo || 'غير مسجلة'}`, [
          { label: 'النتيجة', value: inspection.status }, { label: 'الكمية الفعلية', value: inspection.actualQuantity },
          { label: 'جمع عينة', value: inspection.sampleCollected }, { label: 'ملاحظات', value: inspection.notes },
        ], undefined, itemSourceRefs(dataset, inspection.itemId));
      }
      case 'warehouseInspections': {
        const inspection = row as ReportRowByTable['warehouseInspections'];
        return reportRow(table, inspection, dataset.relations.shipmentsById.get(inspection.shipmentId)?.localReference ?? inspection.shipmentId, warehouseContextLabel(inspection.context), [
          { label: 'تاريخ الوصول', value: isoDate(inspection.arrivalDate) }, { label: 'تأكيد الاستلام / سلامة الختم', value: `${boolLabel(inspection.receiptConfirmed)} / ${boolLabel(inspection.temporarySealIntact)}` },
          { label: 'التخزين / حرارة المستودع', value: `${boolLabel(inspection.storageCompliant)} / ${displayValue(inspection.warehouseTempC)} °C` },
          ...(inspection.context === 'factory_quarantine_warehouse' ? [{ label: 'منطقة الحجر', value: boolLabel(inspection.quarantineZoneAssigned) }] : []),
          ...(inspection.context === 'humanitarian_organization_warehouse' ? [{ label: 'خطة التوزيع', value: boolLabel(inspection.distributionPlanVerified) }] : []),
        ], undefined, shipmentSourceRefs(dataset, inspection.shipmentId));
      }
      case 'sampleRecords': {
        const sample = row as ReportRowByTable['sampleRecords'];
        const item = linkedItem(dataset, sample.itemId, sample.shipmentId);
        return reportRow(table, sample, sample.sampleNo || sample.id, `الصنف ${item?.itemName ?? sample.itemId} · ${item?.batchNo || 'تشغيلة غير مسجلة'}`, [
          { label: 'الباركود', value: sample.barcode }, { label: 'السحب / بواسطة', value: `${isoDate(sample.collectedAt)} / ${displayValue(sample.collectedBy)}` },
          { label: 'الكمية', value: `${displayValue(sample.quantity)} ${sample.unit}` }, { label: 'الختم', value: sample.sealNo },
        ], undefined, itemSourceRefs(dataset, sample.itemId));
      }
      case 'custodyEvents': {
        const event = row as ReportRowByTable['custodyEvents'];
        const sampleCandidate = dataset.relations.samplesById.get(event.sampleId);
        const sample = sampleCandidate?.shipmentId === event.shipmentId ? sampleCandidate : undefined;
        return reportRow(table, event, `${event.fromName || 'غير مسجل'} ← ${event.toName || 'غير مسجل'}`, `العينة ${sample?.sampleNo ?? event.sampleId}`, [
          { label: 'وقت الحدث', value: isoDate(event.occurredAt) }, { label: 'الختم', value: event.sealNo }, { label: 'ملاحظات', value: event.notes },
        ], undefined, sample ? itemSourceRefs(dataset, sample.itemId) : []);
      }
      case 'laboratoryResults': {
        const result = row as ReportRowByTable['laboratoryResults'];
        const item = linkedItem(dataset, result.itemId, result.shipmentId);
        return reportRow(table, result, result.testReference || result.id, `${result.evaluationType} · ${result.status}`, [
          { label: 'الصنف / التشغيلة', value: `${item?.itemName ?? result.itemId} / ${item?.batchNo || 'غير مسجلة'}` },
          { label: 'العينة', value: result.sampleId }, { label: 'الإجراء / التاريخ', value: `${displayValue(result.procedure)} / ${isoDate(result.testDate)}` },
          { label: 'المقيّم / الملاحظات', value: `${displayValue(result.evaluator)} / ${displayValue(result.notes)}` },
        ], undefined, itemSourceRefs(dataset, result.itemId));
      }
      case 'releaseCertificates': {
        const certificate = row as ReportRowByTable['releaseCertificates'];
        return reportRow(table, certificate, certificate.certificateNo, 'سجل إفراج محلي · غير رسمي', [
          { label: 'المعاملة', value: dataset.relations.shipmentsById.get(certificate.shipmentId)?.localReference ?? certificate.shipmentId },
          { label: 'التاريخ / الحالة', value: `${isoDate(certificate.createdAt)} / ${certificate.status}` }, { label: 'تنبيه', value: certificate.disclaimer },
        ], 'warning', shipmentSourceRefs(dataset, certificate.shipmentId));
      }
      case 'transportPermits': {
        const permit = row as ReportRowByTable['transportPermits'];
        const item = linkedItem(dataset, permit.itemId, permit.shipmentId);
        return reportRow(table, permit, permit.permitNo, `تصريح محلي · ${isoDate(permit.issuedAt)}`, [
          { label: 'المعاملة', value: dataset.relations.shipmentsById.get(permit.shipmentId)?.localReference ?? permit.shipmentId },
          { label: 'الصنف / التشغيلة', value: `${item?.itemName ?? permit.itemId} / ${item?.batchNo || 'غير مسجلة'}` },
          { label: 'الوجهة / الغرض', value: `${displayValue(permit.destination)} / ${displayValue(permit.purpose)}` },
          { label: 'الكمية', value: `${displayValue(permit.quantity)} ${permit.unit}` },
        ], 'warning', itemSourceRefs(dataset, permit.itemId));
      }
      case 'shippingDocuments': {
        const document = row as ReportRowByTable['shippingDocuments'];
        return reportRow(table, document, document.name, `المعاملة ${dataset.relations.shipmentsById.get(document.shipmentId)?.localReference ?? document.shipmentId}`, [
          { label: 'نوع MIME / الحجم', value: `${document.mimeType} / ${displayValue(document.sizeBytes)} بايت` }, { label: 'أضيف في', value: isoDate(document.addedAt) },
          { label: 'المحتوى', value: 'Blob غير محمّل في التقارير؛ يبقى ضمن النسخة الاحتياطية الكاملة.' },
        ], undefined, shipmentSourceRefs(dataset, document.shipmentId));
      }
      case 'auditLogs': {
        const event = row as ReportRowByTable['auditLogs'];
        const relatedShipmentId = dataset.relations.auditShipmentIdByLogId.get(event.id);
        return reportRow(table, event, event.action, `${event.entityType} · ${event.entityId}`, [
          { label: 'الوقت', value: isoDate(event.timestamp) }, { label: 'مرجع السجل', value: event.entityId }, { label: 'الملخص', value: event.summary },
          { label: 'المستخدم', value: 'لا تسجل البنية هوية مستخدم موثقة.' },
        ], undefined, relatedShipmentId ? shipmentSourceRefs(dataset, relatedShipmentId) : []);
      }
      case 'applicationSettings': {
        const setting = row as ReportRowByTable['applicationSettings'];
        return reportRow(table, setting, setting.key, 'بيانات تقنية وصفية فقط', [
          { label: 'آخر تحديث', value: isoDate(setting.updatedAt) }, { label: 'نوع القيمة', value: setting.valueKind }, { label: 'القيمة', value: 'محجوبة عن التقارير.' },
        ]);
      }
      case 'importHistory': {
        const history = row as ReportRowByTable['importHistory'];
        return reportRow(table, history, history.filename, `${getCurrentDepartmentShortName(history.department)} · ${history.status}`, [
          { label: 'التاريخ', value: isoDate(history.createdAt) }, { label: 'الصفوف (إجمالي/صالح/غير صالح/مكرر/مستورد)', value: `${history.totalRows} / ${history.validRows} / ${history.invalidRows} / ${history.duplicateRows} / ${history.importedRows}` },
        ]);
      }
      default: return reportRow(table, row as ReportRowByTable[typeof table], table, '', []);
    }
  });
}

function buildDepartmentReport(dataset: ReportDataset, definition: ReportModuleDefinition, filters: ReportFilters): ReportModuleModel {
  const department = definition.department!;
  const scoped = effectiveFilters(definition, filters);
  const shipments = filtered(dataset, 'shipments', scoped, 'department');
  const items = filtered(dataset, 'shipmentItems', scoped, 'department');
  const containers = filtered(dataset, 'containers', scoped, 'department');
  const results = filtered(dataset, 'laboratoryResults', scoped, 'department');
  const shipmentsById = new Map(shipments.map((row) => [row.id, row]));
  const itemRows = items.filter((item) => shipmentsById.has(item.shipmentId)).map((item) => {
    const shipment = shipmentsById.get(item.shipmentId)!;
    const warehouse = dataset.relations.warehouseInspectionsByShipmentId.get(item.shipmentId);
    const lab = (dataset.relations.laboratoryResultsByItemId.get(item.id) ?? []).find((result) => result.shipmentId === item.shipmentId);
    const inspection = (dataset.relations.itemInspectionsByItemId.get(item.id) ?? []).find((entry) => entry.shipmentId === item.shipmentId);
    return reportRow('shipmentItems', item, item.itemName, `${departmentDetails(department, shipment, item, warehouse).find((field) => field.label === 'الصنف / التشغيلة')?.value ?? item.batchNo}`, [
      ...departmentDetails(department, shipment, item, warehouse),
      ...(lab ? [{ label: 'نتيجة المختبر/الفني', value: `${lab.evaluationType} · ${lab.status}` }] : []),
      ...(inspection ? [{ label: 'نتيجة التفتيش', value: inspection.status }] : []),
    ], inspection?.status === 'seized' || lab?.status === 'nonconforming' ? 'warning' : undefined, itemSourceRefs(dataset, item.id));
  });
  const shipmentRows = shipments.map((shipment) => reportRow('shipments', shipment, shipment.localReference, getCurrentDepartmentDisplayName(department), departmentDetails(department, shipment, undefined, dataset.relations.warehouseInspectionsByShipmentId.get(shipment.id)), undefined, shipmentSourceRefs(dataset, shipment.id)));
  const resultRows = results.map((row) => {
    const item = linkedItem(dataset, row.itemId, row.shipmentId);
    return reportRow('laboratoryResults', row, row.testReference || row.id, `${row.evaluationType} · ${row.status}`, [
      { label: 'الصنف', value: item?.itemName ?? row.itemId },
      { label: 'التشغيلة', value: item?.batchNo ?? null },
      { label: 'مرجع الإجراء/التقييم', value: `${displayValue(row.procedure)} / ${displayValue(row.testReference)}` },
      { label: 'التاريخ / المقيم', value: `${isoDate(row.testDate)} / ${displayValue(row.evaluator)}` },
    ], undefined, itemSourceRefs(dataset, row.itemId));
  });
  const metrics: ReportMetricRow[] = [
    countMetric('shipments', shipments, `${department}.shipments`, 'المعاملات', 'معاملة'),
    countMetric('shipmentItems', items, `${department}.items`, 'الأصناف والتشغيلات', 'سجل صنف'),
    countMetric('containers', containers, `${department}.containers`, 'الحاويات', 'حاوية'),
    countMetric('laboratoryResults', results, `${department}.labResults`, 'النتائج المخبرية/الفنية', 'نتيجة'),
  ];
  return {
    id: definition.id,
    title: `تقارير ${getCurrentDepartmentDisplayName(department)}`,
    description: 'يعرض هذا المنظور حقول القسم المحدد وسياقه فقط، ولا يخلط الحقول التخصصية للأقسام الأخرى.',
    sections: [
      { id: `${department}-counts`, title: 'ملخص القسم', metrics },
      { id: `${department}-shipments`, title: 'معاملات القسم', rows: shipmentRows, emptyMessage: 'لا توجد معاملات مطابقة لهذا القسم.' },
      { id: `${department}-items`, title: 'الأصناف والحقول التخصصية', rows: itemRows, emptyMessage: 'لا توجد أصناف مطابقة لهذا القسم.' },
      { id: `${department}-lab`, title: 'التقييمات والنتائج ذات الصلة بالقسم', metrics: results.length ? groupedMetrics(dataset, 'laboratoryResults', results, 'status', 'حالة النتيجة', (row) => row.status, undefined, 'نتيجة') : undefined, rows: resultRows, emptyMessage: 'لا توجد نتائج مخبرية/فنية مطابقة.' },
    ],
  };
}

function buildAuditReport(dataset: ReportDataset, filters: ReportFilters): ReportModuleModel {
  const logs = filtered(dataset, 'auditLogs', filters, 'audit').slice().sort((a, b) => b.timestamp.localeCompare(a.timestamp));
  const rows = logs.map((row) => reportRow('auditLogs', row, row.action, `${row.entityType} · ${row.entityId}`, [
    { label: 'الوقت', value: row.timestamp },
    { label: 'نوع/إجراء الحدث', value: row.action },
    { label: 'الكيان', value: row.entityType },
    { label: 'مرجع السجل', value: row.entityId },
    { label: 'الملخص', value: row.summary },
  ], dataset.findings.some((finding) => finding.table === 'auditLogs' && finding.recordKey === row.id) ? 'warning' : undefined));
  return {
    id: 'audit', title: 'سجل التدقيق المحلي',
    description: 'يعرض timestamp وaction وentityType وentityId والملخص كما حُفظت. لا يوجد حقل هوية مستخدم موثقة في المخطط.',
    sections: [
      { id: 'audit-counts', title: 'أحداث التدقيق', metrics: [
        countMetric('auditLogs', logs, 'audit.events', 'أحداث التدقيق المطابقة', 'حدث'),
        ...groupedMetrics(dataset, 'auditLogs', logs, 'action', 'نوع/إجراء الحدث', (row) => row.action, undefined, 'حدث'),
      ] },
      { id: 'audit-events', title: 'الأحداث ومراجعها', rows, emptyMessage: 'لا توجد أحداث تدقيق مطابقة.' },
    ],
  };
}

function buildImportReport(dataset: ReportDataset, filters: ReportFilters): ReportModuleModel {
  const histories = filtered(dataset, 'importHistory', filters, 'imports').slice().sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const rows = histories.map((row) => reportRow('importHistory', row, row.filename, `${getCurrentDepartmentShortName(row.department)} · ${row.status}`, [
    { label: 'تاريخ الاستيراد', value: row.createdAt },
    { label: 'القسم', value: getCurrentDepartmentDisplayName(row.department) },
    { label: 'إجمالي الصفوف', value: row.totalRows },
    { label: 'صالحة', value: row.validRows },
    { label: 'غير صالحة', value: row.invalidRows },
    { label: 'مكررة', value: row.duplicateRows },
    { label: 'مستوردة', value: row.importedRows },
    { label: 'الحالة', value: row.status },
  ], row.status === 'failed' ? 'danger' : row.status === 'completed_with_skips' ? 'warning' : undefined));
  return {
    id: 'imports', title: 'سجل استيراد CSV',
    description: 'أسماء الملفات والأقسام وأعداد الصفوف والحالة من سجلات importHistory الفعلية؛ لا تُعاد محاولة الاستيراد من التقرير.',
    sections: [
      { id: 'import-counts', title: 'حجم سجل الاستيراد', metrics: [
        countMetric('importHistory', histories, 'imports.operations', 'عمليات الاستيراد', 'عملية'),
        metricFromRefs('imports.totalRows', 'مجموع الصفوف المسجلة في عمليات الاستيراد', histories.reduce((sum, row) => sum + (Number.isFinite(row.totalRows) ? row.totalRows : 0), 0), 'صف مسجل', histories.map((row) => createReportSourceRef('importHistory', row))),
        metricFromRefs('imports.importedRows', 'مجموع الصفوف المستوردة المسجلة', histories.reduce((sum, row) => sum + (Number.isFinite(row.importedRows) ? row.importedRows : 0), 0), 'صف مسجل', histories.map((row) => createReportSourceRef('importHistory', row))),
        ...groupedMetrics(dataset, 'importHistory', histories, 'status', 'حالة الاستيراد', (row) => row.status, (key) => key === 'completed' ? 'مكتمل' : key === 'completed_with_skips' ? 'مكتمل مع تجاوز صفوف' : key === 'failed' ? 'فشل' : key, 'عملية'),
      ] },
      { id: 'import-history', title: 'تفاصيل عمليات الاستيراد', rows, emptyMessage: 'لا توجد عمليات استيراد محفوظة مطابقة.' },
    ],
  };
}

function buildDataIntegrityReport(dataset: ReportDataset): ReportModuleModel {
  const tableSummaries = summarizeReportTables(dataset);
  const tableMetrics = tableSummaries.flatMap((summary) => {
    const rows = getReportTableRows(dataset, summary.table);
    const sourceRefs = rows.map((row) => createReportSourceRef(summary.table, row as never));
    const affectedKeys = new Set(dataset.findings.filter((finding) => finding.table === summary.table).map((finding) => finding.recordKey));
    const affectedRefs = sourceRefs.filter((ref) => affectedKeys.has(ref.key));
    return [
      metricFromRefs(`${summary.table}.recordCount`, `سجلات ${summary.label}`, summary.recordCount, 'سجل', sourceRefs,
        'عدد الصفوف المحفوظة في جدول المصدر؛ ليس نسبة، ومقامه جميع سجلات الجدول.'),
      ...(summary.recordsWithFindings > 0 ? [metricFromRefs(`${summary.table}.affectedRecords`, `سجلات ${summary.label} ذات تنبيه مباشر`, summary.recordsWithFindings, 'سجل متأثر', affectedRefs,
        'عدد السجلات التي أُسند إليها تنبيه مباشرة؛ لا يشمل الصفوف التي ذُكر جدولها كطرف مرتبط فقط.', 'warning')] : []),
    ];
  });
  const tableRows: ReportDisplayRow[] = tableSummaries.map((summary) => ({
    tableName: summary.table,
    sourceRefs: getReportTableRows(dataset, summary.table).map((row) => createReportSourceRef(summary.table, row as never)),
    title: summary.label,
    subtitle: summary.table,
    details: [
      { label: 'مجال البيانات', value: summary.area === 'transactions' ? 'المعاملات' : summary.area === 'inspection' ? 'التفتيش' : summary.area === 'laboratory' ? 'العينات والمختبر' : summary.area === 'release' ? 'الإفراج المحلي' : summary.area === 'governance' ? 'التدقيق والاستيراد' : 'تقني' },
      { label: 'الجدول', value: `مخزن Dexie «${summary.table}»` },
    ],
    tone: summary.recordsWithFindings ? 'warning' : 'neutral',
  }));
  const findingRefs: ReportSourceRef[] = dataset.findings.map((finding) => ({ table: finding.table, key: finding.recordKey }));
  const resolvedFindings = resolveReportSourceRefs(dataset, findingRefs);
  const findingRows: ReportDisplayRow[] = dataset.findings.map((finding, index) => {
    const anchorRef = findingRefs[index];
    const sourceRecord = resolvedFindings.get(reportSourceRefKey(anchorRef));
    const sourceRef = sourceRecord
      ? createReportSourceRef(finding.table, sourceRecord as never)
      : undefined;
    return {
      ...(sourceRef ? { sourceRef } : {}),
      tableName: finding.table,
      title: finding.message,
      subtitle: `${finding.code} · ${finding.kind}`,
      details: [
        { label: 'المصدر', value: `${finding.table} / ${finding.recordKey}` },
        { label: 'العلاقة المتوقعة', value: finding.relatedTable ? `${finding.relatedTable} / ${finding.relatedKey ?? 'غير محدد'}` : 'غير محددة في المخطط' },
        { label: 'الشدة', value: finding.severity },
      ],
      tone: finding.severity === 'error' ? 'danger' : 'warning',
    };
  });
  return {
    id: 'data-integrity', title: 'مصادر البيانات وسلامة العلاقات',
    description: 'تغطية مخازن Dexie الـ16. إعدادات التطبيق تعرض بيانات وصفية فقط، ومرفقات الشحن تعرض بيانات وصفية دون محتوى Blob.',
    sections: [
      { id: 'integrity-tables', title: 'مخزون الجداول ومصادرها', description: 'كل عدد قابل للتتبّع إلى صفوف جدول المصدر. اختر مؤشراً لفتح المعرّفات، أو افتح الجدول لعرض سجلاته.', metrics: tableMetrics, rows: tableRows, emptyMessage: 'لا توجد تعريفات لمصادر البيانات.' },
      { id: 'integrity-findings', title: 'العلاقات اليتيمة والمراجع غير السليمة', description: 'هذه التنبيهات لا تُعامل كسجلات مرتبطة سليمة ولا تدخل في علاقات المعاملة الصحيحة.', rows: findingRows, emptyMessage: 'لم تُكتشف روابط مكسورة أو مراجع مجهولة في اللقطة الحالية.' },
    ],
  };
}

export function getReportProfile(moduleId: ReportModuleId): ReportFilterProfileId | null {
  return moduleDefinition(moduleId).profile;
}

export function buildReportModule(
  dataset: ReportDataset,
  moduleId: ReportModuleId,
  inputFilters: ReportFilters,
): ReportModuleModel {
  const definition = moduleDefinition(moduleId);
  const filters = effectiveFilters(definition, inputFilters);
  if (moduleId.startsWith('department-')) return buildDepartmentReport(dataset, definition, filters);
  switch (moduleId) {
    case 'executive': return buildExecutiveReport(dataset, filters);
    case 'registration': return buildRegistrationReport(dataset, filters);
    case 'field-inspection': return buildFieldInspectionReport(dataset, filters);
    case 'warehouse': return buildWarehouseReport(dataset, filters);
    case 'laboratory': return buildLaboratoryReport(dataset, filters);
    case 'release': return buildReleaseReport(dataset, filters);
    case 'audit': return buildAuditReport(dataset, filters);
    case 'imports': return buildImportReport(dataset, filters);
    case 'data-integrity': return buildDataIntegrityReport(dataset);
    default: return buildExecutiveReport(dataset, filters);
  }
}
