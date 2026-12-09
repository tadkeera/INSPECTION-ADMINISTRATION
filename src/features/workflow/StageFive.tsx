import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { BadgeCheck, FileCheck2, LockKeyhole, Printer, ShieldAlert, Truck } from 'lucide-react';
import type { ShipmentAggregate, TransportPermit } from '../../domain/types';
import { DEPARTMENTS } from '../../domain/departments';
import { getDepartmentDisplayName } from '../../domain/departmentManagement';
import { useDepartmentSettings } from '../departments/useDepartmentSettings';
import { canIssueLocalRelease } from '../../domain/validation';
import { canIssuePermitForItem } from '../../domain/workflow';
import { Button, ErrorList, Field, Modal, Notice, SectionCard, TextArea, TextInput, WesternNumber } from '../../components/ui';
import { formatDate, formatNumber } from '../../utils/format';

interface Props {
  aggregate: ShipmentAggregate;
  onIssueRelease: () => Promise<void>;
  onIssuePermit: (input: { itemId: string; destination: string; quantity: number; purpose: string }) => Promise<boolean>;
  notify: (message: string, tone?: 'success' | 'error' | 'info') => void;
}

export default function StageFive({ aggregate, onIssueRelease, onIssuePermit, notify }: Props) {
  const [qrDataUrl, setQrDataUrl] = useState('');
  const settings = useDepartmentSettings();
  const [permitFor, setPermitFor] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const eligibility = canIssueLocalRelease(aggregate);
  const department = DEPARTMENTS[aggregate.shipment.department];
  const certificate = aggregate.releaseCertificate;

  useEffect(() => {
    let active = true;
    if (!certificate) { setQrDataUrl(''); return; }
    QRCode.toDataURL(certificate.qrPayload, { width: 180, margin: 1, errorCorrectionLevel: 'M', color: { dark: '#17384c', light: '#ffffff' } })
      .then((url) => { if (active) setQrDataUrl(url); })
      .catch(() => { if (active) setQrDataUrl(''); });
    return () => { active = false; };
  }, [certificate?.qrPayload]);

  const issue = async () => {
    setBusy(true);
    try { await onIssueRelease(); }
    finally { setBusy(false); }
  };

  const printCertificate = () => window.print();

  return (
    <div className="stage-content">
      <SectionCard title={<><FileCheck2 size={19} /> المراجعة النهائية وسجل الإفراج المحلي</>} description="هذا الإصدار لا يصدر مستنداً حكومياً أو توقيعاً رقمياً؛ السجل محلي للاستخدام الداخلي فقط.">
        <div className="nonofficial-banner"><ShieldAlert size={21} /><div><strong>محلي — غير رسمي — غير موقع تشفيرياً</strong><small>لا يوفر هذا المستند تحققاً خارجياً، ولا يثبت صلاحيات المستخدم أو اعتماد جهة حكومية.</small></div></div>
        {certificate ? (
          <div className="certificate-shell print-certificate">
            <div className="certificate-watermark">محلي — غير رسمي</div>
            <div className="certificate-head"><div><span className="eyebrow">سجل رقابي محلي · {getDepartmentDisplayName(settings, aggregate.shipment.department)}</span><h2>قرار الإفراج المحلي للشحنة</h2><p>مرجع المعاملة: <strong className="mono">{aggregate.shipment.localReference}</strong></p></div>{qrDataUrl && <div className="qr-box"><img src={qrDataUrl} alt="QR مرجعي محلي — ليس للتحقق الرسمي" /><small>QR مرجعي داخلي فقط</small></div>}</div>
            <div className="certificate-warning">لا يمثل هذا السجل شهادة رسمية أو موافقة صادرة من جهة حكومية. تحقق من الإجراءات الرسمية خارج هذا التطبيق.</div>
            <div className="certificate-details"><div><span>الجهة</span><strong>{aggregate.shipment.entityName || '—'}</strong></div><div><span>المورد</span><strong>{aggregate.shipment.supplierName || '—'}</strong></div><div><span>المنفذ</span><strong>{aggregate.shipment.portOfDischarge || '—'}</strong></div><div><span>تاريخ السجل</span><strong>{formatDate(certificate.createdAt)}</strong></div><div><span>مرجع الإفراج المحلي</span><strong className="mono">{certificate.certificateNo}</strong></div><div><span>الحالة</span><strong>مُنشأ محلياً — غير رسمي</strong></div></div>
            <h3>موقف التشغيلات</h3>
            <div className="table-scroll"><table className="records-table"><thead><tr><th>الصنف</th><th>التشغيلة</th><th>الكمية</th><th>النتيجة المسجلة</th></tr></thead><tbody>{aggregate.items.map((item) => { const lab = aggregate.laboratoryResults.find((result) => result.itemId === item.id); const inspection = aggregate.itemInspections.find((result) => result.itemId === item.id); return <tr key={item.id}><td>{item.itemName}</td><td className="mono">{item.batchNo}</td><td><WesternNumber value={item.totalQty} /> {item.uom}</td><td>{inspection?.status === 'conforming' && lab?.status === 'conforming' ? 'مطابق وفق السجل المحلي' : 'غير مؤهل'}</td></tr>; })}</tbody></table></div>
            <div className="certificate-footnote">حمولة QR مقتصرة على مرجع محلي ورقم السجل وتاريخ الإنشاء؛ لا تتضمن تفاصيل الشحنة أو بيانات شخصية.</div>
          </div>
        ) : (
          <>
            {eligibility.valid ? <Notice tone="success" title="اكتملت متطلبات التحقق المحلية">يمكن إنشاء سجل إفراج محلي. راجع التنبيه أعلاه؛ الإنشاء ليس اعتماداً رسمياً.</Notice> : <Notice tone="warning" title="الإفراج المحلي محجوب حالياً">أكمل المتطلبات الظاهرة أدناه. لا يمكن تجاوز التحريز أو الرفض.</Notice>}
            <ErrorList errors={eligibility.errors} title="أسباب الحجب / النواقص" />
            <div className="stage-footer"><span className="stage-footer-note"><LockKeyhole size={16} /> لا توجد توقيعات أو مزامنة أو تحقق حكومي ضمن هذا الإصدار.</span><Button variant="success" disabled={!eligibility.valid || busy} onClick={() => void issue()}><BadgeCheck size={16} />{busy ? 'جارٍ الحفظ…' : 'إنشاء سجل الإفراج المحلي'}</Button></div>
          </>
        )}
      </SectionCard>

      {certificate && <SectionCard title={<><Truck size={19} /> تصاريح النقل المحلية</>} description={department.permitTitle} actions={<Button size="sm" variant="secondary" onClick={printCertificate}><Printer size={15} /> طباعة سجل الإفراج المحلي</Button>}>
        <Notice tone="warning">تصاريح النقل المُنشأة هنا سجلات محلية غير رسمية. لا تتجاوز موافقات أو متطلبات رسمية خارج التطبيق.</Notice>
        <div className="table-scroll"><table className="records-table"><thead><tr><th>الصنف / التشغيلة</th><th>الكمية المتاحة للتصريح</th><th>الموقف المحلي</th><th>الإجراء</th></tr></thead><tbody>{aggregate.items.map((item) => {
          const permits = aggregate.transportPermits.filter((permit) => permit.itemId === item.id);
          const already = permits.reduce((sum, permit) => sum + permit.quantity, 0);
          const eligible = canIssuePermitForItem(aggregate, item.id);
          return <tr key={item.id}><td><strong>{item.itemName}</strong><small className="cell-sub mono">{item.batchNo}</small></td><td><WesternNumber value={Math.max(0, item.totalQty - already)} /> {item.uom}</td><td>{eligible ? <span className="status-pill status-green">مؤهل محلياً</span> : <span className="status-pill status-red">مرفوض / محجوب</span>}</td><td>{eligible && item.totalQty > already ? <Button size="sm" onClick={() => setPermitFor(item.id)}><Truck size={14} /> إنشاء تصريح محلي</Button> : '—'}</td></tr>;
        })}</tbody></table></div>
        {aggregate.transportPermits.length > 0 && <div className="permit-list"><h3>التصاريح المسجلة (<WesternNumber value={aggregate.transportPermits.length} />)</h3>{aggregate.transportPermits.map((permit) => <PermitCard key={permit.id} permit={permit} itemName={aggregate.items.find((item) => item.id === permit.itemId)?.itemName ?? 'صنف'} onPrint={() => window.print()} />)}</div>}
      </SectionCard>}

      {permitFor && <PermitEditor item={aggregate.items.find((item) => item.id === permitFor)!} onClose={() => setPermitFor(null)} onSave={async (input) => { setBusy(true); try { const ok = await onIssuePermit(input); if (ok) { notify('تم حفظ تصريح النقل المحلي في IndexedDB.', 'success'); setPermitFor(null); } } finally { setBusy(false); } }} busy={busy} />}
    </div>
  );
}

