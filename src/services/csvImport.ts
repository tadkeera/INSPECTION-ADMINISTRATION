import type { DepartmentId, ItemInspectionRecord, LaboratoryResult, ShipmentAggregate } from '../domain/types';
import type { ParsedCsv, ParsedCsvRow } from './csvParser';
import { createEmptyAggregate, createEmptyItem } from '../domain/createAggregate';
import { validateCsvImportRow } from '../domain/validation';
import { isDepartmentId } from '../domain/departments';
import { getCurrentDepartmentDisplayName } from '../domain/departmentManagementRegistry';
import { makeId } from '../utils/id';
import { todayIso } from '../utils/date';
import { formatNumber } from '../utils/format';
import { calculateTotalQuantity } from '../domain/calculations';
import { db } from '../db/database';
import type { CsvRowIssue } from '../domain/types';

export interface ImportPreview {
  aggregate: ShipmentAggregate;
  rowIssues: CsvRowIssue[];
  duplicateRowNumbers: number[];
  sourceRowByItemId: Record<string, number>;
  totalRows: number;
  validRows: number;
}

const sharedFields = [
  'entity_name', 'supplier_name', 'license_no', 'country_of_origin', 'port_of_discharge',
  'customs_dec_no', 'approval_no', 'external_reference', 'lc_number', 'bank_name', 'quality_cert',
  'calibration_req', 'material_category', 'precursor_control', 'coto_ref', 'moh_memo_no',
  'moh_memo_date', 'ncgs_ref', 'clearing_agent',
];

function numberOrNull(value: string | undefined): number | null {
  if (value === undefined || value.trim() === '') return null;
  const parsed = Number(value.trim());
  return Number.isFinite(parsed) ? parsed : null;
}

function parseBoolean(value: string | undefined): boolean {
  return ['true', '1', 'yes', 'y', 'نعم', 'صحيح'].includes((value ?? '').trim().toLocaleLowerCase('ar'));
}

function normalizedDuplicateKey(row: Record<string, string>): string {
  return [row.invoice_no, row.batch_no, row.item_name].map((value) => (value ?? '').trim().toLocaleLowerCase('ar')).join('|');
}

function getDepartmentFromRows(rows: ParsedCsvRow[], fallback: DepartmentId): DepartmentId {
  const departments = [...new Set(rows.map((row) => row.values.department?.trim()).filter(Boolean))];
  if (departments.length === 1 && isDepartmentId(departments[0])) return departments[0];
  return fallback;
}

