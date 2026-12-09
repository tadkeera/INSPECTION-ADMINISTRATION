import type {
  DepartmentId,
  ShipmentAggregate,
  CsvRowIssue,
  ContainerRecord,
} from './types';
import { getCurrentDepartmentDisplayName } from './departmentManagementRegistry';
import { registrationFingerprint, fieldInspectionFingerprint, warehouseFingerprint, laboratoryFingerprint } from './fingerprint';
import { calculateTotalQuantity } from './calculations';
import { formatNumber } from '../utils/format';

export interface ValidationResult {
  valid: boolean;
  errors: string[];
}

function hasText(value: string | null | undefined): boolean {
  return Boolean(value?.trim());
}

export function validateStage1(aggregate: ShipmentAggregate): ValidationResult {
  const errors: string[] = [];
  if (!hasText(aggregate.shipment.entityName)) errors.push('أدخل اسم الجهة المستوردة أو المستفيدة.');
  if (!hasText(aggregate.shipment.supplierName)) errors.push('أدخل اسم المورد أو جهة الإمداد.');
  if (aggregate.shipment.department === 'medical_supplies' && !hasText(aggregate.shipment.qualityCert)) errors.push('أدخل مرجع شهادة الجودة / الاعتماد للمستلزمات الطبية.');
  if (aggregate.shipment.department === 'organizations' && !hasText(aggregate.shipment.cotoRef)) errors.push('أدخل مرجع المنظمة / المنحة (COTO).');
  if (aggregate.shipment.department === 'organizations' && !hasText(aggregate.shipment.ncgsRef)) errors.push('أدخل مرجع الإعفاء الجمركي (NCGS).');
  if (aggregate.items.length === 0) errors.push('أضف صنفاً أو تشغيلة واحدة على الأقل.');

  const containerIds = new Set(aggregate.containers.map((container) => container.id));
  const itemKeys = new Set<string>();
  aggregate.items.forEach((item, index) => {
    if (!hasText(item.itemName)) errors.push(`الصنف ${formatNumber(index + 1, { useGrouping: false })}: اسم الصنف مطلوب.`);
    if (!hasText(item.batchNo)) errors.push(`الصنف ${formatNumber(index + 1, { useGrouping: false })}: رقم التشغيلة مطلوب.`);
    if (!hasText(item.invoiceNo)) errors.push(`الصنف ${formatNumber(index + 1, { useGrouping: false })}: رقم الفاتورة مطلوب.`);
    if (!Number.isFinite(item.qtyPaid) || item.qtyPaid < 0) errors.push(`الصنف ${formatNumber(index + 1, { useGrouping: false })}: الكمية الأساسية غير صالحة.`);
    if (!Number.isFinite(item.qtyBonus) || item.qtyBonus < 0) errors.push(`الصنف ${formatNumber(index + 1, { useGrouping: false })}: كمية البونص غير صالحة.`);
    if (item.totalQty !== calculateTotalQuantity(item.qtyPaid, item.qtyBonus)) errors.push(`الصنف ${formatNumber(index + 1, { useGrouping: false })}: الإجمالي لا يساوي الكمية الأساسية مع البونص.`);
    if (item.unitPriceUsd !== null && (!Number.isFinite(item.unitPriceUsd) || item.unitPriceUsd < 0)) errors.push(`الصنف ${formatNumber(index + 1, { useGrouping: false })}: سعر الوحدة لا يمكن أن يكون سالباً.`);
    if (item.expiryDate && !/^\d{4}-\d{2}(-\d{2})?$/.test(item.expiryDate)) errors.push(`الصنف ${formatNumber(index + 1, { useGrouping: false })}: تاريخ الانتهاء يجب أن يكون YYYY-MM أو YYYY-MM-DD.`);
    if (item.containerId && !containerIds.has(item.containerId)) errors.push(`الصنف ${formatNumber(index + 1, { useGrouping: false })}: الحاوية المرتبطة غير موجودة.`);
    const uniqueKey = `${item.invoiceNo.trim().toLowerCase()}|${item.batchNo.trim().toLowerCase()}|${item.itemName.trim().toLowerCase()}`;
    if (itemKeys.has(uniqueKey)) errors.push(`الصنف ${formatNumber(index + 1, { useGrouping: false })}: يوجد تكرار لنفس الفاتورة والتشغيلة والصنف.`);
    itemKeys.add(uniqueKey);
  });

  const containerNos = new Set<string>();
  aggregate.containers.forEach((container, index) => {
    if (!hasText(container.containerNo)) errors.push(`الحاوية ${formatNumber(index + 1, { useGrouping: false })}: رقم الحاوية مطلوب.`);
    const key = container.containerNo.trim().toUpperCase();
    if (key && containerNos.has(key)) errors.push(`الحاوية ${formatNumber(index + 1, { useGrouping: false })}: رقم الحاوية مكرر.`);
    if (key) containerNos.add(key);
  });
  return { valid: errors.length === 0, errors };
}

