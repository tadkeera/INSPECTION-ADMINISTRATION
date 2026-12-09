import { useEffect, useState, type ReactNode } from 'react';
import { WifiOff } from 'lucide-react';
import AppHeader, { type PwaStatus } from './AppHeader';
import AppSidebar, { type AppNavigationKey } from './AppSidebar';
import type { BreadcrumbItem } from './PageHeader';

interface AppShellProps {
  activeItem: AppNavigationKey;
  title: string;
  breadcrumbs?: BreadcrumbItem[];
  online: boolean;
  pwaStatus: PwaStatus;
  canInstall: boolean;
  installed: boolean;
  updateAvailable: boolean;
  onInstall: () => void;
  onUpdate: () => void;
  onNavigate: (item: AppNavigationKey) => void;
  children: ReactNode;
}

export default function AppShell({
  activeItem,
  title,
  breadcrumbs,
  online,
  pwaStatus,
  canInstall,
  installed,
  updateAvailable,
  onInstall,
  onUpdate,
  onNavigate,
  children,
}: AppShellProps) {
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const closeMobile = () => setMobileOpen(false);

  useEffect(() => {
    if (!mobileOpen) return undefined;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMobileOpen(false);
    };
    document.addEventListener('keydown', closeOnEscape);
    return () => document.removeEventListener('keydown', closeOnEscape);
  }, [mobileOpen]);

  return (
    <div className={`app-shell app-layout ${collapsed ? 'sidebar-collapsed' : ''}`} dir="rtl">
      <AppSidebar
        activeItem={activeItem}
        collapsed={collapsed}
        mobileOpen={mobileOpen}
        onNavigate={onNavigate}
        onToggleCollapsed={() => setCollapsed((current) => !current)}
        onCloseMobile={closeMobile}
      />
      {mobileOpen && <button className="sidebar-backdrop" type="button" onClick={closeMobile} aria-label="إغلاق القائمة الجانبية" />}
      <div className="app-workspace">
        <AppHeader
          title={title}
          breadcrumbs={breadcrumbs}
          online={online}
          pwaStatus={pwaStatus}
          canInstall={canInstall}
          installed={installed}
          updateAvailable={updateAvailable}
          mobileMenuOpen={mobileOpen}
          onToggleMobileMenu={() => setMobileOpen((current) => !current)}
          onInstall={onInstall}
          onUpdate={onUpdate}
        />
        {!online && <div className="offline-banner" role="status"><WifiOff size={15} /> أنت دون اتصال بالإنترنت. الوظائف المحلية متاحة إذا كان التطبيق وبياناته جاهزين.</div>}
        {children}
      </div>
    </div>
  );
}
