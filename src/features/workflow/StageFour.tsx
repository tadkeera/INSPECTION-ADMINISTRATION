import { useState } from 'react';
import { Beaker, Check, ClipboardList, FlaskConical, Plus, Trash2 } from 'lucide-react';
import type { CustodyEvent, LaboratoryResult, SampleRecord, ShipmentAggregate } from '../../domain/types';
import { DEPARTMENTS } from '../../domain/departments';
import { calculateRecommendedSampleCount } from '../../domain/calculations';
import { makeLocalReference } from '../../utils/id';
import { todayIso, nowIso } from '../../utils/date';
import { Button, ErrorList, Field, Modal, Notice, SectionCard, SelectInput, TextArea, TextInput, WesternNumber } from '../../components/ui';
import { formatDateTime, formatDateValue } from '../../utils/format';

interface Props {
  aggregate: ShipmentAggregate;
  errors: string[];
  onLabChange: (result: LaboratoryResult) => void;
  onAddSample: (sample: SampleRecord) => void;
  onDeleteSample: (sampleId: string) => void;
  onAddCustodyEvent: (event: CustodyEvent) => void;
  onDeleteCustodyEvent: (eventId: string) => void;
  onSampleCollectedChange: (itemId: string, collected: boolean) => void;
  onComplete: () => void;
}

