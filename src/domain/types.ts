export type DepartmentId = 'medicines' | 'medical_supplies' | 'raw_materials' | 'organizations';
export type InspectionRoute = 'green' | 'yellow' | 'red' | '';
export type WorkflowStatus = 'draft' | 'registration_complete' | 'field_complete' | 'warehouse_complete' | 'laboratory_complete' | 'released_local' | 'archived_local';
export type CheckStatus = 'pending' | 'compliant' | 'noncompliant';
export type SealStatus = 'pending' | 'intact' | 'broken';
export type ItemInspectionStatus = 'pending' | 'conforming' | 'nonconforming' | 'seized';
export type LabStatus = 'pending' | 'conforming' | 'nonconforming';
export type EvaluationType = 'unset' | 'laboratory' | 'technical';
export type WarehouseContext = 'licensed_importer_warehouse' | 'factory_quarantine_warehouse' | 'humanitarian_organization_warehouse';

export interface CompletionMark {
  completedAt: string;
  snapshotHash: string;
  dependsOnHash?: string;
}

export interface WorkflowMarks {
  stage1?: CompletionMark;
  stage2?: CompletionMark;
  stage3?: CompletionMark;
  stage4?: CompletionMark;
  stage5?: CompletionMark;
}

export interface ShipmentRecord {
  id: string;
  localReference: string;
  externalReference: string;
  department: DepartmentId;
  submissionDate: string;
  entityName: string;
  licenseNo: string;
  supplierName: string;
  countryOfOrigin: string;
  portOfDischarge: string;
  customsDecNo: string;
  approvalNo: string;
  lcNumber: string;
  bankName: string;
  qualityCert: string;
  calibrationReq: string;
  materialCategory: string;
  precursorControl: string;
  cotoRef: string;
  mohMemoNo: string;
  mohMemoDate: string;
  ncgsRef: string;
  clearingAgent: string;
  nonCommercialPledge: boolean;
  inspectionRoute: InspectionRoute;
  routeNotes: string;
  workflowStatus: WorkflowStatus;
  workflow: WorkflowMarks;
  createdAt: string;
  updatedAt: string;
}

export interface ContainerRecord {
  id: string;
  shipmentId: string;
  containerNo: string;
  sealNo: string;
  billOfLadingNo: string;
  containerType: string;
  requiredTempC: number | null;
  notes: string;
}

export interface ShipmentItem {
  id: string;
  shipmentId: string;
  invoiceNo: string;
  invoiceDate: string;
  billOfLadingNo: string;
  containerId: string | null;
  materialCode: string;
  hsCode: string;
  itemName: string;
  uom: string;
  batchNo: string;
  qtyPaid: number;
  qtyBonus: number;
  totalQty: number;
  handlingUnits: number | null;
  grossWeightKg: number | null;
  netWeightKg: number | null;
  unitPriceUsd: number | null;
  manufacturingDate: string;
  expiryDate: string;
  storageCondition: string;
  deviceClass: string;
  sterilizationStatus: string;
  pharmacopoeia: string;
  coaNo: string;
  assayPurity: string;
  drumsCount: string;
}

export interface GeoCapture {
  latitude: number;
  longitude: number;
  accuracyMeters: number;
  capturedAt: string;
}

export interface FieldInspectionRecord {
  shipmentId: string;
  inspectorName: string;
  representativeName: string;
  gps: GeoCapture | null;
  notes: string;
  seizureNo: string;
  seizureReason: string;
  seizureLocation: string;
  temporarySealNo: string;
  updatedAt: string;
}

export interface ContainerInspectionRecord {
  id: string;
  shipmentId: string;
  containerId: string;
  sealStatus: SealStatus;
  actualTempC: number | null;
  temperatureStatus: CheckStatus;
  notes: string;
}

export interface ItemInspectionRecord {
  id: string;
  shipmentId: string;
  itemId: string;
  status: ItemInspectionStatus;
  actualQuantity: number | null;
  sampleCollected: boolean | null;
  notes: string;
}

