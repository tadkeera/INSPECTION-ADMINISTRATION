import { useState } from 'react';
import { Check, Crosshair, MapPin, ShieldAlert, Thermometer, Truck } from 'lucide-react';
import type { ContainerInspectionRecord, FieldInspectionRecord, ItemInspectionRecord, ShipmentAggregate } from '../../domain/types';
import { Button, ErrorList, Field, Notice, SectionCard, SelectInput, TextArea, TextInput, WesternNumber } from '../../components/ui';
import { formatDateTime } from '../../utils/format';

interface Props {
  aggregate: ShipmentAggregate;
  errors: string[];
  onFieldChange: (patch: Partial<FieldInspectionRecord>) => void;
  onContainerCheckChange: (check: ContainerInspectionRecord) => void;
  onItemCheckChange: (check: ItemInspectionRecord) => void;
  onComplete: () => void;
}

export default function StageTwo({ aggregate, errors, onFieldChange, onContainerCheckChange, onItemCheckChange, onComplete }: Props) {
  const [gpsState, setGpsState] = useState<'idle' | 'loading' | 'error'>('idle');
  const [gpsError, setGpsError] = useState('');
  const field = aggregate.fieldInspection;

  const captureLocation = () => {
    if (!navigator.geolocation) {
      setGpsState('error');
      setGpsError('خدمة تحديد الموقع غير مدعومة في هذا المتصفح.');
      return;
    }
    setGpsState('loading');
    setGpsError('');
    navigator.geolocation.getCurrentPosition(
      (position) => {
        onFieldChange({ gps: {
          latitude: position.coords.latitude,
          longitude: position.coords.longitude,
          accuracyMeters: position.coords.accuracy,
          capturedAt: new Date(position.timestamp).toISOString(),
        } });
        setGpsState('idle');
      },
      (error) => {
        setGpsState('error');
        setGpsError(error.code === error.PERMISSION_DENIED ? 'رفض المستخدم إذن الموقع. لم تُسجل إحداثيات.' : 'تعذر الحصول على الموقع من الجهاز. لم تُسجل إحداثيات.');
      },
      { enableHighAccuracy: true, timeout: 15_000, maximumAge: 0 },
    );
  };

  return (
    <div className="stage-content">
      <SectionCard title={<><Crosshair size={19} /> التفتيش الميداني بالمنفذ</>} description="فحوص فعلية تُدخل يدوياً؛ لا تُفترض سلامة الأختام أو مطابقة الحرارة.">
        <div className="form-grid">
          <Field label="اسم مفتش الهيئة" required><TextInput value={field.inspectorName} onChange={(event) => onFieldChange({ inspectorName: event.target.value })} /></Field>
          <Field label="اسم ممثل المستورد / المنظمة" required><TextInput value={field.representativeName} onChange={(event) => onFieldChange({ representativeName: event.target.value })} /></Field>
          <Field label="ملاحظات عامة للمحضر" className="span-2"><TextArea rows={2} value={field.notes} onChange={(event) => onFieldChange({ notes: event.target.value })} /></Field>
        </div>
        <div className="gps-panel">
          <div className="gps-copy"><MapPin size={18} /><div><strong>موقع المعاينة</strong><small>{field.gps ? <>تم تسجيل إحداثيات فعلية بدقة تقريبية <WesternNumber value={Math.round(field.gps.accuracyMeters)} /> متر · {formatDateTime(field.gps.capturedAt)}</> : 'لا توجد إحداثيات محفوظة. يلزم إذن المتصفح ومصدر موقع فعلي.'}</small></div></div>
          <Button variant="secondary" size="sm" onClick={captureLocation} disabled={gpsState === 'loading'}><MapPin size={15} />{gpsState === 'loading' ? 'جارٍ تحديد الموقع…' : field.gps ? 'تحديث الموقع' : 'التقاط الموقع فعلياً'}</Button>
        </div>
        {field.gps && <div className="gps-coordinates" dir="ltr"><WesternNumber value={field.gps.latitude} options={{ useGrouping: false, minimumFractionDigits: 6, maximumFractionDigits: 6 }} />, <WesternNumber value={field.gps.longitude} options={{ useGrouping: false, minimumFractionDigits: 6, maximumFractionDigits: 6 }} /> <span>±<WesternNumber value={Math.round(field.gps.accuracyMeters)} options={{ useGrouping: false }} /> m</span></div>}
        {gpsState === 'error' && <Notice tone="warning">{gpsError}</Notice>}
      </SectionCard>

      <SectionCard title={<><Thermometer size={19} /> فحص الحاويات والأختام ودرجة الحرارة</>} description="الحرارة المطلوبة مرجع تسجيل فقط؛ يُسجل المفتش قراءة الحرارة وحالة المطابقة صراحةً.">
        {aggregate.containers.length === 0 ? <div className="compact-empty">لم تسجل حاويات في المرحلة الأولى؛ لا توجد فحوص حاويات لإكمالها.</div> : <div className="container-inspection-grid">
          {aggregate.containers.map((container) => {
            const current = aggregate.containerInspections.find((row) => row.containerId === container.id);
            if (!current) return null;
            return <article className="inspection-card" key={container.id}>
              <div className="inspection-card-heading"><strong className="mono">{container.containerNo}</strong><span>{container.requiredTempC === null ? 'المطلوب غير محدد' : <>المطلوب <WesternNumber value={container.requiredTempC} />°C</>}</span></div>
              <Field label="رقم الختم المسجل"><TextInput value={container.sealNo} readOnly /></Field>
              <div className="form-grid compact-grid">
                <Field label="سلامة الختم" required><SelectInput value={current.sealStatus} onChange={(event) => onContainerCheckChange({ ...current, sealStatus: event.target.value as ContainerInspectionRecord['sealStatus'] })}><option value="pending">لم يُفحص</option><option value="intact">سليم</option><option value="broken">غير سليم</option></SelectInput></Field>
                <Field label="الحرارة المقاسة °C" required><TextInput type="number" step="0.1" value={current.actualTempC ?? ''} onChange={(event) => onContainerCheckChange({ ...current, actualTempC: event.target.value === '' ? null : Number(event.target.value) })} /></Field>
                <Field label="حالة مطابقة الحرارة" required><SelectInput value={current.temperatureStatus} onChange={(event) => onContainerCheckChange({ ...current, temperatureStatus: event.target.value as ContainerInspectionRecord['temperatureStatus'] })}><option value="pending">غير محسومة</option><option value="compliant">مطابقة حسب المعيار المسجل</option><option value="noncompliant">غير مطابقة</option></SelectInput></Field>
                <Field label="ملاحظة الفحص"><TextInput value={current.notes} onChange={(event) => onContainerCheckChange({ ...current, notes: event.target.value })} /></Field>
              </div>
            </article>;
          })}
        </div>}
      </SectionCard>

      <SectionCard title={<><ShieldAlert size={19} /> معاينة الأصناف والتشغيلات</>} description="تسجّل كل نتيجة كما فُحصت. حالات المخالفة أو التحريز تمنع الإفراج اللاحق تلقائياً.">
        {aggregate.items.length === 0 ? <div className="compact-empty">لا توجد أصناف؛ ارجع إلى المرحلة الأولى لإضافتها.</div> : <div className="table-scroll"><table className="records-table">
          <thead><tr><th>الصنف / التشغيلة</th><th>الكمية المسجلة</th><th>الكمية الفعلية</th><th>نتيجة المعاينة</th><th>سحب عينة</th><th>ملاحظات المفتش</th></tr></thead>
          <tbody>{aggregate.items.map((item) => {
            const check = aggregate.itemInspections.find((row) => row.itemId === item.id);
            if (!check) return null;
            return <tr key={item.id}>
              <td><strong>{item.itemName}</strong><small className="cell-sub mono">{item.batchNo}</small></td>
              <td><WesternNumber value={item.totalQty} /> {item.uom}</td>
              <td><TextInput className="table-input" type="number" min="0" step="any" value={check.actualQuantity ?? ''} onChange={(event) => onItemCheckChange({ ...check, actualQuantity: event.target.value === '' ? null : Number(event.target.value) })} /></td>
              <td><SelectInput className={`table-select status-select-${check.status}`} value={check.status} onChange={(event) => onItemCheckChange({ ...check, status: event.target.value as ItemInspectionRecord['status'] })}><option value="pending">غير مفحوص</option><option value="conforming">مطابق ظاهرياً</option><option value="nonconforming">غير مطابق</option><option value="seized">محرز / محجوز</option></SelectInput></td>
              <td><SelectInput className="table-select" value={check.sampleCollected === null ? '' : check.sampleCollected ? 'yes' : 'no'} onChange={(event) => onItemCheckChange({ ...check, sampleCollected: event.target.value === '' ? null : event.target.value === 'yes' })}><option value="">غير محدد</option><option value="yes">نعم</option><option value="no">لا</option></SelectInput></td>
              <td><TextInput className="table-input note-input" value={check.notes} onChange={(event) => onItemCheckChange({ ...check, notes: event.target.value })} /></td>
            </tr>;
          })}</tbody>
        </table></div>}
        {aggregate.itemInspections.some((check) => check.status === 'seized' || check.status === 'nonconforming') && (
          <div className="seizure-fields"><div className="seizure-title"><ShieldAlert size={17} /> تفاصيل المخالفة / التحريز</div><div className="form-grid"><Field label="رقم محضر التحريز"><TextInput value={field.seizureNo} onChange={(event) => onFieldChange({ seizureNo: event.target.value })} /></Field><Field label="رقم الختم الرقابي المؤقت"><TextInput value={field.temporarySealNo} onChange={(event) => onFieldChange({ temporarySealNo: event.target.value })} /></Field><Field label="سبب التحريز / المخالفة" required><TextInput value={field.seizureReason} onChange={(event) => onFieldChange({ seizureReason: event.target.value })} /></Field><Field label="موقع الحجز"><TextInput value={field.seizureLocation} onChange={(event) => onFieldChange({ seizureLocation: event.target.value })} /></Field></div></div>
        )}
      </SectionCard>

      <ErrorList id="workflow-validation-summary" errors={errors} title="قبل اعتماد محضر التفتيش" />
      <div className="stage-footer"><div className="stage-footer-note"><Truck size={16} /> تعذر GPS لا يمنع حفظ باقي المحضر؛ لا تُعرض إحداثيات مصطنعة.</div><Button variant="success" onClick={onComplete}><Check size={16} /> اعتماد محضر التفتيش والمتابعة للمرحلة 3</Button></div>
    </div>
  );
}
