import { ArrowRight, CheckCircle2, ChevronRight, Circle, LockKeyhole } from 'lucide-react';
import type { ShipmentAggregate } from '../../domain/types';
import { DEPARTMENTS } from '../../domain/departments';
import { isStage1Complete, isStage2Complete, isStage3Complete, isStage4Complete } from '../../domain/validation';
import { SaveIndicator } from '../../components/ui';

export type StageNumber = 1 | 2 | 3 | 4 | 5;

export default function WorkflowHeader({ aggregate, activeStage, saveState, onBack, onStage }: {
  aggregate: ShipmentAggregate;
  activeStage: StageNumber;
  saveState: 'idle' | 'saving' | 'saved' | 'error' | 'unavailable';
  onBack: () => void;
  onStage: (stage: StageNumber) => void;
}) {
  const completed = [isStage1Complete(aggregate), isStage2Complete(aggregate), isStage3Complete(aggregate), isStage4Complete(aggregate), Boolean(aggregate.releaseCertificate)];
  const titles = ['التسجيل', 'التفتيش الميداني', 'الوصول والتفريغ', 'المختبر والفحص الفني', 'الإفراج والنقل المحلي'];
  const open = [true, completed[0], completed[1], completed[2], completed[3] || Boolean(aggregate.releaseCertificate)];
  return <header className="workflow-header">
    <div className="workflow-title-row"><button className="back-button" type="button" onClick={onBack}><ArrowRight size={16} /> العودة للسجلات</button><div className="workflow-ref"><span>مرجع محلي</span><strong className="mono">{aggregate.shipment.localReference}</strong></div><SaveIndicator state={saveState} /></div>
    <div className="workflow-summary"><div><h1>{aggregate.shipment.entityName || 'مسودة معاملة'}</h1><p>{DEPARTMENTS[aggregate.shipment.department].name} · {aggregate.shipment.supplierName || 'المورد غير مدخل'}</p></div><span className="local-only-pill"><LockKeyhole size={14} /> تخزين محلي فقط</span></div>
    <nav className="stage-stepper" aria-label="مراحل المعاملة">{titles.map((title, index) => {
      const stage = (index + 1) as StageNumber;
      const done = completed[index];
      const allowed = open[index];
      const active = activeStage === stage;
      return <button key={stage} type="button" className={`stepper-item ${active ? 'active' : ''} ${done ? 'done' : ''} ${!allowed ? 'locked' : ''}`} disabled={!allowed} onClick={() => onStage(stage)}>
        <span className="stepper-icon">{done ? <CheckCircle2 size={17} /> : allowed ? <Circle size={16} /> : <LockKeyhole size={14} />}</span><span className="stepper-label"><small>المرحلة {stage}</small><strong>{title}</strong></span>{index < 4 && <ChevronRight className="stepper-divider" size={14} />}
      </button>;
    })}</nav>
  </header>;
}
