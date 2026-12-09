import { useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  Archive, ArrowLeft, ClipboardCheck, Download, FileDown, FileUp, FolderOpen,
  Package, Plus, RotateCcw, Search, ShieldAlert, Trash2, Truck, DatabaseBackup,
} from 'lucide-react';
import type { DepartmentId, ShipmentRecord, WorkflowStatus } from '../../domain/types';
import { DEPARTMENTS, DEPARTMENT_IDS } from '../../domain/departments';
import { getActiveDepartmentIds, getDepartmentDisplayName, getDepartmentShortName } from '../../domain/departmentManagement';
import { useDepartmentSettings } from '../departments/useDepartmentSettings';
import { Button, EmptyState, Notice, SectionCard, StatusBadge, WesternNumber } from '../../components/ui';
import { formatDate, formatNumber } from '../../utils/format';

export interface DashboardStats {
  totalShipments: number;
  totalItems: number;
  inProgress: number;
  locallyReleased: number;
  byDepartment: Record<DepartmentId, number>;
}

interface DashboardProps {
  shipments: ShipmentRecord[];
  stats: DashboardStats;
  loading: boolean;
  onNew: () => void;
  onImport: () => void;
  onBackup: () => void;
  onRestore: () => void;
  onExport: (ids: string[]) => void;
  onTemplate: (department: DepartmentId) => void;
  onOpen: (id: string) => void;
  onDelete: (shipment: ShipmentRecord) => void;
}

function statusLabel(status: WorkflowStatus): string {
  switch (status) {
    case 'draft': return 'مسودة';
    case 'registration_complete': return 'التسجيل مكتمل';
    case 'field_complete': return 'التفتيش الميداني مكتمل';
    case 'warehouse_complete': return 'معاينة الوصول مكتملة';
    case 'laboratory_complete': return 'الفحص الفني مكتمل';
    case 'released_local': return 'سجل إفراج محلي';
    case 'archived_local': return 'مؤرشفة محلياً';
  }
}

function statusTone(status: WorkflowStatus) {
  if (status === 'released_local' || status === 'archived_local') return 'success' as const;
  if (status === 'draft') return 'neutral' as const;
  return 'info' as const;
}

function displayUpdatedDate(value: string): string {
  return value ? formatDate(value, value) : '—';
}

