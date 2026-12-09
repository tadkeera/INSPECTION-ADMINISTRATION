import { useState } from 'react';
import { AlertTriangle, Box, Download, FileText, Layers3, Plus, Save, Trash2 } from 'lucide-react';
import type { ChangeEvent } from 'react';
import type { ContainerRecord, DepartmentId, ShipmentAggregate, ShipmentItem, ShipmentRecord, ShippingDocument } from '../../domain/types';
import { DEPARTMENTS } from '../../domain/departments';
import { getActiveDepartmentIds, getDepartmentDisplayName, getDepartmentShortName } from '../../domain/departmentManagement';
import { useDepartmentSettings } from '../departments/useDepartmentSettings';
import { createEmptyItem } from '../../domain/createAggregate';
import { calculateTotalQuantity } from '../../domain/calculations';
import { formatBytes, createShippingDocument } from '../../services/attachment';
import { Button, ErrorList, Field, Notice, SectionCard, SelectInput, TextArea, TextInput, WesternNumber } from '../../components/ui';
import { Modal } from '../../components/ui';
import { formatDateValue, formatNumber } from '../../utils/format';

interface Props {
  aggregate: ShipmentAggregate;
  readOnly: boolean;
  errors: string[];
  onShipmentChange: (patch: Partial<ShipmentRecord>) => void;
  onDepartmentChange: (department: DepartmentId) => void;
  onAddContainer: (container: ContainerRecord) => void;
  onUpdateContainer: (container: ContainerRecord) => void;
  onDeleteContainer: (id: string) => void;
  onAddItem: (item: ShipmentItem) => void;
  onUpdateItem: (item: ShipmentItem) => void;
  onDeleteItem: (id: string) => void;
  onAddDocument: (document: ShippingDocument) => void;
  onDeleteDocument: (id: string) => void;
  onImport: () => void;
  onTemplate: () => void;
  onExport: () => void;
  onComplete: () => void;
}