export function buildImportPreview(parsed: ParsedCsv, selectedDepartment: DepartmentId): ImportPreview {
  const department = getDepartmentFromRows(parsed.rows, selectedDepartment);
  const rowIssues: CsvRowIssue[] = [...parsed.issues];
  const rowIssueNumbers = new Set(parsed.issues.map((issue) => issue.rowNumber));
  const seenRows = new Map<string, number>();
  const duplicateRows = new Set<number>();
  const validSourceRows: ParsedCsvRow[] = [];

  for (const sourceRow of parsed.rows) {
    const errors = validateCsvImportRow(sourceRow.values, sourceRow.rowNumber, department);
    for (const error of errors) rowIssues.push(error);
    if (errors.length) rowIssueNumbers.add(sourceRow.rowNumber);
    const key = normalizedDuplicateKey(sourceRow.values);
    if (key !== '||') {
      const previous = seenRows.get(key);
      if (previous) {
        rowIssues.push({ rowNumber: sourceRow.rowNumber, field: 'duplicate', message: `تكرار صف داخل الملف (يشبه الصف ${formatNumber(previous, { useGrouping: false })}).` });
        rowIssueNumbers.add(sourceRow.rowNumber);
        duplicateRows.add(sourceRow.rowNumber);
      } else seenRows.set(key, sourceRow.rowNumber);
    }
    if (!errors.length) validSourceRows.push(sourceRow);
  }

  for (const field of sharedFields) {
    const nonEmpty = new Map<string, number>();
    for (const sourceRow of parsed.rows) {
      const value = sourceRow.values[field]?.trim();
      if (value) nonEmpty.set(value, sourceRow.rowNumber);
    }
    if (nonEmpty.size > 1) {
      for (const [, rowNumber] of [...nonEmpty.entries()].slice(1)) {
        rowIssues.push({ rowNumber, field, message: `قيمة «${field}» تختلف بين صفوف الملف؛ الملف الواحد يجب أن يمثل معاملة واحدة.` });
        rowIssueNumbers.add(rowNumber);
      }
    }
  }

  const aggregate = createEmptyAggregate(department);
  const first = validSourceRows[0]?.values ?? {};
  const shipment = aggregate.shipment;
  shipment.externalReference = first.external_reference ?? '';
  shipment.submissionDate = first.submission_date || todayIso();
  shipment.entityName = first.entity_name ?? '';
  shipment.licenseNo = first.license_no ?? '';
  shipment.supplierName = first.supplier_name ?? '';
  shipment.countryOfOrigin = first.country_of_origin ?? '';
  shipment.portOfDischarge = first.port_of_discharge ?? '';
  shipment.customsDecNo = first.customs_dec_no ?? '';
  shipment.approvalNo = first.approval_no ?? '';
  shipment.lcNumber = first.lc_number ?? '';
  shipment.bankName = first.bank_name ?? '';
  shipment.qualityCert = first.quality_cert ?? '';
  shipment.calibrationReq = first.calibration_req ?? '';
  shipment.materialCategory = first.material_category ?? '';
  shipment.precursorControl = first.precursor_control ?? '';
  shipment.cotoRef = first.coto_ref ?? '';
  shipment.mohMemoNo = first.moh_memo_no ?? '';
  shipment.mohMemoDate = first.moh_memo_date ?? '';
  shipment.ncgsRef = first.ncgs_ref ?? '';
  shipment.clearingAgent = first.clearing_agent ?? '';
  shipment.nonCommercialPledge = parseBoolean(first.non_commercial_pledge);
  shipment.inspectionRoute = '';
  shipment.workflowStatus = 'draft';

  const containerByNumber = new Map<string, string>();
  const sourceRowByItemId: Record<string, number> = {};
  for (const sourceRow of validSourceRows) {
    const row = sourceRow.values;
    const containerNumber = row.container_no?.trim() ?? '';
    let containerId: string | null = null;
    if (containerNumber) {
      const key = containerNumber.toLocaleUpperCase('en-US');
      containerId = containerByNumber.get(key) ?? null;
      if (!containerId) {
        const container = {
          id: makeId('container'),
          shipmentId: shipment.id,
          containerNo: containerNumber,
          sealNo: row.seal_no ?? '',
          billOfLadingNo: row.bill_of_lading_no ?? '',
          containerType: row.container_type ?? '',
          requiredTempC: numberOrNull(row.required_temp_c),
          notes: '',
        };
        aggregate.containers.push(container);
        aggregate.containerInspections.push({
          id: makeId('container-inspection'),
          shipmentId: shipment.id,
          containerId: container.id,
          sealStatus: 'pending',
          actualTempC: null,
          temperatureStatus: 'pending',
          notes: '',
        });
        containerId = container.id;
        containerByNumber.set(key, containerId);
      } else {
        const existingContainer = aggregate.containers.find((entry) => entry.id === containerId)!;
        if ((row.seal_no ?? '') && existingContainer.sealNo && row.seal_no !== existingContainer.sealNo) {
          rowIssues.push({ rowNumber: sourceRow.rowNumber, field: 'seal_no', message: `رقم القفل يتعارض مع سجل الحاوية ${containerNumber}.` });
          rowIssueNumbers.add(sourceRow.rowNumber);
        }
        if (row.bill_of_lading_no && existingContainer.billOfLadingNo && row.bill_of_lading_no !== existingContainer.billOfLadingNo) {
          rowIssues.push({ rowNumber: sourceRow.rowNumber, field: 'bill_of_lading_no', message: `رقم البوليصة يتعارض مع الحاوية ${containerNumber}.` });
          rowIssueNumbers.add(sourceRow.rowNumber);
        }
      }
    }

    const item = createEmptyItem(shipment.id);
    item.invoiceNo = row.invoice_no ?? '';
    item.invoiceDate = row.invoice_date ?? '';
    item.billOfLadingNo = row.bill_of_lading_no ?? '';
    item.containerId = containerId;
    item.materialCode = row.material_code ?? '';
    item.hsCode = row.hs_code ?? '';
    item.itemName = row.item_name ?? '';
    item.uom = row.uom ?? '';
    item.batchNo = row.batch_no ?? '';
    item.qtyPaid = numberOrNull(row.qty_paid) ?? 0;
    item.qtyBonus = numberOrNull(row.qty_bonus) ?? 0;
    item.totalQty = row.total_qty ? numberOrNull(row.total_qty) ?? calculateTotalQuantity(item.qtyPaid, item.qtyBonus) : calculateTotalQuantity(item.qtyPaid, item.qtyBonus);
    item.handlingUnits = numberOrNull(row.handling_units);
    item.grossWeightKg = numberOrNull(row.gross_weight_kg);
    item.netWeightKg = numberOrNull(row.net_weight_kg);
    item.unitPriceUsd = numberOrNull(row.unit_price_usd);
    item.manufacturingDate = row.manufacturing_date ?? '';
    item.expiryDate = row.expiry_date ?? '';
    item.storageCondition = row.storage_condition ?? '';
    item.deviceClass = row.device_class ?? '';
    item.sterilizationStatus = row.sterilization_status ?? '';
    item.pharmacopoeia = row.pharmacopoeia ?? '';
    item.coaNo = row.coa_no ?? '';
    item.assayPurity = row.assay_purity ?? '';
    item.drumsCount = row.drums_count ?? '';
    aggregate.items.push(item);
    sourceRowByItemId[item.id] = sourceRow.rowNumber;
    const itemInspection: ItemInspectionRecord = {
      id: makeId('item-inspection'), shipmentId: shipment.id, itemId: item.id,
      status: 'pending', actualQuantity: null, sampleCollected: null, notes: '',
    };
    aggregate.itemInspections.push(itemInspection);
    const result: LaboratoryResult = {
      id: makeId('lab-result'), shipmentId: shipment.id, itemId: item.id, sampleId: null,
      evaluationType: 'unset', status: 'pending', testReference: '', procedure: '', testDate: '', evaluator: '', notes: '',
    };
    aggregate.laboratoryResults.push(result);
  }

  // Do not hide rows with conflicting container details; they remain visible as errors and are excluded from commit.
  const excluded = new Set(rowIssues.filter((issue) => issue.rowNumber > 1).map((issue) => issue.rowNumber));
  if (excluded.size) {
    const excludedItemIds = new Set(Object.entries(sourceRowByItemId).filter(([, row]) => excluded.has(row)).map(([id]) => id));
    aggregate.items = aggregate.items.filter((item) => !excludedItemIds.has(item.id));
    aggregate.itemInspections = aggregate.itemInspections.filter((row) => !excludedItemIds.has(row.itemId));
    aggregate.laboratoryResults = aggregate.laboratoryResults.filter((row) => !excludedItemIds.has(row.itemId));
    for (const id of excludedItemIds) delete sourceRowByItemId[id];
  }
  const usedContainerIds = new Set(aggregate.items.map((item) => item.containerId).filter((id): id is string => Boolean(id)));
  aggregate.containers = aggregate.containers.filter((container) => usedContainerIds.has(container.id));
  aggregate.containerInspections = aggregate.containerInspections.filter((check) => usedContainerIds.has(check.containerId));

  return {
    aggregate,
    rowIssues,
    duplicateRowNumbers: [...duplicateRows],
    sourceRowByItemId,
    totalRows: parsed.rows.length,
    validRows: aggregate.items.length,
  };
}

