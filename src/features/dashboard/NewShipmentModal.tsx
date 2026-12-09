import { Building2, Package, Pill, Stethoscope } from 'lucide-react';
import type { DepartmentId } from '../../domain/types';
import { DEPARTMENTS } from '../../domain/departments';
import { getActiveDepartmentIds, getDepartmentDisplayName, getDepartmentShortName } from '../../domain/departmentManagement';
import { useDepartmentSettings } from '../departments/useDepartmentSettings';
import { Button, Modal, Notice } from '../../components/ui';

const icons = { medicines: Pill, medical_supplies: Stethoscope, raw_materials: Package, organizations: Building2 };

interface Props {
  onClose: () => void;
  onCreate: (department: DepartmentId) => void;
  onManageDepartments: () => void;
}

export default function NewShipmentModal({ onClose, onCreate, onManageDepartments }: Props) {
  const settings = useDepartmentSettings();
  const activeIds = getActiveDepartmentIds(settings);
  return (
    <Modal title="إنشاء مسودة محلية جديدة" subtitle="قاعدة الأعمال لا تحتوي بيانات تجريبية. اختر القسم قبل إدخال بيانات المعاملة." onClose={onClose}>
      <div className="stack-md">
        <Notice tone="info">يُنشأ مرجع محلي للتنظيم داخل هذا المتصفح فقط. لا يُعد رقم معاملة حكومياً أو مرجعاً مركزياً.</Notice>
        {activeIds.length > 0 ? (
          <div className="new-department-list">
            {activeIds.map((id) => {
              const department = DEPARTMENTS[id];
              const Icon = icons[id];
              return (
                <button className={`new-department-card dept-border-${department.color}`} key={department.id} type="button" onClick={() => onCreate(department.id)}>
                  <span className={`department-icon dept-${department.color}`}><Icon size={20} /></span>
                  <span><strong>{getDepartmentShortName(settings, id)}</strong><small>{getDepartmentDisplayName(settings, id)}</small></span>
                  <span className="card-arrow">‹</span>
                </button>
              );
            })}
          </div>
        ) : (
          <Notice tone="warning" title="لا توجد أقسام مفعّلة">
            فعّل قسماً واحداً على الأقل قبل إنشاء معاملة جديدة. ستبقى الأقسام وسجلاتها التاريخية محفوظة.
          </Notice>
        )}
        <div className="modal-actions-end">
          {activeIds.length === 0 && <Button variant="secondary" onClick={() => { onClose(); onManageDepartments(); }}>إدارة الأقسام</Button>}
          <Button variant="quiet" onClick={onClose}>إلغاء</Button>
        </div>
      </div>
    </Modal>
  );
}