export function validateStage2(aggregate: ShipmentAggregate): ValidationResult {
  const errors: string[] = [];
  if (!isStage1Complete(aggregate)) errors.push('أكمل المرحلة الأولى واحفظها قبل اعتماد التفتيش الميداني.');
  if (!hasText(aggregate.fieldInspection.inspectorName)) errors.push('اسم مفتش الهيئة مطلوب.');
  if (!hasText(aggregate.fieldInspection.representativeName)) errors.push('اسم ممثل الجهة مطلوب.');
  for (const container of aggregate.containers) {
    const check = aggregate.containerInspections.find((entry) => entry.containerId === container.id);
    if (!check || check.sealStatus === 'pending') errors.push(`سجّل نتيجة فحص القفل للحاوية ${container.containerNo}.`);
    if (!check || check.temperatureStatus === 'pending' || check.actualTempC === null) errors.push(`سجّل درجة الحرارة وحالة مطابقتها للحاوية ${container.containerNo}.`);
    if (check?.sealStatus === 'broken' && !hasText(check.notes)) errors.push(`أضف ملاحظة عند وجود قفل غير سليم للحاوية ${container.containerNo}.`);
    if (check?.temperatureStatus === 'noncompliant' && !hasText(check.notes)) errors.push(`أضف ملاحظة عند عدم مطابقة حرارة الحاوية ${container.containerNo}.`);
  }
  for (const item of aggregate.items) {
    const inspection = aggregate.itemInspections.find((entry) => entry.itemId === item.id);
    if (!inspection || inspection.status === 'pending') errors.push(`سجّل نتيجة المعاينة للصنف ${item.itemName || item.batchNo}.`);
    if (inspection && inspection.actualQuantity === null) errors.push(`سجّل الكمية الفعلية للصنف ${item.itemName || item.batchNo}.`);
    if (inspection && inspection.status !== 'conforming' && !hasText(inspection.notes)) errors.push(`سجّل ملاحظة للمخالفة في الصنف ${item.itemName || item.batchNo}.`);
  }
  const seized = aggregate.itemInspections.some((inspection) => inspection.status === 'seized');
  if (seized && !hasText(aggregate.fieldInspection.seizureReason)) errors.push('اكتب سبب التحريز قبل اعتماد محضر التفتيش.');
  return { valid: errors.length === 0, errors: [...new Set(errors)] };
}

export function validateStage3(aggregate: ShipmentAggregate): ValidationResult {
  const errors: string[] = [];
  if (!isStage2Complete(aggregate)) errors.push('أكمل المرحلة الثانية واحفظ محضر التفتيش قبل معاينة الوصول.');
  const inspection = aggregate.warehouseInspection;
  if (!hasText(inspection.arrivalDate)) errors.push('تاريخ الوصول والتفريغ مطلوب.');
  if (inspection.receiptConfirmed === null) errors.push('حدّد نتيجة تأكيد استلام الشحنة.');
  if (inspection.temporarySealIntact === null) errors.push('حدّد سلامة القفل الرقابي المؤقت.');
  if (inspection.storageCompliant === null) errors.push('حدّد مطابقة اشتراطات التخزين.');
  if (inspection.receiptConfirmed === false && !hasText(inspection.notes)) errors.push('أضف ملاحظة عند عدم تأكيد الاستلام.');
  if (inspection.temporarySealIntact === false && !hasText(inspection.notes)) errors.push('أضف ملاحظة عند عدم سلامة القفل المؤقت.');
  if (inspection.storageCompliant === false && !hasText(inspection.notes)) errors.push('أضف ملاحظة عند عدم مطابقة التخزين.');
  if (inspection.context === 'humanitarian_organization_warehouse' && inspection.distributionPlanVerified === null) errors.push('حدّد نتيجة التحقق من خطة التوزيع للمنظمة.');
  if (inspection.context === 'factory_quarantine_warehouse' && inspection.quarantineZoneAssigned === null) errors.push('حدّد ما إذا أودعت المواد في منطقة الحجر بالمصنع.');
  for (const item of aggregate.items) {
    const received = inspection.receivedQuantities[item.id];
    if (received === undefined || received === null || !Number.isFinite(received) || received < 0) {
      errors.push(`سجّل الكمية المستلمة للصنف ${item.itemName || item.batchNo}.`);
    } else if (received !== item.totalQty && !hasText(inspection.notes)) {
      errors.push(`سجّل ملاحظة توضح فرق كمية الصنف ${item.itemName || item.batchNo}.`);
    }
  }
  return { valid: errors.length === 0, errors: [...new Set(errors)] };
}

