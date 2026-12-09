import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, ArrowUpLeft, ChevronDown, Database, X } from 'lucide-react';
import { Button, EmptyState, StatusBadge, WesternNumber } from '../../components/ui';
import { formatDateValue, formatNumber } from '../../utils/format';
import type { DepartmentId } from '../../domain/types';
import { DEPARTMENTS } from '../../domain/departments';
import { reportEngine } from './reportEngine';
import { REPORT_SOURCE_CATALOG } from './reportTypes';
import type { ReportAnyTableRecord, ReportDataset, ReportSourceRef, ReportTableName, ReportSourceRowSummary } from './reportTypes';

interface ReportTracePanelProps {
  dataset: ReportDataset;
  refs: readonly ReportSourceRef[];
  title: string;
  departmentScope?: DepartmentId;
  onClose: () => void;
  onOpenShipment: (shipmentId: string) => void;
}

function valueText(value: unknown): string {
  if (value === null || value === undefined || value === '') return 'غير مسجل';
  if (typeof value === 'boolean') return value ? 'نعم' : 'لا';
  if (typeof value === 'number') return Number.isFinite(value) ? formatNumber(value, { maximumFractionDigits: 3 }) : 'قيمة غير صالحة';
  return String(value);
}

function dateText(value: unknown): unknown {
  return typeof value === 'string' && value ? formatDateValue(value) : value;
}

function coordinateText(value: unknown): string {
  return typeof value === 'number' && Number.isFinite(value)
    ? formatNumber(value, { useGrouping: false, maximumFractionDigits: 6 })
    : valueText(value);
}

const ltrFieldLabels = new Set([
  'المرجع المحلي', 'المرجع الخارجي', 'رقم الرخصة', 'الاعتماد المستندي', 'COTO', 'الإعفاء NCGS',
  'رقم الحاوية', 'رقم الختم', 'بوليصة الشحن', 'رقم التشغيلة', 'رقم الفاتورة', 'رمز المادة / HS',
  'GPS', 'رقم العينة', 'الباركود', 'الختم', 'مرجع الفحص', 'العينة', 'رقم السجل المحلي',
  'رقم التصريح المحلي', 'نوع MIME', 'مفتاح الإعداد', 'الإجراء', 'نوع الكيان', 'مرجع الكيان',
]);

function localDepartmentFields(department: DepartmentId | undefined, shipment: Record<string, unknown>): Array<[string, unknown]> {
  if (!department) return [];
  switch (department) {
    case 'medicines': return [
      ['رقم الرخصة', shipment.licenseNo], ['الاعتماد المستندي', shipment.lcNumber], ['البنك', shipment.bankName], ['شهادة الجودة', shipment.qualityCert],
    ];
    case 'medical_supplies': return [
      ['شهادة الجودة', shipment.qualityCert], ['متطلبات المعايرة', shipment.calibrationReq],
    ];
    case 'raw_materials': return [
      ['فئة المادة', shipment.materialCategory], ['ضبط السلائف', shipment.precursorControl],
    ];
    case 'organizations': return [
      ['COTO', shipment.cotoRef], ['الإعفاء NCGS', shipment.ncgsRef], ['مذكرة الوزارة', shipment.mohMemoNo],
      ['تاريخ المذكرة', dateText(shipment.mohMemoDate)], ['المخلص', shipment.clearingAgent], ['تعهد غير تجاري', shipment.nonCommercialPledge],
    ];
  }
}

