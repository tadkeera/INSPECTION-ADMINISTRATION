import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AlertTriangle, BarChart3, Database, Download, FileJson2, Printer, RefreshCw, ShieldCheck, X } from 'lucide-react';
import type { DepartmentId } from '../../domain/types';
import { getDepartmentShortName } from '../../domain/departmentManagement';
import { useDepartmentSettings } from '../departments/useDepartmentSettings';
import { Button, EmptyState, Notice, StatusBadge, WesternNumber } from '../../components/ui';
import { formatDateTime } from '../../utils/format';
import type { ReportDataset, ReportFilterFieldId, ReportFilters, ReportSourceRef, ReportTableName } from './reportTypes';
import { DEFAULT_REPORT_FILTERS } from './reportTypes';
import { ReportFilterValidationError, validateReportFilters } from './reportFilters';
import { reportEngine } from './reportEngine';
import { downloadBlob } from '../../services/csvExport';
import {
  buildReportModule, buildSourceTableRows, getReportProfile, REPORT_MODULES,
  type ReportModuleId, type ReportModuleModel,
} from './reportCatalog';
import {
  buildDefaultReportExportEntries, buildReportAnalysisJsonBlob, buildReportCsvBlob,
  createReportExportEntry, makeAllModulesReportCsvFilename, makeAllModulesReportJsonFilename,
  makeFilteredReportCsvFilename, type ReportExportEntry,
} from './reportExports';
import ReportFiltersPanel from './ReportFiltersPanel';
import ReportSection from './ReportSection';
import ReportTracePanel from './ReportTracePanel';
import ReportCharts from './ReportCharts';
import ReportPrintView from './ReportPrintView';

interface ReportsCenterProps {
  initialModule?: ReportModuleId;
  active?: boolean;
  onOpenShipment: (shipmentId: string) => void;
}

interface TraceSelection {
  refs: readonly ReportSourceRef[];
  title: string;
  departmentScope?: DepartmentId;
}

interface PrintRequest {
  entries: readonly ReportExportEntry[];
  snapshotCapturedAt: string;
  generatedAt: string;
  scope: 'current' | 'all';
}

const GROUP_LABELS = {
  overview: 'النظرة العامة',
  workflow: 'تقارير المراحل',
  departments: 'تقارير الأقسام الأربعة',
  governance: 'التدقيق والاستيراد',
  integrity: 'سلامة البيانات',
} as const;

function formatSnapshotDate(value: string): string {
  return formatDateTime(value, value);
}

function departmentScopeFor(moduleId: ReportModuleId): DepartmentId | undefined {
  return REPORT_MODULES.find((module) => module.id === moduleId)?.department;
}

