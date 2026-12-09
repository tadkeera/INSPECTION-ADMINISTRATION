import type {
  ApplicationSetting, AuditLog, CheckStatus, ContainerInspectionRecord, ContainerRecord, CustodyEvent,
  DepartmentId, EvaluationType, FieldInspectionRecord, ImportHistory, ItemInspectionRecord, ItemInspectionStatus,
  LabStatus, LaboratoryResult, ReleaseCertificate, SampleRecord, SealStatus, ShipmentItem, ShipmentRecord,
  ShippingDocument, TransportPermit, WarehouseContext, WarehouseInspectionRecord, WorkflowStatus,
} from '../../domain/types';

export const REPORT_TABLE_NAMES = [
  'shipments', 'containers', 'shipmentItems', 'fieldInspections', 'containerInspections',
  'itemInspections', 'warehouseInspections', 'sampleRecords', 'custodyEvents', 'laboratoryResults',
  'releaseCertificates', 'transportPermits', 'shippingDocuments', 'auditLogs', 'applicationSettings', 'importHistory',
] as const;

export type ReportTableName = (typeof REPORT_TABLE_NAMES)[number];
export type ReportDataArea = 'transactions' | 'inspection' | 'laboratory' | 'release' | 'governance' | 'technical';
export type ReportRelationshipKind = 'root' | 'shipment' | 'container' | 'item' | 'sample' | 'entity' | 'standalone';

export interface ReportSourceDefinition {
  table: ReportTableName;
  label: string;
  area: ReportDataArea;
  primaryKey: string;
  relationship: ReportRelationshipKind;
  disclosure: 'business' | 'metadata-only' | 'technical-only';
}

/** Canonical inventory for the complete Dexie v1 schema; it does not imply a report module is complete. */
export const REPORT_SOURCE_CATALOG: readonly ReportSourceDefinition[] = [
  { table: 'shipments', label: 'المعاملات', area: 'transactions', primaryKey: 'id', relationship: 'root', disclosure: 'business' },
  { table: 'containers', label: 'الحاويات', area: 'transactions', primaryKey: 'id', relationship: 'shipment', disclosure: 'business' },
  { table: 'shipmentItems', label: 'الأصناف والتشغيلات', area: 'transactions', primaryKey: 'id', relationship: 'shipment', disclosure: 'business' },
  { table: 'fieldInspections', label: 'التفتيش الميداني', area: 'inspection', primaryKey: 'shipmentId', relationship: 'shipment', disclosure: 'business' },
  { table: 'containerInspections', label: 'فحوص الحاويات', area: 'inspection', primaryKey: 'id', relationship: 'container', disclosure: 'business' },
  { table: 'itemInspections', label: 'فحوص الأصناف', area: 'inspection', primaryKey: 'id', relationship: 'item', disclosure: 'business' },
  { table: 'warehouseInspections', label: 'معاينات المستودعات', area: 'inspection', primaryKey: 'shipmentId', relationship: 'shipment', disclosure: 'business' },
  { table: 'sampleRecords', label: 'العينات', area: 'laboratory', primaryKey: 'id', relationship: 'item', disclosure: 'business' },
  { table: 'custodyEvents', label: 'سلسلة الحيازة', area: 'laboratory', primaryKey: 'id', relationship: 'sample', disclosure: 'business' },
  { table: 'laboratoryResults', label: 'النتائج المخبرية والفنية', area: 'laboratory', primaryKey: 'id', relationship: 'item', disclosure: 'business' },
  { table: 'releaseCertificates', label: 'سجلات الإفراج المحلي', area: 'release', primaryKey: 'id', relationship: 'shipment', disclosure: 'business' },
  { table: 'transportPermits', label: 'تصاريح النقل المحلية', area: 'release', primaryKey: 'id', relationship: 'item', disclosure: 'business' },
  { table: 'shippingDocuments', label: 'المستندات والمرفقات', area: 'transactions', primaryKey: 'id', relationship: 'shipment', disclosure: 'metadata-only' },
  { table: 'auditLogs', label: 'سجل التدقيق', area: 'governance', primaryKey: 'id', relationship: 'entity', disclosure: 'business' },
  { table: 'applicationSettings', label: 'إعدادات التطبيق', area: 'technical', primaryKey: 'key', relationship: 'standalone', disclosure: 'technical-only' },
  { table: 'importHistory', label: 'سجل الاستيراد', area: 'governance', primaryKey: 'id', relationship: 'standalone', disclosure: 'business' },
] as const;