export default function Dashboard(props: DashboardProps) {
  const settings = useDepartmentSettings();
  const activeDepartmentIds = getActiveDepartmentIds(settings);
  const canCreateNew = activeDepartmentIds.length > 0;
  const [query, setQuery] = useState('');
  const [department, setDepartment] = useState<DepartmentId | 'all'>('all');
  const [status, setStatus] = useState<WorkflowStatus | 'all'>('all');
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<string[]>([]);
  const pageSize = 15;

  const filtered = useMemo(() => {
    const q = query.trim().toLocaleLowerCase('ar');
    return props.shipments.filter((shipment) => {
      const matchesText = !q || [shipment.localReference, shipment.externalReference, shipment.entityName, shipment.supplierName]
        .some((value) => value.toLocaleLowerCase('ar').includes(q));
      return matchesText && (department === 'all' || shipment.department === department) && (status === 'all' || shipment.workflowStatus === status);
    });
  }, [props.shipments, query, department, status]);
  const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize));
  const currentPage = Math.min(page, pageCount);
  const pageRows = filtered.slice((currentPage - 1) * pageSize, currentPage * pageSize);
  const allVisibleSelected = pageRows.length > 0 && pageRows.every((row) => selected.includes(row.id));
  const hasActiveFilters = Boolean(query.trim()) || department !== 'all' || status !== 'all';

  useEffect(() => {
    setPage((current) => Math.min(current, pageCount));
  }, [pageCount]);

  useEffect(() => {
    const existingIds = new Set(props.shipments.map((shipment) => shipment.id));
    setSelected((current) => {
      const remaining = current.filter((id) => existingIds.has(id));
      return remaining.length === current.length ? current : remaining;
    });
  }, [props.shipments]);

  const toggleRow = (id: string) => setSelected((current) => current.includes(id) ? current.filter((value) => value !== id) : [...current, id]);
  const togglePage = () => setSelected((current) => allVisibleSelected
    ? current.filter((id) => !pageRows.some((row) => row.id === id))
    : [...new Set([...current, ...pageRows.map((row) => row.id)])]);
  const resetFilters = () => {
    setQuery('');
    setDepartment('all');
    setStatus('all');
    setPage(1);
  };

  return (
    <div className="dashboard-shell">
      <section className="hero-panel">
        <div className="hero-copy">
          <div className="eyebrow"><ShieldAlert size={15} /> إدارة محلية · تعمل دون اتصال</div>
          <h2>منظومة الرقابة والتفتيش الدوائي</h2>
          <p>مسار عمل من خمس مراحل، مع حفظ محلي في هذا المتصفح ونسخ احتياطي خارجي.</p>
          <div className="hero-actions">
            <Button onClick={props.onNew} disabled={!canCreateNew}><Plus size={17} /> معاملة جديدة</Button>
            <Button variant="secondary" onClick={props.onImport} disabled={!canCreateNew}><FileUp size={17} /> استيراد CSV</Button>
          </div>
        </div>
        <div className="hero-watermark" aria-hidden="true"><ClipboardCheck size={82} strokeWidth={1.1} /></div>
        <div className="hero-steps" aria-label="مراحل سير العمل">
          {['التسجيل', 'المنفذ', 'الوصول', 'المختبر', 'الإفراج المحلي'].map((label, index) => (
            <div className="hero-step" key={label}><span><WesternNumber value={index + 1} options={{ useGrouping: false }} /></span><small>{label}</small></div>
          ))}
        </div>
      </section>

      <Notice tone="warning" title="بيانات محلية فقط">
        لا توجد مزامنة أو قاعدة سحابية. قد تُفقد البيانات عند حذف بيانات الموقع أو تغيير الجهاز؛ أنشئ نسخة JSON خارجية واحفظها في مكان آمن.
      </Notice>
      {!canCreateNew && <Notice tone="warning" title="كل الأقسام معطّلة للمعاملات الجديدة">السجلات التاريخية ما تزال متاحة. أعد تفعيل قسم من «إدارة الأقسام» قبل إنشاء معاملة أو استيراد CSV.</Notice>}

      <section className="dashboard-overview" aria-labelledby="dashboard-overview-title" aria-busy={props.loading}>
        <div className="dashboard-section-intro">
          <div>
            <h2 id="dashboard-overview-title">ملخص السجلات المحلية</h2>
            <p>الأعداد التالية من آخر قراءة فعلية لقاعدة IndexedDB في هذا المتصفح.</p>
          </div>
          <StatusBadge tone="info" icon={<DatabaseBackup size={14} />} label="بيانات هذا الجهاز" />
        </div>
        <div className="metrics-grid">
          <MetricCard loading={props.loading} title="المعاملات المسجلة" value={props.stats.totalShipments} icon={<FolderOpen size={19} />} tone="blue" />
          <MetricCard loading={props.loading} title="الأصناف والتشغيلات" value={props.stats.totalItems} icon={<Package size={19} />} tone="teal" />
          <MetricCard loading={props.loading} title="قيد الإجراء" value={props.stats.inProgress} icon={<Truck size={19} />} tone="amber" />
          <MetricCard loading={props.loading} title="سجلات إفراج محلية" value={props.stats.locallyReleased} icon={<Archive size={19} />} tone="green" />
        </div>
      </section>

      <SectionCard
        id="transactions-section"
        title="المعاملات المحلية"
        description="السجلات المحفوظة فعلياً في IndexedDB لهذا المتصفح. اختر صفوفاً لتصديرها؛ عند عدم تحديد صف، يشمل CSV كل المعاملات المحلية."
        actions={(
          <div className="toolbar-actions">
            <Button variant="secondary" size="sm" onClick={props.onBackup}><DatabaseBackup size={15} /> نسخة احتياطية</Button>
            <Button variant="secondary" size="sm" onClick={props.onRestore}><Download size={15} /> استعادة</Button>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => props.onExport(selected)}
            >
              <FileDown size={15} /> {selected.length ? `تصدير المحدد (${formatNumber(selected.length)})` : 'تصدير كل المعاملات'}
            </Button>
          </div>
        )}
      >
        <div className="filters-row" role="search" aria-label="البحث وتصفية المعاملات">
          <label className="search-control">
            <Search size={16} aria-hidden="true" />
            <input aria-label="بحث في المعاملات" value={query} onChange={(event) => { setQuery(event.target.value); setPage(1); }} placeholder="ابحث بالمرجع أو الجهة أو المورد" />
          </label>
          <select value={department} onChange={(event) => { setDepartment(event.target.value as DepartmentId | 'all'); setPage(1); }} aria-label="تصفية حسب القسم">
            <option value="all">كل الأقسام</option>
            {DEPARTMENT_IDS.map((id) => <option key={id} value={id}>{getDepartmentShortName(settings, id)}</option>)}
          </select>
          <select value={status} onChange={(event) => { setStatus(event.target.value as WorkflowStatus | 'all'); setPage(1); }} aria-label="تصفية حسب الحالة">
            <option value="all">كل الحالات</option>
            {(['draft', 'registration_complete', 'field_complete', 'warehouse_complete', 'laboratory_complete', 'released_local', 'archived_local'] as WorkflowStatus[]).map((value) => <option key={value} value={value}>{statusLabel(value)}</option>)}
          </select>
        </div>

        {props.loading ? (
          <div className="loading-block" role="status"><span className="spinner" /> جارٍ قراءة قاعدة البيانات المحلية…</div>
        ) : props.shipments.length === 0 ? (
          <EmptyState
            icon={<FolderOpen size={30} />}
            title="لا توجد معاملات مسجلة حتى الآن"
            description="قاعدة الأعمال تبدأ فارغة. أنشئ أول مسودة يدوياً أو استورد ملف CSV موثوقاً."
            actions={(
              <>
                <Button onClick={props.onNew}><Plus size={16} /> إنشاء معاملة</Button>
                <Button variant="secondary" onClick={props.onImport}><FileUp size={16} /> استيراد CSV</Button>
                <TemplatePicker onTemplate={props.onTemplate} />
              </>
            )}
          />
        ) : filtered.length === 0 ? (
          <EmptyState
            className="empty-filter-state"
            icon={<Search size={27} />}
            title="لا توجد نتائج مطابقة للفلاتر الحالية"
            description="جرّب عبارة بحث أو حالة أو قسماً آخر. مسح الفلاتر يعيد عرض السجلات المحفوظة محلياً دون تغييرها."
            actions={hasActiveFilters ? <Button variant="secondary" onClick={resetFilters}><RotateCcw size={15} /> مسح الفلاتر</Button> : undefined}
          />
        ) : (
          <>
            <div className="table-scroll">
              <table className="records-table">
                <thead><tr>
                  <th className="check-cell"><input type="checkbox" checked={allVisibleSelected} onChange={togglePage} aria-label="تحديد الصفوف الظاهرة" /></th>
                  <th>المرجع المحلي</th><th>الجهة / المورد</th><th>القسم</th><th>الحالة</th><th>آخر تحديث</th><th>الإجراء</th>
                </tr></thead>
                <tbody>
                  {pageRows.map((shipment) => (
                    <tr key={shipment.id} className={selected.includes(shipment.id) ? 'is-selected' : undefined}>
                      <td className="check-cell"><input type="checkbox" checked={selected.includes(shipment.id)} onChange={() => toggleRow(shipment.id)} aria-label={`تحديد ${shipment.localReference}`} /></td>
                      <td><strong className="mono">{shipment.localReference}</strong><small className="cell-sub">{shipment.externalReference || 'لا يوجد مرجع خارجي'}</small></td>
                      <td><strong>{shipment.entityName || 'جهة غير مسماة'}</strong><small className="cell-sub">{shipment.supplierName || '—'}</small></td>
                      <td><span className={`dept-chip dept-${DEPARTMENTS[shipment.department].color}`}>{getDepartmentShortName(settings, shipment.department)}</span></td>
                      <td><StatusBadge compact tone={statusTone(shipment.workflowStatus)} label={statusLabel(shipment.workflowStatus)} /></td>
                      <td>{displayUpdatedDate(shipment.updatedAt)}</td>
                      <td><div className="row-actions">
                        <Button size="sm" variant="secondary" onClick={() => props.onOpen(shipment.id)}>فتح <ArrowLeft size={14} /></Button>
                        <button className="icon-button danger-icon" type="button" onClick={() => props.onDelete(shipment)} aria-label={`حذف المعاملة ${shipment.localReference}`} title={`حذف المعاملة ${shipment.localReference}`}><Trash2 size={16} /></button>
                      </div></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="table-footer">
              <span aria-live="polite" aria-atomic="true"><WesternNumber value={filtered.length} /> معاملة · صفحة <WesternNumber value={currentPage} options={{ useGrouping: false }} /> من <WesternNumber value={pageCount} options={{ useGrouping: false }} /></span>
              <div className="pagination-controls" aria-label="التنقل بين صفحات المعاملات">
                <Button size="sm" variant="quiet" disabled={currentPage <= 1} onClick={() => setPage((current) => Math.max(1, current - 1))}>السابق</Button>
                <Button size="sm" variant="quiet" disabled={currentPage >= pageCount} onClick={() => setPage((current) => Math.min(pageCount, current + 1))}>التالي</Button>
              </div>
            </div>
          </>
        )}
      </SectionCard>

      <SectionCard title="الأقسام المتخصصة" description="الأقسام الأربعة محفوظة في التطبيق؛ الأعداد تظهر بعد اكتمال قراءة قاعدة البيانات المحلية.">
        <div className="department-summary-grid" aria-busy={props.loading}>
          {DEPARTMENT_IDS.map((id) => (
            <div className={`department-summary dept-border-${DEPARTMENTS[id].color}`} key={id}>
              <div><strong>{getDepartmentShortName(settings, id)}</strong><small>{getDepartmentDisplayName(settings, id)}</small></div>
              <span aria-label={props.loading ? `جارٍ تحميل عدد معاملات ${getDepartmentShortName(settings, id)}` : `${formatNumber(props.stats.byDepartment[id] ?? 0)} معاملة`}>
                {props.loading ? '—' : <WesternNumber value={props.stats.byDepartment[id] ?? 0} />}
              </span>
            </div>
          ))}
        </div>
      </SectionCard>
    </div>
  );
}

function MetricCard({ title, value, icon, tone, loading }: { title: string; value: number; icon: ReactNode; tone: string; loading: boolean }) {
  return (
    <div className={`metric-card metric-${tone} ${loading ? 'metric-loading' : ''}`}>
      <div className="metric-icon" aria-hidden="true">{icon}</div>
      <div>
        <span>{title}</span>
        <strong aria-label={loading ? `جارٍ تحميل ${title}` : `${formatNumber(value)} ${title}`} aria-live="polite" aria-atomic="true">
          {loading ? '—' : <WesternNumber value={value} />}
        </strong>
      </div>
    </div>
  );
}

function TemplatePicker({ onTemplate }: { onTemplate: (department: DepartmentId) => void }) {
  const settings = useDepartmentSettings();
  const [selected, setSelected] = useState<DepartmentId>('medicines');
  return <div className="template-picker"><select value={selected} onChange={(event) => setSelected(event.target.value as DepartmentId)} aria-label="اختر قالب CSV">{DEPARTMENT_IDS.map((id) => <option key={id} value={id}>قالب {getDepartmentShortName(settings, id)}</option>)}</select><Button variant="quiet" onClick={() => onTemplate(selected)}><Download size={15} /> قالب عناوين فقط</Button></div>;
}