export default function StageOne(props: Props) {
  const { aggregate, readOnly } = props;
  const [containerEditor, setContainerEditor] = useState<ContainerRecord | null | 'new'>(null);
  const [itemEditor, setItemEditor] = useState<ShipmentItem | null | 'new'>(null);
  const [attachmentError, setAttachmentError] = useState('');
  const settings = useDepartmentSettings();
  const shipment = aggregate.shipment;
  const department = DEPARTMENTS[shipment.department];
  const selectableDepartmentIds = getActiveDepartmentIds(settings);
  if (!settings.departments[shipment.department].enabled && !selectableDepartmentIds.includes(shipment.department)) {
    selectableDepartmentIds.unshift(shipment.department);
  }
  const hasLineData = aggregate.items.length > 0 || aggregate.containers.length > 0;

  const onFileSelected = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    try {
      props.onAddDocument(createShippingDocument(shipment.id, file));
      setAttachmentError('');
    } catch (cause) {
      setAttachmentError(cause instanceof Error ? cause.message : 'تعذّر إضافة المرفق.');
    }
  };

  return (
    <div className="stage-content">
      <SectionCard
        title="التسجيل والتأسيس الرقابي"
        description="بيانات المعاملة والجهة، مع حفظ محلي تلقائي بعد كل تعديل."
      >
        <div className="local-reference-row">
          <span>مرجع محلي لهذا المتصفح</span><strong className="mono">{shipment.localReference}</strong>
          {shipment.externalReference && <span className="external-reference">مرجع خارجي: <b dir="ltr">{shipment.externalReference}</b></span>}
        </div>
        {readOnly && <Notice tone="warning">هذه المعاملة للقراءة فقط بعد إنشاء سجل الإفراج المحلي.</Notice>}
        <div className="form-grid">
          <Field label="القسم المختص" required hint={hasLineData ? 'مقفل بعد إضافة أصناف أو حاويات لمنع خلط بيانات الأقسام.' : 'اختر القسم الذي يحدد الحقول ومسار المستودع والفحص.'}>
            <SelectInput value={shipment.department} disabled={readOnly || hasLineData} onChange={(event) => props.onDepartmentChange(event.target.value as DepartmentId)}>
              {selectableDepartmentIds.map((id) => <option value={id} key={id}>{getDepartmentDisplayName(settings, id)}{settings.departments[id].enabled ? '' : ' — معطّل للمعاملات الجديدة'}</option>)}
            </SelectInput>
          </Field>
          <Field label="تاريخ التسجيل"><TextInput type="date" value={shipment.submissionDate} disabled={readOnly} onChange={(event) => props.onShipmentChange({ submissionDate: event.target.value })} /></Field>
          <Field label={department.entityLabel} required><TextInput value={shipment.entityName} disabled={readOnly} placeholder={department.entityPlaceholder} onChange={(event) => props.onShipmentChange({ entityName: event.target.value })} /></Field>
          <Field label={department.licenseLabel}><TextInput value={shipment.licenseNo} disabled={readOnly} onChange={(event) => props.onShipmentChange({ licenseNo: event.target.value })} /></Field>
          <Field label={department.supplierLabel} required><TextInput value={shipment.supplierName} disabled={readOnly} onChange={(event) => props.onShipmentChange({ supplierName: event.target.value })} /></Field>
          <Field label="بلد المنشأ"><TextInput value={shipment.countryOfOrigin} disabled={readOnly} onChange={(event) => props.onShipmentChange({ countryOfOrigin: event.target.value })} /></Field>
          <Field label="منفذ الوصول الجمركي"><TextInput value={shipment.portOfDischarge} disabled={readOnly} placeholder="اكتب منفذ الوصول" onChange={(event) => props.onShipmentChange({ portOfDischarge: event.target.value })} /></Field>
          <Field label="رقم البيان الجمركي"><TextInput value={shipment.customsDecNo} disabled={readOnly} onChange={(event) => props.onShipmentChange({ customsDecNo: event.target.value })} /></Field>
          <Field label="رقم موافقة الاستيراد / الإحالة"><TextInput value={shipment.approvalNo} disabled={readOnly} onChange={(event) => props.onShipmentChange({ approvalNo: event.target.value })} /></Field>
          <Field label="مرجع خارجي للمعاملة" hint="اختياري؛ لا يغير المرجع المحلي ولا يرسل بيانات للخارج."><TextInput value={shipment.externalReference} disabled={readOnly} onChange={(event) => props.onShipmentChange({ externalReference: event.target.value })} /></Field>
        </div>

        {shipment.department === 'medicines' && (
          <div className="specialty-panel dept-border-blue"><h3>بيانات اعتماد الأدوية</h3><div className="form-grid">
            <Field label="رقم الاعتماد المستندي (L/C)"><TextInput value={shipment.lcNumber} disabled={readOnly} onChange={(event) => props.onShipmentChange({ lcNumber: event.target.value })} /></Field>
            <Field label="البنك المراسل / فاتح الاعتماد"><TextInput value={shipment.bankName} disabled={readOnly} onChange={(event) => props.onShipmentChange({ bankName: event.target.value })} /></Field>
          </div></div>
        )}
        {shipment.department === 'medical_supplies' && (
          <div className="specialty-panel dept-border-teal"><h3>بيانات المستلزمات والأجهزة</h3><div className="form-grid">
            <Field label="شهادة الجودة / الاعتماد" required><TextInput value={shipment.qualityCert} disabled={readOnly} placeholder="رقم أو مرجع الشهادة" onChange={(event) => props.onShipmentChange({ qualityCert: event.target.value })} /></Field>
            <Field label="متطلبات التركيب والمعايرة"><SelectInput value={shipment.calibrationReq} disabled={readOnly} onChange={(event) => props.onShipmentChange({ calibrationReq: event.target.value })}><option value="">اختر المتطلب</option><option value="فحص ومعايرة هندسية">فحص ومعايرة هندسية</option><option value="فحص ظاهري ومخبري">فحص ظاهري ومخبري</option><option value="ترخيص وقاية إشعاعية">ترخيص وقاية إشعاعية</option><option value="لا ينطبق / يحدد يدوياً">لا ينطبق / يحدد يدوياً</option></SelectInput></Field>
          </div></div>
        )}
        {shipment.department === 'raw_materials' && (
          <div className="specialty-panel dept-border-amber"><h3>بيانات المواد الخام للمصنع</h3><div className="form-grid">
            <Field label="تصنيف المادة"><SelectInput value={shipment.materialCategory} disabled={readOnly} onChange={(event) => props.onShipmentChange({ materialCategory: event.target.value })}><option value="">اختر التصنيف</option><option value="مادة فعالة دوائية">مادة فعالة دوائية (API)</option><option value="سواغ دوائي">سواغ دوائي (Excipient)</option><option value="مواد تعبئة وتغليف">مواد تعبئة وتغليف أولية</option><option value="أخرى">أخرى</option></SelectInput></Field>
            <Field label="حالة السلائف / الرقابة"><SelectInput value={shipment.precursorControl} disabled={readOnly} onChange={(event) => props.onShipmentChange({ precursorControl: event.target.value })}><option value="">اختر الحالة</option><option value="رقابة عادية">رقابة عادية</option><option value="سلف كيميائي">سلف كيميائي</option><option value="إذن خاص مطلوب">إذن خاص مطلوب</option></SelectInput></Field>
          </div></div>
        )}
        {shipment.department === 'organizations' && (
          <div className="specialty-panel dept-border-green"><h3>بيانات المنظمات الطبية والإنسانية</h3><div className="form-grid">
            <Field label="مرجع المنظمة / المنحة (COTO)" required><TextInput value={shipment.cotoRef} disabled={readOnly} onChange={(event) => props.onShipmentChange({ cotoRef: event.target.value })} /></Field>
            <Field label="مرجع الإعفاء الجمركي (NCGS)" required><TextInput value={shipment.ncgsRef} disabled={readOnly} onChange={(event) => props.onShipmentChange({ ncgsRef: event.target.value })} /></Field>
            <Field label="رقم مذكرة إحالة وزارة الصحة"><TextInput value={shipment.mohMemoNo} disabled={readOnly} onChange={(event) => props.onShipmentChange({ mohMemoNo: event.target.value })} /></Field>
            <Field label="تاريخ مذكرة الإحالة"><TextInput type="date" value={shipment.mohMemoDate} disabled={readOnly} onChange={(event) => props.onShipmentChange({ mohMemoDate: event.target.value })} /></Field>
            <Field label="المفوّض بالتخليص الجمركي"><TextInput value={shipment.clearingAgent} disabled={readOnly} onChange={(event) => props.onShipmentChange({ clearingAgent: event.target.value })} /></Field>
            <label className="check-field"><input type="checkbox" checked={shipment.nonCommercialPledge} disabled={readOnly} onChange={(event) => props.onShipmentChange({ nonCommercialPledge: event.target.checked })} /><span>إقرار التوزيع الإنساني المجاني وعدم البيع التجاري</span></label>
          </div></div>
        )}
      </SectionCard>

      <SectionCard title={<><Box size={19} /> الحاويات وبوالص الشحن (<WesternNumber value={aggregate.containers.length} />)</>} description="تُسجّل قيمة الحرارة المطلوبة، لكن قرار المطابقة الفعلية يُدخل في المرحلة الثانية." actions={<Button size="sm" disabled={readOnly} onClick={() => setContainerEditor('new')}><Plus size={15} /> إضافة حاوية</Button>}>
        {aggregate.containers.length === 0 ? <div className="compact-empty">لا توجد حاويات. يمكن حفظ الأصناف دون حاوية ثم ربطها لاحقاً.</div> : (
          <div className="container-grid">{aggregate.containers.map((container) => (
            <article className="container-card" key={container.id}>
              <div className="container-card-heading"><strong className="mono">{container.containerNo}</strong><span>{container.requiredTempC === null ? 'حرارة غير محددة' : <><WesternNumber value={container.requiredTempC} />°C مطلوب</>}</span></div>
              <p>الختم: {container.sealNo || '—'} · بوليصة: {container.billOfLadingNo || '—'}</p>
              <small>{container.containerType || 'نوع غير محدد'}</small>
              <div className="small-actions"><Button size="sm" variant="quiet" disabled={readOnly} onClick={() => setContainerEditor(container)}>تعديل</Button><Button size="sm" variant="quiet" disabled={readOnly} onClick={() => props.onDeleteContainer(container.id)}><Trash2 size={14} /> حذف</Button></div>
            </article>
          ))}</div>
        )}
      </SectionCard>

      <SectionCard title={<><Layers3 size={19} /> الأصناف والتشغيلات (<WesternNumber value={aggregate.items.length} />)</>} description="كل صف تشغيلة مستقلة، مرتبطة بالفاتورة والحاوية إن وجدت." actions={<Button size="sm" disabled={readOnly} onClick={() => setItemEditor('new')}><Plus size={15} /> إضافة صنف / تشغيلة</Button>}>
        {aggregate.items.length === 0 ? <div className="compact-empty"><span>لا توجد أصناف محفوظة.</span><div className="empty-actions"><Button size="sm" onClick={() => setItemEditor('new')} disabled={readOnly}><Plus size={14} /> إدخال يدوي</Button><Button size="sm" variant="secondary" onClick={props.onImport}><Download size={14} /> استيراد CSV</Button><Button size="sm" variant="quiet" onClick={props.onTemplate}>قالب عناوين فقط</Button></div></div> : (
          <div className="table-scroll"><table className="records-table items-table"><thead><tr><th>الفاتورة</th><th>الصنف / المادة</th><th>التشغيلة</th><th>الحاوية</th><th>الكمية</th><th>الصلاحية</th><th>الإجراء</th></tr></thead><tbody>
            {aggregate.items.map((item) => <tr key={item.id}><td dir="ltr">{item.invoiceNo}<small className="cell-sub">{item.invoiceDate ? formatDateValue(item.invoiceDate) : 'تاريخ غير محدد'}</small></td><td><strong>{item.itemName}</strong><small className="cell-sub">{item.materialCode || item.hsCode || '—'}</small></td><td className="mono">{item.batchNo}</td><td className="mono">{aggregate.containers.find((container) => container.id === item.containerId)?.containerNo || '—'}</td><td><WesternNumber value={item.totalQty} /> {item.uom}</td><td>{item.expiryDate ? formatDateValue(item.expiryDate) : '—'}</td><td><div className="row-actions"><Button size="sm" variant="quiet" disabled={readOnly} onClick={() => setItemEditor(item)}>تعديل</Button><button className="icon-button danger-icon" type="button" disabled={readOnly} aria-label="حذف الصنف" onClick={() => props.onDeleteItem(item.id)}><Trash2 size={15} /></button></div></td></tr>)}
          </tbody></table></div>
        )}
      </SectionCard>

      <SectionCard title={<><FileText size={18} /> المستندات والمرفقات المحلية (<WesternNumber value={aggregate.shippingDocuments.length} />)</>} description="المرفقات تحفظ كـ Blobs داخل IndexedDB وتدخل ضمن ملف النسخ الاحتياطي.">
        <div className="attachment-toolbar"><label className={`file-button ${readOnly ? 'is-disabled' : ''}`}><Plus size={15} /> إرفاق مستند<input type="file" disabled={readOnly} onChange={onFileSelected} /></label><span className="field-hint">حد أقصى 5 ميغابايت لكل ملف</span></div>
        {attachmentError && <Notice tone="danger">{attachmentError}</Notice>}
        {aggregate.shippingDocuments.length ? <ul className="attachment-list">{aggregate.shippingDocuments.map((document) => <li key={document.id}><FileText size={16} /><span>{document.name}<small>{formatBytes(document.sizeBytes)}</small></span><Button variant="quiet" size="sm" disabled={readOnly} onClick={() => props.onDeleteDocument(document.id)}><Trash2 size={14} /> حذف</Button></li>)}</ul> : <div className="field-hint">لا توجد مرفقات.</div>}
      </SectionCard>

      <SectionCard title="مسار التفتيش" description="اختيار المسار يُسجل كبيان في المسودة، ولا يصدر إحالة أو قراراً خارجياً.">
        <div className="route-options">{[
          { id: 'green' as const, label: 'أخضر', description: 'مسار رقابي منخفض', tone: 'green' },
          { id: 'yellow' as const, label: 'أصفر', description: 'معاينة ومطابقة', tone: 'amber' },
          { id: 'red' as const, label: 'أحمر', description: 'تفتيش مكثف / عينات', tone: 'red' },
        ].map((route) => <button key={route.id} disabled={readOnly} type="button" className={`route-option route-${route.tone} ${shipment.inspectionRoute === route.id ? 'route-selected' : ''}`} onClick={() => props.onShipmentChange({ inspectionRoute: route.id })}><strong>{route.label}</strong><span>{route.description}</span></button>)}</div>
        <Field label="ملاحظات تحديد المسار"><TextArea rows={2} value={shipment.routeNotes} disabled={readOnly} onChange={(event) => props.onShipmentChange({ routeNotes: event.target.value })} /></Field>
      </SectionCard>

      <ErrorList id="workflow-validation-summary" errors={props.errors} title="قبل اعتماد التسجيل" />
      <div className="stage-footer"><div className="stage-footer-note"><AlertTriangle size={16} /> الاعتماد يحفظ لقطة بيانات المرحلة محلياً؛ أي تعديل لاحق يعيد طلب التحقق من المراحل التابعة.</div><Button variant="success" disabled={readOnly} onClick={props.onComplete}><Save size={16} /> اعتماد التسجيل والمتابعة للمرحلة 2</Button></div>

      {containerEditor && <ContainerEditor initial={containerEditor === 'new' ? null : containerEditor} shipmentId={shipment.id} onClose={() => setContainerEditor(null)} onSave={(record) => { if (containerEditor === 'new') props.onAddContainer(record); else props.onUpdateContainer(record); setContainerEditor(null); }} />}
      {itemEditor && <ItemEditor initial={itemEditor === 'new' ? null : itemEditor} department={shipment.department} shipmentId={shipment.id} containers={aggregate.containers} onClose={() => setItemEditor(null)} onSave={(record) => { if (itemEditor === 'new') props.onAddItem(record); else props.onUpdateItem(record); setItemEditor(null); }} />}
    </div>
  );
}

