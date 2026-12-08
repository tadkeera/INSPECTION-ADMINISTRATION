import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2, CloudOff, Download, Info, RefreshCw, ShieldAlert, Smartphone, Wifi, WifiOff,
} from 'lucide-react';
import Dashboard, { type DashboardStats } from './features/dashboard/Dashboard';
import NewShipmentModal from './features/dashboard/NewShipmentModal';
import BackupRestoreModal from './features/dashboard/BackupRestoreModal';
import PrivacyModal from './features/dashboard/PrivacyModal';
import UpdateModal from './features/dashboard/UpdateModal';
import CsvImportModal from './features/csv/CsvImportModal';
import WorkflowPage from './features/workflow/WorkflowPage';
import { DEPARTMENTS } from './domain/departments';
import { createEmptyAggregate } from './domain/createAggregate';
import type { DepartmentId, ShipmentAggregate, ShipmentRecord } from './domain/types';
import { db } from './db/database';
import { deleteShipment, getAggregate, getLocalIntegritySummary, listShipments, saveAggregate } from './db/repository';
import { buildHeaderOnlyTemplate, buildShipmentExportCsv, downloadBlob, makeExportFileName, makeTemplateFileName } from './services/csvExport';
import { createBackupFile, triggerBackupDownload } from './services/backup';
import { APP_VERSION } from './domain/constants';
import { registerServiceWorker } from './pwa/registerServiceWorker';
import type { PwaUpdateCallback } from './pwa/registerServiceWorker';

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
  const [view, setView] = useState<'dashboard' | 'workflow'>('dashboard');
  const [showNew, setShowNew] = useState(false);
  const [showImport, setShowImport] = useState(false);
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
    try {
      const draft = createEmptyAggregate(department);
      const saved = await saveAggregate(draft);
      setCurrentAggregate(saved);
      setView('workflow');
      await refreshDashboard();
    } catch (cause) {
      notify(cause instanceof Error ? cause.message : 'تعذر إنشاء المسودة محلياً.', 'error');
    }
  };

  const openShipment = async (shipmentId: string) => {
    try {
      const aggregate = await getAggregate(shipmentId);
      if (!aggregate) { notify('المعاملة غير موجودة في قاعدة البيانات المحلية.', 'error'); await refreshDashboard(); return; }
      setCurrentAggregate(aggregate);
      setView('workflow');
    } catch (cause) {
      notify(cause instanceof Error ? cause.message : 'تعذر فتح المعاملة.', 'error');
    }
  };

  const deleteLocalShipment = async (shipment: ShipmentRecord) => {
    if (!window.confirm(`حذف المسودة المحلية ${shipment.localReference}؟ ستُحذف معها السجلات المرتبطة والمرفقات، ولا يمكن التراجع عن ذلك.`)) return;
    try {
      await deleteShipment(shipment.id);
      notify('تم حذف المسودة المحلية وسجلاتها المرتبطة.', 'success');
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
      notify(`تم إنشاء CSV محلي لـ ${aggregates.length} معاملة.`, 'success');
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
    notify(`تم تنزيل قالب العناوين فقط لقسم ${DEPARTMENTS[department].shortName}.`, 'success');
  };

  const createBackup = async () => {
    try {
      const backup = await createBackupFile();
      triggerBackupDownload(backup.filename, backup.blob);
      notify(`تم إنشاء ملف النسخ الاحتياطي الخارجي. يتضمن ${backup.recordCount} سجلاً تقنياً/محلياً. احفظه خارج الجهاز.`, 'success');
    } catch (cause) {
      notify(cause instanceof Error ? cause.message : 'تعذر إنشاء النسخة الاحتياطية.', 'error');
    }
  };

  const handleImported = async (shipmentId: string) => {
    setShowImport(false);
    await openShipment(shipmentId);
  };

  const currentStatus = useMemo(() => {
    if (offlineReady) return 'ready';
    if (import.meta.env.DEV) return 'development';
    return 'checking';
  }, [offlineReady]);

  return (
    <div className="app-shell" dir="rtl">
      <header className="app-topbar">
        <div className="brand-lockup"><div className="brand-mark"><ShieldAlert size={22} /></div><div><strong>منظومة الرقابة والتفتيش</strong><small>تطبيق محلي · الإصدار {APP_VERSION}</small></div></div>
        <div className="topbar-status">
          <span className={`connectivity-pill ${online ? 'is-online' : 'is-offline'}`}>{online ? <Wifi size={14} /> : <WifiOff size={14} />}{online ? 'متصل بالشبكة' : 'غير متصل'}</span>
          <span className={`pwa-pill ${currentStatus === 'ready' ? 'pwa-ready' : ''}`}>{currentStatus === 'ready' ? <CheckCircle2 size={14} /> : currentStatus === 'development' ? <Smartphone size={14} /> : <CloudOff size={14} />}{currentStatus === 'ready' ? 'التطبيق جاهز دون اتصال' : currentStatus === 'development' ? 'تجربة تطوير محلية' : 'جارٍ التحقق من التطبيق المحلي'}</span>
          {deferredPrompt && !isInstalled && <button type="button" className="topbar-action" onClick={() => void installApp()}><Download size={15} /> تثبيت</button>}
          {isInstalled && <span className="install-badge"><Smartphone size={14} /> مثبت</span>}
          {updateRegistration && <button type="button" className="topbar-action update-action" onClick={() => setShowUpdate(true)}><RefreshCw size={15} /> تحديث متاح</button>}
          <button type="button" className="topbar-action privacy-action" onClick={() => setShowPrivacy(true)}><Info size={15} /> الخصوصية</button>
        </div>
      </header>

      {!online && <div className="offline-banner"><WifiOff size={15} /> أنت دون اتصال بالإنترنت. الوظائف المحلية متاحة إذا كان التطبيق ومخزنه المحلي جاهزين.</div>}

      {dbError && !dbReady ? <main className="storage-error-page"><div className="error-symbol"><ShieldAlert size={32} /></div><h1>التخزين المحلي غير متاح</h1><p>{dbError}</p><p>لا يستخدم التطبيق localStorage كبديل لقاعدة البيانات. جرّب متصفحاً يدعم IndexedDB وعلى HTTPS أو localhost.</p><button className="btn btn-secondary" type="button" onClick={() => window.location.reload()}><RefreshCw size={15} /> إعادة المحاولة</button></main> : dbLoading && !dbReady ? <main className="startup-loading"><span className="spinner" /> جارٍ تهيئة قاعدة IndexedDB المحلية…</main> : view === 'workflow' && currentAggregate ? (
        <WorkflowPage
          key={currentAggregate.shipment.id}
          initialAggregate={currentAggregate}
          onBack={() => { setView('dashboard'); setCurrentAggregate(null); void refreshDashboard(); }}
          onChanged={() => void refreshDashboard()}
          notify={notify}
          onImport={() => setShowImport(true)}
          onTemplate={() => downloadTemplate(currentAggregate.shipment.department)}
          onExport={exportAggregate}
        />
      ) : (
        <main className="app-main">
          <Dashboard
            shipments={shipments}
            stats={stats}
            loading={dbLoading}
            onNew={() => setShowNew(true)}
            onImport={() => setShowImport(true)}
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

      {showNew && <NewShipmentModal onClose={() => setShowNew(false)} onCreate={(department) => void createShipment(department)} />}
      {showImport && <CsvImportModal onClose={() => setShowImport(false)} onImported={(id) => void handleImported(id)} notify={notify} />}
      {showBackup && <BackupRestoreModal onClose={() => setShowBackup(false)} onRestored={async () => { setShowBackup(false); await refreshDashboard(); }} notify={notify} />}
      {showPrivacy && <PrivacyModal onClose={() => setShowPrivacy(false)} />}
      {showUpdate && updateRegistration && <UpdateModal registration={updateRegistration} onClose={() => setShowUpdate(false)} />}

      {toast && <div className={`toast toast-${toast.tone}`} role={toast.tone === 'error' ? 'alert' : 'status'}>{toast.tone === 'success' ? <CheckCircle2 size={17} /> : toast.tone === 'error' ? <ShieldAlert size={17} /> : <Info size={17} />}<span>{toast.message}</span><button type="button" aria-label="إغلاق الإشعار" onClick={() => setToast(null)}>×</button></div>}
    </div>
  );
}
