import { useState } from 'react';
import { AlertTriangle, DatabaseBackup, Download, FileUp, ShieldCheck } from 'lucide-react';
import { MAX_BACKUP_BYTES } from '../../domain/constants';
import { prepareSnapshotForRestore, restoreDatabaseSnapshot } from '../../db/repository';
import type { DatabaseSnapshot } from '../../domain/types';
import { Button, Field, Modal, Notice, SelectInput, TextInput, WesternNumber } from '../../components/ui';
import { formatDateTime } from '../../utils/format';

interface Props {
  onClose: () => void;
  onCreateBackup: () => void;
  onRestored: (message: string) => void;
  notify: (message: string, tone?: 'success' | 'error' | 'info') => void;
}

export default function BackupRestoreModal({ onClose, onCreateBackup, onRestored, notify }: Props) {
  const [snapshot, setSnapshot] = useState<DatabaseSnapshot | null>(null);
  const [filename, setFilename] = useState('');
  const [mode, setMode] = useState<'merge' | 'replace'>('merge');
  const [confirmation, setConfirmation] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const handleFile = async (file: File | undefined) => {
    if (!file) return;
    setError('');
    setSnapshot(null);
    setFilename(file.name);
    if (file.size > MAX_BACKUP_BYTES) { setError('حجم النسخة يتجاوز الحد المحلي 50 ميغابايت.'); return; }
    try {
      const raw = JSON.parse(await file.text()) as unknown;
      setSnapshot(prepareSnapshotForRestore(raw));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'تعذر التحقق من النسخة الاحتياطية.');
    }
  };

  const restore = async () => {
    if (!snapshot || busy) return;
    if (mode === 'replace' && confirmation.trim() !== 'استبدال') {
      setError('اكتب «استبدال» لتأكيد حذف جميع البيانات المحلية الحالية.');
      return;
    }
    if (mode === 'replace' && !window.confirm('سيتم حذف جميع سجلات IndexedDB الحالية واستبدالها بمحتوى النسخة. هل تريد المتابعة؟')) return;
    setBusy(true);
    setError('');
    try {
      const result = await restoreDatabaseSnapshot(snapshot, mode);
      const message = mode === 'replace'
        ? `اكتملت الاستعادة: ${result.restoredShipments} معاملة استُعيدت بعد استبدال البيانات المحلية.`
        : `اكتمل الدمج: ${result.restoredShipments} معاملة أضيفت، و${result.skippedShipments} معاملة متعارضة تُركت دون تغيير.`;
      notify(message, 'success');
      onRestored(message);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'فشلت الاستعادة؛ لم يُفترض أن تترك قاعدة البيانات في حالة جزئية.');
      notify('فشلت الاستعادة؛ البيانات الحالية لم تُستبدل.', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal title={<><DatabaseBackup size={20} /> النسخ الاحتياطي والاستعادة</>} subtitle="اختر نسخة JSON محلية وتحقق منها قبل تعديل قاعدة البيانات." onClose={onClose} wide>
      <div className="stack-md">
        <Notice tone="warning" title="نسخة خارجية ضرورية">
          IndexedDB مرتبط بملف المتصفح والجهاز وقد يُحذف مع بيانات الموقع. نزّل نسخة واحتفظ بها خارج الجهاز. النسخ غير مشفر تلقائياً؛ احفظه في مكان آمن.
        </Notice>
        <div className="backup-actions-row">
          <span className="field-hint">إنشاء النسخة الحالية لا يعدّل قاعدة البيانات.</span>
          <Button variant="secondary" onClick={onCreateBackup}><DatabaseBackup size={16} /> تنزيل نسخة احتياطية كاملة</Button>
        </div>
        <Field label="ملف النسخة الاحتياطية" hint="نسخة أنشأها هذا التطبيق · JSON · تشمل المرفقات المحلية">
          <input className="file-control" type="file" accept=".json,application/json" onChange={(event) => void handleFile(event.target.files?.[0])} />
        </Field>
        {filename && <div className="file-meta"><FileUp size={16} /><span>{filename}</span></div>}
        {error && <Notice tone="danger" title="لم تتم الاستعادة">{error}</Notice>}
        {snapshot && (
          <div className="backup-preview">
            <div className="backup-preview-title"><ShieldCheck size={18} /><strong>اجتازت النسخة فحص البنية والعلاقات</strong></div>
            <div className="backup-meta-grid">
              <span>تاريخ الإنشاء <b>{formatDateTime(snapshot.createdAt)}</b></span>
              <span>نسخة التطبيق <b>{snapshot.applicationVersion}</b></span>
              <span>المعاملات <b><WesternNumber value={snapshot.tables.shipments.length} /></b></span>
              <span>الأصناف <b><WesternNumber value={snapshot.tables.shipmentItems.length} /></b></span>
              <span>المرفقات <b><WesternNumber value={snapshot.tables.shippingDocuments.length} /></b></span>
              <span>المخطط <b>v<WesternNumber value={snapshot.schemaVersion} /></b></span>
            </div>
            <Field label="طريقة الاستعادة">
              <SelectInput value={mode} onChange={(event) => { setMode(event.target.value as 'merge' | 'replace'); setConfirmation(''); }}>
                <option value="merge">دمج آمن — لا يستبدل سجلاً موجوداً</option>
                <option value="replace">استبدال كامل — يحذف البيانات المحلية الحالية</option>
              </SelectInput>
            </Field>
            {mode === 'merge' ? (
              <Notice tone="info">السجلات ذات المعرّفات أو المراجع الموجودة تُترك كما هي؛ لا يتم الكتابة فوقها. تُضاف المعاملات الجديدة داخل معاملة قاعدة بيانات واحدة.</Notice>
            ) : (
              <div className="replace-confirm-box"><Notice tone="danger" title="إجراء غير قابل للتراجع من التطبيق">سيُستبدل محتوى جميع الجداول المحلية. أنشئ نسخة جديدة من بياناتك الحالية أولاً إن احتجت الاحتفاظ بها.</Notice><Field label="اكتب كلمة التأكيد: استبدال" required><TextInput value={confirmation} onChange={(event) => setConfirmation(event.target.value)} autoComplete="off" /></Field></div>
            )}
            <div className="modal-actions-end"><Button variant="quiet" onClick={onClose}>إلغاء</Button><Button variant={mode === 'replace' ? 'danger' : 'primary'} onClick={() => void restore()} disabled={busy || (mode === 'replace' && confirmation !== 'استبدال')}><Download size={16} />{busy ? 'جارٍ الاستعادة…' : mode === 'merge' ? 'دمج السجلات الجديدة' : 'استبدال قاعدة البيانات'}</Button></div>
          </div>
        )}
        {!snapshot && !error && <div className="empty-filter"><AlertTriangle size={17} /> لم يتم تحميل أي نسخة بعد.</div>}
      </div>
    </Modal>
  );
}
