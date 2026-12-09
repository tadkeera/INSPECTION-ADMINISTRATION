import { Check, ClipboardCheck, Warehouse } from 'lucide-react';
import type { ShipmentAggregate, WarehouseInspectionRecord } from '../../domain/types';
import { warehouseContextLabel } from '../../domain/departments';
import { getQuantityDiscrepancy } from '../../domain/calculations';
import { Button, ErrorList, Field, Notice, SectionCard, TextArea, TextInput, WesternNumber } from '../../components/ui';

interface Props {
  aggregate: ShipmentAggregate;
  errors: string[];
  onWarehouseChange: (patch: Partial<WarehouseInspectionRecord>) => void;
  onComplete: () => void;
}

function ThreeWay({ label, value, onChange, disabled = false }: { label: string; value: boolean | null; onChange: (value: boolean | null) => void; disabled?: boolean }) {
  return <fieldset className="boolean-fieldset"><legend>{label}</legend><div className="boolean-options"><button type="button" disabled={disabled} className={value === true ? 'boolean-choice selected positive' : 'boolean-choice'} onClick={() => onChange(true)}>نعم</button><button type="button" disabled={disabled} className={value === false ? 'boolean-choice selected negative' : 'boolean-choice'} onClick={() => onChange(false)}>لا</button><button type="button" disabled={disabled} className={value === null ? 'boolean-choice selected neutral' : 'boolean-choice'} onClick={() => onChange(null)}>غير محدد</button></div></fieldset>;
}

export default function StageThree({ aggregate, errors, onWarehouseChange, onComplete }: Props) {
  const inspection = aggregate.warehouseInspection;
  const hasDiscrepancy = aggregate.items.some((item) => {
    const received = inspection.receivedQuantities[item.id];
    return received !== undefined && received !== null && received !== item.totalQty;
  });

  return (
    <div className="stage-content">
      <SectionCard title={<><Warehouse size={19} /> معاينة الوصول والتفريغ</>} description="يُحفظ نوع سياق المعاينة كما هو حسب القسم؛ لا تُدمج سياقات المستورد والمصنع والمنظمة." actions={<span className="context-chip">{warehouseContextLabel(inspection.context)}</span>}>
        <Notice tone="info" title={`سياق المعاينة: ${warehouseContextLabel(inspection.context)}`}>
          {inspection.context === 'licensed_importer_warehouse' && 'مستودع مستورد مرخّص — سجّل ظروف التخزين والكميات المستلمة.'}
          {inspection.context === 'factory_quarantine_warehouse' && 'مستودع حجر بالمصنع المحلي — سجّل إيداع المواد في منطقة الحجر قبل أي استخدام.'}
          {inspection.context === 'humanitarian_organization_warehouse' && 'مستودع منظمة إنسانية — سجّل خطة التوزيع للمرافق الصحية ومطابقة الاستلام.'}
        </Notice>
        <div className="form-grid">
          <Field label="تاريخ الوصول والتفريغ الفعلي" required><TextInput type="date" value={inspection.arrivalDate} onChange={(event) => onWarehouseChange({ arrivalDate: event.target.value })} /></Field>
          <Field label="درجة حرارة المستودع °C"><TextInput type="number" step="0.1" value={inspection.warehouseTempC ?? ''} onChange={(event) => onWarehouseChange({ warehouseTempC: event.target.value === '' ? null : Number(event.target.value) })} /></Field>
          <div className="form-field span-2"><ThreeWay label="تأكيد استلام الشحنة" value={inspection.receiptConfirmed} onChange={(value) => onWarehouseChange({ receiptConfirmed: value })} /></div>
          <div className="form-field"><ThreeWay label="سلامة القفل الرقابي المؤقت" value={inspection.temporarySealIntact} onChange={(value) => onWarehouseChange({ temporarySealIntact: value })} /></div>
          <div className="form-field"><ThreeWay label="مطابقة اشتراطات التخزين والتهوية" value={inspection.storageCompliant} onChange={(value) => onWarehouseChange({ storageCompliant: value })} /></div>
          {inspection.context === 'humanitarian_organization_warehouse' && <div className="form-field span-2"><ThreeWay label="التحقق من خطة توزيع المنظمة للمرافق الصحية" value={inspection.distributionPlanVerified} onChange={(value) => onWarehouseChange({ distributionPlanVerified: value })} /></div>}
          {inspection.context === 'factory_quarantine_warehouse' && <div className="form-field span-2"><ThreeWay label="إيداع المواد في منطقة الحجر بالمصنع" value={inspection.quarantineZoneAssigned} onChange={(value) => onWarehouseChange({ quarantineZoneAssigned: value })} /></div>}
        </div>
      </SectionCard>

      <SectionCard title={<><ClipboardCheck size={18} /> مقارنة الكميات المستلمة</>} description="يظهر الفرق حسابياً؛ سجّل ملاحظة عند وجود اختلاف، ولا يُحوَّل الفرق إلى قرار تنظيمي تلقائي.">
        {aggregate.items.length === 0 ? <div className="compact-empty">لا توجد أصناف.</div> : <div className="table-scroll"><table className="records-table">
          <thead><tr><th>الصنف / التشغيلة</th><th>الكمية المسجلة</th><th>الكمية المستلمة</th><th>الفرق</th></tr></thead>
          <tbody>{aggregate.items.map((item) => {
            const received = inspection.receivedQuantities[item.id] ?? null;
            const difference = received === null ? null : getQuantityDiscrepancy(item.totalQty, received);
            return <tr key={item.id}>
              <td><strong>{item.itemName}</strong><small className="cell-sub mono">{item.batchNo}</small></td>
              <td><WesternNumber value={item.totalQty} /> {item.uom}</td>
              <td><TextInput className="table-input" type="number" min="0" step="any" value={received ?? ''} onChange={(event) => onWarehouseChange({ receivedQuantities: { ...inspection.receivedQuantities, [item.id]: event.target.value === '' ? null : Number(event.target.value) } })} /></td>
              <td><span className={difference === null ? 'status-pill status-gray' : difference === 0 ? 'status-pill status-green' : 'status-pill status-amber'}>{difference === null ? 'غير مدخل' : difference === 0 ? 'متطابق' : <WesternNumber value={difference} options={{ signDisplay: 'always' }} />}</span></td>
            </tr>;
          })}</tbody>
        </table></div>}
        {hasDiscrepancy && <Notice tone="warning" title="يوجد فرق كمية">أضف وصفاً للفارق في ملاحظات معاينة الوصول. يمنع التطبيق إصدار سجل الإفراج ما دام الفرق غير محسوم.</Notice>}
        <Field label="ملاحظات لجنة التفريغ" hint="مطلوبة عند رفض الاستلام أو وجود اختلاف/ملاحظة غير مطابقة."><TextArea rows={3} value={inspection.notes} onChange={(event) => onWarehouseChange({ notes: event.target.value })} /></Field>
      </SectionCard>

      <ErrorList id="workflow-validation-summary" errors={errors} title="قبل اعتماد معاينة الوصول" />
      <div className="stage-footer"><div className="stage-footer-note"><Warehouse size={16} /> لا تُعتبر الكميات المستلمة مطابقة تلقائياً؛ أدخل العدد الفعلي لكل صنف.</div><Button variant="success" onClick={onComplete}><Check size={16} /> اعتماد المعاينة والمتابعة للمرحلة 4</Button></div>
    </div>
  );
}