export type ShippingDocumentMetadata = Omit<ShippingDocument, 'blob'>;
export interface ApplicationSettingMetadata {
  key: string;
  updatedAt: string;
  valueKind: 'null' | 'boolean' | 'number' | 'string' | 'array' | 'object' | 'undefined';
}

export interface ReportTableData {
  shipments: readonly ShipmentRecord[];
  containers: readonly ContainerRecord[];
  shipmentItems: readonly ShipmentItem[];
  fieldInspections: readonly FieldInspectionRecord[];
  containerInspections: readonly ContainerInspectionRecord[];
  itemInspections: readonly ItemInspectionRecord[];
  warehouseInspections: readonly WarehouseInspectionRecord[];
  sampleRecords: readonly SampleRecord[];
  custodyEvents: readonly CustodyEvent[];
  laboratoryResults: readonly LaboratoryResult[];
  releaseCertificates: readonly ReleaseCertificate[];
  transportPermits: readonly TransportPermit[];
  shippingDocuments: readonly ShippingDocumentMetadata[];
  auditLogs: readonly AuditLog[];
  applicationSettings: readonly ApplicationSettingMetadata[];
  importHistory: readonly ImportHistory[];
}

export type ReportRowByTable = {
  shipments: ShipmentRecord;
  containers: ContainerRecord;
  shipmentItems: ShipmentItem;
  fieldInspections: FieldInspectionRecord;
  containerInspections: ContainerInspectionRecord;
  itemInspections: ItemInspectionRecord;
  warehouseInspections: WarehouseInspectionRecord;
  sampleRecords: SampleRecord;
  custodyEvents: CustodyEvent;
  laboratoryResults: LaboratoryResult;
  releaseCertificates: ReleaseCertificate;
  transportPermits: TransportPermit;
  shippingDocuments: ShippingDocumentMetadata;
  auditLogs: AuditLog;
  applicationSettings: ApplicationSettingMetadata;
  importHistory: ImportHistory;
};

export interface ReportSourceRef {
  table: ReportTableName;
  /** Primary key from the source table; field/warehouse inspections use shipmentId, settings use key. */
  key: string;
  shipmentId?: string;
  itemId?: string;
  containerId?: string;
  sampleId?: string;
  entityType?: string;
  entityId?: string;
}

export type ReportFindingKind = 'broken-link' | 'missing-companion' | 'unmapped-reference';
export type ReportFindingSeverity = 'warning' | 'error';

export interface ReportDataFinding {
  kind: ReportFindingKind;
  severity: ReportFindingSeverity;
  /** The record on which the finding is anchored. For absent companions this is the existing parent record. */
  table: ReportTableName;
  recordKey: string;
  relatedTable?: ReportTableName;
  relatedKey?: string;
  code: string;
  message: string;
}

