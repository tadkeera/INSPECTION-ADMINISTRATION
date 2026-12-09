import { useState } from 'react';
import { Building2, Check, Edit3, Package, Pill, RotateCcw, Stethoscope, ToggleLeft, ToggleRight } from 'lucide-react';
import type { DepartmentId } from '../../domain/types';
import { DEPARTMENTS, DEPARTMENT_IDS } from '../../domain/departments';
import {
  getActiveDepartmentIds,
  getDepartmentDisplayName,
  getDepartmentShortName,
  type DepartmentManagementSettings,
  type DepartmentDisplaySettings,
} from '../../domain/departmentManagement';
import { useDepartmentSettings } from './useDepartmentSettings';
import { Button, EmptyState, Field, Modal, Notice, SectionCard, StatusBadge, TextArea, TextInput, WesternNumber } from '../../components/ui';

const DEPARTMENT_ICONS = {
  medicines: Pill,
  medical_supplies: Stethoscope,
  raw_materials: Package,
  organizations: Building2,
} satisfies Record<DepartmentId, typeof Building2>;

interface DepartmentManagementPageProps {
  onSaveSettings: (settings: DepartmentManagementSettings) => Promise<void>;
  onCreateTransaction: () => void;
  notify: (message: string, tone?: 'success' | 'error' | 'info') => void;
}

