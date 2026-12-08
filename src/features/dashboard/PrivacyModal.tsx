import { Database, HardDrive, LockKeyhole, ShieldAlert } from 'lucide-react';
import { Modal, Notice } from '../../components/ui';

export default function PrivacyModal({ onClose }: { onClose: () => void }) {
  return (
    <Modal title={<><ShieldAlert size={20} /> حدود التخزين والأمان</>} subtitle="معلومات مهمة قبل تخزين سجلات العمل على هذا الجهاز." onClose={onClose}>
      <div className="stack-md">
        <Notice tone="warning" title="التخزين محلي وليس مشفراً">
          تُحفظ السجلات في IndexedDB ضمن ملف المتصفح الحالي. IndexedDB ليست خزنة مشفرة؛ أي شخص لديه وصول إلى ملف المتصفح أو الجهاز قد يتمكن من الوصول إلى البيانات.
        </Notice>
        <ul className="privacy-list">
          <li><Database size={17} /><span><strong>لا يوجد Backend أو مزامنة سحابية.</strong><small>لا يُرسل التطبيق سجلات المعاملات إلى Supabase أو أي خدمة خارجية.</small></span></li>
          <li><HardDrive size={17} /><span><strong>احمِ البيانات من الفقد.</strong><small>مسح بيانات الموقع أو تغيير الجهاز/المتصفح قد يحذف IndexedDB؛ أنشئ JSON احتياطياً دورياً واحفظه خارج الجهاز.</small></span></li>
          <li><LockKeyhole size={17} /><span><strong>لا توجد مصادقة مستخدمين.</strong><small>هذا الإصدار لا يقدم عزل مستخدمين أو صلاحيات شكلية. استخدم ملف جهاز موثوقاً ومقيد الوصول.</small></span></li>
        </ul>
        <p className="field-hint">لا تحمل أرقام QR أو سجل الإفراج المحلي معنى التوقيع الرقمي أو التحقق الرسمي.</p>
      </div>
    </Modal>
  );
}
