import { ArrowRight, CheckCircle2, ChevronRight, Circle, LockKeyhole } from 'lucide-react';
import type { ShipmentAggregate } from '../../domain/types';
import { getDepartmentDisplayName } from '../../domain/departmentManagement';
import { useDepartmentSettings } from '../departments/useDepartmentSettings';
import { isStage1Complete, isStage2Complete, isStage3Complete, isStage4Complete } from '../../domain/validation';
import { SaveIndicator, WesternNumber } from '../../components/ui';
import { formatNumber } from '../../utils/format';

export type StageNumber = 1 | 2 | 3 | 4 | 5;

const titles = ['التسجيل', 'التفتيش الميداني', 'الوصول والتفريغ', 'المختبر والفحص الفني', 'الإفراج والنقل المحلي'];

export default function WorkflowHeader({ aggregate, activeStage, saveState, onBack, onStage, readOnly = false }: {
  aggregate: ShipmentAggregate;
  activeStage: StageNumber;
  saveState: 'idle' | 'saving' | 'saved' | 'error' | 'unavailable';
  onBack: () => void;
  onStage: (stage: StageNumber) => void;
  readOnly?: boolean;
}) {
  const settings = useDepartmentSettings();
  const completed = [isStage1Complete(aggregate), isStage2Complete(aggregate), isStage3Complete(aggregate), isStage4Complete(aggregate), Boolean(aggregate.releaseCertificate)];
  const open = [true, completed[0], completed[1], completed[2], completed[3] || Boolean(aggregate.releaseCertificate)];
  const completedCount = completed.filter(Boolean).length;
  const currentIsComplete = completed[activeStage - 1];

  return <header className="workflow-header">
    <div className="workflow-title-row"><button className="back-button" type="button" onClick={onBack}><ArrowRight size={16} /> العودة للسجلات</button><div className="workflow-ref"><span>مرجع محلي</span><strong className="mono">{aggregate.shipment.localReference}</strong></div><SaveIndicator state={saveState} /></div>
    <div className="workflow-summary"><div><h2>{aggregate.shipment.entityName || 'مسودة معاملة'}</h2><p>{getDepartmentDisplayName(settings, aggregate.shipment.department)} · {aggregate.shipment.supplierName || 'المورد غير مدخل'}</p></div><span className="local-only-pill"><LockKeyhole size={14} /> {readOnly ? 'قراءة فقط بعد سجل الإفراج المحلي' : 'تخزين محلي فقط'}</span></div>

    <div className="workflow-progress-overview">
      <div className="workflow-progress-current">
        <span className={`workflow-current-badge ${currentIsComplete ? 'is-complete' : 'is-pending'}`}>
          {currentIsComplete ? <CheckCircle2 size={13} aria-hidden="true" /> : <Circle size={12} aria-hidden="true" />}
          {currentIsComplete ? 'المرحلة معتمدة محلياً' : 'المرحلة الحالية'}
        </span>
        <strong>المرحلة <WesternNumber value={activeStage} options={{ useGrouping: false }} /> من <WesternNumber value={5} options={{ useGrouping: false }} /> · {titles[activeStage - 1]}</strong>
        <small>{readOnly ? 'السجل مقفل للتعديل بعد إنشاء سجل الإفراج المحلي.' : 'تظهر حالة الاعتماد من بيانات المرحلة المحفوظة محلياً.'}</small>
      </div>
      <div className="workflow-progress-meter" role="progressbar" aria-label="المراحل المعتمدة محلياً" aria-valuemin={0} aria-valuemax={5} aria-valuenow={completedCount} aria-valuetext={`${formatNumber(completedCount)} من ${formatNumber(5)} مراحل معتمدة محلياً`}>
        <div className="workflow-progress-segments" aria-hidden="true">
          {completed.map((isComplete, index) => <span key={index} className={isComplete ? 'is-complete' : undefined} />)}
        </div>
        <small><WesternNumber value={completedCount} options={{ useGrouping: false }} /> من <WesternNumber value={5} options={{ useGrouping: false }} /> مراحل معتمدة محلياً</small>
      </div>
    </div>

    <nav className="stage-stepper" aria-label="مراحل المعاملة">{titles.map((title, index) => {
      const stage = (index + 1) as StageNumber;
      const done = completed[index];
      const allowed = open[index];
      const active = activeStage === stage;
      const stateLabel = active ? 'الحالية' : done ? 'مكتملة' : allowed ? 'متاحة' : 'مقفلة';
      return <button
        key={stage}
        type="button"
        className={`stepper-item ${active ? 'active' : ''} ${done ? 'done' : ''} ${!allowed ? 'locked' : ''}`}
        disabled={!allowed}
        aria-current={active ? 'step' : undefined}
        aria-label={`المرحلة ${formatNumber(stage)}: ${title} — ${stateLabel}`}
        title={`${title} · ${stateLabel}`}
        onClick={() => onStage(stage)}
      >
        <span className="stepper-icon">{done ? <CheckCircle2 size={17} aria-hidden="true" /> : allowed ? <Circle size={16} aria-hidden="true" /> : <LockKeyhole size={14} aria-hidden="true" />}</span>
        <span className="stepper-label"><small>{stateLabel}</small><strong>{title}</strong></span>
        {index < 4 && <ChevronRight className="stepper-divider" size={14} aria-hidden="true" />}
      </button>;
    })}</nav>
  </header>;
}