export interface ReportRelations {
  shipmentsById: ReadonlyMap<string, ShipmentRecord>;
  containersById: ReadonlyMap<string, ContainerRecord>;
  itemsById: ReadonlyMap<string, ShipmentItem>;
  samplesById: ReadonlyMap<string, SampleRecord>;
  shipmentsByDepartment: ReadonlyMap<DepartmentId, readonly ShipmentRecord[]>;
  containersByShipmentId: ReadonlyMap<string, readonly ContainerRecord[]>;
  itemsByShipmentId: ReadonlyMap<string, readonly ShipmentItem[]>;
  fieldInspectionsByShipmentId: ReadonlyMap<string, FieldInspectionRecord>;
  containerInspectionsByShipmentId: ReadonlyMap<string, readonly ContainerInspectionRecord[]>;
  containerInspectionsByContainerId: ReadonlyMap<string, readonly ContainerInspectionRecord[]>;
  itemInspectionsByShipmentId: ReadonlyMap<string, readonly ItemInspectionRecord[]>;
  itemInspectionsByItemId: ReadonlyMap<string, readonly ItemInspectionRecord[]>;
  warehouseInspectionsByShipmentId: ReadonlyMap<string, WarehouseInspectionRecord>;
  samplesByShipmentId: ReadonlyMap<string, readonly SampleRecord[]>;
  samplesByItemId: ReadonlyMap<string, readonly SampleRecord[]>;
  custodyEventsByShipmentId: ReadonlyMap<string, readonly CustodyEvent[]>;
  custodyEventsBySampleId: ReadonlyMap<string, readonly CustodyEvent[]>;
  laboratoryResultsByShipmentId: ReadonlyMap<string, readonly LaboratoryResult[]>;
  laboratoryResultsByItemId: ReadonlyMap<string, readonly LaboratoryResult[]>;
  releaseCertificatesByShipmentId: ReadonlyMap<string, readonly ReleaseCertificate[]>;
  transportPermitsByShipmentId: ReadonlyMap<string, readonly TransportPermit[]>;
  transportPermitsByItemId: ReadonlyMap<string, readonly TransportPermit[]>;
  shippingDocumentsByShipmentId: ReadonlyMap<string, readonly ShippingDocumentMetadata[]>;
  auditLogsByEntity: ReadonlyMap<string, readonly AuditLog[]>;
  auditLogsByShipmentId: ReadonlyMap<string, readonly AuditLog[]>;
  auditShipmentIdByLogId: ReadonlyMap<string, string>;
}

export interface ReportDataset {
  capturedAt: string;
  tables: ReportTableData;
  relations: ReportRelations;
  findings: readonly ReportDataFinding[];
}

export interface ReportSourceRefGroup {
  dimensionKey: string;
  dimensionLabel: string;
  label: string;
  value: number;
  unit: string;
  sourceRefs: readonly ReportSourceRef[];
}

/** All aggregate values carry their exact contributing source rows. */
export interface ReportAggregate {
  id: string;
  label: string;
  value: number;
  unit: string;
  denominator?: number;
  sourceRefs: readonly ReportSourceRef[];
}

export type ReportDateSourceId =
  | 'shipments.submissionDate'
  | 'shipments.createdAt'
  | 'shipments.updatedAt'
  | 'shipments.mohMemoDate'
  | 'shipmentItems.invoiceDate'
  | 'shipmentItems.manufacturingDate'
  | 'shipmentItems.expiryDate'
  | 'fieldInspections.updatedAt'
  | 'warehouseInspections.arrivalDate'
  | 'warehouseInspections.updatedAt'
  | 'sampleRecords.collectedAt'
  | 'custodyEvents.occurredAt'
  | 'laboratoryResults.testDate'
  | 'releaseCertificates.createdAt'
  | 'transportPermits.issuedAt'
  | 'shippingDocuments.addedAt'
  | 'auditLogs.timestamp'
  | 'applicationSettings.updatedAt'
  | 'importHistory.createdAt';

export interface ReportDateSourceDefinition {
  id: ReportDateSourceId;
  table: ReportTableName;
  field: string;
  label: string;
  scope: 'shipment' | 'standalone';
}

