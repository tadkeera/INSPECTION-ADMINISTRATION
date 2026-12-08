import { RefreshCw, ShieldCheck } from 'lucide-react';
import { applyWaitingUpdate } from '../../pwa/registerServiceWorker';
import { Button, Modal, Notice } from '../../components/ui';

export default function UpdateModal({ registration, onClose }: { registration: ServiceWorkerRegistration; onClose: () => void }) {
  return (
    <Modal title={<><RefreshCw size={19} /> تحديث التطبيق</>} subtitle="التحديث يبدل موارد الواجهة فقط ولا يحذف قاعدة البيانات المحلية." onClose={onClose}>
      <div className="stack-md">
        <Notice tone="info" title="تحديث جاهز للتطبيق">سيتم تحميل إصدار التطبيق الجديد بعد التأكيد. سجلات IndexedDB تبقى كما هي.</Notice>
        <div className="modal-actions-end"><Button variant="quiet" onClick={onClose}>لاحقاً</Button><Button onClick={() => applyWaitingUpdate(registration)}><ShieldCheck size={16} /> تطبيق التحديث وإعادة التحميل</Button></div>
      </div>
    </Modal>
  );
}
