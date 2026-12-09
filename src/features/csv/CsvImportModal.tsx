import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, FileSpreadsheet, FileUp, LoaderCircle, ShieldAlert } from 'lucide-react';
import type { DepartmentId } from '../../domain/types';
import { getActiveDepartmentIds, getDepartmentDisplayName, isDepartmentEnabled } from '../../domain/departmentManagement';
import { useDepartmentSettings } from '../departments/useDepartmentSettings';
import { MAX_CSV_BYTES } from '../../domain/constants';
import { makeEmptyImportHistory, importAggregateTransaction } from '../../db/repository';
import { buildImportPreview, createDepartmentFromCsv, findExistingItemDuplicates } from '../../services/csvImport';
import { decodeCsvBytes, parseCsv, type ParsedCsv } from '../../services/csvParser';
import { Button, Field, Modal, Notice, SelectInput, WesternNumber } from '../../components/ui';
import type { ImportPreview } from '../../services/csvImport';
import { ErrorList } from '../../components/ui';
import { formatNumber } from '../../utils/format';

interface CsvImportModalProps {
  onClose: () => void;
  onImported: (shipmentId: string) => void;
  notify: (message: string, tone?: 'success' | 'error' | 'info') => void;
  onManageDepartments: () => void;
}

export default function CsvImportModal({ onClose, onImported, notify, onManageDepartments }: CsvImportModalProps) {
  const [file, setFile] = useState<File | null>(null);
  const [encoding, setEncoding] = useState<'utf-8' | 'windows-1256'>('utf-8');
  const settings = useDepartmentSettings();
  const activeDepartmentIds = useMemo(() => getActiveDepartmentIds(settings), [settings]);
  const [department, setDepartment] = useState<DepartmentId>(activeDepartmentIds[0] ?? 'medicines');
  const [parsed, setParsed] = useState<ParsedCsv | null>(null);
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (activeDepartmentIds.length && !activeDepartmentIds.includes(department)) setDepartment(activeDepartmentIds[0]);
  }, [activeDepartmentIds, department]);

  useEffect(() => {
    if (!parsed) { setPreview(null); return; }
    if (activeDepartmentIds.length === 0) {
      setPreview(null);
      setError('كل الأقسام معطّلة. أعد تفعيل قسم من صفحة إدارة الأقسام قبل استيراد معاملة جديدة.');
      return;
    }

    let active = true;
    setBusy(true);
    setError('');
    const fallbackDepartment = activeDepartmentIds.includes(department) ? department : activeDepartmentIds[0];
    const detected = createDepartmentFromCsv(parsed, fallbackDepartment);
    if (!isDepartmentEnabled(settings, detected)) {
      setPreview(null);
      setError(`يحدد الملف القسم «${getDepartmentDisplayName(settings, detected)}» وهو معطّل للمعاملات الجديدة. عدّل قيمة القسم في الملف أو أعد تفعيل القسم.`);
      setBusy(false);
      return () => { active = false; };
    }

    setDepartment(detected);
    const next = buildImportPreview(parsed, detected);
    findExistingItemDuplicates(next)
      .then((result) => { if (active) setPreview(result); })
      .catch((cause) => { if (active) setError(cause instanceof Error ? cause.message : 'تعذّر فحص التكرار المحلي.'); })
      .finally(() => { if (active) setBusy(false); });
    return () => { active = false; };
  }, [parsed, department, settings, activeDepartmentIds]);

  const invalidRows = useMemo(() => new Set((preview?.rowIssues ?? []).filter((issue) => issue.rowNumber > 1).map((issue) => issue.rowNumber)).size, [preview]);
  const duplicateCount = preview?.duplicateRowNumbers.length ?? 0;

  const handleFile = async (selected: File | undefined) => {
    if (!selected) return;
    setError('');
    setFile(selected);
    setPreview(null);
    if (selected.size > MAX_CSV_BYTES) {
      setParsed(null);
      setError('حجم CSV يتجاوز الحد المحلي 10 ميغابايت.');
      return;
    }
    try {
      const decoded = decodeCsvBytes(await selected.arrayBuffer(), encoding);
      const result = parseCsv(decoded);
      setParsed(result);
      if (result.rows.length === 0) setError('لا يحتوي الملف على صفوف بيانات قابلة للمعاينة.');
    } catch {
      setParsed(null);
      setError('تعذّر قراءة الملف. جرّب UTF-8 أو Windows-1256 وتأكد من أن الملف CSV.');
    }
  };

  const handleImport = async () => {
    if (!preview || preview.aggregate.items.length === 0 || busy) return;
    if (!isDepartmentEnabled(settings, preview.aggregate.shipment.department)) {
      setError('القسم في المعاينة معطّل. أعد اختيار قسم مفعّل قبل الاستيراد.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const invalid = new Set(preview.rowIssues.filter((issue) => issue.rowNumber > 1).map((issue) => issue.rowNumber)).size;
      const imported = preview.aggregate.items.length;
      const history = makeEmptyImportHistory(
        file?.name ?? 'ملف CSV',
        preview.aggregate.shipment.department,
        preview.totalRows,
        Math.max(0, preview.totalRows - invalid),
        invalid,
        duplicateCount,
        imported,
      );
      await importAggregateTransaction(preview.aggregate, history);
      notify(`تم حفظ مسودة محلية من ${formatNumber(imported)} صف/تشغيلة. لم تُعتمد أي مرحلة تلقائياً.`, 'success');
      onImported(preview.aggregate.shipment.id);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'فشل الاستيراد ولم تُحفظ أي سجلات.');
      notify('فشل الاستيراد؛ لم تُعتمد العملية الجزئية.', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      title={<><FileSpreadsheet size={20} /> استيراد معاملة من CSV</>}
      subtitle="المعاينة والتحقق يسبقان أي كتابة إلى قاعدة البيانات المحلية."
      onClose={onClose}
      wide
      footer={<>
        <Button variant="quiet" onClick={onClose} disabled={busy}>إلغاء</Button>
        <Button onClick={handleImport} disabled={!activeDepartmentIds.length || !preview || preview.aggregate.items.length === 0 || busy}>
          {busy ? <LoaderCircle size={16} className="spin" /> : <FileUp size={16} />}
          استيراد الصفوف الصالحة ({formatNumber(preview?.aggregate.items.length ?? 0)})
        </Button>
      </>}
    >
      <div className="stack-md">
        <Notice tone="warning" title="الميزة غير المتاحة: استخراج المستندات بالذكاء الاصطناعي">
          هذا الإصدار لا يحلل PDF أو الصور ولا يرسل مستندات إلى جهة خارجية. استخدم إدخالاً يدوياً أو جهّز CSV بنفسك.
        </Notice>
        <Notice tone="info" title="الاستيراد ينشئ مسودة فقط">
          لا تُنشأ نتائج مطابقة أو شهادات تلقائياً. سجلات التفتيش والمختبر تبدأ «غير محسومة» ويجب إدخالها واعتمادها يدوياً.
        </Notice>
        {activeDepartmentIds.length === 0 && (
          <Notice tone="warning" title="لا توجد أقسام مفعّلة">
            <div className="stack-md"><span>أعد تفعيل قسم واحد على الأقل قبل استيراد معاملة جديدة.</span><Button size="sm" variant="secondary" onClick={() => { onClose(); onManageDepartments(); }}>إدارة الأقسام</Button></div>
          </Notice>
        )}

        <div className="import-controls-grid">
          <Field label="ملف CSV" required hint="UTF-8 / BOM أو Windows-1256 · حد 10 ميغابايت">
            <input className="file-control" type="file" accept=".csv,text/csv" disabled={!activeDepartmentIds.length} onChange={(event) => void handleFile(event.target.files?.[0])} />
          </Field>
          <Field label="ترميز الملف">
            <SelectInput value={encoding} onChange={(event) => setEncoding(event.target.value as 'utf-8' | 'windows-1256')} disabled={!file}>
              <option value="utf-8">UTF-8 (الافتراضي)</option>
              <option value="windows-1256">Windows-1256</option>
            </SelectInput>
          </Field>
          <Field label="القسم المختص">
            <SelectInput value={department} disabled={!activeDepartmentIds.length} onChange={(event) => setDepartment(event.target.value as DepartmentId)}>
              {activeDepartmentIds.map((id) => <option value={id} key={id}>{getDepartmentDisplayName(settings, id)}</option>)}
            </SelectInput>
          </Field>
        </div>

        {file && <div className="file-meta"><FileSpreadsheet size={16} /><span>{file.name}</span><span>{formatNumber(file.size / 1024, { minimumFractionDigits: 1, maximumFractionDigits: 1, useGrouping: false })} كيلوبايت</span></div>}
        {error && <Notice tone="danger" title="تعذر إكمال العملية">{error}</Notice>}
        {parsed && parsed.headers.length > 0 && (
          <div className="header-chip-row"><span>عناوين معروفة:</span>{parsed.headers.slice(0, 18).map((header) => <code key={header}>{header}</code>)}{parsed.headers.length > 18 && <span>+{formatNumber(parsed.headers.length - 18)}</span>}</div>
        )}

        {preview && (
          <>
            <div className="import-summary-grid">
              <Summary label="صفوف الملف" value={preview.totalRows} />
              <Summary label="صالحة للاستيراد" value={preview.aggregate.items.length} tone="green" />
              <Summary label="صفوف بها ملاحظات" value={invalidRows} tone={invalidRows ? 'amber' : 'gray'} />
              <Summary label="تكرارات مكتشفة" value={duplicateCount} tone={duplicateCount ? 'red' : 'gray'} />
            </div>
            <div className="import-dept-note"><ShieldAlert size={16} /> تم تحديد القسم: <strong>{getDepartmentDisplayName(settings, preview.aggregate.shipment.department)}</strong>. سيتم حفظ المعاملة دون اعتماد المراحل.</div>
            {preview.rowIssues.length > 0 && <ErrorList errors={preview.rowIssues.slice(0, 60).map((issue) => `الصف ${formatNumber(issue.rowNumber)} · ${issue.field}: ${issue.message}`)} title="تقرير الصفوف غير الصالحة أو المتكررة" />}
            {preview.aggregate.items.length > 0 && (
              <div className="table-scroll import-preview-table">
                <table className="records-table">
                  <thead><tr><th>صف المصدر</th><th>الفاتورة</th><th>الصنف</th><th>التشغيلة</th><th>الكمية</th><th>الحاوية</th></tr></thead>
                  <tbody>{preview.aggregate.items.slice(0, 12).map((item) => {
                    const rowNo = preview.sourceRowByItemId[item.id];
                    const container = preview.aggregate.containers.find((entry) => entry.id === item.containerId);
                    return <tr key={item.id}><td><WesternNumber value={rowNo} options={{ useGrouping: false }} /></td><td dir="ltr">{item.invoiceNo}</td><td>{item.itemName}</td><td className="mono">{item.batchNo}</td><td><WesternNumber value={item.totalQty} /> {item.uom}</td><td dir="ltr">{container?.containerNo || '—'}</td></tr>;
                  })}</tbody>
                </table>
                {preview.aggregate.items.length > 12 && <p className="field-hint">تظهر أول 12 تشغيلة في المعاينة فقط.</p>}
              </div>
            )}
            {preview.aggregate.items.length === 0 && <div className="empty-filter"><AlertTriangle size={18} /> لا توجد صفوف صالحة. أصلح الملف قبل الاستيراد.</div>}
            {(invalidRows || duplicateCount) > 0 && <p className="field-hint">سيتم استيراد الصفوف الصالحة فقط بعد ضغط زر التأكيد؛ عدد الصفوف التي ستُتجاوز ظاهر أعلاه، ولا تُخفى أخطاؤها.</p>}
          </>
        )}
        {!parsed && !file && <div className="import-dropzone"><FileUp size={30} /><strong>اختر ملف CSV محلياً</strong><span>لا يغادر الملف جهازك؛ لا توجد خدمة مزامنة أو رفع.</span></div>}
      </div>
    </Modal>
  );
}

function Summary({ label, value, tone = 'gray' }: { label: string; value: number; tone?: string }) {
  return <div className={`import-summary tone-${tone}`}><span>{label}</span><strong><WesternNumber value={value} /></strong></div>;
}