function ContainerEditor({ initial, shipmentId, onClose, onSave }: { initial: ContainerRecord | null; shipmentId: string; onClose: () => void; onSave: (record: ContainerRecord) => void }) {
  const [form, setForm] = useState<ContainerRecord>(initial ?? { id: `container-${crypto.randomUUID?.() ?? Date.now()}`, shipmentId, containerNo: '', sealNo: '', billOfLadingNo: '', containerType: '', requiredTempC: null, notes: '' });
  const [error, setError] = useState('');
  const submit = () => {
    if (!form.containerNo.trim()) { setError('رقم الحاوية مطلوب.'); return; }
    if (form.requiredTempC !== null && !Number.isFinite(form.requiredTempC)) { setError('درجة الحرارة المطلوبة غير صالحة.'); return; }
    onSave({ ...form, containerNo: form.containerNo.trim().toUpperCase() });
  };
  return <Modal title={initial ? 'تعديل بيانات الحاوية' : 'إضافة حاوية / بوليصة'} onClose={onClose} footer={<><Button variant="quiet" onClick={onClose}>إلغاء</Button><Button onClick={submit}><Save size={15} /> حفظ الحاوية</Button></>}>
    <div className="form-grid"><Field label="رقم الحاوية" required><TextInput value={form.containerNo} onChange={(event) => setForm({ ...form, containerNo: event.target.value })} /></Field><Field label="رقم الختم / القفل"><TextInput value={form.sealNo} onChange={(event) => setForm({ ...form, sealNo: event.target.value })} /></Field><Field label="رقم بوليصة الشحن"><TextInput value={form.billOfLadingNo} onChange={(event) => setForm({ ...form, billOfLadingNo: event.target.value })} /></Field><Field label="نوع الحاوية"><TextInput value={form.containerType} onChange={(event) => setForm({ ...form, containerType: event.target.value })} /></Field><Field label="درجة الحرارة المطلوبة °C" hint="تُسجل كمرجع؛ المطابقة الفعلية تدخل في المرحلة الثانية."><TextInput type="number" step="0.1" value={form.requiredTempC ?? ''} onChange={(event) => setForm({ ...form, requiredTempC: event.target.value === '' ? null : Number(event.target.value) })} /></Field><Field label="ملاحظات"><TextInput value={form.notes} onChange={(event) => setForm({ ...form, notes: event.target.value })} /></Field></div>{error && <Notice tone="danger">{error}</Notice>}
  </Modal>;
}

