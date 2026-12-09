import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { CheckCircle2, Info, RefreshCw, ShieldAlert } from 'lucide-react';
import Dashboard, { type DashboardStats } from './features/dashboard/Dashboard';
import NewShipmentModal from './features/dashboard/NewShipmentModal';
import DepartmentManagementPage from './features/departments/DepartmentManagementPage';
import { useDepartmentSettings } from './features/departments/useDepartmentSettings';
import BackupRestoreModal from './features/dashboard/BackupRestoreModal';
import DataToolsModal from './features/dashboard/DataToolsModal';
import PrivacyModal from './features/dashboard/PrivacyModal';
import UpdateModal from './features/dashboard/UpdateModal';
import AppShell from './components/AppShell';
import type { AppNavigationKey } from './components/AppSidebar';
import CsvImportModal from './features/csv/CsvImportModal';
import WorkflowPage from './features/workflow/WorkflowPage';
import type { ReportModuleId } from './features/reports/reportCatalog';
import { getActiveDepartmentIds, getDepartmentShortName, isDepartmentEnabled, type DepartmentManagementSettings } from './domain/departmentManagement';
import { createEmptyAggregate } from './domain/createAggregate';
import type { DepartmentId, ShipmentAggregate, ShipmentRecord } from './domain/types';
import { loadDepartmentManagementSettings, saveDepartmentManagementSettings } from './services/departmentManagement';
import { db } from './db/database';
import { deleteShipment, getAggregate, getLocalIntegritySummary, listShipments, saveAggregate } from './db/repository';
import { buildHeaderOnlyTemplate, buildShipmentExportCsv, downloadBlob, makeExportFileName, makeTemplateFileName } from './services/csvExport';
import { createBackupFile, triggerBackupDownload } from './services/backup';
import { registerServiceWorker } from './pwa/registerServiceWorker';
import type { PwaUpdateCallback } from './pwa/registerServiceWorker';
import { formatNumber } from './utils/format';

const ReportsCenter = lazy(() => import('./features/reports/ReportsCenter'));

interface BeforeInstallPrompt extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

type ToastTone = 'success' | 'error' | 'info';
interface ToastState { message: string; tone: ToastTone; }

const initialStats: DashboardStats = {
  totalShipments: 0,
  totalItems: 0,
  inProgress: 0,
  locallyReleased: 0,
  byDepartment: { medicines: 0, medical_supplies: 0, raw_materials: 0, organizations: 0 },
};