export async function findExistingItemDuplicates(preview: ImportPreview): Promise<ImportPreview> {
  const itemRows = preview.aggregate.items;
  if (itemRows.length === 0) return { ...preview, duplicateRowNumbers: [] };
  const candidateBatches = [...new Set(itemRows.map((item) => item.batchNo))];
  const existingItems = await db.shipmentItems.where('batchNo').anyOf(candidateBatches).toArray();
  const shipmentIds = [...new Set(existingItems.map((item) => item.shipmentId))];
  const existingShipments = await db.shipments.where('id').anyOf(shipmentIds).toArray();
  const shipmentById = new Map(existingShipments.map((shipment) => [shipment.id, shipment]));
  const duplicates = new Set<number>();
  for (const item of itemRows) {
    const rowNumber = preview.sourceRowByItemId[item.id];
    const same = existingItems.some((existing) => {
      const parent = shipmentById.get(existing.shipmentId);
      return parent?.department === preview.aggregate.shipment.department &&
        parent.entityName.trim().toLocaleLowerCase('ar') === preview.aggregate.shipment.entityName.trim().toLocaleLowerCase('ar') &&
        existing.batchNo.trim().toLocaleLowerCase('ar') === item.batchNo.trim().toLocaleLowerCase('ar') &&
        existing.invoiceNo.trim().toLocaleLowerCase('ar') === item.invoiceNo.trim().toLocaleLowerCase('ar') &&
        existing.itemName.trim().toLocaleLowerCase('ar') === item.itemName.trim().toLocaleLowerCase('ar');
    });
    if (same && rowNumber) {
      duplicates.add(rowNumber);
      preview.rowIssues.push({ rowNumber, field: 'duplicate', message: 'تبدو هذه التشغيلة مستوردة مسبقاً لهذه الجهة.' });
    }
  }
  preview.duplicateRowNumbers = [...duplicates];
  if (duplicates.size) {
    const excludedItems = new Set(Object.entries(preview.sourceRowByItemId).filter(([, row]) => duplicates.has(row)).map(([id]) => id));
    preview.aggregate.items = preview.aggregate.items.filter((item) => !excludedItems.has(item.id));
    preview.aggregate.itemInspections = preview.aggregate.itemInspections.filter((row) => !excludedItems.has(row.itemId));
    preview.aggregate.laboratoryResults = preview.aggregate.laboratoryResults.filter((row) => !excludedItems.has(row.itemId));
    for (const id of excludedItems) delete preview.sourceRowByItemId[id];
    const usedContainers = new Set(preview.aggregate.items.map((item) => item.containerId).filter((id): id is string => Boolean(id)));
    preview.aggregate.containers = preview.aggregate.containers.filter((container) => usedContainers.has(container.id));
    preview.aggregate.containerInspections = preview.aggregate.containerInspections.filter((check) => usedContainers.has(check.containerId));
  }
  preview.validRows = preview.aggregate.items.length;
  return preview;
}

export function importPreviewDepartmentLabel(department: DepartmentId): string {
  return getCurrentDepartmentDisplayName(department);
}

export function createDepartmentFromCsv(parsed: ParsedCsv, fallback: DepartmentId): DepartmentId {
  return getDepartmentFromRows(parsed.rows, fallback);
}