function ItemEditor({ initial, department, shipmentId, containers, onClose, onSave }: { initial: ShipmentItem | null; department: DepartmentId; shipmentId: string; containers: ContainerRecord[]; onClose: () => void; onSave: (item: ShipmentItem) => void }) {
  const settings = useDepartmentSettings();
  const [form, setForm] = useState<ShipmentItem>(initial ?? createEmptyItem(shipmentId));
  const [error, setError] = useState('');
  const patch = (data: Partial<ShipmentItem>) => setForm((current) => ({ ...current, ...data }));
  const submit = () => {
    if (!form.invoiceNo.trim() || !form.itemName.trim() || !form.batchNo.trim()) { setError('رقم الفاتورة واسم الصنف ورقم التشغيلة حقول مطلوبة.'); return; }
    if (!Number.isFinite(form.qtyPaid) || form.qtyPaid < 0 || !Number.isFinite(form.qtyBonus) || form.qtyBonus < 0) { setError('الكميات يجب أن تكون أرقاماً غير سالبة.'); return; }
    onSave({ ...form, invoiceNo: form.invoiceNo.trim(), itemName: form.itemName.trim(), batchNo: form.batchNo.trim(), totalQty: calculateTotalQuantity(form.qtyPaid, form.qtyBonus) });
  };
  return <Modal title={initial ? 'تعديل الصنف / التشغيلة' : `إضافة صنف — ${getDepartmentShortName(settings, department)}`} subtitle="لن تُملأ نتيجة التفتيش أو المختبر تلقائياً." onClose={onClose} wide footer={<><Button variant="quiet" onClick={onClose}>إلغاء</Button><Button onClick={submit}><Save size={15} /> حفظ بيانات الصنف</Button></>}>
    <div className="form-grid">
      <Field label="رقم الفاتورة" required><TextInput value={form.invoiceNo} onChange={(event) => patch({ invoiceNo: event.target.value })} /></Field>
      <Field label="تاريخ الفاتورة"><TextInput type="date" value={form.invoiceDate} onChange={(event) => patch({ invoiceDate: event.target.value })} /></Field>
      <Field label="رقم بوليصة الشحن"><TextInput value={form.billOfLadingNo} onChange={(event) => patch({ billOfLadingNo: event.target.value })} /></Field>
      <Field label="الحاوية المرتبطة"><SelectInput value={form.containerId ?? ''} onChange={(event) => patch({ containerId: event.target.value || null })}><option value="">لا توجد / غير مرتبطة</option>{containers.map((container) => <option key={container.id} value={container.id}>{container.containerNo}</option>)}</SelectInput></Field>
      <Field label="اسم الصنف / الوصف" required className="span-2"><TextInput value={form.itemName} onChange={(event) => patch({ itemName: event.target.value })} /></Field>
      <Field label="كود الصنف"><TextInput value={form.materialCode} onChange={(event) => patch({ materialCode: event.target.value })} /></Field>
      <Field label="البند الجمركي HS"><TextInput value={form.hsCode} onChange={(event) => patch({ hsCode: event.target.value })} /></Field>
      <Field label="رقم التشغيلة / الدفعة" required><TextInput value={form.batchNo} onChange={(event) => patch({ batchNo: event.target.value })} /></Field>
      <Field label="وحدة القياس"><TextInput value={form.uom} onChange={(event) => patch({ uom: event.target.value })} /></Field>
      <Field label="الكمية الأساسية" required><TextInput type="number" min="0" step="any" value={form.qtyPaid} onChange={(event) => patch({ qtyPaid: Number(event.target.value) })} /></Field>
      <Field label="الكمية المجانية / البونص"><TextInput type="number" min="0" step="any" value={form.qtyBonus} onChange={(event) => patch({ qtyBonus: Number(event.target.value) })} /></Field>
      <Field label="الإجمالي المحسوب"><TextInput value={formatNumber(calculateTotalQuantity(form.qtyPaid, form.qtyBonus))} readOnly dir="ltr" /></Field>
      <Field label="سعر الوحدة بالدولار"><TextInput type="number" min="0" step="0.01" value={form.unitPriceUsd ?? ''} onChange={(event) => patch({ unitPriceUsd: event.target.value === '' ? null : Number(event.target.value) })} /></Field>
      <Field label="تاريخ التصنيع"><TextInput type="month" value={form.manufacturingDate} onChange={(event) => patch({ manufacturingDate: event.target.value })} /></Field>
      <Field label="تاريخ الانتهاء / إعادة الاختبار"><TextInput type="month" value={form.expiryDate} onChange={(event) => patch({ expiryDate: event.target.value })} /></Field>
      <Field label="ظروف التخزين" className="span-2"><TextInput value={form.storageCondition} onChange={(event) => patch({ storageCondition: event.target.value })} /></Field>
      <Field label="عدد الطرود / Handling Units"><TextInput type="number" min="0" step="any" value={form.handlingUnits ?? ''} onChange={(event) => patch({ handlingUnits: event.target.value === '' ? null : Number(event.target.value) })} /></Field>
      <Field label="الوزن القائم (كجم)"><TextInput type="number" min="0" step="any" value={form.grossWeightKg ?? ''} onChange={(event) => patch({ grossWeightKg: event.target.value === '' ? null : Number(event.target.value) })} /></Field>
      <Field label="الوزن الصافي (كجم)"><TextInput type="number" min="0" step="any" value={form.netWeightKg ?? ''} onChange={(event) => patch({ netWeightKg: event.target.value === '' ? null : Number(event.target.value) })} /></Field>
      {department === 'medical_supplies' && <><Field label="تصنيف الجهاز الطبي"><TextInput value={form.deviceClass} onChange={(event) => patch({ deviceClass: event.target.value })} /></Field><Field label="حالة التعقيم"><TextInput value={form.sterilizationStatus} onChange={(event) => patch({ sterilizationStatus: event.target.value })} /></Field></>}
      {department === 'raw_materials' && <><Field label="الدستور الدوائي"><TextInput value={form.pharmacopoeia} onChange={(event) => patch({ pharmacopoeia: event.target.value })} /></Field><Field label="رقم شهادة التحليل COA"><TextInput value={form.coaNo} onChange={(event) => patch({ coaNo: event.target.value })} /></Field><Field label="نسبة النقاوة / Assay"><TextInput value={form.assayPurity} onChange={(event) => patch({ assayPurity: event.target.value })} /></Field><Field label="عدد البراميل / العبوات"><TextInput value={form.drumsCount} onChange={(event) => patch({ drumsCount: event.target.value })} /></Field></>}
    </div>
    {error && <Notice tone="danger">{error}</Notice>}
  </Modal>;
}