function sourceFields(dataset: ReportDataset, table: ReportTableName, row: ReportAnyTableRecord, departmentScope?: DepartmentId): Array<[string, unknown]> {
  switch (table) {
    case 'shipments': {
      const shipment = row as Record<string, unknown>;
      const department = shipment.department as DepartmentId;
      return [
        ['المرجع المحلي', shipment.localReference], ['المرجع الخارجي', shipment.externalReference],
        ['القسم', DEPARTMENTS[department]?.name ?? shipment.department], ['تاريخ التسجيل', dateText(shipment.submissionDate)],
        [DEPARTMENTS[department]?.licenseLabel ?? 'الرخصة', shipment.licenseNo],
        ['الجهة', shipment.entityName], ['المورد', shipment.supplierName], ['بلد المنشأ', shipment.countryOfOrigin],
        ['منفذ الوصول', shipment.portOfDischarge], ['الحالة المسجلة', shipment.workflowStatus],
        ...(departmentScope === department ? localDepartmentFields(department, shipment) : []),
      ];
    }
    case 'containers': {
      const record = row as Record<string, unknown>;
      return [['رقم الحاوية', record.containerNo], ['رقم الختم', record.sealNo], ['بوليصة الشحن', record.billOfLadingNo], ['النوع', record.containerType], ['الحرارة المطلوبة °C', record.requiredTempC], ['ملاحظات', record.notes]];
    }
    case 'shipmentItems': {
      const record = row as Record<string, unknown>;
      const fields: Array<[string, unknown]> = [
        ['اسم الصنف', record.itemName], ['رقم التشغيلة', record.batchNo], ['رقم الفاتورة', record.invoiceNo], ['تاريخ الفاتورة', dateText(record.invoiceDate)],
        ['الكمية المسجلة', `${valueText(record.totalQty)} ${valueText(record.uom)}`], ['رمز المادة / HS', `${valueText(record.materialCode)} / ${valueText(record.hsCode)}`],
        ['تاريخ التصنيع', dateText(record.manufacturingDate)], ['تاريخ الانتهاء/إعادة الاختبار', dateText(record.expiryDate)],
      ];
      if (departmentScope === 'medicines') fields.push(['ظروف التخزين', record.storageCondition], ['الدستور الدوائي', record.pharmacopoeia]);
      if (departmentScope === 'medical_supplies') fields.push(['تصنيف الجهاز', record.deviceClass], ['حالة التعقيم', record.sterilizationStatus]);
      if (departmentScope === 'raw_materials') fields.push(['الدستور', record.pharmacopoeia], ['COA', record.coaNo], ['النقاوة', record.assayPurity], ['عدد العبوات', record.drumsCount], ['الوزن الإجمالي كغ', record.grossWeightKg], ['الوزن الصافي كغ', record.netWeightKg]);
      return fields;
    }
    case 'fieldInspections': {
      const record = row as Record<string, unknown>;
      const gps = record.gps as Record<string, unknown> | null;
      return [['المفتش', record.inspectorName], ['الممثل', record.representativeName], ['GPS', gps ? `${coordinateText(gps.latitude)}, ${coordinateText(gps.longitude)}` : 'غير مسجل'], ['دقة GPS (متر)', gps?.accuracyMeters], ['وقت التقاط GPS', dateText(gps?.capturedAt)], ['سبب التحريز', record.seizureReason], ['موقع التحريز', record.seizureLocation], ['ملاحظات', record.notes]];
    }
    case 'containerInspections': {
      const record = row as Record<string, unknown>;
      return [['الحالة', record.sealStatus], ['الحرارة الفعلية °C', record.actualTempC], ['حالة مطابقة الحرارة المسجلة', record.temperatureStatus], ['ملاحظات', record.notes]];
    }
    case 'itemInspections': {
      const record = row as Record<string, unknown>;
      return [['حالة الفحص', record.status], ['الكمية الفعلية', record.actualQuantity], ['جمع عينة', record.sampleCollected], ['ملاحظات', record.notes]];
    }
    case 'warehouseInspections': {
      const record = row as Record<string, unknown>;
      const context = record.context;
      return [['السياق', context], ['تاريخ الوصول', dateText(record.arrivalDate)], ['تأكيد الاستلام', record.receiptConfirmed], ['سلامة الختم المؤقت', record.temporarySealIntact], ['مطابقة التخزين', record.storageCompliant], ['حرارة المستودع °C', record.warehouseTempC],
        ...(context === 'factory_quarantine_warehouse' ? [['منطقة الحجر', record.quarantineZoneAssigned] as [string, unknown]] : []),
        ...(context === 'humanitarian_organization_warehouse' ? [['خطة التوزيع', record.distributionPlanVerified] as [string, unknown]] : []),
        ['ملاحظات', record.notes]];
    }
    case 'sampleRecords': {
      const record = row as Record<string, unknown>;
      return [['رقم العينة', record.sampleNo], ['الباركود', record.barcode], ['تاريخ السحب', dateText(record.collectedAt)], ['سحب بواسطة', record.collectedBy], ['الكمية / الوحدة', `${valueText(record.quantity)} ${valueText(record.unit)}`], ['الختم', record.sealNo], ['ملاحظات', record.notes]];
    }
    case 'custodyEvents': {
      const record = row as Record<string, unknown>;
      return [['وقت الحدث', dateText(record.occurredAt)], ['من', record.fromName], ['إلى', record.toName], ['الختم', record.sealNo], ['ملاحظات', record.notes]];
    }
    case 'laboratoryResults': {
      const record = row as Record<string, unknown>;
      const itemCandidate = dataset.relations.itemsById.get(String(record.itemId));
      const item = itemCandidate?.shipmentId === record.shipmentId ? itemCandidate : undefined;
      return [['الصنف / التشغيلة', item ? `${item.itemName} / ${item.batchNo || 'غير مسجلة'}` : `رابط الصنف غير متحقق · ${valueText(record.itemId)}`], ['نوع التقييم', record.evaluationType], ['النتيجة المسجلة', record.status], ['مرجع الفحص', record.testReference], ['الإجراء', record.procedure], ['تاريخ الفحص', dateText(record.testDate)], ['المقيّم', record.evaluator], ['العينة', record.sampleId], ['ملاحظات', record.notes]];
    }
    case 'releaseCertificates': {
      const record = row as Record<string, unknown>;
      return [['رقم السجل المحلي', record.certificateNo], ['تاريخ الإصدار المحلي', dateText(record.createdAt)], ['الحالة', record.status], ['التنبيه', record.disclaimer]];
    }
    case 'transportPermits': {
      const record = row as Record<string, unknown>;
      const itemCandidate = dataset.relations.itemsById.get(String(record.itemId));
      const item = itemCandidate?.shipmentId === record.shipmentId ? itemCandidate : undefined;
      return [['رقم التصريح المحلي', record.permitNo], ['الصنف / التشغيلة', item ? `${item.itemName} / ${item.batchNo || 'غير مسجلة'}` : `رابط الصنف غير متحقق · ${valueText(record.itemId)}`], ['تاريخ الإصدار', dateText(record.issuedAt)], ['الوجهة', record.destination], ['الكمية / الوحدة', `${valueText(record.quantity)} ${valueText(record.unit)}`], ['الغرض', record.purpose], ['الحالة', record.status]];
    }
    case 'shippingDocuments': {
      const record = row as Record<string, unknown>;
      return [['الاسم', record.name], ['نوع MIME', record.mimeType], ['الحجم بالبايت', record.sizeBytes], ['تاريخ الإضافة', dateText(record.addedAt)], ['المحتوى', 'Blob محجوب عن التقارير.']];
    }
    case 'auditLogs': {
      const record = row as Record<string, unknown>;
      return [['الوقت', dateText(record.timestamp)], ['الإجراء', record.action], ['نوع الكيان', record.entityType], ['مرجع الكيان', record.entityId], ['ملخص الحدث', record.summary], ['الهوية', 'لا تسجل البنية هوية مستخدم موثقة.']];
    }
    case 'applicationSettings': {
      const record = row as Record<string, unknown>;
      return [['مفتاح الإعداد', record.key], ['آخر تحديث', dateText(record.updatedAt)], ['نوع القيمة', record.valueKind], ['القيمة', 'محجوبة عن التقارير.']];
    }
    case 'importHistory': {
      const record = row as Record<string, unknown>;
      return [['الملف', record.filename], ['التاريخ', dateText(record.createdAt)], ['القسم', record.department], ['إجمالي الصفوف', record.totalRows], ['صالحة / غير صالحة', `${valueText(record.validRows)} / ${valueText(record.invalidRows)}`], ['مكررة / مستوردة', `${valueText(record.duplicateRows)} / ${valueText(record.importedRows)}`], ['الحالة', record.status]];
    }
  }
}