export interface WarehouseInspectionRecord {
  shipmentId: string;
  context: WarehouseContext;
  arrivalDate: string;
  receiptConfirmed: boolean | null;
  temporarySealIntact: boolean | null;
  storageCompliant: boolean | null;
  warehouseTempC: number | null;
  distributionPlanVerified: boolean | null;
  quarantineZoneAssigned: boolean | null;
  receivedQuantities: Record<string, number | null>;
  notes: string;
  updatedAt: string;
}

export interface SampleRecord {
  id: string;
  shipmentId: string;
  itemId: string;
  sampleNo: string;
  barcode: string;
  quantity: number;
  unit: string;
  collectedAt: string;
  collectedBy: string;
  sealNo: string;
  notes: string;
}

export interface CustodyEvent {
  id: string;
  shipmentId: string;
  sampleId: string;
  occurredAt: string;
  fromName: string;
  toName: string;
  sealNo: string;
  notes: string;
}

export interface LaboratoryResult {
  id: string;
  shipmentId: string;
  itemId: string;
  sampleId: string | null;
  evaluationType: EvaluationType;
  status: LabStatus;
  testReference: string;
  procedure: string;
  testDate: string;
  evaluator: string;
  notes: string;
}

export interface ReleaseCertificate {
  id: string;
  shipmentId: string;
  certificateNo: string;
  createdAt: string;
  status: 'issued_local';
  qrPayload: string;
  sourceFingerprint: string;
  disclaimer: string;
}

export interface TransportPermit {
  id: string;
  shipmentId: string;
  itemId: string;
  permitNo: string;
  issuedAt: string;
  destination: string;
  quantity: number;
  unit: string;
  purpose: string;
  status: 'issued_local';
}

export interface ShippingDocument {
  id: string;
  shipmentId: string;
  name: string;
  mimeType: string;
  sizeBytes: number;
  addedAt: string;
  blob: Blob;
}

export interface AuditLog {
  id: string;
  timestamp: string;
  action: string;
  entityType: string;
  entityId: string;
  summary: string;
}

export interface ImportHistory {
  id: string;
  createdAt: string;
  filename: string;
  department: DepartmentId;
  totalRows: number;
  validRows: number;
  invalidRows: number;
  duplicateRows: number;
  importedRows: number;
  status: 'completed' | 'completed_with_skips' | 'failed';
}

export interface ApplicationSetting {
  key: string;
  value: unknown;
  updatedAt: string;
}

export interface ShipmentAggregate {
  shipment: ShipmentRecord;
  containers: ContainerRecord[];
  items: ShipmentItem[];
  fieldInspection: FieldInspectionRecord;
  containerInspections: ContainerInspectionRecord[];
  itemInspections: ItemInspectionRecord[];
  warehouseInspection: WarehouseInspectionRecord;
  samples: SampleRecord[];
  custodyEvents: CustodyEvent[];
  laboratoryResults: LaboratoryResult[];
  releaseCertificate: ReleaseCertificate | null;
  transportPermits: TransportPermit[];
  shippingDocuments: ShippingDocument[];
}

export interface DatabaseSnapshot {
  format: 'med-inspection-local-backup';
  schemaVersion: number;
  applicationVersion: string;
  createdAt: string;
  tables: {
    shipments: ShipmentRecord[];
    containers: ContainerRecord[];
    shipmentItems: ShipmentItem[];
    fieldInspections: FieldInspectionRecord[];
    containerInspections: ContainerInspectionRecord[];
    itemInspections: ItemInspectionRecord[];
    warehouseInspections: WarehouseInspectionRecord[];
    sampleRecords: SampleRecord[];
    custodyEvents: CustodyEvent[];
    laboratoryResults: LaboratoryResult[];
    releaseCertificates: ReleaseCertificate[];
    transportPermits: TransportPermit[];
    shippingDocuments: Array<Omit<ShippingDocument, 'blob'> & { blobBase64: string }>;
    auditLogs: AuditLog[];
    applicationSettings: ApplicationSetting[];
    importHistory: ImportHistory[];
  };
}

export interface CsvShipmentRow {
  [key: string]: string;
}

export interface CsvRowIssue {
  rowNumber: number;
  field: string;
  message: string;
}