export const REPORT_DATE_SOURCES: readonly ReportDateSourceDefinition[] = [
  { id: 'shipments.submissionDate', table: 'shipments', field: 'submissionDate', label: 'تاريخ التسجيل', scope: 'shipment' },
  { id: 'shipments.createdAt', table: 'shipments', field: 'createdAt', label: 'تاريخ إنشاء السجل', scope: 'shipment' },
  { id: 'shipments.updatedAt', table: 'shipments', field: 'updatedAt', label: 'آخر تحديث للمعاملة', scope: 'shipment' },
  { id: 'shipments.mohMemoDate', table: 'shipments', field: 'mohMemoDate', label: 'تاريخ مذكرة الوزارة', scope: 'shipment' },
  { id: 'shipmentItems.invoiceDate', table: 'shipmentItems', field: 'invoiceDate', label: 'تاريخ الفاتورة', scope: 'shipment' },
  { id: 'shipmentItems.manufacturingDate', table: 'shipmentItems', field: 'manufacturingDate', label: 'تاريخ التصنيع', scope: 'shipment' },
  { id: 'shipmentItems.expiryDate', table: 'shipmentItems', field: 'expiryDate', label: 'تاريخ الانتهاء/إعادة الاختبار', scope: 'shipment' },
  { id: 'fieldInspections.updatedAt', table: 'fieldInspections', field: 'updatedAt', label: 'آخر تحديث لمحضر التفتيش', scope: 'shipment' },
  { id: 'warehouseInspections.arrivalDate', table: 'warehouseInspections', field: 'arrivalDate', label: 'تاريخ الوصول والتفريغ', scope: 'shipment' },
  { id: 'warehouseInspections.updatedAt', table: 'warehouseInspections', field: 'updatedAt', label: 'آخر تحديث لمعاينة المستودع', scope: 'shipment' },
  { id: 'sampleRecords.collectedAt', table: 'sampleRecords', field: 'collectedAt', label: 'تاريخ سحب العينة', scope: 'shipment' },
  { id: 'custodyEvents.occurredAt', table: 'custodyEvents', field: 'occurredAt', label: 'وقت حدث الحيازة', scope: 'shipment' },
  { id: 'laboratoryResults.testDate', table: 'laboratoryResults', field: 'testDate', label: 'تاريخ الفحص', scope: 'shipment' },
  { id: 'releaseCertificates.createdAt', table: 'releaseCertificates', field: 'createdAt', label: 'تاريخ سجل الإفراج المحلي', scope: 'shipment' },
  { id: 'transportPermits.issuedAt', table: 'transportPermits', field: 'issuedAt', label: 'تاريخ إصدار التصريح المحلي', scope: 'shipment' },
  { id: 'shippingDocuments.addedAt', table: 'shippingDocuments', field: 'addedAt', label: 'تاريخ إضافة المرفق', scope: 'shipment' },
  { id: 'auditLogs.timestamp', table: 'auditLogs', field: 'timestamp', label: 'تاريخ حدث التدقيق', scope: 'shipment' },
  { id: 'applicationSettings.updatedAt', table: 'applicationSettings', field: 'updatedAt', label: 'تاريخ تحديث إعداد تقني', scope: 'standalone' },
  { id: 'importHistory.createdAt', table: 'importHistory', field: 'createdAt', label: 'تاريخ عملية الاستيراد', scope: 'standalone' },
] as const;

export const SHIPMENT_REPORT_DATE_SOURCES: readonly ReportDateSourceDefinition[] = REPORT_DATE_SOURCES.filter((source) => source.scope === 'shipment');

export type ReportFilterFieldId =
  | 'search' | 'dateRange' | 'department' | 'workflowStatus' | 'entity' | 'supplier'
  | 'countryOfOrigin' | 'portOfDischarge' | 'inspector' | 'inspectionStatus' | 'sealStatus'
  | 'temperatureStatus' | 'warehouseContext' | 'receiptStatus' | 'storageStatus' | 'laboratoryStatus'
  | 'evaluationType' | 'batchNo' | 'itemName' | 'permitDestination' | 'auditEventType' | 'importStatus';

export interface ReportFilterFieldDefinition {
  id: ReportFilterFieldId;
  label: string;
  kind: 'text' | 'select' | 'date-range';
  sourceTables: readonly ReportTableName[];
}

