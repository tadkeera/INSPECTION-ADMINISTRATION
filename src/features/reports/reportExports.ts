import { encodeCsvUtf8Bom } from '../../services/csvParser';
import {
  DEFAULT_REPORT_FILTERS, REPORT_FILTER_FIELDS, type ReportDataset, type ReportFilterProfileId,
  type ReportFilters, type ReportSourceRef,
} from './reportTypes';
import { getActiveReportFilterIds } from './reportFilters';
import {
  buildReportModule, getReportProfile, REPORT_MODULES,
  type ReportDisplayRow, type ReportMetricRow, type ReportModuleId, type ReportModuleModel,
} from './reportCatalog';

export interface ReportExportEntry {
  model: ReportModuleModel;
  filters: ReportFilters;
  profileId: ReportFilterProfileId | null;
}

export interface ActiveReportFilterMetadata {
  id: string;
  label: string;
  value: unknown;
}

export interface ReportFilterMetadata {
  profileId: ReportFilterProfileId | null;
  mode: 'not-applicable' | 'default' | 'filtered';
  departmentScope: string | null;
  activeFilters: readonly ActiveReportFilterMetadata[];
  summary: string;
}

const CSV_HEADERS = [
  'نوع الصف', 'نطاق التصدير', 'معرّف الوحدة', 'اسم الوحدة', 'القسم', 'معرّف العنصر', 'العنوان',
  'القيمة', 'وحدة القياس', 'جدول المصدر', 'مراجع المصدر (JSON)', 'التفاصيل/التفسير (JSON)',
  'بيانات المرشحات (JSON)', 'تاريخ لقطة البيانات',
] as const;

function sourceRefJson(refs: readonly ReportSourceRef[]): ReportSourceRef[] {
  return refs.map((ref) => ({
    table: ref.table,
    key: ref.key,
    ...(ref.shipmentId !== undefined ? { shipmentId: ref.shipmentId } : {}),
    ...(ref.itemId !== undefined ? { itemId: ref.itemId } : {}),
    ...(ref.containerId !== undefined ? { containerId: ref.containerId } : {}),
    ...(ref.sampleId !== undefined ? { sampleId: ref.sampleId } : {}),
    ...(ref.entityType !== undefined ? { entityType: ref.entityType } : {}),
    ...(ref.entityId !== undefined ? { entityId: ref.entityId } : {}),
  }));
}

function sourceRefsForRow(row: ReportDisplayRow): readonly ReportSourceRef[] {
  if (row.sourceRefs?.length) return row.sourceRefs;
  return row.sourceRef ? [row.sourceRef] : [];
}

function commonTable(refs: readonly ReportSourceRef[]): string {
  if (!refs.length) return '';
  const first = refs[0].table;
  return refs.every((ref) => ref.table === first) ? first : '';
}

export function createReportExportEntry(model: ReportModuleModel, filters: ReportFilters): ReportExportEntry {
  return { model, filters, profileId: getReportProfile(model.id) };
}

/** Build every catalog module from the same local snapshot, each using its own default filter profile. */
export function buildDefaultReportExportEntries(dataset: ReportDataset): ReportExportEntry[] {
  return REPORT_MODULES.map(({ id }) => {
    const filters = { ...DEFAULT_REPORT_FILTERS };
    const model = buildReportModule(dataset, id, filters);
    return { model, filters, profileId: getReportProfile(id) };
  });
}

