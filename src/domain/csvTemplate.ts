import type { DepartmentId } from './types';

const commonHeaders = [
  'department', 'external_reference', 'submission_date', 'entity_name', 'license_no', 'supplier_name',
  'country_of_origin', 'port_of_discharge', 'customs_dec_no', 'approval_no', 'bill_of_lading_no',
  'container_no', 'seal_no', 'container_type', 'required_temp_c', 'invoice_no', 'invoice_date',
  'material_code', 'hs_code', 'item_name', 'uom', 'batch_no', 'qty_paid', 'qty_bonus', 'total_qty',
  'handling_units', 'gross_weight_kg', 'net_weight_kg', 'unit_price_usd', 'manufacturing_date',
  'expiry_date', 'storage_condition',
];

export const CSV_TEMPLATE_HEADERS: Record<DepartmentId, string[]> = {
  medicines: [...commonHeaders, 'lc_number', 'bank_name'],
  medical_supplies: [...commonHeaders, 'quality_cert', 'calibration_req', 'device_class', 'sterilization_status'],
  raw_materials: [...commonHeaders, 'material_category', 'precursor_control', 'pharmacopoeia', 'coa_no', 'assay_purity', 'drums_count'],
  organizations: [...commonHeaders, 'coto_ref', 'moh_memo_no', 'moh_memo_date', 'ncgs_ref', 'clearing_agent', 'non_commercial_pledge'],
};

export function csvTemplateName(department: DepartmentId): string {
  return `قالب-استيراد-${department}.csv`;
}
