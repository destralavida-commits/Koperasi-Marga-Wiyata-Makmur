import React, { useState } from 'react';
import {
  LayoutDashboard,
  Package,
  PackagePlus,
  PackageMinus,
  Warehouse,
  SlidersHorizontal,
  History,
  FileSpreadsheet,
  Users,
  Settings,
  ChevronLeft,
  ChevronRight,
  LogOut,
  Menu,
  X,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { CooperativeLogo } from './CooperativeLogo';
import { OFFICIAL_APP_TITLE, OFFICIAL_COOP_NAME } from '../lib/formatters';
import { NavSection } from '../types/inventory';

interface NavItemDef {
  id: NavSection;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  adminOnly?: boolean;
}

const NAV_ITEMS: NavItemDef[] = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'items', label: 'Data Barang', icon: Package },
  { id: 'incoming', label: 'Barang Masuk', icon: PackagePlus },
  { id: 'outgoing', label: 'Barang Keluar', icon: PackageMinus },
  { id: 'stock', label: 'Stok Gudang', icon: Warehouse },
  { id: 'adjustments', label: 'Penyesuaian Stok', icon: SlidersHorizontal },
  { id: 'history', label: 'Riwayat Transaksi', icon: History },
  { id: 'reports', label: 'Laporan', icon: FileSpreadsheet },
  { id: 'users', label: 'Manajemen Pengguna', icon: Users, adminOnly: true },
  { id: 'settings', label: 'Pengaturan', icon: Settings, adminOnly: true },
];

interface LayoutShellProps {
  activeSection: NavSection;
  onSelectSection: (section: NavSection) => void;
  children: React.ReactNode;
}

export const LayoutShell: React.FC<LayoutShellProps> = ({
  activeSection,
  onSelectSection,
  children,
}) => {
  const { profile, settings, signOut } = useAuth();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  const isAdmin = profile?.role === 'ADMIN';
  const visibleItems = NAV_ITEMS.filter((item) => !item.adminOnly || isAdmin);
  const activeTitle = NAV_ITEMS.find((n) => n.id === activeSection)?.label || 'Dashboard';

  const handleSelect = (id: NavSection) => {
    onSelectSection(id);
    setMobileOpen(false);
  };

  return (
    <div className="min-h-screen bg-[#F4F7FB] flex text-[#142D50]">
      {/* Mobile overlay */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-40 bg-[#142D50]/50 lg:hidden"
          onClick={() => setMobileOpen(false)}
        />
      )}

      {/* Left Sidebar */}
      <aside
        className={`fixed lg:sticky top-0 left-0 z-40 h-screen bg-[#142D50] text-white flex flex-col shrink-0 transition-all duration-200 no-print ${
          collapsed ? 'w-[76px]' : 'w-[264px]'
        } ${mobileOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'}`}
      >
        {/* Sidebar Brand Header */}
        <div className="h-16 px-4 flex items-center justify-between border-b border-white/10">
          <div className="flex items-center gap-3 min-w-0">
            <CooperativeLogo
              logoUrl={settings.logoUrl}
              logoDataUrl={settings.logoDataUrl}
              size="sm"
              variant="dark"
            />
            {!collapsed && (
              <div className="min-w-0">
                <p className="text-[11px] font-semibold text-[#7CE7E2] leading-tight truncate">
                  {OFFICIAL_COOP_NAME}
                </p>
                <p className="text-[10px] text-slate-300 truncate">
                  Persediaan Gudang
                </p>
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            className="lg:hidden p-1 text-slate-300 hover:text-white"
            aria-label="Tutup menu"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Navigation Links */}
        <nav className="flex-1 overflow-y-auto py-4 px-3 space-y-1">
          {visibleItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelect(item.id)}
                title={collapsed ? item.label : undefined}
                className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                  isActive
                    ? 'bg-[#2878C8] text-white shadow-sm'
                    : 'text-slate-200 hover:bg-white/10 hover:text-white'
                } ${collapsed ? 'justify-center px-2' : ''}`}
              >
                <Icon className="w-[18px] h-[18px] shrink-0" />
                {!collapsed && <span className="truncate">{item.label}</span>}
              </button>
            );
          })}
        </nav>

        {/* Collapse toggle (Desktop) & Footer info */}
        <div className="p-3 border-t border-white/10 space-y-2">
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            className="hidden lg:flex w-full items-center justify-center gap-2 py-2 px-3 rounded-lg bg-white/5 hover:bg-white/10 text-xs font-medium text-slate-200 transition-colors whitespace-nowrap"
          >
            {collapsed ? (
              <ChevronRight className="w-4 h-4" />
            ) : (
              <>
                <ChevronLeft className="w-4 h-4" />
                <span>Perkecil Menu</span>
              </>
            )}
          </button>
          {!collapsed && (
            <div className="px-2 pt-1 text-[10px] text-slate-400 leading-snug">
              {settings.cooperativeName || OFFICIAL_COOP_NAME}
            </div>
          )}
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Header */}
        <header className="sticky top-0 z-30 h-16 bg-white border-b border-slate-200 px-4 sm:px-6 flex items-center justify-between gap-4 no-print">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="lg:hidden p-2 rounded-lg border border-slate-200 text-[#142D50] hover:bg-slate-50"
              aria-label="Buka menu navigasi"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <div className="flex items-center gap-2 text-xs text-slate-500 truncate">
                <span className="truncate font-medium text-[#2878C8]">
                  {settings.cooperativeName || OFFICIAL_COOP_NAME}
                </span>
                <span aria-hidden="true">/</span>
                <span className="truncate">{activeTitle}</span>
              </div>
              <h1 className="text-sm sm:text-base font-bold text-[#142D50] truncate">
                {settings.appTitle || OFFICIAL_APP_TITLE}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <div className="hidden sm:block text-right">
              <p className="text-xs font-semibold text-[#142D50] truncate max-w-[180px]">
                {profile?.fullName || 'Pengguna'}
              </p>
              <p className="text-[11px] text-slate-500">
                {profile?.role === 'ADMIN' ? 'Admin Koperasi' : 'Petugas Gudang'}
              </p>
            </div>
            <button
              type="button"
              onClick={signOut}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 text-xs font-semibold text-[#142D50] hover:bg-slate-50 transition-colors whitespace-nowrap"
            >
              <LogOut className="w-3.5 h-3.5 text-slate-500" />
              <span>Keluar</span>
            </button>
          </div>
        </header>

        {/* Page Content */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1440px] w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
};
