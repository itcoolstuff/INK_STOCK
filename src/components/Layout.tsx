import type { ReactNode } from 'react';
import {
  ArrowDownToLine,
  ArrowUpFromLine,
  DatabaseBackup,
  History,
  LayoutDashboard,
  Package,
  Printer,
  Settings,
  User,
} from 'lucide-react';
import type { NavTab } from '../types/inventory';

interface LayoutProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  onOpenWelcome: () => void;
  organizationName: string;
  children: ReactNode;
}

const PRIMARY_TABS: Array<{ id: NavTab; label: string; shortLabel: string; icon: typeof LayoutDashboard }> = [
  { id: 'dashboard', label: 'Dashboard', shortLabel: 'Home', icon: LayoutDashboard },
  { id: 'inventory', label: 'Inventory', shortLabel: 'Stock', icon: Package },
  { id: 'receive', label: 'Receive Stock', shortLabel: 'Receive', icon: ArrowDownToLine },
  { id: 'issue', label: 'Issue Stock', shortLabel: 'Issue', icon: ArrowUpFromLine },
  { id: 'history', label: 'Movement History', shortLabel: 'History', icon: History },
];

const PAGE_TITLES: Record<NavTab, string> = {
  dashboard: 'Dashboard',
  inventory: 'Inventory',
  receive: 'Receive Stock',
  issue: 'Issue Stock',
  history: 'Movement History',
  settings: 'Backup & Settings',
};

export function Layout({
  activeTab,
  onSelectTab,
  onOpenWelcome,
  organizationName,
  children,
}: LayoutProps) {
  return (
    <div className="min-h-screen bg-[#F8FAFC] text-slate-900 flex flex-col lg:flex-row">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-60 lg:shrink-0 lg:fixed lg:inset-y-0 lg:left-0 bg-white border-r border-slate-200 z-30">
        <div className="h-16 px-5 flex items-center gap-2.5 border-b border-slate-200">
          <div className="w-8 h-8 rounded-lg bg-[#0F2942] text-white flex items-center justify-center shrink-0">
            <Printer className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <span className="block text-sm font-semibold tracking-tight text-slate-900 truncate">
              INK_STOCK
            </span>
            <span className="block text-[11px] text-slate-500 truncate">IT-PHIFA</span>
          </div>
        </div>

        <nav className="flex-1 px-3 py-4 space-y-1" aria-label="Main navigation">
          {PRIMARY_TABS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                className={`w-full min-h-[42px] px-3 flex items-center gap-3 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-[#0F2942] text-white'
                    : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-3 border-t border-slate-200 space-y-1">
          <button
            type="button"
            onClick={() => onSelectTab('settings')}
            className={`w-full min-h-[42px] px-3 flex items-center gap-3 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
              activeTab === 'settings'
                ? 'bg-[#0F2942] text-white'
                : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'
            }`}
          >
            <DatabaseBackup className="w-4 h-4 shrink-0" />
            <span>Backup & Settings</span>
          </button>
          <button
            type="button"
            onClick={onOpenWelcome}
            className="w-full min-h-[40px] px-3 flex items-center gap-3 rounded-lg text-xs font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900 transition-colors whitespace-nowrap"
          >
            <User className="w-4 h-4 shrink-0" />
            <span>Welcome screen</span>
          </button>
          <p className="px-3 pt-1.5 pb-1 text-xs text-slate-500 truncate">{organizationName}</p>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex-1 flex flex-col min-w-0 lg:pl-60">
        {/* Mobile Top App Bar (compact 52px + safe-area top) */}
        <header className="lg:hidden sticky top-0 z-30 bg-[#0F2942] text-white pt-safe">
          <div className="h-[52px] px-4 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <Printer className="w-4 h-4 shrink-0 text-sky-200" />
              <span className="text-base font-semibold tracking-tight truncate">
                {PAGE_TITLES[activeTab]}
              </span>
            </div>
            <div className="flex items-center shrink-0 -mr-2">
              <button
                type="button"
                onClick={onOpenWelcome}
                className="min-h-[44px] min-w-[40px] flex items-center justify-center rounded-lg text-sky-100 hover:bg-white/10 transition-colors"
                aria-label="Open welcome screen"
              >
                <User className="w-[18px] h-[18px]" />
              </button>
              <button
                type="button"
                onClick={() => onSelectTab('settings')}
                className={`min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg transition-colors ${
                  activeTab === 'settings' ? 'bg-white/15 text-white' : 'text-sky-100 hover:bg-white/10'
                }`}
                aria-label="Backup and settings"
              >
                <Settings className="w-5 h-5" />
              </button>
            </div>
          </div>
        </header>

        {/* Desktop Top Bar */}
        <header className="hidden lg:flex sticky top-0 z-20 h-16 px-8 items-center justify-between gap-8 bg-white/95 backdrop-blur-sm border-b border-slate-200">
          <h1 className="text-lg font-semibold tracking-tight text-slate-900 whitespace-nowrap shrink-0">
            {PAGE_TITLES[activeTab]}
          </h1>
          <div className="flex items-center gap-3 shrink-0">
            <span className="text-xs text-slate-500 whitespace-nowrap">
              {organizationName}
            </span>
            {activeTab !== 'receive' && (
              <button
                type="button"
                onClick={() => onSelectTab('receive')}
                className="min-h-[38px] px-3.5 text-xs font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg hover:bg-emerald-100 transition-colors whitespace-nowrap shrink-0"
              >
                Receive stock
              </button>
            )}
            {activeTab !== 'issue' && (
              <button
                type="button"
                onClick={() => onSelectTab('issue')}
                className="min-h-[38px] px-3.5 text-xs font-medium text-white bg-[#0F2942] rounded-lg hover:bg-[#173A5C] transition-colors whitespace-nowrap shrink-0"
              >
                Issue stock
              </button>
            )}
          </div>
        </header>

        {/* Page Content */}
        <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 pt-4 pb-24 lg:py-7 min-w-0">
          <div key={activeTab} className="animate-ink-page">
            {children}
          </div>
        </main>

        {/* Mobile Bottom Navigation Bar (compact 60px + safe-area bottom) */}
        <nav
          className="lg:hidden fixed bottom-0 left-0 right-0 z-30 bg-white border-t border-slate-200 pb-safe"
          aria-label="Mobile navigation"
        >
          <div className="grid grid-cols-5 h-[60px]">
            {PRIMARY_TABS.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelectTab(item.id)}
                  className={`flex flex-col items-center justify-center gap-0.5 min-h-[44px] transition-colors ${
                    active ? 'text-[#0F2942]' : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  <Icon className={`w-5 h-5 ${active ? 'stroke-[2.25]' : 'stroke-[1.75]'}`} />
                  <span className={`text-[11px] leading-none whitespace-nowrap ${active ? 'font-semibold' : 'font-medium'}`}>
                    {item.shortLabel}
                  </span>
                </button>
              );
            })}
          </div>
        </nav>
      </div>
    </div>
  );
}
