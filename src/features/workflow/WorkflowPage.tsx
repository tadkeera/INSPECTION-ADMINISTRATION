import { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import type {
  ContainerInspectionRecord, ContainerRecord, CustodyEvent, DepartmentId, FieldInspectionRecord,
  ItemInspectionRecord, LaboratoryResult, SampleRecord, ShipmentAggregate, ShipmentItem,
  ShipmentRecord, ShippingDocument, WarehouseInspectionRecord,
} from '../../domain/types';
import { DEPARTMENTS } from '../../domain/departments';
import { isDepartmentEnabled } from '../../domain/departmentManagement';
import { useDepartmentSettings } from '../departments/useDepartmentSettings';
import { completeStage } from '../../domain/workflow';
import { isStage1Complete, isStage2Complete, isStage3Complete, isStage4Complete } from '../../domain/validation';
import { makeId } from '../../utils/id';
import { nowIso } from '../../utils/date';
import { formatNumber } from '../../utils/format';
import { appendAuditLog, getAggregate, issueLocalPermit, issueLocalRelease, saveAggregate } from '../../db/repository';
import { validateStage1, validateStage2, validateStage3, validateStage4 } from '../../domain/validation';
import type { SaveState } from '../../components/ui';
import { Button, Notice } from '../../components/ui';
import StageOne from './StageOne';
import StageTwo from './StageTwo';
import StageThree from './StageThree';
import StageFour from './StageFour';
import StageFive from './StageFive';
import WorkflowHeader, { type StageNumber } from './WorkflowHeader';

interface Props {
  initialAggregate: ShipmentAggregate;
  onBack: () => void;
  onChanged: () => void;
  notify: (message: string, tone?: 'success' | 'error' | 'info') => void;
  onImport: () => void;
  onTemplate: () => void;
  onExport: (aggregate: ShipmentAggregate) => void;
}

function firstIncompleteStage(aggregate: ShipmentAggregate): StageNumber {
  if (!isStage1Complete(aggregate)) return 1;
  if (!isStage2Complete(aggregate)) return 2;
  if (!isStage3Complete(aggregate)) return 3;
  if (!isStage4Complete(aggregate)) return 4;
  return 5;
}

function getStageValidationErrors(aggregate: ShipmentAggregate, stage: StageNumber): string[] {
  if (stage === 1) return validateStage1(aggregate).errors;
  if (stage === 2) return validateStage2(aggregate).errors;
  if (stage === 3) return validateStage3(aggregate).errors;
  if (stage === 4) return validateStage4(aggregate).errors;
  return [];
}

export default function WorkflowPage(props: Props) {
  const [aggregate, setAggregate] = useState<ShipmentAggregate>(props.initialAggregate);
  const departmentSettings = useDepartmentSettings();
  const [activeStage, setActiveStage] = useState<StageNumber>(() => firstIncompleteStage(props.initialAggregate));
  const [saveState, setSaveState] = useState<SaveState>('saved');
  const [saveError, setSaveError] = useState('');
  const [dirty, setDirty] = useState(false);
  const versionRef = useRef(0);
  const saveQueue = useRef<Promise<unknown>>(Promise.resolve());
  const latestRef = useRef(aggregate);
  latestRef.current = aggregate;
  const readOnly = Boolean(aggregate.releaseCertificate);
  const validationErrors = useMemo(() => getStageValidationErrors(aggregate, activeStage), [aggregate, activeStage]);

  const enqueueSave = (snapshot: ShipmentAggregate) => {
    const task = saveQueue.current.then(() => saveAggregate(snapshot));
    saveQueue.current = task.catch(() => undefined);
    return task;
  };

  const changeAggregate = (next: ShipmentAggregate) => {
    if (readOnly) return;
    versionRef.current += 1;
    setAggregate(next);
    setDirty(true);
    setSaveState('idle');
    setSaveError('');
  };

  useEffect(() => {
    if (!dirty || readOnly) return;
    const revision = versionRef.current;
    const snapshot = aggregate;
    const timeout = window.setTimeout(() => {
      setSaveState('saving');
      void enqueueSave(snapshot).then(() => {
        if (versionRef.current === revision) {
          setDirty(false);
          setSaveState('saved');
          setSaveError('');
          props.onChanged();
        }
      }).catch((cause) => {
        if (versionRef.current === revision) {
          setSaveState('error');
          setSaveError(cause instanceof Error ? cause.message : 'تعذّر حفظ المسودة محلياً.');
        }
      });
    }, 450);
    return () => window.clearTimeout(timeout);
  }, [aggregate, dirty, readOnly]);

  useEffect(() => {
    const beforeUnload = (event: BeforeUnloadEvent) => {
      if (dirty || saveState === 'saving' || saveState === 'error') {
        event.preventDefault();
        event.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', beforeUnload);
    return () => window.removeEventListener('beforeunload', beforeUnload);
  }, [dirty, saveState]);

  const immediateSave = async (next: ShipmentAggregate, message: string, stage?: number) => {
    setSaveState('saving');
    try {
      const saved = await enqueueSave(next);
      setAggregate(saved);
      setDirty(false);
      setSaveState('saved');
      setSaveError('');
      if (stage) {
        try {
          await appendAuditLog({ action: `complete_stage_${stage}`, entityType: 'shipment', entityId: saved.shipment.id, summary: `اعتماد المرحلة ${stage} محلياً بعد التحقق.` });
        } catch (auditError) {
          console.error('Audit entry could not be stored', auditError);
        }
        setActiveStage(Math.min(5, stage + 1) as StageNumber);
      }
      props.notify(message, 'success');
      props.onChanged();
    } catch (cause) {
      const text = cause instanceof Error ? cause.message : 'فشل الحفظ المحلي.';
      setSaveState('error');
      setSaveError(text);
      props.notify(`لم تُحفظ العملية: ${text}`, 'error');
    }
  };

  const handleComplete = (stage: 1 | 2 | 3 | 4) => {
    const errors = getStageValidationErrors(aggregate, stage);
    if (errors.length) {
      const summary = document.getElementById('workflow-validation-summary');
      summary?.focus({ preventScroll: true });
      const reducedMotion = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      summary?.scrollIntoView?.({ behavior: reducedMotion ? 'auto' : 'smooth', block: 'center' });
      props.notify(`تعذّر اعتماد المرحلة ${formatNumber(stage)}. راجع قائمة التحقق (${formatNumber(errors.length)} متطلبات).`, 'error');
      return;
    }
    try {
      const completed = completeStage(aggregate, stage);
      void immediateSave(completed, `تم حفظ واعتماد المرحلة ${formatNumber(stage)} محلياً.`, stage);
    } catch (cause) {
      props.notify(cause instanceof Error ? cause.message : 'لم تكتمل متطلبات المرحلة.', 'error');
    }
  };

  const retrySave = () => {
    const revision = versionRef.current;
    const snapshot = latestRef.current;
    setSaveState('saving');
    void enqueueSave(snapshot).then(() => {
      if (versionRef.current !== revision) return;
      setDirty(false);
      setSaveState('saved');
      setSaveError('');
      props.onChanged();
    }).catch((cause) => {
      if (versionRef.current !== revision) return;
      setSaveState('error');
      setSaveError(cause instanceof Error ? cause.message : 'فشل الحفظ مرة أخرى.');
    });
  };

  const updateShipment = (patch: Partial<ShipmentRecord>) => changeAggregate({ ...aggregate, shipment: { ...aggregate.shipment, ...patch } });
  const changeDepartment = (department: DepartmentId) => {
    if (department === aggregate.shipment.department || readOnly) return;
    if (!isDepartmentEnabled(departmentSettings, department)) {
      props.notify('لا يمكن نقل المعاملة إلى قسم معطّل للمعاملات الجديدة.', 'error');
      return;
    }
    const hasSpecialtyData = Boolean(aggregate.shipment.lcNumber || aggregate.shipment.bankName || aggregate.shipment.qualityCert || aggregate.shipment.calibrationReq || aggregate.shipment.materialCategory || aggregate.shipment.precursorControl || aggregate.shipment.cotoRef || aggregate.shipment.mohMemoNo || aggregate.shipment.ncgsRef || aggregate.shipment.clearingAgent);
    if (hasSpecialtyData && !window.confirm('سيُمسح فقط محتوى الحقول الخاصة بالقسم الحالي، مع الإبقاء على البيانات العامة. هل تريد التغيير؟')) return;
    const next = structuredClone(aggregate);
    next.shipment = {
      ...next.shipment,
      department,
      lcNumber: '', bankName: '', qualityCert: '', calibrationReq: '', materialCategory: '', precursorControl: '',
      cotoRef: '', mohMemoNo: '', mohMemoDate: '', ncgsRef: '', clearingAgent: '', nonCommercialPledge: false,
      workflow: {}, workflowStatus: 'draft',
    };
    next.warehouseInspection = { ...next.warehouseInspection, context: DEPARTMENTS[department].warehouseContext, distributionPlanVerified: null, quarantineZoneAssigned: null };
    changeAggregate(next);
  };

  const addContainer = (container: ContainerRecord) => {
    const duplicate = aggregate.containers.some((entry) => entry.containerNo.trim().toUpperCase() === container.containerNo.trim().toUpperCase() && entry.id !== container.id);
    if (duplicate) { props.notify('رقم الحاوية موجود مسبقاً في هذه المعاملة.', 'error'); return; }
    const next = structuredClone(aggregate);
    next.containers.push(container);
    next.containerInspections.push({ id: makeId('container-inspection'), shipmentId: container.shipmentId, containerId: container.id, sealStatus: 'pending', actualTempC: null, temperatureStatus: 'pending', notes: '' });
    changeAggregate(next);
  };

  const updateContainer = (container: ContainerRecord) => {
    if (aggregate.containers.some((entry) => entry.id !== container.id && entry.containerNo.trim().toUpperCase() === container.containerNo.trim().toUpperCase())) { props.notify('رقم الحاوية مستخدم بالفعل.', 'error'); return; }
    changeAggregate({ ...aggregate, containers: aggregate.containers.map((entry) => entry.id === container.id ? container : entry) });
  };

  const deleteContainer = (id: string) => {
    const container = aggregate.containers.find((entry) => entry.id === id);
    if (!container || !window.confirm(`حذف الحاوية ${container.containerNo}؟ ستُفك الروابط من الأصناف المرتبطة بها.`)) return;
    const next = structuredClone(aggregate);
    next.containers = next.containers.filter((entry) => entry.id !== id);
    next.containerInspections = next.containerInspections.filter((entry) => entry.containerId !== id);
    next.items = next.items.map((item) => item.containerId === id ? { ...item, containerId: null } : item);
    changeAggregate(next);
  };

  const addItem = (item: ShipmentItem) => {
    const duplicate = aggregate.items.some((entry) => entry.invoiceNo.trim().toLowerCase() === item.invoiceNo.trim().toLowerCase() && entry.batchNo.trim().toLowerCase() === item.batchNo.trim().toLowerCase() && entry.itemName.trim().toLowerCase() === item.itemName.trim().toLowerCase());
    if (duplicate) { props.notify('توجد تشغيلة مطابقة للفواتير والاسم ورقم الدفعة؛ راجع السجل قبل الإضافة.', 'error'); return; }
    const next = structuredClone(aggregate);
    next.items.push(item);
    next.itemInspections.push({ id: makeId('item-inspection'), shipmentId: item.shipmentId, itemId: item.id, status: 'pending', actualQuantity: null, sampleCollected: null, notes: '' });
    next.laboratoryResults.push({ id: makeId('lab-result'), shipmentId: item.shipmentId, itemId: item.id, sampleId: null, evaluationType: 'unset', status: 'pending', testReference: '', procedure: '', testDate: '', evaluator: '', notes: '' });
    changeAggregate(next);
  };

  const updateItem = (item: ShipmentItem) => {
    const duplicate = aggregate.items.some((entry) => entry.id !== item.id && entry.invoiceNo.trim().toLowerCase() === item.invoiceNo.trim().toLowerCase() && entry.batchNo.trim().toLowerCase() === item.batchNo.trim().toLowerCase() && entry.itemName.trim().toLowerCase() === item.itemName.trim().toLowerCase());
    if (duplicate) { props.notify('توجد تشغيلة أخرى بنفس بيانات الفاتورة والدفعة.', 'error'); return; }
    changeAggregate({ ...aggregate, items: aggregate.items.map((entry) => entry.id === item.id ? item : entry) });
  };

  const deleteItem = (id: string) => {
    const item = aggregate.items.find((entry) => entry.id === id);
    if (!item || !window.confirm(`حذف الصنف «${item.itemName}» وكل فحوصه وعيناته ونتائجه المرتبطة؟`)) return;
    const next = structuredClone(aggregate);
    const sampleIds = new Set(next.samples.filter((sample) => sample.itemId === id).map((sample) => sample.id));
    next.items = next.items.filter((entry) => entry.id !== id);
    next.itemInspections = next.itemInspections.filter((entry) => entry.itemId !== id);
    next.laboratoryResults = next.laboratoryResults.filter((entry) => entry.itemId !== id);
    next.samples = next.samples.filter((sample) => sample.itemId !== id);
    next.custodyEvents = next.custodyEvents.filter((event) => !sampleIds.has(event.sampleId));
    next.transportPermits = next.transportPermits.filter((permit) => permit.itemId !== id);
    delete next.warehouseInspection.receivedQuantities[id];
    changeAggregate(next);
  };

  const addDocument = (document: ShippingDocument) => changeAggregate({ ...aggregate, shippingDocuments: [...aggregate.shippingDocuments, document] });
  const deleteDocument = (id: string) => {
    if (!window.confirm('حذف المرفق من قاعدة البيانات المحلية؟')) return;
    changeAggregate({ ...aggregate, shippingDocuments: aggregate.shippingDocuments.filter((document) => document.id !== id) });
  };

  const updateFieldInspection = (patch: Partial<FieldInspectionRecord>) => changeAggregate({ ...aggregate, fieldInspection: { ...aggregate.fieldInspection, ...patch, updatedAt: nowIso() } });
  const updateContainerCheck = (record: ContainerInspectionRecord) => changeAggregate({ ...aggregate, containerInspections: aggregate.containerInspections.map((entry) => entry.id === record.id ? record : entry) });
  const updateItemCheck = (record: ItemInspectionRecord) => changeAggregate({ ...aggregate, itemInspections: aggregate.itemInspections.map((entry) => entry.id === record.id ? record : entry) });
  const updateWarehouse = (patch: Partial<WarehouseInspectionRecord>) => changeAggregate({ ...aggregate, warehouseInspection: { ...aggregate.warehouseInspection, ...patch, updatedAt: nowIso() } });
  const updateLab = (record: LaboratoryResult) => changeAggregate({ ...aggregate, laboratoryResults: aggregate.laboratoryResults.map((entry) => entry.id === record.id ? record : entry) });
  const addSample = (sample: SampleRecord) => changeAggregate({ ...aggregate, samples: [...aggregate.samples, sample] });
  const deleteSample = (sampleId: string) => {
    const sample = aggregate.samples.find((entry) => entry.id === sampleId);
    if (!sample || !window.confirm(`حذف سجل العينة ${sample.sampleNo} وأحداث الحيازة المرتبطة؟`)) return;
    const next = structuredClone(aggregate);
    next.samples = next.samples.filter((entry) => entry.id !== sampleId);
    next.custodyEvents = next.custodyEvents.filter((entry) => entry.sampleId !== sampleId);
    next.laboratoryResults = next.laboratoryResults.map((result) => result.sampleId === sampleId ? { ...result, sampleId: null } : result);
    changeAggregate(next);
  };
  const addCustodyEvent = (event: CustodyEvent) => changeAggregate({ ...aggregate, custodyEvents: [...aggregate.custodyEvents, event] });
  const deleteCustodyEvent = (id: string) => {
    if (!window.confirm('حذف حدث سلسلة الحيازة؟')) return;
    changeAggregate({ ...aggregate, custodyEvents: aggregate.custodyEvents.filter((event) => event.id !== id) });
  };
  const sampleCollectedChange = (itemId: string, collected: boolean) => changeAggregate({ ...aggregate, itemInspections: aggregate.itemInspections.map((entry) => entry.itemId === itemId ? { ...entry, sampleCollected: collected } : entry) });

  const handleIssueRelease = async () => {
    try {
      if (dirty) {
        setSaveState('saving');
        await enqueueSave(aggregate);
        setDirty(false);
      }
      await issueLocalRelease(aggregate.shipment.id);
      const refreshed = await getAggregate(aggregate.shipment.id);
      if (refreshed) setAggregate(refreshed);
      setSaveState('saved');
      setDirty(false);
      props.notify('تم حفظ سجل الإفراج المحلي في IndexedDB. لا يمثل اعتماداً رسمياً.', 'success');
      props.onChanged();
    } catch (cause) {
      const text = cause instanceof Error ? cause.message : 'تعذر حفظ سجل الإفراج المحلي.';
      props.notify(text, 'error');
      throw cause;
    }
  };

  const handleIssuePermit = async (input: { itemId: string; destination: string; quantity: number; purpose: string }): Promise<boolean> => {
    try {
      await issueLocalPermit(aggregate.shipment.id, input);
      const refreshed = await getAggregate(aggregate.shipment.id);
      if (refreshed) setAggregate(refreshed);
      props.onChanged();
      return true;
    } catch (cause) {
      props.notify(cause instanceof Error ? cause.message : 'تعذر إنشاء التصريح المحلي.', 'error');
      return false;
    }
  };

  const handleBack = async () => {
    if (dirty) {
      setSaveState('saving');
      try {
        await enqueueSave(latestRef.current);
        setDirty(false);
        setSaveState('saved');
      } catch (cause) {
        const text = cause instanceof Error ? cause.message : 'تعذر حفظ التغييرات.';
        setSaveState('error');
        setSaveError(text);
        if (!window.confirm(`فشل الحفظ: ${text}\nهل تريد المغادرة على أي حال؟`)) return;
      }
    }
    props.onBack();
  };

  return (
    <div className="workflow-shell">
      <WorkflowHeader aggregate={aggregate} activeStage={activeStage} saveState={saveState} onBack={() => void handleBack()} onStage={setActiveStage} readOnly={readOnly} />
      {saveState === 'error' && <div className="save-error-banner" role="alert"><AlertTriangle size={17} /><span>{saveError || 'تعذر حفظ التغييرات محلياً.'}</span><Button size="sm" variant="secondary" onClick={retrySave}>إعادة المحاولة</Button></div>}
      {activeStage === 1 && <StageOne aggregate={aggregate} readOnly={readOnly} errors={validationErrors} onShipmentChange={updateShipment} onDepartmentChange={changeDepartment} onAddContainer={addContainer} onUpdateContainer={updateContainer} onDeleteContainer={deleteContainer} onAddItem={addItem} onUpdateItem={updateItem} onDeleteItem={deleteItem} onAddDocument={addDocument} onDeleteDocument={deleteDocument} onImport={props.onImport} onTemplate={props.onTemplate} onExport={() => props.onExport(aggregate)} onComplete={() => handleComplete(1)} />}
      {readOnly && activeStage > 1 && activeStage < 5 && <div className="workflow-read-only-note"><Notice tone="warning" title="عرض للقراءة فقط">تم إنشاء سجل الإفراج المحلي؛ لا يمكن تعديل بيانات المراحل السابقة.</Notice></div>}
      {activeStage === 2 && <fieldset disabled={readOnly} className="workflow-stage-fieldset" aria-label="حقول التفتيش الميداني"><StageTwo aggregate={aggregate} errors={validationErrors} onFieldChange={updateFieldInspection} onContainerCheckChange={updateContainerCheck} onItemCheckChange={updateItemCheck} onComplete={() => handleComplete(2)} /></fieldset>}
      {activeStage === 3 && <fieldset disabled={readOnly} className="workflow-stage-fieldset" aria-label="حقول معاينة الوصول"><StageThree aggregate={aggregate} errors={validationErrors} onWarehouseChange={updateWarehouse} onComplete={() => handleComplete(3)} /></fieldset>}
      {activeStage === 4 && <fieldset disabled={readOnly} className="workflow-stage-fieldset" aria-label="حقول المختبر والفحص الفني"><StageFour aggregate={aggregate} errors={validationErrors} onLabChange={updateLab} onAddSample={addSample} onDeleteSample={deleteSample} onAddCustodyEvent={addCustodyEvent} onDeleteCustodyEvent={deleteCustodyEvent} onSampleCollectedChange={sampleCollectedChange} onComplete={() => handleComplete(4)} /></fieldset>}
      {activeStage === 5 && <StageFive aggregate={aggregate} onIssueRelease={handleIssueRelease} onIssuePermit={handleIssuePermit} notify={props.notify} />}
      <div className="workflow-local-note"><AlertTriangle size={14} /> السجلات على هذا المتصفح فقط. لا تُعد «محفوظة محلياً» مرادفاً لنسخة احتياطية خارجية.</div>
    </div>
  );
}