export const REPORT_FILTER_FIELDS: readonly ReportFilterFieldDefinition[] = [
  { id: 'search', label: 'بحث', kind: 'text', sourceTables: REPORT_TABLE_NAMES },
  { id: 'dateRange', label: 'الفترة الزمنية', kind: 'date-range', sourceTables: REPORT_DATE_SOURCES.map((source) => source.table) },
  { id: 'department', label: 'القسم', kind: 'select', sourceTables: ['shipments', 'importHistory'] },
  { id: 'workflowStatus', label: 'حالة سير العمل', kind: 'select', sourceTables: ['shipments'] },
  { id: 'entity', label: 'الجهة', kind: 'text', sourceTables: ['shipments'] },
  { id: 'supplier', label: 'المورد', kind: 'text', sourceTables: ['shipments'] },
  { id: 'countryOfOrigin', label: 'بلد المنشأ', kind: 'text', sourceTables: ['shipments'] },
  { id: 'portOfDischarge', label: 'منفذ الوصول', kind: 'text', sourceTables: ['shipments'] },
  { id: 'inspector', label: 'المفتش', kind: 'text', sourceTables: ['fieldInspections'] },
  { id: 'inspectionStatus', label: 'نتيجة التفتيش', kind: 'select', sourceTables: ['itemInspections'] },
  { id: 'sealStatus', label: 'حالة الختم', kind: 'select', sourceTables: ['containerInspections'] },
  { id: 'temperatureStatus', label: 'مطابقة الحرارة', kind: 'select', sourceTables: ['containerInspections'] },
  { id: 'warehouseContext', label: 'سياق المستودع', kind: 'select', sourceTables: ['warehouseInspections'] },
  { id: 'receiptStatus', label: 'حالة الاستلام', kind: 'select', sourceTables: ['warehouseInspections'] },
  { id: 'storageStatus', label: 'حالة التخزين', kind: 'select', sourceTables: ['warehouseInspections'] },
  { id: 'laboratoryStatus', label: 'نتيجة المختبر/الفني', kind: 'select', sourceTables: ['laboratoryResults'] },
  { id: 'evaluationType', label: 'نوع التقييم', kind: 'select', sourceTables: ['laboratoryResults'] },
  { id: 'batchNo', label: 'رقم التشغيلة', kind: 'text', sourceTables: ['shipmentItems'] },
  { id: 'itemName', label: 'اسم الصنف', kind: 'text', sourceTables: ['shipmentItems'] },
  { id: 'permitDestination', label: 'وجهة التصريح المحلي', kind: 'text', sourceTables: ['transportPermits'] },
  { id: 'auditEventType', label: 'نوع حدث التدقيق', kind: 'text', sourceTables: ['auditLogs'] },
  { id: 'importStatus', label: 'حالة الاستيراد', kind: 'select', sourceTables: ['importHistory'] },
];

export type ReportFilterProfileId = 'executive' | 'registration' | 'field-inspection' | 'warehouse' | 'laboratory' | 'release' | 'department' | 'audit' | 'imports' | 'technical';

export interface ReportFilterProfileDefinition {
  id: ReportFilterProfileId;
  label: string;
  fields: readonly ReportFilterFieldId[];
  dateSources: readonly ReportDateSourceId[];
}

const shipmentDates = SHIPMENT_REPORT_DATE_SOURCES.map((source) => source.id);

export const REPORT_FILTER_PROFILES: readonly ReportFilterProfileDefinition[] = [
  { id: 'executive', label: 'النظرة التنفيذية', fields: ['search', 'dateRange', 'department', 'workflowStatus'], dateSources: ['shipments.submissionDate', 'shipments.createdAt', 'shipments.updatedAt', 'warehouseInspections.arrivalDate'] },
  { id: 'registration', label: 'التسجيل', fields: ['search', 'dateRange', 'department', 'workflowStatus', 'entity', 'supplier', 'countryOfOrigin', 'portOfDischarge'], dateSources: ['shipments.submissionDate', 'shipments.createdAt', 'shipments.updatedAt', 'shipmentItems.invoiceDate'] },
  { id: 'field-inspection', label: 'التفتيش الميداني', fields: ['search', 'dateRange', 'department', 'workflowStatus', 'inspector', 'inspectionStatus', 'sealStatus', 'temperatureStatus', 'batchNo', 'itemName'], dateSources: ['fieldInspections.updatedAt', 'shipmentItems.manufacturingDate', 'shipmentItems.expiryDate'] },
  { id: 'warehouse', label: 'الوصول والمستودعات', fields: ['search', 'dateRange', 'department', 'workflowStatus', 'warehouseContext', 'receiptStatus', 'storageStatus', 'batchNo', 'itemName'], dateSources: ['warehouseInspections.arrivalDate', 'warehouseInspections.updatedAt'] },
  { id: 'laboratory', label: 'العينات والمختبر', fields: ['search', 'dateRange', 'department', 'workflowStatus', 'laboratoryStatus', 'evaluationType', 'batchNo', 'itemName'], dateSources: ['sampleRecords.collectedAt', 'custodyEvents.occurredAt', 'laboratoryResults.testDate'] },
  { id: 'release', label: 'الإفراج والنقل المحلي', fields: ['search', 'dateRange', 'department', 'workflowStatus', 'permitDestination', 'batchNo', 'itemName'], dateSources: ['releaseCertificates.createdAt', 'transportPermits.issuedAt'] },
  { id: 'department', label: 'عروض الأقسام', fields: ['search', 'dateRange', 'department', 'workflowStatus', 'entity', 'supplier', 'countryOfOrigin', 'portOfDischarge', 'batchNo', 'itemName'], dateSources: shipmentDates },
  { id: 'audit', label: 'التدقيق', fields: ['search', 'dateRange', 'department', 'auditEventType'], dateSources: ['auditLogs.timestamp'] },
  { id: 'imports', label: 'الاستيراد', fields: ['search', 'dateRange', 'department', 'importStatus'], dateSources: ['importHistory.createdAt'] },
  { id: 'technical', label: 'البيانات التقنية', fields: ['search', 'dateRange'], dateSources: ['applicationSettings.updatedAt'] },
];