export function validateStage4(aggregate: ShipmentAggregate): ValidationResult {
  const errors: string[] = [];
  if (!isStage3Complete(aggregate)) errors.push('أكمل المرحلة الثالثة واحفظ محضر الوصول قبل اعتماد الفحص الفني.');
  for (const item of aggregate.items) {
    const result = aggregate.laboratoryResults.find((entry) => entry.itemId === item.id);
    if (!result || result.status === 'pending') errors.push(`سجّل نتيجة فحص للصنف ${item.itemName || item.batchNo}.`);
    if (!result || result.evaluationType === 'unset') errors.push(`حدد نوع التقييم للصنف ${item.itemName || item.batchNo}.`);
    if (!result || !hasText(result.testReference)) errors.push(`أدخل مرجع الفحص للصنف ${item.itemName || item.batchNo}.`);
    if (!result || !hasText(result.evaluator)) errors.push(`أدخل اسم القائم بالتقييم للصنف ${item.itemName || item.batchNo}.`);
    if (result?.evaluationType === 'laboratory') {
      const sample = aggregate.samples.find((entry) => entry.id === result.sampleId && entry.itemId === item.id);
      if (!sample) errors.push(`اربط نتيجة المختبر بعينة للصنف ${item.itemName || item.batchNo}.`);
      else if (!aggregate.custodyEvents.some((event) => event.sampleId === sample.id)) errors.push(`سجّل حدث حيازة واحداً على الأقل للعينة ${sample.sampleNo}.`);
    }
    if (result?.status === 'nonconforming' && !hasText(result.notes)) errors.push(`أضف ملاحظة موثقة للنتيجة غير المطابقة للصنف ${item.itemName || item.batchNo}.`);
  }
  return { valid: errors.length === 0, errors: [...new Set(errors)] };
}

export function isStage1Complete(aggregate: ShipmentAggregate): boolean {
  const mark = aggregate.shipment.workflow.stage1;
  return Boolean(mark && validateStage1(aggregate).valid && mark.snapshotHash === registrationFingerprint(aggregate));
}

export function isStage2Complete(aggregate: ShipmentAggregate): boolean {
  const mark = aggregate.shipment.workflow.stage2;
  return Boolean(
    mark && validateStage2WithoutPrerequisite(aggregate).valid &&
    mark.dependsOnHash === registrationFingerprint(aggregate) &&
    mark.snapshotHash === fieldInspectionFingerprint(aggregate),
  );
}

function validateStage2WithoutPrerequisite(aggregate: ShipmentAggregate): ValidationResult {
  const copy = structuredClone(aggregate);
  copy.shipment.workflow.stage1 = { completedAt: 'validation', snapshotHash: registrationFingerprint(aggregate) };
  return validateStage2(copy);
}

export function isStage3Complete(aggregate: ShipmentAggregate): boolean {
  const mark = aggregate.shipment.workflow.stage3;
  return Boolean(
    mark && validateStage3WithoutPrerequisite(aggregate).valid &&
    mark.dependsOnHash === fieldInspectionFingerprint(aggregate) &&
    mark.snapshotHash === warehouseFingerprint(aggregate),
  );
}