export default function StageFour(props: Props) {
  const { aggregate } = props;
  const [sampleFor, setSampleFor] = useState<string | null>(null);
  const [custodyFor, setCustodyFor] = useState<string | null>(null);
  const recommended = calculateRecommendedSampleCount(aggregate.items.length);
  const department = DEPARTMENTS[aggregate.shipment.department];

  return (
    <div className="stage-content">
      <SectionCard title={<><FlaskConical size={19} /> {department.labTitle}</>} description="نتائج المختبر أو التقييم الفني تُسجّل من المختص؛ لا تُنشأ نتائج ناجحة افتراضية.">
        <div className="sampling-summary"><div><span>التشغيلات</span><strong><WesternNumber value={aggregate.items.length} /></strong></div><div><span>العينات الموصى بها (√N + 1)</span><strong><WesternNumber value={recommended} /></strong></div><small>الحد الأدنى عينتان وفق الصيغة المحفوظة من المصدر؛ العدد توصية حسابية وليس قراراً تنظيمياً تلقائياً.</small></div>
        {aggregate.items.length === 0 && <Notice tone="warning">لا توجد تشغيلات للفحص.</Notice>}
      </SectionCard>

      <SectionCard title={<><Beaker size={19} /> العينات وسلسلة الحيازة</>} description="كل عينة مرتبطة بصنف/تشغيلة. الباركود مرجع محلي ولا يمثل ختم تحقق رسمي.">
        {aggregate.items.length > 0 && <div className="sample-items-grid">{aggregate.items.map((item) => {
          const samples = aggregate.samples.filter((sample) => sample.itemId === item.id);
          const itemCheck = aggregate.itemInspections.find((check) => check.itemId === item.id);
          return <article className="sample-item-card" key={item.id}>
            <div className="sample-item-header"><div><strong>{item.itemName}</strong><small className="cell-sub mono">{item.batchNo}</small></div><span className="status-pill status-gray"><WesternNumber value={samples.length} /> عينة</span></div>
            <div className="sample-card-actions"><Button size="sm" variant="secondary" onClick={() => setSampleFor(item.id)}><Plus size={14} /> إضافة سجل عينة</Button>{itemCheck?.sampleCollected === true && <span className="status-pill status-green">سحب عينة موثق ميدانياً</span>}</div>
            {samples.length === 0 ? <p className="field-hint">لم تُسجل عينة لهذا الصنف.</p> : <ul className="sample-list">{samples.map((sample) => {
              const events = aggregate.custodyEvents.filter((event) => event.sampleId === sample.id);
              return <li key={sample.id}>
                <div className="sample-main"><strong className="mono">{sample.sampleNo}</strong><code dir="ltr">{sample.barcode}</code><small><WesternNumber value={sample.quantity} /> {sample.unit} · {formatDateValue(sample.collectedAt)}</small></div>
                <div className="sample-actions"><Button size="sm" variant="quiet" onClick={() => setCustodyFor(sample.id)}><Plus size={13} /> حدث حيازة (<WesternNumber value={events.length} />)</Button><Button size="sm" variant="quiet" onClick={() => props.onDeleteSample(sample.id)}><Trash2 size={13} /> حذف</Button></div>
                {sample.notes && <p>{sample.notes}</p>}
              </li>;
            })}</ul>}
          </article>;
        })}</div>}
        {aggregate.custodyEvents.length > 0 && <div className="custody-timeline"><h3><ClipboardList size={16} /> سجل انتقال الحيازة</h3>{aggregate.custodyEvents.map((event) => {
          const sample = aggregate.samples.find((item) => item.id === event.sampleId);
          return <div className="custody-event" key={event.id}><span className="timeline-dot" /><div><strong className="mono">{sample?.sampleNo || 'عينة غير معروفة'}</strong><p>{event.fromName} ← {event.toName} · {formatDateTime(event.occurredAt)}</p>{event.sealNo && <small>الختم: {event.sealNo}</small>}{event.notes && <small>{event.notes}</small>}</div><Button size="sm" variant="quiet" onClick={() => props.onDeleteCustodyEvent(event.id)}><Trash2 size={13} /> حذف</Button></div>;
        })}</div>}
      </SectionCard>

      <SectionCard title="النتائج المخبرية / الفنية لكل تشغيلة" description={`الإجراء التخصصي المقترح: ${department.labProcedureLabel}. أدخل مرجع الفحص واسم المقيم والنتيجة الفعلية.`}>
        <div className="lab-results-list">{aggregate.items.map((item) => {
          const result = aggregate.laboratoryResults.find((entry) => entry.itemId === item.id);
          if (!result) return null;
          const samples = aggregate.samples.filter((sample) => sample.itemId === item.id);
          const itemCheck = aggregate.itemInspections.find((check) => check.itemId === item.id);
          const awaitingLabResult = itemCheck?.sampleCollected === true && result.status === 'pending' && result.evaluationType !== 'technical';
          const update = (patch: Partial<LaboratoryResult>) => props.onLabChange({ ...result, ...patch });
          return <article className="lab-result-card" key={item.id}>
            <div className="lab-item-heading"><div><strong>{item.itemName}</strong><small className="cell-sub mono">التشغيلة {item.batchNo} · <WesternNumber value={item.totalQty} /> {item.uom}</small></div><span className={`status-pill ${result.status === 'conforming' ? 'status-green' : result.status === 'nonconforming' ? 'status-red' : 'status-amber'}`}>{result.status === 'conforming' ? 'مطابق' : result.status === 'nonconforming' ? 'غير مطابق' : 'غير محسوم'}</span></div>
            {awaitingLabResult && <Notice tone="info" title="تم أخذ عينات وبانتظار فحص المختبر والنتيجة">حالة انتظار مستمدة من علامة أخذ العينة وكون النتيجة غير محسومة؛ لا تنشئ العلامة سجلاً تفصيلياً للعينة أو نتيجة مختبرية تلقائياً.</Notice>}
            <div className="form-grid compact-grid">
              <Field label="نوع التقييم" required><SelectInput value={result.evaluationType} onChange={(event) => update({ evaluationType: event.target.value as LaboratoryResult['evaluationType'], sampleId: event.target.value === 'technical' ? null : result.sampleId })}><option value="unset">غير محدد</option><option value="laboratory">مختبري / بعينة</option><option value="technical">تقييم فني / هندسي</option></SelectInput></Field>
              {result.evaluationType === 'laboratory' && <Field label="العينة المرتبطة" required><SelectInput value={result.sampleId ?? ''} onChange={(event) => update({ sampleId: event.target.value || null })}><option value="">اختر عينة</option>{samples.map((sample) => <option key={sample.id} value={sample.id} dir="ltr">{sample.sampleNo} · {sample.barcode}</option>)}</SelectInput></Field>}
              <Field label="مرجع الفحص / الشهادة" required><TextInput value={result.testReference} onChange={(event) => update({ testReference: event.target.value })} /></Field>
              <Field label={department.labProcedureLabel}><TextInput value={result.procedure} onChange={(event) => update({ procedure: event.target.value })} /></Field>
              <Field label="تاريخ الفحص"><TextInput type="date" value={result.testDate || todayIso()} onChange={(event) => update({ testDate: event.target.value })} /></Field>
              <Field label="اسم القائم بالتقييم" required><TextInput value={result.evaluator} onChange={(event) => update({ evaluator: event.target.value })} /></Field>
              <Field label="النتيجة" required><SelectInput value={result.status} onChange={(event) => update({ status: event.target.value as LaboratoryResult['status'] })}><option value="pending">غير محسومة</option><option value="conforming">مطابق حسب تقرير الفحص</option><option value="nonconforming">غير مطابق / مرفوض</option></SelectInput></Field>
              <Field label="ملاحظات النتيجة" className="span-2"><TextArea rows={2} value={result.notes} onChange={(event) => update({ notes: event.target.value })} /></Field>
            </div>
            {result.evaluationType === 'laboratory' && !samples.length && <Notice tone="warning">أضف سجل عينة وربط سلسلة حيازتها قبل اعتماد نتيجة مختبرية.</Notice>}
          </article>;
        })}</div>
      </SectionCard>

      <ErrorList id="workflow-validation-summary" errors={props.errors} title="قبل اعتماد نتائج المختبر / الفحص الفني" />
      <div className="stage-footer"><div className="stage-footer-note"><FlaskConical size={16} /> قرار النتيجة مسؤولية المختص المدخل للبيانات؛ لا توجد محاكاة تحليل أو ذكاء اصطناعي.</div><Button variant="success" onClick={props.onComplete}><Check size={16} /> اعتماد نتائج المرحلة 4 والمتابعة للمراجعة النهائية</Button></div>

      {sampleFor && <SampleEditor itemName={aggregate.items.find((item) => item.id === sampleFor)?.itemName ?? ''} shipmentId={aggregate.shipment.id} itemId={sampleFor} onClose={() => setSampleFor(null)} onSave={(sample) => { props.onAddSample(sample); props.onSampleCollectedChange(sampleFor, true); setSampleFor(null); }} />}
      {custodyFor && <CustodyEditor sample={aggregate.samples.find((sample) => sample.id === custodyFor)!} shipmentId={aggregate.shipment.id} onClose={() => setCustodyFor(null)} onSave={(event) => { props.onAddCustodyEvent(event); setCustodyFor(null); }} />}
    </div>
  );
}