function relationshipTone(summary: ReportSourceRowSummary['relationshipState']) {
  if (summary === 'root' || summary === 'linked') return 'success' as const;
  if (summary === 'independent') return 'neutral' as const;
  return summary === 'broken' ? 'danger' as const : 'warning' as const;
}

function relationshipLabel(state: ReportSourceRowSummary['relationshipState']): string {
  switch (state) {
    case 'root': return 'سجل أصل';
    case 'linked': return 'مرتبط';
    case 'independent': return 'مستقل';
    case 'broken': return 'رابط غير سليم';
    case 'unmapped': return 'مرجع غير مربوط';
  }
}

export default function ReportTracePanel({ dataset, refs, title, departmentScope, onClose, onOpenShipment }: ReportTracePanelProps) {
  const [visibleCount, setVisibleCount] = useState(40);
  useEffect(() => setVisibleCount(40), [refs, title]);
  const visibleRefs = useMemo(() => refs.slice(0, visibleCount), [refs, visibleCount]);
  const summaries = useMemo(() => reportEngine.describeSources(dataset, visibleRefs), [dataset, visibleRefs]);
  const resolved = useMemo(() => reportEngine.resolveSources(dataset, visibleRefs), [dataset, visibleRefs]);
  const sourceLabels = useMemo(() => new Map(REPORT_SOURCE_CATALOG.map((source) => [source.table, source.label])), []);

  return (
    <section className="report-trace-panel" aria-labelledby="report-trace-title">
      <header className="report-trace-header">
        <div><span className="report-trace-eyebrow"><Database size={14} /> سجلات المصدر</span><h2 id="report-trace-title">{title}</h2><p><WesternNumber value={refs.length} /> مرجعاً من اللقطة الحالية</p></div>
        <Button variant="quiet" size="sm" onClick={onClose} aria-label="إغلاق تفاصيل المصدر"><X size={16} /> إغلاق</Button>
      </header>
      {refs.length === 0 ? (
        <EmptyState icon={<Database size={28} />} title="لا توجد سجلات مصدر" description="القيمة صفر أو لا توجد سجلات ضمن المرشحات الحالية؛ لم يُنشأ سجل افتراضي." />
      ) : (
        <div className="report-source-list">
          {visibleRefs.map((ref, index) => {
            const summary = summaries[index];
            const record = resolved.get(JSON.stringify([ref.table, ref.key]));
            const relationState = summary?.relationshipState ?? 'broken';
            const linkedShipmentId = summary?.relatedShipmentId;
            const canOpen = Boolean(linkedShipmentId && dataset.relations.shipmentsById.has(linkedShipmentId) && (relationState === 'root' || relationState === 'linked'));
            const fields = record ? sourceFields(dataset, ref.table, record, departmentScope) : [];
            return (
              <article className={`report-source-card relation-${relationState}`} key={`${ref.table}:${ref.key}:${index}`}>
                <div className="report-source-card-heading">
                  <div><strong dir="auto">{summary?.primaryLabel ?? `المفتاح ${ref.key}`}</strong><small dir="auto">{sourceLabels.get(ref.table) ?? ref.table} · {summary?.secondaryLabel ?? 'السجل غير موجود في لقطة المصدر'}</small></div>
                  <StatusBadge tone={relationshipTone(relationState)} compact label={relationshipLabel(relationState)} />
                </div>
                {summary?.relationshipLabel && <p className="report-source-relation">{summary.relationshipLabel}</p>}
                {fields.length > 0 && (
                  <dl className="report-source-fields">
                    {fields.map(([label, value], fieldIndex) => <div key={`${label}-${fieldIndex}`}><dt>{label}</dt><dd dir={ltrFieldLabels.has(label) ? 'ltr' : undefined}>{typeof value === 'number' && Number.isFinite(value) ? <WesternNumber value={value} options={{ maximumFractionDigits: 3 }} /> : valueText(value)}</dd></div>)}
                  </dl>
                )}
                {summary?.findings.length ? <ul className="report-source-findings">{summary.findings.map((finding) => <li key={finding.code}><AlertTriangle size={13} /> {finding.message}</li>)}</ul> : null}
                {!record && <p className="report-source-missing">لم يُعثر على هذا المفتاح في جدول المصدر؛ لا يُعرض كارتباط سليم.</p>}
                <div className="report-source-card-footer"><code dir="ltr">{ref.table} / {ref.key}</code>{canOpen && linkedShipmentId && <button type="button" className="report-link-button" onClick={() => onOpenShipment(linkedShipmentId)}><ArrowUpLeft size={14} /> فتح المعاملة المرتبطة</button>}</div>
              </article>
            );
          })}
        </div>
      )}
      {visibleCount < refs.length && <div className="report-more-sources"><Button variant="secondary" size="sm" onClick={() => setVisibleCount((count) => Math.min(count + 40, refs.length))}><ChevronDown size={15} /> عرض 40 مصدراً إضافياً</Button></div>}
    </section>
  );
}