function PermitEditor({ item, onClose, onSave, busy }: { item: ShipmentAggregate['items'][number]; onClose: () => void; onSave: (input: { itemId: string; destination: string; quantity: number; purpose: string }) => Promise<void>; busy: boolean }) {
  const [destination, setDestination] = useState('');
  const [quantity, setQuantity] = useState(item.totalQty);
  const [purpose, setPurpose] = useState('');
  const [error, setError] = useState('');
  const save = () => {
    if (!destination.trim()) { setError('وجهة النقل مطلوبة.'); return; }
    if (!Number.isFinite(quantity) || quantity <= 0) { setError('أدخل كمية صالحة أكبر من صفر.'); return; }
    if (!purpose.trim()) { setError('الغرض من النقل مطلوب.'); return; }
    void onSave({ itemId: item.id, destination, quantity, purpose });
  };
  return <Modal title="إنشاء تصريح نقل محلي" subtitle={`${item.itemName} · ${item.batchNo}`} onClose={onClose} footer={<><Button variant="quiet" onClick={onClose}>إلغاء</Button><Button disabled={busy} onClick={save}><Truck size={15} /> حفظ التصريح المحلي</Button></>}>
    <Notice tone="warning">التصريح سجل محلي غير رسمي. تأكد من الحصول على التصريح المعتمد من القنوات الرسمية.</Notice>
    <div className="form-grid"><Field label="وجهة النقل" required><TextInput value={destination} onChange={(event) => setDestination(event.target.value)} /></Field><Field label={`الكمية (المتاح ${formatNumber(item.totalQty)} ${item.uom})`} required><TextInput type="number" min="0.01" step="any" value={quantity} onChange={(event) => setQuantity(Number(event.target.value))} /></Field><Field label="الغرض من النقل" required className="span-2"><TextArea rows={3} value={purpose} onChange={(event) => setPurpose(event.target.value)} /></Field></div>
    {error && <Notice tone="danger">{error}</Notice>}
  </Modal>;
}

function PermitCard({ permit, itemName, onPrint }: { permit: TransportPermit; itemName: string; onPrint: () => void }) {
  return <div className="permit-card print-permit"><div><strong className="mono">{permit.permitNo}</strong><span>{itemName} · <WesternNumber value={permit.quantity} /> {permit.unit}</span><small>{permit.destination} · {formatDate(permit.issuedAt)}</small><small>سجل محلي غير رسمي · {permit.purpose}</small></div><Button size="sm" variant="secondary" onClick={onPrint}><Printer size={14} /> طباعة</Button></div>;
}