function SampleEditor({ itemName, shipmentId, itemId, onClose, onSave }: { itemName: string; shipmentId: string; itemId: string; onClose: () => void; onSave: (sample: SampleRecord) => void }) {
  const [form, setForm] = useState<SampleRecord>({ id: `sample-${crypto.randomUUID?.() ?? Date.now()}`, shipmentId, itemId, sampleNo: makeLocalReference('SAMPLE'), barcode: makeLocalReference('COC'), quantity: 1, unit: '', collectedAt: todayIso(), collectedBy: '', sealNo: '', notes: '' });
  const [error, setError] = useState('');
  const submit = () => {
    if (form.quantity <= 0 || !Number.isFinite(form.quantity)) { setError('كمية العينة يجب أن تكون أكبر من صفر.'); return; }
    if (!form.collectedAt || !form.collectedBy.trim()) { setError('تاريخ السحب واسم القائم بالسحب مطلوبان.'); return; }
    onSave(form);
  };
  return <Modal title="تسجيل عينة" subtitle={`الصنف: ${itemName}`} onClose={onClose} footer={<><Button variant="quiet" onClick={onClose}>إلغاء</Button><Button onClick={submit}>حفظ سجل العينة</Button></>}>
    <div className="form-grid"><Field label="رقم العينة المحلي"><TextInput value={form.sampleNo} onChange={(event) => setForm({ ...form, sampleNo: event.target.value })} /></Field><Field label="باركود COC المحلي"><TextInput value={form.barcode} onChange={(event) => setForm({ ...form, barcode: event.target.value })} /></Field><Field label="كمية العينة" required><TextInput type="number" min="0.01" step="any" value={form.quantity} onChange={(event) => setForm({ ...form, quantity: Number(event.target.value) })} /></Field><Field label="وحدة العينة" required><TextInput value={form.unit} onChange={(event) => setForm({ ...form, unit: event.target.value })} /></Field><Field label="تاريخ السحب" required><TextInput type="date" value={form.collectedAt} onChange={(event) => setForm({ ...form, collectedAt: event.target.value })} /></Field><Field label="اسم القائم بالسحب" required><TextInput value={form.collectedBy} onChange={(event) => setForm({ ...form, collectedBy: event.target.value })} /></Field><Field label="رقم ختم العينة"><TextInput value={form.sealNo} onChange={(event) => setForm({ ...form, sealNo: event.target.value })} /></Field><Field label="ملاحظات"><TextInput value={form.notes} onChange={(event) => setForm({ ...form, notes: event.target.value })} /></Field></div>{error && <Notice tone="danger">{error}</Notice>}
  </Modal>;
}

function CustodyEditor({ sample, shipmentId, onClose, onSave }: { sample: SampleRecord; shipmentId: string; onClose: () => void; onSave: (event: CustodyEvent) => void }) {
  const [form, setForm] = useState<CustodyEvent>({ id: `custody-${crypto.randomUUID?.() ?? Date.now()}`, shipmentId, sampleId: sample.id, occurredAt: nowIso(), fromName: '', toName: '', sealNo: sample.sealNo, notes: '' });
  const [error, setError] = useState('');
  const submit = () => {
    if (!form.fromName.trim() || !form.toName.trim()) { setError('اسم الجهة المسلِّمة والمستلمة مطلوب.'); return; }
    onSave(form);
  };
  return <Modal title={`حدث سلسلة حيازة — ${sample.sampleNo}`} onClose={onClose} footer={<><Button variant="quiet" onClick={onClose}>إلغاء</Button><Button onClick={submit}>حفظ الحدث</Button></>}>
    <div className="form-grid"><Field label="من (المسلِّم)" required><TextInput value={form.fromName} onChange={(event) => setForm({ ...form, fromName: event.target.value })} /></Field><Field label="إلى (المستلم)" required><TextInput value={form.toName} onChange={(event) => setForm({ ...form, toName: event.target.value })} /></Field><Field label="تاريخ ووقت التسليم"><TextInput type="datetime-local" value={form.occurredAt.slice(0, 16)} onChange={(event) => setForm({ ...form, occurredAt: new Date(event.target.value).toISOString() })} /></Field><Field label="رقم الختم"><TextInput value={form.sealNo} onChange={(event) => setForm({ ...form, sealNo: event.target.value })} /></Field><Field label="ملاحظات" className="span-2"><TextArea rows={2} value={form.notes} onChange={(event) => setForm({ ...form, notes: event.target.value })} /></Field></div>{error && <Notice tone="danger">{error}</Notice>}
  </Modal>;
}