export function getReportFilterMetadata(moduleId: ReportModuleId, filters: ReportFilters): ReportFilterMetadata {
  const definition = REPORT_MODULES.find((module) => module.id === moduleId);
  const profileId = getReportProfile(moduleId);
  const departmentScope = definition?.department ? definition.label : null;
  const activeIds = profileId ? getActiveReportFilterIds(filters) : [];
  const labels = new Map(REPORT_FILTER_FIELDS.map((field) => [field.id, field.label]));
  const activeFilters = activeIds.map((id) => ({ id, label: labels.get(id) ?? id, value: filters[id] }));
  const mode = profileId === null ? 'not-applicable' : activeFilters.length ? 'filtered' : 'default';
  const filtersText = activeFilters.map(({ label, value }) => `${label}: ${formatFilterValue(value)}`);
  const summaryParts = [
    ...(departmentScope ? [`نطاق ثابت: ${departmentScope}`] : []),
    ...(filtersText.length ? filtersText : [profileId ? 'لا توجد مرشحات إضافية' : 'لا تُطبّق مرشحات على هذه الوحدة']),
  ];
  return { profileId, mode, departmentScope, activeFilters, summary: summaryParts.join('؛ ') };
}

function formatFilterValue(value: unknown): string {
  if (value === null || value === undefined || value === '') return 'غير محدد';
  if (typeof value === 'object') return JSON.stringify(value) ?? 'غير محدد';
  return String(value);
}

function jsonCell(value: unknown): string {
  return JSON.stringify(value) ?? '';
}

/** Prefix formula-like text before quoting so spreadsheet apps do not execute user-entered cells. */
export function escapeSpreadsheetCell(value: unknown): string {
  let text = value === null || value === undefined ? '' : String(value);
  if (!(typeof value === 'number' && Number.isFinite(value)) && /^[\s\uFEFF\u200B]*[=+\-@]/u.test(text)) {
    text = `'${text}`;
  }
  return `"${text.replace(/"/g, '""')}"`;
}

export function buildReportCsvBlob(
  entries: readonly ReportExportEntry[],
  snapshotCapturedAt: string,
  scopeLabel: string,
): Blob {
  const rows: unknown[][] = [[...CSV_HEADERS]];
  for (const entry of entries) {
    const { model, filters, profileId } = entry;
    const filterMetadata = getReportFilterMetadata(model.id, filters);
    const filterJson = jsonCell(filterMetadata);
    const base = (kind: string, sectionTitle = '', itemId = '', title = '', value: unknown = '', unit = '', sourceTable = '', refs: readonly ReportSourceRef[] = [], details: unknown = {}, filtersJson = '') => [
      kind, scopeLabel, model.id, model.title, sectionTitle, itemId, title, value, unit, sourceTable,
      jsonCell(sourceRefJson(refs)), jsonCell(details), filtersJson, snapshotCapturedAt,
    ];

    rows.push(base('بيانات الوحدة', '', '', 'مرشحات التقرير', '', '', '', [], {
      filterProfile: profileId,
      filterSummary: filterMetadata.summary,
      reportDescription: model.description,
    }, filterJson));

    for (const section of model.sections) {
      if (section.description) {
        rows.push(base('وصف قسم', section.title, section.id, section.title, '', '', '', [], { description: section.description }));
      }
      for (const metric of section.metrics ?? []) {
        rows.push(metricCsvRow(base, section.title, metric));
      }
      for (const displayRow of section.rows ?? []) {
        const refs = sourceRefsForRow(displayRow);
        rows.push(base(
          'سجل', section.title, refs[0]?.key ?? '', displayRow.title, '', '',
          displayRow.tableName ?? commonTable(refs), refs,
          { subtitle: displayRow.subtitle, details: displayRow.details.map(({ label, value }) => ({ label, value })), tone: displayRow.tone ?? null },
        ));
      }
      if (!(section.metrics?.length) && !(section.rows?.length) && section.emptyMessage) {
        rows.push(base('حالة قسم', section.title, section.id, section.emptyMessage));
      }
    }
  }

  const csv = rows.map((row) => row.map(escapeSpreadsheetCell).join(',')).join('\r\n') + '\r\n';
  return encodeCsvUtf8Bom(csv);
}

function metricCsvRow(
  base: (kind: string, sectionTitle?: string, itemId?: string, title?: string, value?: unknown, unit?: string, sourceTable?: string, refs?: readonly ReportSourceRef[], details?: unknown, filtersJson?: string) => unknown[],
  sectionTitle: string,
  metric: ReportMetricRow,
): unknown[] {
  return base(
    'مؤشر', sectionTitle, metric.id, metric.label, metric.value, metric.unit, commonTable(metric.sourceRefs),
    metric.sourceRefs,
    { explanation: metric.explanation ?? null, tone: metric.tone ?? null, denominator: metric.denominator ?? null },
  );
}

