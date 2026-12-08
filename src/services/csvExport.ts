import type { DepartmentId, ShipmentAggregate, ShipmentItem } from '../domain/types';
import { CSV_TEMPLATE_HEADERS } from '../domain/csvTemplate';
import { encodeCsvUtf8Bom } from './csvParser';
import { getReleaseBlockers } from '../domain/validation';

const EXPORT_HEADERS = [
  'local_reference', 'external_reference', 'department', 'submission_date', 'entity_name', 'license_no',
  'supplier_name', 'country_of_origin', 'port_of_discharge', 'customs_dec_no', 'approval_no', 'lc_number',
  'bank_name', 'quality_cert', 'calibration_req', 'material_category', 'precursor_control', 'coto_ref',
  'moh_memo_no', 'moh_memo_date', 'ncgs_ref', 'clearing_agent', 'inspection_route', 'bill_of_lading_no',
  'container_no', 'seal_no', 'container_type', 'required_temp_c', 'invoice_no', 'invoice_date', 'material_code',
  'hs_code', 'item_name', 'uom', 'batch_no', 'qty_paid', 'qty_bonus', 'total_qty', 'handling_units',
  'gross_weight_kg', 'net_weight_kg', 'unit_price_usd', 'manufacturing_date', 'expiry_date', 'storage_condition',
  'device_class', 'sterilization_status', 'pharmacopoeia', 'coa_no', 'assay_purity', 'drums_count',
  'field_inspection_status', 'field_actual_quantity', 'field_notes', 'warehouse_context', 'warehouse_received_quantity',
  'laboratory_evaluation_type', 'laboratory_status', 'laboratory_test_reference', 'laboratory_notes',
  'local_release_certificate', 'local_release_status', 'local_transport_permits',
];

function safeCsvValue(value: unknown): string {
  let text = value === null || value === undefined ? '' : String(value);
  if (/^[\s]*[=+@\-]/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
}

function itemExportRow(aggregate: ShipmentAggregate, item: ShipmentItem): Record<string, unknown> {
  const container = aggregate.containers.find((row) => row.id === item.containerId);
  const inspection = aggregate.itemInspections.find((row) => row.itemId === item.id);
  const lab = aggregate.laboratoryResults.find((row) => row.itemId === item.id);
  const permits = aggregate.transportPermits.filter((row) => row.itemId === item.id);
  const blockers = getReleaseBlockers(aggregate);
  return {
    local_reference: aggregate.shipment.localReference,
    external_reference: aggregate.shipment.externalReference,
    department: aggregate.shipment.department,
    submission_date: aggregate.shipment.submissionDate,
    entity_name: aggregate.shipment.entityName,
    license_no: aggregate.shipment.licenseNo,
    supplier_name: aggregate.shipment.supplierName,
    country_of_origin: aggregate.shipment.countryOfOrigin,
    port_of_discharge: aggregate.shipment.portOfDischarge,
    customs_dec_no: aggregate.shipment.customsDecNo,
    approval_no: aggregate.shipment.approvalNo,
    lc_number: aggregate.shipment.lcNumber,
    bank_name: aggregate.shipment.bankName,
    quality_cert: aggregate.shipment.qualityCert,
    calibration_req: aggregate.shipment.calibrationReq,
    material_category: aggregate.shipment.materialCategory,
    precursor_control: aggregate.shipment.precursorControl,
    coto_ref: aggregate.shipment.cotoRef,
    moh_memo_no: aggregate.shipment.mohMemoNo,
    moh_memo_date: aggregate.shipment.mohMemoDate,
    ncgs_ref: aggregate.shipment.ncgsRef,
    clearing_agent: aggregate.shipment.clearingAgent,
    inspection_route: aggregate.shipment.inspectionRoute,
    bill_of_lading_no: item.billOfLadingNo || container?.billOfLadingNo,
    container_no: container?.containerNo,
    seal_no: container?.sealNo,
    container_type: container?.containerType,
    required_temp_c: container?.requiredTempC,
    invoice_no: item.invoiceNo,
    invoice_date: item.invoiceDate,
    material_code: item.materialCode,
    hs_code: item.hsCode,
    item_name: item.itemName,
    uom: item.uom,
    batch_no: item.batchNo,
    qty_paid: item.qtyPaid,
    qty_bonus: item.qtyBonus,
    total_qty: item.totalQty,
    handling_units: item.handlingUnits,
    gross_weight_kg: item.grossWeightKg,
    net_weight_kg: item.netWeightKg,
    unit_price_usd: item.unitPriceUsd,
    manufacturing_date: item.manufacturingDate,
    expiry_date: item.expiryDate,
    storage_condition: item.storageCondition,
    device_class: item.deviceClass,
    sterilization_status: item.sterilizationStatus,
    pharmacopoeia: item.pharmacopoeia,
    coa_no: item.coaNo,
    assay_purity: item.assayPurity,
    drums_count: item.drumsCount,
    field_inspection_status: inspection?.status,
    field_actual_quantity: inspection?.actualQuantity,
    field_notes: inspection?.notes,
    warehouse_context: aggregate.warehouseInspection.context,
    warehouse_received_quantity: aggregate.warehouseInspection.receivedQuantities[item.id],
    laboratory_evaluation_type: lab?.evaluationType,
    laboratory_status: lab?.status,
    laboratory_test_reference: lab?.testReference,
    laboratory_notes: lab?.notes,
    local_release_certificate: aggregate.releaseCertificate?.certificateNo,
    local_release_status: aggregate.releaseCertificate ? 'issued_local_not_official' : blockers.length ? 'blocked_or_incomplete' : 'eligible_not_issued',
    local_transport_permits: permits.map((permit) => permit.permitNo).join('; '),
  };
}

export function buildShipmentExportCsv(aggregates: ShipmentAggregate[]): Blob {
  const rows = aggregates.flatMap((aggregate) => aggregate.items.map((item) => itemExportRow(aggregate, item)));
  const csv = [
    EXPORT_HEADERS.map(safeCsvValue).join(','),
    ...rows.map((row) => EXPORT_HEADERS.map((header) => safeCsvValue(row[header])).join(',')),
  ].join('\r\n');
  return encodeCsvUtf8Bom(csv);
}

export function buildHeaderOnlyTemplate(department: DepartmentId): Blob {
  const headers = CSV_TEMPLATE_HEADERS[department].map(safeCsvValue).join(',');
  return encodeCsvUtf8Bom(headers + '\r\n');
}

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function makeTemplateFileName(department: DepartmentId): string {
  return `template-${department}.csv`;
}

export function makeExportFileName(): string {
  const day = new Date().toISOString().slice(0, 10);
  return `inspection-export-${day}.csv`;
}
