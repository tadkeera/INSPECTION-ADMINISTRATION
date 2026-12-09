import {
  ArrowLeftRight, BarChart3, Building2, ChevronLeft, ChevronRight, DatabaseBackup,
  FolderOpen, History, LayoutDashboard, Plus, Settings2, ShieldCheck, X,
  type LucideIcon,
} from 'lucide-react';
import { APP_VERSION } from '../domain/constants';

export type AppNavigationKey =
  | 'overview'
  | 'transactions'
  | 'new-transaction'
  | 'reports'
  | 'departments'
  | 'data-tools'
  | 'backup-restore'
  | 'audit'
  | 'settings'
  | 'privacy';

interface NavigationItem {
  id: AppNavigationKey;
  label: string;
  icon: LucideIcon;
  disabled?: boolean;
  hint?: string;
}

const groups: Array<{ title: string; items: NavigationItem[] }> = [
  {
    title: 'إدارة المعاملات',
    items: [
      { id: 'overview', label: 'نظرة عامة', icon: LayoutDashboard },
      { id: 'transactions', label: 'جميع المعاملات', icon: FolderOpen },
      { id: 'new-transaction', label: 'معاملة جديدة', icon: Plus },
    ],
  },
  {
    title: 'العمليات والتقارير',
    items: [
      { id: 'reports', label: 'التقارير والتحليلات', icon: BarChart3 },
      { id: 'departments', label: 'إدارة الأقسام', icon: Building2, disabled: true, hint: 'غير متاحة في الإصدار الحالي' },
      { id: 'data-tools', label: 'الاستيراد والتصدير', icon: ArrowLeftRight },
      { id: 'backup-restore', label: 'النسخ الاحتياطي والاستعادة', icon: DatabaseBackup },
      { id: 'audit', label: 'سجل النشاط والتدقيق', icon: History },
    ],
  },
  {
    title: 'التطبيق والخصوصية',
    items: [
      { id: 'settings', label: 'إعدادات التطبيق', icon: Settings2, disabled: true, hint: 'لا توجد صفحة إعدادات في هذا الإصدار' },
      { id: 'privacy', label: 'الخصوصية والتخزين المحلي', icon: ShieldCheck },
    ],
  },
];

interface AppSidebarProps {
  activeItem: AppNavigationKey;
  collapsed: boolean;
  mobileOpen: boolean;
  onNavigate: (item: AppNavigationKey) => void;
  onToggleCollapsed: () => void;
  onCloseMobile: () => void;
}

export default function AppSidebar({
  activeItem,
  collapsed,
  mobileOpen,
  onNavigate,
  onToggleCollapsed,
  onCloseMobile,
}: AppSidebarProps) {
  return (
    <aside
      className={`app-sidebar ${collapsed ? 'sidebar-is-collapsed' : ''} ${mobileOpen ? 'sidebar-mobile-open' : ''}`}
      aria-label="القائمة الرئيسية"
    >
      <div className="sidebar-brand">
        <span className="sidebar-brand-mark" aria-hidden="true"><ShieldCheck size={22} /></span>
        <span className="sidebar-brand-copy">
          <strong>منظومة الرقابة والتفتيش</strong>
          <small>الإصدار {APP_VERSION} · بيانات محلية</small>
        </span>
        <button className="sidebar-mobile-close" type="button" onClick={onCloseMobile} aria-label="إغلاق قائمة التنقل">
          <X size={19} />
        </button>
      </div>

      <div className="sidebar-section-heading">
        <span className="sidebar-section-label">القائمة</span>
        <button
          className="sidebar-collapse-toggle"
          type="button"
          onClick={onToggleCollapsed}
          aria-label={collapsed ? 'توسيع القائمة الجانبية' : 'طي القائمة الجانبية'}
          aria-expanded={!collapsed}
          title={collapsed ? 'توسيع القائمة' : 'طي القائمة'}
        >
          {collapsed ? <ChevronLeft size={17} /> : <ChevronRight size={17} />}
        </button>
      </div>

      <nav id="app-sidebar-navigation" className="sidebar-navigation" aria-label="التنقل الرئيسي">
        {groups.map((group) => (
          <div className="sidebar-nav-group" key={group.title}>
            <h2 className="sidebar-group-title">{group.title}</h2>
            <ul>
              {group.items.map((item) => {
                const Icon = item.icon;
                const active = item.id === activeItem;
                const accessibleLabel = item.hint ? `${item.label} — ${item.hint}` : item.label;
                return (
                  <li key={item.id}>
                    <button
                      className={`sidebar-nav-item ${active ? 'is-active' : ''} ${item.disabled ? 'is-unavailable' : ''}`}
                      type="button"
                      disabled={item.disabled}
                      aria-current={active ? 'page' : undefined}
                      aria-label={accessibleLabel}
                      title={accessibleLabel}
                      onClick={() => {
                        if (item.disabled) return;
                        onNavigate(item.id);
                        onCloseMobile();
                      }}
                    >
                      <Icon size={18} aria-hidden="true" />
                      <span className="sidebar-nav-copy">
                        <span className="sidebar-nav-label">{item.label}</span>
                        {item.disabled && <small>{item.hint ?? 'غير متاح حالياً'}</small>}
                      </span>
                      {active && <span className="sidebar-active-marker" aria-hidden="true" />}
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>

      <div className="sidebar-footer">
        <span className="sidebar-footer-icon" aria-hidden="true"><ShieldCheck size={16} /></span>
        <span className="sidebar-footer-copy"><strong>تخزين محلي</strong><small>البيانات على هذا الجهاز</small></span>
      </div>
    </aside>
  );
}
