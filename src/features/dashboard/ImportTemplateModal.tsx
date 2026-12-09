import type { DepartmentId } from '../../domain/types';
import { DEPARTMENT_IDS } from '../../domain/departments';
import { getDepartmentDisplayName } from '../../domain/departmentManagement';
import { useDepartmentSettings } from '../departments/useDepartmentSettings';
import { Button, Field, Modal, SelectInput } from '../../components/ui';

export default function ImportTemplateModal({ onClose, onDownload }: { onClose: () => void; onDownload: (department: DepartmentId) => void }) {
  const settings = useDepartmentSettings();
  return (
    <Modal title="تحميل قالب CSV" subtitle="الملف يحتوي أسماء الأعمدة فقط؛ لا يحتوي بيانات أعمال أو صفوفاً تجريبية." onClose={onClose}>
      <div className="stack-md">
        <Field label="القسم"><SelectInput id="template-department" defaultValue="medicines">{DEPARTMENT_IDS.map((id) => <option key={id} value={id}>{getDepartmentDisplayName(settings, id)}</option>)}</SelectInput></Field>
        <p className="field-hint">يمكن إضافة صفوفك بعد تنزيل القالب. عناوين الأعمدة الإنجليزية والعربية المعروفة مقبولة عند الاستيراد.</p>
        <div className="modal-actions-end"><Button variant="quiet" onClick={onClose}>إلغاء</Button><Button onClick={() => { const select = document.getElementById('template-department') as HTMLSelectElement | null; onDownload((select?.value ?? 'medicines') as DepartmentId); onClose(); }}>تنزيل قالب العناوين</Button></div>
      </div>
    </Modal>
  );
}
