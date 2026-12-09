import { Download, FileDown, FileUp } from 'lucide-react';
import { Button, Modal, Notice } from '../../components/ui';

interface DataToolsModalProps {
  onClose: () => void;
  onImport: () => void;
  onExportAll: () => void;
}

export default function DataToolsModal({ onClose, onImport, onExportAll }: DataToolsModalProps) {
  return (
    <Modal
      title="الاستيراد والتصدير"
      subtitle="عمليات CSV محلية؛ لا تُرسل السجلات إلى خادم خارجي."
      onClose={onClose}
    >
      <div className="stack-md">
        <Notice tone="info" title="مصدر البيانات محلي">
          الاستيراد يعرض معاينة ويتطلب تأكيداً قبل الحفظ. التصدير ينشئ CSV للمعاملات المحفوظة حالياً؛ لا يحل محل النسخة الاحتياطية الكاملة.
        </Notice>
        <div className="data-tools-actions">
          <Button onClick={onImport}><FileUp size={17} /> استيراد ملف CSV</Button>
          <Button variant="secondary" onClick={onExportAll}><FileDown size={17} /> تصدير كل المعاملات إلى CSV</Button>
        </div>
        <p className="field-hint"><Download size={14} aria-hidden="true" /> للنسخة الكاملة التي تشمل جميع الجداول والمرفقات استخدم «النسخ الاحتياطي والاستعادة».</p>
      </div>
    </Modal>
  );
}
