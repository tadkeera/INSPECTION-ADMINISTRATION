import {
  CheckCircle2, CloudOff, Download, Menu, RefreshCw, Smartphone, Wifi, WifiOff, X,
} from 'lucide-react';
import { Button, StatusBadge } from './ui';
import PageHeader, { type BreadcrumbItem } from './PageHeader';

export type PwaStatus = 'ready' | 'development' | 'checking';

interface AppHeaderProps {
  title: string;
  breadcrumbs?: BreadcrumbItem[];
  online: boolean;
  pwaStatus: PwaStatus;
  canInstall: boolean;
  installed: boolean;
  updateAvailable: boolean;
  mobileMenuOpen: boolean;
  onToggleMobileMenu: () => void;
  onInstall: () => void;
  onUpdate: () => void;
}

export default function AppHeader({
  title,
  breadcrumbs,
  online,
  pwaStatus,
  canInstall,
  installed,
  updateAvailable,
  mobileMenuOpen,
  onToggleMobileMenu,
  onInstall,
  onUpdate,
}: AppHeaderProps) {
  const pwaLabel = pwaStatus === 'ready'
    ? 'التطبيق جاهز دون اتصال'
    : pwaStatus === 'development'
      ? 'بيئة تطوير محلية'
      : 'جارٍ التحقق من جاهزية التطبيق';

  return (
    <header className="app-header">
      <button
        className="mobile-menu-toggle"
        type="button"
        onClick={onToggleMobileMenu}
        aria-label={mobileMenuOpen ? 'إغلاق قائمة التنقل' : 'فتح قائمة التنقل'}
        aria-expanded={mobileMenuOpen}
        aria-controls="app-sidebar-navigation"
      >
        {mobileMenuOpen ? <X size={19} /> : <Menu size={20} />}
      </button>
      <PageHeader title={title} breadcrumbs={breadcrumbs} />
      <div className="app-header-actions">
        <div className="header-status-group" aria-label="حالة التطبيق">
          <StatusBadge
            tone={online ? 'success' : 'warning'}
            icon={online ? <Wifi size={14} /> : <WifiOff size={14} />}
            label={online ? 'متصل بالشبكة' : 'غير متصل'}
          />
          <StatusBadge
            tone={pwaStatus === 'ready' ? 'success' : pwaStatus === 'development' ? 'info' : 'neutral'}
            icon={pwaStatus === 'ready' ? <CheckCircle2 size={14} /> : pwaStatus === 'development' ? <Smartphone size={14} /> : <CloudOff size={14} />}
            label={pwaLabel}
          />
          {installed && <StatusBadge tone="info" icon={<Smartphone size={14} />} label="مثبت كتطبيق" />}
        </div>
        <div className="header-quick-actions">
          {canInstall && !installed && <Button size="sm" variant="secondary" onClick={onInstall}><Download size={15} /> تثبيت</Button>}
          {updateAvailable && <Button size="sm" variant="secondary" onClick={onUpdate}><RefreshCw size={15} /> تحديث متاح</Button>}
        </div>
      </div>
    </header>
  );
}
