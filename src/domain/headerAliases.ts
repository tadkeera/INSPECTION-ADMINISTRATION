const aliases: Record<string, string> = {
  department: 'department', dept: 'department', 'القسم': 'department', 'الجهة المختصة': 'department',
  external_reference: 'external_reference', transaction_id: 'external_reference', transactionid: 'external_reference', 'رقم المعاملة': 'external_reference',
  submission_date: 'submission_date', 'تاريخ التسجيل': 'submission_date',
  entity_name: 'entity_name', importer: 'entity_name', importer_name: 'entity_name', organization_name: 'entity_name', 'اسم الجهة': 'entity_name', 'اسم المستورد': 'entity_name', 'اسم المنظمة': 'entity_name', 'اسم المصنع': 'entity_name',
  license_no: 'license_no', license_number: 'license_no', 'رقم الترخيص': 'license_no', 'رقم الرخصة': 'license_no',
  supplier_name: 'supplier_name', manufacturer: 'supplier_name', 'اسم المورد': 'supplier_name', 'الشركة المصنعة': 'supplier_name', 'الشركة المصنّعة': 'supplier_name',
  country_of_origin: 'country_of_origin', 'بلد المنشأ': 'country_of_origin',
  port_of_discharge: 'port_of_discharge', 'منفذ الوصول': 'port_of_discharge', 'منفذ الوصول الجمركي': 'port_of_discharge',
  customs_dec_no: 'customs_dec_no', customs_declaration: 'customs_dec_no', 'رقم البيان الجمركي': 'customs_dec_no',
  approval_no: 'approval_no', 'رقم الموافقة': 'approval_no', 'رقم موافقة الاستيراد': 'approval_no',
  lc_number: 'lc_number', lc_no: 'lc_number', 'رقم الاعتماد المستندي': 'lc_number',
  bank_name: 'bank_name', 'اسم البنك': 'bank_name', 'البنك المراسل': 'bank_name',
  quality_cert: 'quality_cert', quality_certificate: 'quality_cert', 'شهادة الجودة': 'quality_cert',
  calibration_req: 'calibration_req', 'متطلبات المعايرة': 'calibration_req',
  material_category: 'material_category', 'تصنيف المادة': 'material_category',
  precursor_control: 'precursor_control', 'حالة السلائف': 'precursor_control',
  coto_ref: 'coto_ref', 'مرجع coto': 'coto_ref', 'مرجع المنظمة': 'coto_ref',
  moh_memo_no: 'moh_memo_no', 'رقم مذكرة الوزارة': 'moh_memo_no', 'رقم مذكرة إحالة الوزارة': 'moh_memo_no',
  moh_memo_date: 'moh_memo_date', 'تاريخ مذكرة الوزارة': 'moh_memo_date',
  ncgs_ref: 'ncgs_ref', 'مرجع الإعفاء': 'ncgs_ref',
  clearing_agent: 'clearing_agent', 'المخلص الجمركي': 'clearing_agent',
  non_commercial_pledge: 'non_commercial_pledge', 'تعهد عدم البيع التجاري': 'non_commercial_pledge',
  bill_of_lading_no: 'bill_of_lading_no', bl_number: 'bill_of_lading_no', 'رقم بوليصة الشحن': 'bill_of_lading_no', 'رقم البوليصة': 'bill_of_lading_no',
  container_no: 'container_no', 'رقم الحاوية': 'container_no',
  seal_no: 'seal_no', 'رقم القفل': 'seal_no', 'رقم الختم': 'seal_no',
  container_type: 'container_type', 'نوع الحاوية': 'container_type',
  required_temp_c: 'required_temp_c', 'درجة الحرارة المطلوبة': 'required_temp_c',
  invoice_no: 'invoice_no', 'رقم الفاتورة': 'invoice_no',
  invoice_date: 'invoice_date', 'تاريخ الفاتورة': 'invoice_date',
  material_code: 'material_code', 'كود الصنف': 'material_code',
  hs_code: 'hs_code', 'البند الجمركي': 'hs_code',
  item_name: 'item_name', product_name: 'item_name', 'اسم الصنف': 'item_name', 'اسم المنتج': 'item_name',
  uom: 'uom', unit_of_measure: 'uom', 'وحدة القياس': 'uom',
  batch_no: 'batch_no', lot_no: 'batch_no', 'رقم التشغيلة': 'batch_no', 'رقم التشغيلة / الدفعة': 'batch_no',
  qty_paid: 'qty_paid', quantity: 'qty_paid', 'الكمية الأساسية': 'qty_paid', 'الكمية': 'qty_paid',
  qty_bonus: 'qty_bonus', bonus_qty: 'qty_bonus', 'كمية البونص': 'qty_bonus', 'الكمية المجانية': 'qty_bonus',
  total_qty: 'total_qty', 'إجمالي الكمية': 'total_qty',
  handling_units: 'handling_units', 'عدد الطرود': 'handling_units',
  gross_weight_kg: 'gross_weight_kg', 'الوزن القائم كجم': 'gross_weight_kg',
  net_weight_kg: 'net_weight_kg', 'الوزن الصافي كجم': 'net_weight_kg',
  unit_price_usd: 'unit_price_usd', 'سعر الوحدة بالدولار': 'unit_price_usd',
  manufacturing_date: 'manufacturing_date', mfg_date: 'manufacturing_date', 'تاريخ التصنيع': 'manufacturing_date',
  expiry_date: 'expiry_date', exp_date: 'expiry_date', 'تاريخ الانتهاء': 'expiry_date',
  storage_condition: 'storage_condition', 'ظروف التخزين': 'storage_condition',
  device_class: 'device_class', 'تصنيف الجهاز': 'device_class',
  sterilization_status: 'sterilization_status', 'حالة التعقيم': 'sterilization_status',
  pharmacopoeia: 'pharmacopoeia', 'الدستور الدوائي': 'pharmacopoeia',
  coa_no: 'coa_no', 'رقم شهادة التحليل': 'coa_no',
  assay_purity: 'assay_purity', 'نسبة النقاوة': 'assay_purity',
  drums_count: 'drums_count', 'عدد البراميل': 'drums_count',
};

export function normalizeHeader(value: string): string {
  return value.replace(/^\uFEFF/, '').trim().toLocaleLowerCase('ar').replace(/[\s-]+/g, '_');
}

export function canonicalHeader(value: string): string {
  const raw = value.replace(/^\uFEFF/, '').trim().toLocaleLowerCase('ar');
  const normalized = normalizeHeader(value);
  return aliases[normalized] ?? aliases[raw] ?? normalized;
}