function serializableModule(entry: ReportExportEntry) {
  const { model, filters, profileId } = entry;
  return {
    id: model.id,
    title: model.title,
    description: model.description,
    filterMetadata: getReportFilterMetadata(model.id, filters),
    filterProfile: profileId,
    sections: model.sections.map((section) => ({
      id: section.id,
      title: section.title,
      ...(section.description ? { description: section.description } : {}),
      ...(section.metrics !== undefined ? { metrics: section.metrics.map((metric) => ({
        id: metric.id,
        label: metric.label,
        value: metric.value,
        unit: metric.unit,
        ...(metric.denominator !== undefined ? { denominator: metric.denominator } : {}),
        sourceRefs: sourceRefJson(metric.sourceRefs),
        ...(metric.explanation ? { explanation: metric.explanation } : {}),
        ...(metric.tone ? { tone: metric.tone } : {}),
      })) } : {}),
      ...(section.rows !== undefined ? { rows: section.rows.map((row) => ({
        ...(row.sourceRef ? { sourceRef: sourceRefJson([row.sourceRef])[0] } : {}),
        ...(row.sourceRefs ? { sourceRefs: sourceRefJson(row.sourceRefs) } : {}),
        ...(row.tableName ? { tableName: row.tableName } : {}),
        title: row.title,
        subtitle: row.subtitle,
        details: row.details.map(({ label, value }) => ({ label, value })),
        ...(row.tone ? { tone: row.tone } : {}),
      })) } : {}),
      ...(section.emptyMessage ? { emptyMessage: section.emptyMessage } : {}),
    })),
  };
}

export function buildReportAnalysisDocument(
  entries: readonly ReportExportEntry[],
  snapshotCapturedAt: string,
  scopeLabel = 'التقرير الشامل — الوحدات الثلاث عشرة',
  generatedAt = new Date().toISOString(),
) {
  return {
    format: 'inspection-report-analysis',
    version: 1,
    title: scopeLabel,
    generatedAt,
    snapshotCapturedAt,
    disclaimer: 'تصدير تحليلي للتقارير المحلية؛ ليس نسخة احتياطية لقاعدة البيانات، ولا يتضمن محتوى Blob أو قيم إعدادات التطبيق.',
    modules: entries.map(serializableModule),
  };
}

export function buildReportAnalysisJsonBlob(
  entries: readonly ReportExportEntry[],
  snapshotCapturedAt: string,
  scopeLabel = 'التقرير الشامل — الوحدات الثلاث عشرة',
): Blob {
  const document = buildReportAnalysisDocument(entries, snapshotCapturedAt, scopeLabel);
  return new Blob([JSON.stringify(document, null, 2)], { type: 'application/json;charset=utf-8' });
}

function localDateStamp(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function filenameToken(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '') || 'report';
}

export function makeFilteredReportCsvFilename(moduleId: ReportModuleId, filters: ReportFilters, date = new Date()): string {
  const activeIds = getActiveReportFilterIds(filters);
  const filterTag = activeIds.length
    ? `filtered-${activeIds.length}-${activeIds.slice(0, 2).map(filenameToken).join('-')}${activeIds.length > 2 ? `-plus-${activeIds.length - 2}` : ''}`
    : 'default';
  return `inspection-report-${filenameToken(moduleId)}-${filterTag}-${localDateStamp(date)}.csv`;
}

export function makeAllModulesReportCsvFilename(date = new Date()): string {
  return `inspection-report-all-modules-${localDateStamp(date)}.csv`;
}

export function makeAllModulesReportJsonFilename(date = new Date()): string {
  return `inspection-report-analysis-all-modules-${localDateStamp(date)}.json`;
}