function validateStage3WithoutPrerequisite(aggregate: ShipmentAggregate): ValidationResult {
  const copy = structuredClone(aggregate);
  const registration = registrationFingerprint(aggregate);
  copy.shipment.workflow.stage1 = { completedAt: 'validation', snapshotHash: registration };
  copy.shipment.workflow.stage2 = {
    completedAt: 'validation', snapshotHash: fieldInspectionFingerprint(aggregate), dependsOnHash: registration,
  };
  return validateStage3(copy);
}

export function isStage4Complete(aggregate: ShipmentAggregate): boolean {
  const mark = aggregate.shipment.workflow.stage4;
  return Boolean(
    mark && validateStage4WithoutPrerequisite(aggregate).valid &&
    mark.dependsOnHash === warehouseFingerprint(aggregate) &&
    mark.snapshotHash === laboratoryFingerprint(aggregate),
  );
}

function validateStage4WithoutPrerequisite(aggregate: ShipmentAggregate): ValidationResult {
  const copy = structuredClone(aggregate);
  const registration = registrationFingerprint(aggregate);
  copy.shipment.workflow.stage1 = { completedAt: 'validation', snapshotHash: registration };
  copy.shipment.workflow.stage2 = {
    completedAt: 'validation', snapshotHash: fieldInspectionFingerprint(aggregate), dependsOnHash: registration,
  };
  copy.shipment.workflow.stage3 = {
    completedAt: 'validation', snapshotHash: warehouseFingerprint(aggregate), dependsOnHash: fieldInspectionFingerprint(aggregate),
  };
  return validateStage4(copy);
}

export function getReleaseBlockers(aggregate: ShipmentAggregate): string[] {
  const blockers: string[] = [];
  if (!isStage1Complete(aggregate)) blockers.push('المرحلة الأولى غير مكتملة أو تغيرت بياناتها بعد الاعتماد.');
  if (!isStage2Complete(aggregate)) blockers.push('المرحلة الثانية غير مكتملة أو تحتاج إلى إعادة اعتماد.');
  if (!isStage3Complete(aggregate)) blockers.push('المرحلة الثالثة غير مكتملة أو تحتاج إلى إعادة اعتماد.');
  if (!isStage4Complete(aggregate)) blockers.push('المرحلة الرابعة غير مكتملة أو تحتاج إلى إعادة اعتماد.');
  if (aggregate.items.length === 0) blockers.push('لا توجد تشغيلات للإفراج.');
  if (aggregate.itemInspections.some((inspection) => inspection.status === 'seized')) blockers.push('توجد تشغيلة محرزة؛ يمنع إصدار الإفراج أو التصريح لها.');
  if (aggregate.itemInspections.some((inspection) => inspection.status === 'nonconforming')) blockers.push('توجد مخالفة ميدانية غير مطابقة؛ يلزم حسمها قبل الإفراج.');
  if (aggregate.laboratoryResults.some((result) => result.status === 'nonconforming')) blockers.push('توجد نتيجة فحص غير مطابقة؛ يمنع الإفراج عن التشغيلة.');
  if (aggregate.laboratoryResults.some((result) => result.status === 'pending')) blockers.push('توجد نتائج مختبر/فحص غير محسومة.');
  if (aggregate.containerInspections.some((inspection) => inspection.sealStatus === 'broken')) blockers.push('يوجد ختم حاوية غير سليم؛ لا يصدر الإفراج قبل معالجة الحالة.');
  if (aggregate.containerInspections.some((inspection) => inspection.temperatureStatus === 'noncompliant')) blockers.push('توجد درجة حرارة غير مطابقة؛ لا يصدر الإفراج قبل معالجة الحالة.');
  const warehouse = aggregate.warehouseInspection;
  if (warehouse.receiptConfirmed === false || warehouse.temporarySealIntact === false || warehouse.storageCompliant === false) {
    blockers.push('توجد ملاحظة غير مطابقة في معاينة المستودع.');
  }
  if (warehouse.context === 'humanitarian_organization_warehouse' && warehouse.distributionPlanVerified === false) blockers.push('خطة توزيع المنظمة غير متحققة.');
  if (warehouse.context === 'factory_quarantine_warehouse' && warehouse.quarantineZoneAssigned === false) blockers.push('لم يؤكد إيداع المواد في منطقة الحجر بالمصنع.');
  for (const item of aggregate.items) {
    const received = warehouse.receivedQuantities[item.id];
    if (received !== undefined && received !== null && received !== item.totalQty) blockers.push(`فرق كمية غير محسوم للصنف ${item.itemName || item.batchNo}.`);
  }
  return [...new Set(blockers)];
}

