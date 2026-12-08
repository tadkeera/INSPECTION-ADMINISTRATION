import { Building2, Package, Pill, Stethoscope } from 'lucide-react';
import type { DepartmentId } from '../../domain/types';
import { DEPARTMENTS } from '../../domain/departments';
import { Button, Modal, Notice } from '../../components/ui';

const icons = { medicines: Pill, medical_supplies: Stethoscope, raw_materials: Package, organizations: Building2 };

export default function NewShipmentModal({ onClose, onCreate }: { onClose: () => void; onCreate: (department: DepartmentId) => void }) {
  return (
    <Modal title="إنشاء مسودة محلية جديدة" subtitle="قاعدة الأعمال لا تحتوي بيانات تجريبية. اختر القسم قبل إدخال بيانات المعاملة." onClose={onClose}>
      <div className="stack-md">
        <Notice tone="info">يُنشأ مرجع محلي للتنظيم داخل هذا المتصفح فقط. لا يُعد رقم معاملة حكومياً أو مرجعاً مركزياً.</Notice>
        <div className="new-department-list">
          {Object.values(DEPARTMENTS).map((department) => {
            const Icon = icons[department.id];
            return (
              <button className={`new-department-card dept-border-${department.color}`} key={department.id} type="button" onClick={() => onCreate(department.id)}>
                <span className={`department-icon dept-${department.color}`}><Icon size={20} /></span>
                <span><strong>{department.shortName}</strong><small>{department.name}</small></span>
                <span className="card-arrow">‹</span>
              </button>
            );
          })}
        </div>
        <div className="modal-actions-end"><Button variant="quiet" onClick={onClose}>إلغاء</Button></div>
      </div>
    </Modal>
  );
}
