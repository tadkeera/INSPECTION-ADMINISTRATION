import Dexie, { type Table } from 'dexie';
import type {
  ApplicationSetting, AuditLog, ContainerInspectionRecord, ContainerRecord, CustodyEvent,
  FieldInspectionRecord, ImportHistory, ItemInspectionRecord, LaboratoryResult,
  ReleaseCertificate, SampleRecord, ShipmentItem, ShipmentRecord, ShippingDocument,
  TransportPermit, WarehouseInspectionRecord,
} from '../domain/types';

export class InspectionDatabase extends Dexie {
  shipments!: Table<ShipmentRecord, string>;
  containers!: Table<ContainerRecord, string>;
  shipmentItems!: Table<ShipmentItem, string>;
  fieldInspections!: Table<FieldInspectionRecord, string>;
  containerInspections!: Table<ContainerInspectionRecord, string>;
  itemInspections!: Table<ItemInspectionRecord, string>;
  warehouseInspections!: Table<WarehouseInspectionRecord, string>;
  sampleRecords!: Table<SampleRecord, string>;
  custodyEvents!: Table<CustodyEvent, string>;
  laboratoryResults!: Table<LaboratoryResult, string>;
  releaseCertificates!: Table<ReleaseCertificate, string>;
  transportPermits!: Table<TransportPermit, string>;
  shippingDocuments!: Table<ShippingDocument, string>;
  auditLogs!: Table<AuditLog, string>;
  applicationSettings!: Table<ApplicationSetting, string>;
  importHistory!: Table<ImportHistory, string>;

  constructor(databaseName = 'MedInspectionLocalDB') {
    super(databaseName);
    this.version(1).stores({
      shipments: '&id,&localReference,department,entityName,externalReference,createdAt,updatedAt,workflowStatus,[department+updatedAt]',
      containers: '&id,shipmentId,containerNo,[shipmentId+containerNo]',
      shipmentItems: '&id,shipmentId,batchNo,invoiceNo,itemName,containerId,[shipmentId+batchNo],[shipmentId+invoiceNo]',
      fieldInspections: '&shipmentId,updatedAt',
      containerInspections: '&id,shipmentId,containerId,[shipmentId+containerId]',
      itemInspections: '&id,shipmentId,itemId,[shipmentId+itemId]',
      warehouseInspections: '&shipmentId',
      sampleRecords: '&id,shipmentId,itemId,barcode,[shipmentId+barcode]',
      custodyEvents: '&id,shipmentId,sampleId,occurredAt',
      laboratoryResults: '&id,shipmentId,itemId,sampleId,[shipmentId+itemId]',
      releaseCertificates: '&id,&shipmentId,&certificateNo',
      transportPermits: '&id,&permitNo,shipmentId,itemId,[shipmentId+itemId]',
      shippingDocuments: '&id,shipmentId,name,addedAt',
      auditLogs: '&id,timestamp,entityType,entityId,[entityType+entityId]',
      applicationSettings: '&key',
      importHistory: '&id,createdAt,status',
    });
  }
}

export const db = new InspectionDatabase();