export default function App() {
  const [dbReady, setDbReady] = useState(false);
  const [dbError, setDbError] = useState('');
  const [dbLoading, setDbLoading] = useState(true);
  const [shipments, setShipments] = useState<ShipmentRecord[]>([]);
  const [stats, setStats] = useState<DashboardStats>(initialStats);
  const [currentAggregate, setCurrentAggregate] = useState<ShipmentAggregate | null>(null);
  const [view, setView] = useState<'dashboard' | 'workflow' | 'reports' | 'departments'>('dashboard');
  const departmentSettings = useDepartmentSettings();
  const [workflowReturnTo, setWorkflowReturnTo] = useState<'dashboard' | 'reports'>('dashboard');
  const [reportInitialModule, setReportInitialModule] = useState<ReportModuleId>('executive');
  const [reportsMounted, setReportsMounted] = useState(false);
  const [dashboardSection, setDashboardSection] = useState<'overview' | 'transactions'>('overview');
  const [showNew, setShowNew] = useState(false);
  const [showImport, setShowImport] = useState(false);
  const [showImportExport, setShowImportExport] = useState(false);
  const [showBackup, setShowBackup] = useState(false);
  const [showPrivacy, setShowPrivacy] = useState(false);
  const [showUpdate, setShowUpdate] = useState(false);
  const [updateRegistration, setUpdateRegistration] = useState<ServiceWorkerRegistration | null>(null);
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPrompt | null>(null);
  const [isInstalled, setIsInstalled] = useState(false);
  const [online, setOnline] = useState(typeof navigator === 'undefined' ? true : navigator.onLine);
  const [offlineReady, setOfflineReady] = useState(false);
  const [toast, setToast] = useState<ToastState | null>(null);
  const [storagePersistence, setStoragePersistence] = useState<'unknown' | 'granted' | 'not-granted'>('unknown');

  const notify = useCallback((message: string, tone: ToastTone = 'success') => {
    setToast({ message, tone });
    window.setTimeout(() => setToast(null), 5000);
  }, []);

  const openDepartmentManagement = () => {
    setShowNew(false);
    setShowImport(false);
    setCurrentAggregate(null);
    setView('departments');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const openNewShipment = () => {
    if (!getActiveDepartmentIds(departmentSettings).length) {
      notify('فعّل قسماً واحداً على الأقل من صفحة إدارة الأقسام قبل إنشاء معاملة جديدة.', 'error');
      return;
    }
    setShowNew(true);
  };

  const openCsvImport = () => {
    if (!getActiveDepartmentIds(departmentSettings).length) {
      notify('فعّل قسماً واحداً على الأقل من صفحة إدارة الأقسام قبل استيراد معاملة جديدة.', 'error');
      return;
    }
    setShowImport(true);
  };

  const refreshDashboard = useCallback(async () => {
    if (!dbReady) return;
    setDbLoading(true);
    try {
      const [rows, counts] = await Promise.all([listShipments(), getLocalIntegritySummary()]);
      const nextStats: DashboardStats = {
        totalShipments: rows.length,
        totalItems: counts.items,
        inProgress: rows.filter((row) => row.workflowStatus !== 'released_local' && row.workflowStatus !== 'archived_local').length,
        locallyReleased: rows.filter((row) => row.workflowStatus === 'released_local' || row.workflowStatus === 'archived_local').length,
        byDepartment: { medicines: 0, medical_supplies: 0, raw_materials: 0, organizations: 0 },
      };
      for (const row of rows) nextStats.byDepartment[row.department] += 1;
      setShipments(rows);
      setStats(nextStats);
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : 'تعذرت قراءة قاعدة البيانات المحلية.';
      setDbError(message);
    } finally {
      setDbLoading(false);
    }
  }, [dbReady]);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        await db.open();
        await loadDepartmentManagementSettings();
        if (!alive) return;
        setDbReady(true);
        setDbError('');
        try {
          const storage = navigator.storage;
          if (storage?.persisted && storage?.persist) {
            const persisted = await storage.persisted();
            const granted = persisted || await storage.persist();
            if (alive) setStoragePersistence(granted ? 'granted' : 'not-granted');
          } else if (alive) setStoragePersistence('not-granted');
        } catch {
          if (alive) setStoragePersistence('not-granted');
        }
      } catch (cause) {
        if (alive) {
          setDbError(cause instanceof Error ? cause.message : 'IndexedDB غير متاح في هذا المتصفح.');
          setDbReady(false);
        }
      } finally {
        if (alive) setDbLoading(false);
      }
    })();
    return () => { alive = false; };
  }, []);

  useEffect(() => {
    if (dbReady) void refreshDashboard();
  }, [dbReady, refreshDashboard]);

  useEffect(() => {
    const onlineHandler = () => setOnline(true);
    const offlineHandler = () => setOnline(false);
    window.addEventListener('online', onlineHandler);
    window.addEventListener('offline', offlineHandler);
    const standaloneQuery = window.matchMedia('(display-mode: standalone)');
    const updateInstalled = () => setIsInstalled(standaloneQuery.matches || Boolean((navigator as Navigator & { standalone?: boolean }).standalone));
    updateInstalled();
    standaloneQuery.addEventListener?.('change', updateInstalled);
    const installHandler = (event: Event) => {
      event.preventDefault();
      setDeferredPrompt(event as BeforeInstallPrompt);
    };
    window.addEventListener('beforeinstallprompt', installHandler);
    window.addEventListener('appinstalled', () => { setIsInstalled(true); setDeferredPrompt(null); });
    return () => {
      window.removeEventListener('online', onlineHandler);
      window.removeEventListener('offline', offlineHandler);
      standaloneQuery.removeEventListener?.('change', updateInstalled);
      window.removeEventListener('beforeinstallprompt', installHandler);
    };
  }, []);

  useEffect(() => {
    let mounted = true;
    const callback: PwaUpdateCallback = (registration) => { if (mounted) { setUpdateRegistration(registration); setShowUpdate(true); } };
    void registerServiceWorker(callback).then((registration) => {
      if (!mounted || !registration) return;
      const updateOfflineState = () => setOfflineReady(Boolean(navigator.serviceWorker.controller || registration.active?.state === 'activated'));
      updateOfflineState();
      registration.addEventListener('updatefound', updateOfflineState);
      navigator.serviceWorker.addEventListener('controllerchange', updateOfflineState);
    });
    return () => { mounted = false; };
  }, []);

  const installApp = async () => {
    if (!deferredPrompt) return;
    await deferredPrompt.prompt();
    await deferredPrompt.userChoice;
    setDeferredPrompt(null);
  };

  const createShipment = async (department: DepartmentId) => {
    setShowNew(false);
    if (!isDepartmentEnabled(departmentSettings, department)) {
      notify(`القسم «${getDepartmentShortName(departmentSettings, department)}» معطّل للمعاملات الجديدة.`, 'error');
      return;
    }
    try {
      const draft = createEmptyAggregate(department);
      const saved = await saveAggregate(draft);
      setCurrentAggregate(saved);
      setWorkflowReturnTo('dashboard');
      setView('workflow');
      await refreshDashboard();
    } catch (cause) {
      notify(cause instanceof Error ? cause.message : 'تعذر إنشاء المسودة محلياً.', 'error');
    }
  };

  const openShipment = async (shipmentId: string, returnTo: 'dashboard' | 'reports' = 'dashboard') => {
    try {
      const aggregate = await getAggregate(shipmentId);
      if (!aggregate) { notify('المعاملة غير موجودة في قاعدة البيانات المحلية.', 'error'); await refreshDashboard(); return; }
      setCurrentAggregate(aggregate);
      setWorkflowReturnTo(returnTo);
      setView('workflow');
    } catch (cause) {
      notify(cause instanceof Error ? cause.message : 'تعذر فتح المعاملة.', 'error');
    }
  };

  const deleteLocalShipment = async (shipment: ShipmentRecord) => {
    if (!window.confirm(`حذف المعاملة المحلية ${shipment.localReference}؟ ستُحذف معها السجلات المرتبطة والمرفقات، ولا يمكن التراجع عن ذلك.`)) return;
    try {
      await deleteShipment(shipment.id);
      notify('تم حذف المعاملة المحلية وسجلاتها المرتبطة.', 'success');
      await refreshDashboard();
    } catch (cause) {
      notify(cause instanceof Error ? cause.message : 'تعذر حذف المعاملة.', 'error');
    }
  };

  const exportAggregates = async (ids: string[]) => {
    try {
      const selectedRows = ids.length ? shipments.filter((shipment) => ids.includes(shipment.id)) : shipments;
      const aggregates = (await Promise.all(selectedRows.map((shipment) => getAggregate(shipment.id)))).filter((value): value is ShipmentAggregate => Boolean(value));
      if (!aggregates.length) { notify('لا توجد معاملات لتصديرها.', 'info'); return; }
      downloadBlob(buildShipmentExportCsv(aggregates), makeExportFileName());
      notify(`تم إنشاء CSV محلي لـ ${formatNumber(aggregates.length)} معاملة.`, 'success');
    } catch (cause) {
      notify(cause instanceof Error ? cause.message : 'فشل تصدير CSV.', 'error');
    }
  };

  const exportAggregate = (aggregate: ShipmentAggregate) => {
    try {
      downloadBlob(buildShipmentExportCsv([aggregate]), `${aggregate.shipment.localReference}.csv`);
      notify('تم تنزيل CSV للمعاملة الحالية.', 'success');
    } catch (cause) {
      notify(cause instanceof Error ? cause.message : 'فشل التصدير.', 'error');
    }
  };

  const downloadTemplate = (department: DepartmentId) => {
    downloadBlob(buildHeaderOnlyTemplate(department), makeTemplateFileName(department));
    notify(`تم تنزيل قالب العناوين فقط لقسم ${getDepartmentShortName(departmentSettings, department)}.`, 'success');
  };

  const handleSaveDepartmentSettings = async (settings: DepartmentManagementSettings): Promise<void> => {
    await saveDepartmentManagementSettings(settings);
  };

  const createBackup = async () => {
    try {
      const backup = await createBackupFile();
      triggerBackupDownload(backup.filename, backup.blob);
      notify(`تم إنشاء ملف النسخ الاحتياطي الخارجي. يتضمن ${formatNumber(backup.recordCount)} سجلاً تقنياً/محلياً. احفظه خارج الجهاز.`, 'success');
    } catch (cause) {
      notify(cause instanceof Error ? cause.message : 'تعذر إنشاء النسخة الاحتياطية.', 'error');
    }
  };

  const handleImported = async (shipmentId: string) => {
    setShowImport(false);
    await openShipment(shipmentId);
  };

  const handleNavigation = (item: AppNavigationKey) => {
    switch (item) {
      case 'overview':
        setView('dashboard');
        setDashboardSection('overview');
        setCurrentAggregate(null);
        window.scrollTo({ top: 0, behavior: 'smooth' });
        break;
      case 'transactions':
        setView('dashboard');
        setDashboardSection('transactions');
        setCurrentAggregate(null);
        window.setTimeout(() => document.getElementById('transactions-section')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 0);
        break;
      case 'reports':
        setReportInitialModule('executive');
        setReportsMounted(true);
        setView('reports');
        setCurrentAggregate(null);
        window.scrollTo({ top: 0, behavior: 'smooth' });
        break;
      case 'audit':
        setReportInitialModule('audit');
        setReportsMounted(true);
        setView('reports');
        setCurrentAggregate(null);
        window.scrollTo({ top: 0, behavior: 'smooth' });
        break;
      case 'departments':
        openDepartmentManagement();
        break;
      case 'new-transaction':
        openNewShipment();
        break;
      case 'data-tools':
        setShowImportExport(true);
        break;
      case 'backup-restore':
        setShowBackup(true);
        break;
      case 'privacy':
        setShowPrivacy(true);
        break;
      default:
        // Planned or unavailable destinations are rendered disabled in the sidebar.
        break;
    }
  };

  const currentStatus = useMemo(() => {
    if (offlineReady) return 'ready';
    if (import.meta.env.DEV) return 'development';
    return 'checking';
  }, [offlineReady]);

  const workflowBreadcrumbs = currentAggregate ? [
    ...(workflowReturnTo === 'reports'
      ? [{ label: reportInitialModule === 'audit' ? 'سجل النشاط والتدقيق' : 'التقارير والتحليلات', onClick: () => handleNavigation(reportInitialModule === 'audit' ? 'audit' : 'reports') }]
      : [{ label: 'الرئيسية', onClick: () => handleNavigation('overview') }, { label: 'جميع المعاملات', onClick: () => handleNavigation('transactions') }]),
  ] : [];
  const dashboardBreadcrumbs = dashboardSection === 'transactions'
    ? [{ label: 'الرئيسية', onClick: () => handleNavigation('overview') }]
    : [];
  const pageTitle = view === 'workflow'
    ? 'تفاصيل المعاملة'
    : view === 'reports' ? (reportInitialModule === 'audit' ? 'سجل النشاط والتدقيق' : 'التقارير والتحليلات')
      : view === 'departments' ? 'إدارة الأقسام'
        : dashboardSection === 'transactions' ? 'جميع المعاملات' : 'لوحة المتابعة';

  return (
    <AppShell
      activeItem={view === 'workflow' ? 'transactions' : view === 'reports' ? (reportInitialModule === 'audit' ? 'audit' : 'reports') : view === 'departments' ? 'departments' : dashboardSection}
      title={pageTitle}
      breadcrumbs={view === 'workflow' ? workflowBreadcrumbs : dashboardBreadcrumbs}
      online={online}
      pwaStatus={currentStatus}
      canInstall={Boolean(deferredPrompt)}
      installed={isInstalled}
      updateAvailable={Boolean(updateRegistration)}
      onInstall={() => void installApp()}
      onUpdate={() => setShowUpdate(true)}
      onNavigate={handleNavigation}
    >
      {dbError && !dbReady ? <main className="storage-error-page"><div className="error-symbol"><ShieldAlert size={32} /></div><h2>التخزين المحلي غير متاح</h2><p>{dbError}</p><p>لا يستخدم التطبيق localStorage كبديل لقاعدة البيانات. جرّب متصفحاً يدعم IndexedDB وعلى HTTPS أو localhost.</p><button className="btn btn-secondary" type="button" onClick={() => window.location.reload()}><RefreshCw size={15} /> إعادة المحاولة</button></main> : dbLoading && !dbReady ? <main className="startup-loading"><span className="spinner" /> جارٍ تهيئة قاعدة IndexedDB المحلية…</main> : (
        <>
          {view === 'departments' && (
            <DepartmentManagementPage
              onSaveSettings={handleSaveDepartmentSettings}
              onCreateTransaction={() => { setView('dashboard'); setDashboardSection('overview'); openNewShipment(); }}
              notify={notify}
            />
          )}
          {view === 'workflow' && currentAggregate && (
            <WorkflowPage
              key={currentAggregate.shipment.id}
              initialAggregate={currentAggregate}
              onBack={() => { setView(workflowReturnTo); setCurrentAggregate(null); void refreshDashboard(); }}
              onChanged={() => void refreshDashboard()}
              notify={notify}
              onImport={openCsvImport}
              onTemplate={() => downloadTemplate(currentAggregate.shipment.department)}
              onExport={exportAggregate}
            />
          )}
          {reportsMounted && (
            <div hidden={view !== 'reports'}>
              <Suspense fallback={<main className="app-main"><div className="loading-block" role="status"><span className="spinner" /> جارٍ تحميل واجهة التقارير المحلية…</div></main>}>
                <ReportsCenter active={view === 'reports'} initialModule={reportInitialModule} onOpenShipment={(shipmentId) => void openShipment(shipmentId, 'reports')} />
              </Suspense>
            </div>
          )}
          {(view === 'dashboard' || (view === 'workflow' && !currentAggregate)) && (
            <main className="app-main">
              <Dashboard
                shipments={shipments}
                stats={stats}
                loading={dbLoading}
                onNew={openNewShipment}
                onImport={openCsvImport}
                onBackup={() => void createBackup()}
                onRestore={() => setShowBackup(true)}
                onExport={(ids) => void exportAggregates(ids)}
                onTemplate={downloadTemplate}
                onOpen={(id) => void openShipment(id)}
                onDelete={(shipment) => void deleteLocalShipment(shipment)}
              />
              <footer className="app-footer"><span>بيانات الأعمال محفوظة محلياً في IndexedDB · لا توجد مزامنة سحابية</span><span className="persistence-indicator">{storagePersistence === 'granted' ? 'طلب حفظ دائم: مُنح من المتصفح' : storagePersistence === 'not-granted' ? 'الحفظ الدائم غير مضمون من المتصفح' : 'جارٍ التحقق من إعداد التخزين'}</span></footer>
            </main>
          )}
        </>
      )}

      {showNew && <NewShipmentModal onClose={() => setShowNew(false)} onCreate={(department) => void createShipment(department)} onManageDepartments={openDepartmentManagement} />}
      {showImportExport && <DataToolsModal onClose={() => setShowImportExport(false)} onImport={() => { setShowImportExport(false); openCsvImport(); }} onExportAll={() => { setShowImportExport(false); void exportAggregates([]); }} />}
      {showImport && <CsvImportModal onClose={() => setShowImport(false)} onImported={(id) => void handleImported(id)} notify={notify} onManageDepartments={openDepartmentManagement} />}
      {showBackup && <BackupRestoreModal onClose={() => setShowBackup(false)} onCreateBackup={() => void createBackup()} onRestored={async () => { setShowBackup(false); await loadDepartmentManagementSettings(); await refreshDashboard(); }} notify={notify} />}
      {showPrivacy && <PrivacyModal onClose={() => setShowPrivacy(false)} />}
      {showUpdate && updateRegistration && <UpdateModal registration={updateRegistration} onClose={() => setShowUpdate(false)} />}

      {toast && <div className={`toast toast-${toast.tone}`} role={toast.tone === 'error' ? 'alert' : 'status'}>{toast.tone === 'success' ? <CheckCircle2 size={17} /> : toast.tone === 'error' ? <ShieldAlert size={17} /> : <Info size={17} />}<span>{toast.message}</span><button type="button" aria-label="إغلاق الإشعار" onClick={() => setToast(null)}>×</button></div>}
    </AppShell>
  );
}