export type ReportBooleanFilter = 'all' | 'yes' | 'no' | 'unknown';
export type ReportSelectFilter<T extends string> = T | 'all';

/** Shared filter model. Report pages choose a context profile and expose only its fields. */
export interface ReportFilters {
  search: string;
  department: ReportSelectFilter<DepartmentId>;
  workflowStatus: ReportSelectFilter<WorkflowStatus>;
  dateRange: { source: ReportDateSourceId; from?: string; to?: string } | null;
  entity: string;
  supplier: string;
  countryOfOrigin: string;
  portOfDischarge: string;
  inspector: string;
  inspectionStatus: ReportSelectFilter<ItemInspectionStatus>;
  sealStatus: ReportSelectFilter<SealStatus>;
  temperatureStatus: ReportSelectFilter<CheckStatus>;
  warehouseContext: ReportSelectFilter<WarehouseContext>;
  receiptStatus: ReportBooleanFilter;
  storageStatus: ReportBooleanFilter;
  laboratoryStatus: ReportSelectFilter<LabStatus>;
  evaluationType: ReportSelectFilter<EvaluationType>;
  batchNo: string;
  itemName: string;
  permitDestination: string;
  auditEventType: string;
  importStatus: ReportSelectFilter<ImportHistory['status']>;
}

export const DEFAULT_REPORT_FILTERS: ReportFilters = {
  search: '',
  department: 'all',
  workflowStatus: 'all',
  dateRange: null,
  entity: '',
  supplier: '',
  countryOfOrigin: '',
  portOfDischarge: '',
  inspector: '',
  inspectionStatus: 'all',
  sealStatus: 'all',
  temperatureStatus: 'all',
  warehouseContext: 'all',
  receiptStatus: 'all',
  storageStatus: 'all',
  laboratoryStatus: 'all',
  evaluationType: 'all',
  batchNo: '',
  itemName: '',
  permitDestination: '',
  auditEventType: '',
  importStatus: 'all',
};

export interface ReportFilterResult {
  records: readonly ShipmentRecord[];
  sourceRefs: readonly ReportSourceRef[];
  appliedFilters: ReportFilters;
}

export interface ReportTableSummary {
  table: ReportTableName;
  label: string;
  area: ReportDataArea;
  recordCount: number;
  recordsWithFindings: number;
  findings: readonly ReportDataFinding[];
}

export interface ReportSourceRowSummary {
  sourceRef: ReportSourceRef;
  primaryLabel: string;
  secondaryLabel: string;
  relationshipLabel: string;
  relationshipState: 'root' | 'independent' | 'linked' | 'broken' | 'unmapped';
  relatedShipmentId?: string;
  findings: readonly ReportDataFinding[];
}

export interface ReportCountAggregate extends ReportAggregate {
  value: number;
  sourceRefs: readonly ReportSourceRef[];
}

export type ReportAnyTableRecord =
  | ShipmentRecord | ContainerRecord | ShipmentItem | FieldInspectionRecord | ContainerInspectionRecord
  | ItemInspectionRecord | WarehouseInspectionRecord | SampleRecord | CustodyEvent | LaboratoryResult
  | ReleaseCertificate | TransportPermit | ShippingDocumentMetadata | AuditLog | ApplicationSettingMetadata | ImportHistory;

/** Source-level metadata only: never serialize or display Blob contents or application setting values in reports. */
export type ReportInputApplicationSetting = ApplicationSetting;