export default function ReportsCenter({ initialModule = 'executive', active = true, onOpenShipment }: ReportsCenterProps) {
  const departmentSettings = useDepartmentSettings();
  const [moduleId, setModuleId] = useState<ReportModuleId>(initialModule);
  const [dataset, setDataset] = useState<ReportDataset | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [filterError, setFilterError] = useState('');
  const [draftFilters, setDraftFilters] = useState<ReportFilters>(DEFAULT_REPORT_FILTERS);
  const [appliedFilters, setAppliedFilters] = useState<ReportFilters>(DEFAULT_REPORT_FILTERS);
  const [trace, setTrace] = useState<TraceSelection | null>(null);
  const tracePanelAnchorRef = useRef<HTMLDivElement>(null);
  const [tableViewer, setTableViewer] = useState<{ table: ReportTableName; title: string } | null>(null);
  const [tableLimit, setTableLimit] = useState(50);
  const [exportMessage, setExportMessage] = useState('');
  const [exportError, setExportError] = useState('');
  const [printRequest, setPrintRequest] = useState<PrintRequest | null>(null);

  useEffect(() => {
    setModuleId(initialModule);
    setDraftFilters(DEFAULT_REPORT_FILTERS);
    setAppliedFilters(DEFAULT_REPORT_FILTERS);
    setFilterError('');
    setTrace(null);
    setTableViewer(null);
  }, [initialModule]);

  const loadDataset = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      const next = await reportEngine.loadDataset();
      setDataset(next);
    } catch (cause) {
      setLoadError(cause instanceof Error ? cause.message : 'تعذرت قراءة بيانات التقارير المحلية.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { if (active) void loadDataset(); }, [active, loadDataset]);

  useEffect(() => {
    if (trace) tracePanelAnchorRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
  }, [trace]);

  useEffect(() => {
    if (!printRequest) return undefined;
    if (typeof window.print !== 'function') {
      setExportError('الطباعة غير متاحة في هذا المتصفح.');
      setPrintRequest(null);
      return undefined;
    }
    const closePrintView = () => setPrintRequest(null);
    window.addEventListener('afterprint', closePrintView);
    const frameId = window.requestAnimationFrame(() => window.print());
    return () => {
      window.cancelAnimationFrame(frameId);
      window.removeEventListener('afterprint', closePrintView);
    };
  }, [printRequest]);

  useEffect(() => {
    setDraftFilters(DEFAULT_REPORT_FILTERS);
    setAppliedFilters(DEFAULT_REPORT_FILTERS);
    setFilterError('');
    setTrace(null);
    setTableViewer(null);
    setTableLimit(50);
  }, [moduleId]);

  const profileId = getReportProfile(moduleId);
  const departmentScope = departmentScopeFor(moduleId);
  const model: ReportModuleModel | null = useMemo(() => {
    if (!dataset) return null;
    return buildReportModule(dataset, moduleId, appliedFilters);
  }, [dataset, moduleId, appliedFilters, departmentSettings]);

  const tableRows = useMemo(() => {
    if (!dataset || !tableViewer) return [];
    return buildSourceTableRows(dataset, tableViewer.table);
  }, [dataset, tableViewer]);

  const handleExportFilteredCsv = () => {
    if (!dataset || !model) return;
    try {
      const entry = createReportExportEntry(model, appliedFilters);
      const blob = buildReportCsvBlob([entry], dataset.capturedAt, 'نتائج الوحدة الحالية مع المرشحات المطبقة');
      downloadBlob(blob, makeFilteredReportCsvFilename(moduleId, appliedFilters));
      setExportError('');
      setExportMessage('بدأ تنزيل CSV للوحدة الحالية؛ يتضمن المرشحات المطبقة ومراجع المصدر.');
    } catch (cause) {
      setExportMessage('');
      setExportError(cause instanceof Error ? cause.message : 'تعذر إنشاء CSV للنتائج الحالية.');
    }
  };

  const handleExportAllCsv = () => {
    if (!dataset) return;
    try {
      const entries = buildDefaultReportExportEntries(dataset);
      downloadBlob(buildReportCsvBlob(entries, dataset.capturedAt, 'التقرير الشامل — 13 وحدة بمرشحاتها الافتراضية'), makeAllModulesReportCsvFilename());
      setExportError('');
      setExportMessage('بدأ تنزيل CSV شامل للوحدات الثلاث عشرة؛ لكل وحدة ملف المرشحات الافتراضي الخاص بها.');
    } catch (cause) {
      setExportMessage('');
      setExportError(cause instanceof Error ? cause.message : 'تعذر إنشاء CSV الشامل.');
    }
  };

  const handleExportAllJson = () => {
    if (!dataset) return;
    try {
      const entries = buildDefaultReportExportEntries(dataset);
      downloadBlob(buildReportAnalysisJsonBlob(entries, dataset.capturedAt), makeAllModulesReportJsonFilename());
      setExportError('');
      setExportMessage('بدأ تنزيل JSON تحليلي للوحدات الثلاث عشرة؛ هذا الملف ليس نسخة احتياطية.');
    } catch (cause) {
      setExportMessage('');
      setExportError(cause instanceof Error ? cause.message : 'تعذر إنشاء JSON التحليلي.');
    }
  };

  const beginPrint = (entries: readonly ReportExportEntry[], scope: PrintRequest['scope']) => {
    if (!dataset) return;
    setExportError('');
    setExportMessage('');
    setPrintRequest({ entries, snapshotCapturedAt: dataset.capturedAt, generatedAt: new Date().toISOString(), scope });
  };

  const handlePrintCurrent = () => {
    if (!model) return;
    beginPrint([createReportExportEntry(model, appliedFilters)], 'current');
  };

  const handlePrintAll = () => {
    if (!dataset) return;
    try {
      beginPrint(buildDefaultReportExportEntries(dataset), 'all');
    } catch (cause) {
      setExportError(cause instanceof Error ? cause.message : 'تعذر إعداد التقرير الشامل للطباعة.');
    }
  };

  const handleModuleChange = (next: ReportModuleId) => {
    setModuleId(next);
    setDraftFilters(DEFAULT_REPORT_FILTERS);
    setAppliedFilters(DEFAULT_REPORT_FILTERS);
    setFilterError('');
    setTrace(null);
    setTableViewer(null);
    setTableLimit(50);
  };

  const handleApplyFilters = () => {
    if (!profileId) return;
    try {
      setAppliedFilters(validateReportFilters(draftFilters, profileId));
      setFilterError('');
      setTrace(null);
      setTableViewer(null);
    } catch (cause) {
      setFilterError(cause instanceof ReportFilterValidationError ? cause.message : 'تعذر تطبيق المرشحات.');
    }
  };

  const handleResetFilters = () => {
    setDraftFilters(DEFAULT_REPORT_FILTERS);
    setAppliedFilters(DEFAULT_REPORT_FILTERS);
    setFilterError('');
    setTrace(null);
    setTableViewer(null);
  };

  const handleClearSearch = () => {
    const nextDraft = { ...draftFilters, search: '' };
    const nextApplied = { ...appliedFilters, search: '' };
    setDraftFilters(nextDraft);
    setAppliedFilters(nextApplied);
    setFilterError('');
  };

  const handleRemoveFilter = (field: ReportFilterFieldId) => {
    const reset = (filters: ReportFilters): ReportFilters => {
      switch (field) {
        case 'search': return { ...filters, search: '' };
        case 'dateRange': return { ...filters, dateRange: null };
        case 'department': return { ...filters, department: 'all' };
        case 'workflowStatus': return { ...filters, workflowStatus: 'all' };
        case 'entity': return { ...filters, entity: '' };
        case 'supplier': return { ...filters, supplier: '' };
        case 'countryOfOrigin': return { ...filters, countryOfOrigin: '' };
        case 'portOfDischarge': return { ...filters, portOfDischarge: '' };
        case 'inspector': return { ...filters, inspector: '' };
        case 'inspectionStatus': return { ...filters, inspectionStatus: 'all' };
        case 'sealStatus': return { ...filters, sealStatus: 'all' };
        case 'temperatureStatus': return { ...filters, temperatureStatus: 'all' };
        case 'warehouseContext': return { ...filters, warehouseContext: 'all' };
        case 'receiptStatus': return { ...filters, receiptStatus: 'all' };
        case 'storageStatus': return { ...filters, storageStatus: 'all' };
        case 'laboratoryStatus': return { ...filters, laboratoryStatus: 'all' };
        case 'evaluationType': return { ...filters, evaluationType: 'all' };
        case 'batchNo': return { ...filters, batchNo: '' };
        case 'itemName': return { ...filters, itemName: '' };
        case 'permitDestination': return { ...filters, permitDestination: '' };
        case 'auditEventType': return { ...filters, auditEventType: '' };
        case 'importStatus': return { ...filters, importStatus: 'all' };
      }
    };
    setDraftFilters(reset(draftFilters));
    setAppliedFilters(reset(appliedFilters));
    setFilterError('');
  };

  const handleTrace = (refs: readonly ReportSourceRef[], title: string) => {
    setTrace({ refs, title, ...(departmentScope ? { departmentScope } : {}) });
    setTableViewer(null);
  };

  const handleViewTable = (table: ReportTableName, title: string) => {
    setTableViewer({ table, title });
    setTableLimit(50);
    setTrace(null);
  };

  const groupedModules = useMemo(() => {
    const order = ['overview', 'workflow', 'departments', 'governance', 'integrity'] as const;
    return order.map((group) => ({
      group,
      label: GROUP_LABELS[group],
      modules: REPORT_MODULES.filter((module) => module.group === group).map((module) => ({
        ...module,
        label: module.department ? getDepartmentShortName(departmentSettings, module.department) : module.label,
      })),
    }));
  }, [departmentSettings]);

  return (
    <>
    <main className="app-main reports-app-main">
      <div className="reports-shell">
        <section className="reports-intro-panel">
          <div className="reports-intro-copy">
            <div className="eyebrow"><BarChart3 size={15} /> تقارير محلية · مصدر كل قيمة محفوظ</div>
            <h2>التقارير والتحليلات</h2>
            <p>كتالوج التقارير يعرض سجلات IndexedDB الحقيقية، ويتيح فتح مصادر الأرقام وعلاقاتها. لا تُرسل البيانات إلى خدمة خارجية.</p>
          </div>
          <div className="reports-intro-actions">
            <StatusBadge tone="success" icon={<ShieldCheck size={14} />} label="محلي · بلا مزامنة" />
            <Button variant="secondary" size="sm" onClick={() => void loadDataset()} disabled={loading}><RefreshCw size={15} className={loading ? 'report-refresh-spin' : ''} /> تحديث اللقطة</Button>
          </div>
          <div className="reports-snapshot-meta">
            <span><Database size={14} /> {dataset ? `لقطة قراءة ${formatSnapshotDate(dataset.capturedAt)}` : 'جارٍ قراءة قاعدة البيانات المحلية'}</span>
            {dataset && <span><WesternNumber value={REPORT_MODULES.length} /> وحدات · <WesternNumber value={Object.keys(dataset.tables).length} /> جداول مصدر</span>}
          </div>
        </section>

        <Notice tone="info" title="حساب محلي قابل للتتبّع">
          كل رقم يفتح الصفوف التي ساهمت فيه. السجلات اليتيمة تظهر بتنبيه علاقة غير سليمة؛ إعدادات التطبيق وملفات Blob لا تُعرض قيمها أو محتواها هنا.
        </Notice>

        <nav className="report-module-nav" aria-label="وحدات التقارير">
          {groupedModules.map(({ group, label, modules }) => (
            <div className={`report-module-group report-group-${group}`} key={group}>
              <span className="report-module-group-label">{label}</span>
              <div className="report-module-group-items">
                {modules.map((module) => (
                  <button
                    key={module.id}
                    type="button"
                    className={`report-module-tab ${moduleId === module.id ? 'is-active' : ''}`}
                    aria-current={moduleId === module.id ? 'page' : undefined}
                    onClick={() => handleModuleChange(module.id)}
                  >{module.label}</button>
                ))}
              </div>
            </div>
          ))}
        </nav>

        {profileId && (
          <ReportFiltersPanel
            key={profileId + (departmentScope ?? '')}
            profileId={profileId}
            draft={draftFilters}
            applied={appliedFilters}
            hideDepartment={Boolean(departmentScope)}
            onChange={setDraftFilters}
            onApply={handleApplyFilters}
            onReset={handleResetFilters}
            onClearSearch={handleClearSearch}
            onRemoveFilter={handleRemoveFilter}
          />
        )}
        {filterError && <Notice tone="danger" title="لم تُطبق المرشحات">{filterError}</Notice>}
        {!profileId && <div className="report-filter-note"><Database size={15} /> عرض مصدر وسلامة البيانات دون مرشحات؛ اختر جدولاً لعرض سجلاته الفعلية.</div>}

        <section className="report-export-panel" aria-labelledby="report-export-title">
          <div className="report-export-panel-copy">
            <div className="eyebrow"><Download size={14} /> تصدير وطباعة محليان</div>
            <h3 id="report-export-title">مخرجات التقارير</h3>
            <p>CSV للوحدة الحالية يحترم المرشحات المطبقة. التقرير الشامل يبني كل وحدة على حدة بملف مرشحها الافتراضي.</p>
          </div>
          <div className="report-export-actions">
            <Button variant="secondary" size="sm" onClick={handleExportFilteredCsv} disabled={!dataset || !model || loading}><Download size={15} /> CSV النتائج الحالية</Button>
            <Button variant="secondary" size="sm" onClick={handlePrintCurrent} disabled={!dataset || !model || loading}><Printer size={15} /> طباعة الوحدة الحالية</Button>
            <Button variant="primary" size="sm" onClick={handleExportAllCsv} disabled={!dataset || loading}><Download size={15} /> CSV الوحدات الـ13</Button>
            <Button variant="secondary" size="sm" onClick={handlePrintAll} disabled={!dataset || loading}><Printer size={15} /> طباعة التقرير الشامل</Button>
            <Button variant="quiet" size="sm" onClick={handleExportAllJson} disabled={!dataset || loading}><FileJson2 size={15} /> JSON تحليلي شامل</Button>
          </div>
          <Notice tone="info" title="حدود التصدير والخصوصية">
            مخرجات التقارير تحليلية فقط وليست نسخة احتياطية. بيانات الإفراج والتصاريح محلية غير رسمية؛ لا يُصدّر محتوى Blob أو قيم إعدادات التطبيق. يُسجّل كل صف CSV مراجع مصادره ومرشحات الوحدة.
          </Notice>
          {exportMessage && <Notice tone="success" title="تم إعداد المخرج">{exportMessage}</Notice>}
          {exportError && <Notice tone="danger" title="تعذر إعداد المخرج">{exportError}</Notice>}
        </section>

        {loadError && <Notice tone="danger" title="تعذر تحميل التقارير"><span>{loadError}</span><Button size="sm" variant="secondary" onClick={() => void loadDataset()}>إعادة المحاولة</Button></Notice>}
        {loading && !dataset ? <div className="loading-block" role="status"><span className="spinner" /> جارٍ قراءة جداول IndexedDB المحلية…</div> : !dataset ? (
          <EmptyState icon={<AlertTriangle size={28} />} title="لا توجد لقطة تقارير متاحة" description="تحقق من توفر التخزين المحلي ثم أعد المحاولة." actions={<Button onClick={() => void loadDataset()}><RefreshCw size={15} /> إعادة القراءة</Button>} />
        ) : model ? (
          <>
            <section className="report-module-heading"><div><h2>{model.title}</h2><p>{model.description}</p></div><StatusBadge tone="info" label="نتائج من اللقطة الحالية" /></section>
            {tableViewer && (
              <SectionCardShell
                title={`سجلات جدول ${tableViewer.title}`}
                count={tableRows.length}
                onClose={() => setTableViewer(null)}
              >
                <ReportSection
                  section={{ id: `source-table-${tableViewer.table}`, title: tableViewer.title, description: `المصدر ${tableViewer.table} · عرض صفوف الجدول كما حُفظت، مع مراجعها وعلاقاتها.`, rows: tableRows.slice(0, tableLimit), emptyMessage: 'لا توجد سجلات في هذا الجدول ضمن اللقطة الحالية.' }}
                  onTrace={handleTrace}
                  onViewTable={handleViewTable}
                />
                {tableLimit < tableRows.length && <div className="report-table-pagination"><Button variant="secondary" size="sm" onClick={() => setTableLimit((limit) => Math.min(limit + 50, tableRows.length))}>عرض 50 سجلاً إضافياً</Button><span>المعروض <WesternNumber value={Math.min(tableLimit, tableRows.length)} /> من <WesternNumber value={tableRows.length} /></span></div>}
              </SectionCardShell>
            )}
            <ReportCharts model={model} onTrace={handleTrace} />
            <div className="report-sections-list">
              {model.sections.map((section) => <ReportSection key={section.id} section={section} onTrace={handleTrace} onViewTable={handleViewTable} />)}
            </div>
            <footer className="report-center-footer"><Database size={14} /> لا تُحفظ نتائج أو مجاميع تقارير في قاعدة الأعمال؛ أُنشئت من اللقطة الحالية فقط.</footer>
          </>
        ) : null}

        {trace && dataset && (
          <div ref={tracePanelAnchorRef} className="report-trace-anchor">
            <ReportTracePanel dataset={dataset} refs={trace.refs} title={trace.title} departmentScope={trace.departmentScope} onClose={() => setTrace(null)} onOpenShipment={onOpenShipment} />
          </div>
        )}
      </div>
    </main>
    {printRequest && <ReportPrintView entries={printRequest.entries} capturedAt={printRequest.snapshotCapturedAt} generatedAt={printRequest.generatedAt} scope={printRequest.scope} />}
    </>
  );
}

function SectionCardShell({ title, count, onClose, children }: { title: string; count: number; onClose: () => void; children: ReactNode }) {
  return (
    <section className="report-table-viewer" aria-label={title}>
      <header><div><h3>{title}</h3><p><WesternNumber value={count} /> سجل في جدول المصدر</p></div><Button variant="quiet" size="sm" onClick={onClose}>إغلاق <X size={15} /></Button></header>
      {children}
    </section>
  );
}
