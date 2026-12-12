import React, { useRef, useState } from 'react';
import {
  LayoutDashboard,
  TrendingUp,
  UserCheck,
  PanelLeftClose,
  PanelLeftOpen,
  Sun,
  Moon,
  Upload,
  RefreshCw,
  Flame,
  Menu,
  X,
} from 'lucide-react';

export type NavPage = 'executive' | 'predictive' | 'simulator';

interface LayoutProps {
  activePage: NavPage;
  onSelectPage: (page: NavPage) => void;
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  onUploadCSV: (file: File) => void;
  onRefreshDefault: () => void;
  datasetMeta: {
    sourceName: string;
    referenceDate: string;
    historicalCount: number;
    currentCount: number;
    recentExitCount: number;
  } | null;
  isRefreshing: boolean;
  children: React.ReactNode;
}

const NAV_ITEMS: Array<{
  id: NavPage;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'executive', label: 'Executive Dashboard', icon: LayoutDashboard },
  { id: 'predictive', label: 'Predictive Analytics', icon: TrendingUp },
  { id: 'simulator', label: 'Employee Attrition Simulator', icon: UserCheck },
];

export const Layout: React.FC<LayoutProps> = ({
  activePage,
  onSelectPage,
  theme,
  onToggleTheme,
  onUploadCSV,
  onRefreshDefault,
  datasetMeta,
  isRefreshing,
  children,
}) => {
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const activeNav = NAV_ITEMS.find((n) => n.id === activePage) ?? NAV_ITEMS[0];

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      onUploadCSV(file);
    }
    e.target.value = '';
  };

  return (
    <div className="min-h-screen flex bg-[#F8F9FC] text-[#171717] dark:bg-[#0D0F12] dark:text-[#F3F4F6] transition-colors duration-200">
      {/* Mobile Sidebar Backdrop */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/40 lg:hidden"
          onClick={() => setMobileOpen(false)}
        />
      )}

      {/* Collapsible Sidebar */}
      <aside
        className={`fixed lg:sticky top-0 left-0 z-50 h-screen flex flex-col bg-white dark:bg-[#14171C] border-r border-neutral-200 dark:border-neutral-800 transition-all duration-200 shrink-0 ${
          collapsed ? 'lg:w-[76px]' : 'lg:w-[264px]'
        } ${mobileOpen ? 'translate-x-0 w-[264px]' : '-translate-x-full lg:translate-x-0'}`}
      >
        {/* Brand Header */}
        <div className="h-16 px-4 flex items-center justify-between border-b border-neutral-200 dark:border-neutral-800 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-[#FF6B00] flex items-center justify-center text-white shrink-0 shadow-sm">
              <Flame className="w-5 h-5" />
            </div>
            {!collapsed && (
              <div className="min-w-0">
                <div className="font-display font-bold text-sm tracking-tight text-[#171717] dark:text-white truncate">
                  Forge Oil &amp; Gas
                </div>
                <div className="text-[11px] text-neutral-500 dark:text-neutral-400 truncate">
                  Workforce Intelligence
                </div>
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            className="lg:hidden p-1.5 rounded-md text-neutral-500 hover:bg-neutral-100 dark:hover:bg-neutral-800"
            aria-label="Close navigation menu"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Navigation Links (Exactly 3 items) */}
        <nav className="flex-1 px-3 py-5 space-y-1.5 overflow-y-auto" aria-label="Main navigation">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activePage === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  onSelectPage(item.id);
                  setMobileOpen(false);
                }}
                title={collapsed ? item.label : undefined}
                className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF6B00] ${
                  isActive
                    ? 'bg-[#FFF0E5] text-[#C84E00] dark:bg-[#FF6B00]/15 dark:text-[#FF8C42]'
                    : 'text-neutral-600 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-800/70 hover:text-[#171717] dark:hover:text-white'
                } ${collapsed ? 'lg:justify-center lg:px-2' : ''}`}
              >
                <Icon
                  className={`w-4 h-4 shrink-0 ${
                    isActive
                      ? 'text-[#FF6B00] dark:text-[#FF8C42]'
                      : 'text-neutral-500 dark:text-neutral-400'
                  }`}
                />
                {!collapsed && <span className="truncate">{item.label}</span>}
              </button>
            );
          })}
        </nav>

        {/* Dataset Reference Summary & Collapse Toggle */}
        <div className="p-3 border-t border-neutral-200 dark:border-neutral-800 space-y-3">
          {!collapsed && datasetMeta && (
            <div className="px-2 py-2 text-xs text-neutral-500 dark:text-neutral-400 space-y-1">
              <div className="font-medium text-neutral-700 dark:text-neutral-200 truncate">
                Calgary HQ · Synthetic HR Data
              </div>
              <div className="tabular-nums">
                Snapshot {datasetMeta.referenceDate}
              </div>
              <div className="tabular-nums">
                {datasetMeta.historicalCount} hist · {datasetMeta.currentCount} active ·{' '}
                {datasetMeta.recentExitCount} exits
              </div>
            </div>
          )}

          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            className="hidden lg:flex w-full items-center justify-center gap-2 px-3 py-2 rounded-lg text-xs font-medium text-neutral-600 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors"
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            {collapsed ? (
              <PanelLeftOpen className="w-4 h-4" />
            ) : (
              <>
                <PanelLeftClose className="w-4 h-4" />
                <span>Collapse Sidebar</span>
              </>
            )}
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Header */}
        <header className="sticky top-0 z-30 h-16 px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4 bg-white/95 dark:bg-[#14171C]/95 backdrop-blur border-b border-neutral-200 dark:border-neutral-800 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="lg:hidden p-2 rounded-lg text-neutral-600 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-800"
              aria-label="Open navigation menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="hidden sm:inline text-neutral-500 dark:text-neutral-400 whitespace-nowrap">
                Forge Oil &amp; Gas
              </span>
              <span className="hidden sm:inline text-neutral-300 dark:text-neutral-600" aria-hidden="true">
                /
              </span>
              <h1 className="font-display font-semibold text-[#171717] dark:text-white truncate">
                {activeNav.label}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <input
              ref={fileInputRef}
              type="file"
              accept=".csv,text/csv"
              onChange={handleFileChange}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-medium border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-[#1B1F26] text-neutral-700 dark:text-neutral-200 hover:border-[#FF6B00] hover:text-[#FF6B00] dark:hover:text-[#FF8C42] transition-colors whitespace-nowrap shrink-0"
            >
              <Upload className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Upload CSV</span>
            </button>

            <button
              type="button"
              onClick={onRefreshDefault}
              disabled={isRefreshing}
              title="Reload default dataset and retrain models"
              className="inline-flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-medium border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-[#1B1F26] text-neutral-700 dark:text-neutral-200 hover:border-[#FF6B00] hover:text-[#FF6B00] dark:hover:text-[#FF8C42] transition-colors disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
              <span className="hidden md:inline">Refresh</span>
            </button>

            <button
              type="button"
              onClick={onToggleTheme}
              aria-label={theme === 'light' ? 'Switch to dark mode' : 'Switch to light mode'}
              className="inline-flex items-center justify-center w-9 h-9 rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-[#1B1F26] text-neutral-700 dark:text-neutral-200 hover:border-[#FF6B00] hover:text-[#FF6B00] dark:hover:text-[#FF8C42] transition-colors shrink-0"
            >
              {theme === 'light' ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
            </button>
          </div>
        </header>

        {/* Page Viewport */}
        <main className="flex-1 px-4 sm:px-6 lg:px-8 py-6 max-w-[1480px] w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
};