export default function DepartmentManagementPage({ onSaveSettings, onCreateTransaction, notify }: DepartmentManagementPageProps) {
  const settings = useDepartmentSettings();
  const activeIds = getActiveDepartmentIds(settings);
  const [editingId, setEditingId] = useState<DepartmentId | null>(null);
  const [draft, setDraft] = useState<DepartmentDisplaySettings | null>(null);
  const [confirmingId, setConfirmingId] = useState<DepartmentId | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const openEditor = (id: DepartmentId) => {
    setEditingId(id);
    setDraft({ ...settings.departments[id] });
    setError('');
  };

  const closeEditor = () => {
    if (saving) return;
    setEditingId(null);
    setDraft(null);
    setError('');
  };

  const saveDraft = async () => {
    if (!editingId || !draft || saving) return;
    const displayName = draft.displayName.trim();
    const shortName = draft.shortName.trim();
    if (!displayName) { setError('اسم العرض الكامل مطلوب.'); return; }
    if (!shortName) { setError('الاسم المختصر مطلوب ليظهر بوضوح في الشارات والمرشحات.'); return; }
    if (displayName.length > 80 || shortName.length > 40 || draft.description.length > 500) {
      setError('تجاوز أحد الحقول الحد الأقصى للطول.'); return;
    }

    const next: DepartmentManagementSettings = {
      ...settings,
      departments: {
        ...settings.departments,
        [editingId]: { ...draft, displayName, shortName, description: draft.description.trim() },
      },
    };
    setSaving(true);
    setError('');
    try {
      await onSaveSettings(next);
      notify('تم حفظ بيانات العرض للقسم محلياً.', 'success');
      setEditingId(null);
      setDraft(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'تعذر حفظ إعدادات القسم.');
    } finally {
      setSaving(false);
    }
  };

  const setEnabled = async (id: DepartmentId, enabled: boolean) => {
    if (saving) return;
    const current = settings.departments[id];
    const next: DepartmentManagementSettings = {
      ...settings,
      departments: { ...settings.departments, [id]: { ...current, enabled } },
    };
    setSaving(true);
    try {
      await onSaveSettings(next);
      notify(enabled ? `تمت إعادة تفعيل ${getDepartmentDisplayName(settings, id)}.` : `تم تعطيل ${getDepartmentDisplayName(settings, id)} للمعاملات الجديدة.`, 'success');
      setConfirmingId(null);
    } catch (cause) {
      notify(cause instanceof Error ? cause.message : 'تعذر حفظ حالة القسم.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const editingDepartment = editingId ? DEPARTMENTS[editingId] : null;
  const confirmingDepartment = confirmingId ? DEPARTMENTS[confirmingId] : null;
  const confirmingSettings = confirmingId ? settings.departments[confirmingId] : null;

  return (
    <main className="app-main department-management-page">
      <SectionCard
        title={<><Building2 size={19} /> إدارة الأقسام</>}
        description="إعداد محلي لهذا الجهاز. معرّفات الأقسام ثابتة؛ تعديل اسم العرض لا يعيد كتابة أي معاملة أو مرجع."
      >
        <Notice tone="info" title="لا توجد مصادقة أو صلاحيات مستخدمين في هذا الإصدار">
          يستطيع مستخدم التطبيق على هذا الجهاز تعديل هذه الإعدادات المحلية. تعطيل قسم يمنع إنشاء معاملات جديدة فقط ولا يحذف سجلاته التاريخية أو يخفيها من البحث والتقارير والتصدير.
        </Notice>
        <div className="department-management-summary">
          <span><strong><WesternNumber value={activeIds.length} /></strong> من <WesternNumber value={DEPARTMENT_IDS.length} /> أقسام مفعّلة للمعاملات الجديدة</span>
          <Button onClick={onCreateTransaction} disabled={!activeIds.length}>إنشاء معاملة</Button>
        </div>
        <div className="department-management-grid">
          {DEPARTMENT_IDS.map((id) => {
            const department = DEPARTMENTS[id];
            const presentation = settings.departments[id];
            const Icon = DEPARTMENT_ICONS[id];
            return (
              <article className={`department-admin-card dept-border-${department.color} ${presentation.enabled ? '' : 'is-inactive'}`} key={id}>
                <div className="department-admin-card-heading">
                  <span className={`department-icon dept-${department.color}`}><Icon size={21} aria-hidden="true" /></span>
                  <StatusBadge tone={presentation.enabled ? 'success' : 'neutral'} label={presentation.enabled ? 'مفعّل' : 'غير مفعّل'} />
                </div>
                <h3>{getDepartmentDisplayName(settings, id)}</h3>
                <p className="department-admin-short-name">الاسم المختصر: {getDepartmentShortName(settings, id)}</p>
                <p className="department-admin-description">{presentation.description || 'لا يوجد وصف مضاف.'}</p>
                <code className="department-admin-id" dir="ltr">{id}</code>
                <div className="department-admin-actions">
                  <Button size="sm" variant="secondary" onClick={() => openEditor(id)}><Edit3 size={14} /> تعديل العرض</Button>
                  {presentation.enabled ? (
                    <Button size="sm" variant="danger" disabled={saving} onClick={() => setConfirmingId(id)}><ToggleLeft size={15} /> تعطيل</Button>
                  ) : (
                    <Button size="sm" variant="success" disabled={saving} onClick={() => void setEnabled(id, true)}><ToggleRight size={15} /> إعادة التفعيل</Button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
        {!activeIds.length && (
          <EmptyState
            className="department-empty-state"
            icon={<Building2 size={27} />}
            title="كل الأقسام معطّلة للمعاملات الجديدة"
            description="السجلات التاريخية ما تزال محفوظة. أعد تفعيل قسم واحد على الأقل قبل إنشاء أو استيراد معاملة جديدة."
            actions={<Button variant="secondary" onClick={() => void setEnabled(DEPARTMENT_IDS[0], true)}><RotateCcw size={15} /> تفعيل قسم الأدوية</Button>}
          />
        )}
      </SectionCard>

      {editingId && draft && editingDepartment && (
        <Modal
          title={`تعديل عرض ${getDepartmentDisplayName(settings, editingId)}`}
          subtitle="التعديلات تخص أسماء العرض والوصف فقط؛ المعرّف الثابت وحقول القسم لا تتغير."
          onClose={closeEditor}
          footer={<><Button variant="quiet" disabled={saving} onClick={closeEditor}>إلغاء</Button><Button disabled={saving} onClick={() => void saveDraft()}><Check size={15} /> {saving ? 'جارٍ الحفظ…' : 'حفظ الإعدادات'}</Button></>}
        >
          <div className="stack-md">
            <Field label="المعرّف الثابت" hint="لا يمكن تغييره؛ تستخدمه المعاملات والملفات والتقارير."><TextInput value={editingDepartment.id} readOnly dir="ltr" /></Field>
            <Field label="اسم العرض الكامل" required hint="حتى 80 حرفاً."><TextInput autoFocus maxLength={80} value={draft.displayName} onChange={(event) => setDraft({ ...draft, displayName: event.target.value })} /></Field>
            <Field label="الاسم المختصر" required hint="يظهر في الشارات والمرشحات؛ حتى 40 حرفاً."><TextInput maxLength={40} value={draft.shortName} onChange={(event) => setDraft({ ...draft, shortName: event.target.value })} /></Field>
            <Field label="الوصف" hint="اختياري؛ حتى 500 حرف."><TextArea rows={4} maxLength={500} value={draft.description} onChange={(event) => setDraft({ ...draft, description: event.target.value })} /></Field>
            {error && <Notice tone="danger" title="تعذر حفظ التغييرات">{error}</Notice>}
          </div>
        </Modal>
      )}

      {confirmingId && confirmingDepartment && confirmingSettings && (
        <Modal
          title={`تعطيل ${getDepartmentDisplayName(settings, confirmingId)}؟`}
          subtitle="لن يُعرض هذا القسم ضمن خيارات إنشاء المعاملات الجديدة بعد التأكيد."
          onClose={() => { if (!saving) setConfirmingId(null); }}
          footer={<><Button variant="quiet" disabled={saving} onClick={() => setConfirmingId(null)}>إلغاء</Button><Button variant="danger" disabled={saving} onClick={() => void setEnabled(confirmingId, false)}><ToggleLeft size={15} /> {saving ? 'جارٍ الحفظ…' : 'تأكيد التعطيل'}</Button></>}
        >
          <Notice tone="warning" title="لن تُحذف البيانات">
            تعطيل القسم لا يحذف معاملات هذا القسم أو عيناته أو مرفقاته. تبقى السجلات التاريخية قابلة للعرض والبحث والتقارير والتصدير، ويمكن إعادة تفعيل القسم في أي وقت.
          </Notice>
          <p className="department-confirm-name">{confirmingDepartment.id} · {confirmingSettings.displayName}</p>
        </Modal>
      )}
    </main>
  );
}