export function canIssueLocalRelease(aggregate: ShipmentAggregate): ValidationResult {
  const errors = getReleaseBlockers(aggregate);
  return { valid: errors.length === 0, errors };
}

export function validateCsvImportRow(
  row: Record<string, string>,
  rowNumber: number,
  department: DepartmentId,
): CsvRowIssue[] {
  const errors: CsvRowIssue[] = [];
  const required: Array<[string, string]> = [
    ['entity_name', 'اسم الجهة'],
    ['supplier_name', 'اسم المورد'],
    ['invoice_no', 'رقم الفاتورة'],
    ['item_name', 'اسم الصنف'],
    ['batch_no', 'رقم التشغيلة'],
  ];
  for (const [key, label] of required) if (!hasText(row[key])) errors.push({ rowNumber, field: key, message: `${label} مطلوب.` });
  const dept = row.department?.trim();
  if (dept && dept !== department) errors.push({ rowNumber, field: 'department', message: 'القسم المحدد في الصف لا يطابق القسم المختار للاستيراد.' });

  const paid = row.qty_paid === '' || row.qty_paid === undefined ? 0 : Number(row.qty_paid);
  const bonus = row.qty_bonus === '' || row.qty_bonus === undefined ? 0 : Number(row.qty_bonus);
  const suppliedTotal = row.total_qty === '' || row.total_qty === undefined ? null : Number(row.total_qty);
  if (!Number.isFinite(paid) || paid < 0) errors.push({ rowNumber, field: 'qty_paid', message: 'الكمية الأساسية يجب أن تكون رقماً غير سالب.' });
  if (!Number.isFinite(bonus) || bonus < 0) errors.push({ rowNumber, field: 'qty_bonus', message: 'كمية البونص يجب أن تكون رقماً غير سالب.' });
  if (suppliedTotal !== null && (!Number.isFinite(suppliedTotal) || suppliedTotal < 0)) errors.push({ rowNumber, field: 'total_qty', message: 'الإجمالي يجب أن يكون رقماً غير سالب.' });
  if (suppliedTotal !== null && Number.isFinite(paid) && Number.isFinite(bonus) && suppliedTotal !== paid + bonus) {
    errors.push({ rowNumber, field: 'total_qty', message: 'الإجمالي لا يساوي الكمية الأساسية مع البونص.' });
  }
  const temp = row.required_temp_c;
  if (temp && !Number.isFinite(Number(temp))) errors.push({ rowNumber, field: 'required_temp_c', message: 'درجة الحرارة المطلوبة غير رقمية.' });
  const price = row.unit_price_usd;
  if (price && (!Number.isFinite(Number(price)) || Number(price) < 0)) errors.push({ rowNumber, field: 'unit_price_usd', message: 'سعر الوحدة غير صالح.' });
  if (row.container_no && !row.seal_no && row.seal_no !== '') errors.push({ rowNumber, field: 'seal_no', message: 'قيمة القفل غير صالحة.' });
  return errors;
}

export function departmentRequiredFields(department: DepartmentId): string[] {
  const required = ['entityName', 'supplierName', 'items.itemName', 'items.invoiceNo', 'items.batchNo'];
  if (department === 'organizations') required.push('cotoRef', 'ncgsRef');
  if (department === 'medical_supplies') required.push('qualityCert');
  if (department === 'raw_materials') required.push('items.coaNo');
  return required;
}

export function validateContainerRecord(container: ContainerRecord): string[] {
  const errors: string[] = [];
  if (!container.containerNo.trim()) errors.push('رقم الحاوية مطلوب.');
  if (container.requiredTempC !== null && !Number.isFinite(container.requiredTempC)) errors.push('درجة الحرارة المطلوبة غير صالحة.');
  return errors;
}

export function departmentConfigLabel(department: DepartmentId): string {
  return getCurrentDepartmentDisplayName(department);
}
