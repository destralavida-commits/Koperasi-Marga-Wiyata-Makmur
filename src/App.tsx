import React, { useState } from 'react';
import { MailCheck, RefreshCw, ShieldAlert, LogOut } from 'lucide-react';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ToastProvider, useToast } from './components/ToastProvider';
import { LoginPage } from './components/LoginPage';
import { LayoutShell } from './components/LayoutShell';
import { DashboardView } from './components/DashboardView';
import { ItemsView } from './components/ItemsView';
import { IncomingView } from './components/IncomingView';
import { OutgoingView } from './components/OutgoingView';
import { WarehouseStockView } from './components/WarehouseStockView';
import { StockAdjustmentView } from './components/StockAdjustmentView';
import { TransactionHistoryView } from './components/TransactionHistoryView';
import { ReportsView } from './components/ReportsView';
import { UsersView } from './components/UsersView';
import { SettingsView } from './components/SettingsView';
import { CooperativeLogo } from './components/CooperativeLogo';
import { OFFICIAL_COOP_NAME } from './lib/formatters';
import { NavSection } from './types/inventory';

const AppContent: React.FC = () => {
  const {
    firebaseUser,
    profile,
    authLoading,
    needsVerification,
    publicBrand,
    resendVerificationEmail,
    refreshAuthUser,
    signOut,
  } = useAuth();
  const { showToast } = useToast();

  const [activeSection, setActiveSection] = useState<NavSection>('dashboard');
  const [quickAddTrigger, setQuickAddTrigger] = useState(0);

  if (authLoading) {
    return (
      <div className="min-h-screen bg-[#F4F7FB] flex flex-col items-center justify-center p-6">
        <CooperativeLogo
          logoUrl={publicBrand.logoUrl}
          logoDataUrl={publicBrand.logoDataUrl}
          size="lg"
        />
        <p className="mt-4 text-sm font-semibold text-[#142D50]">
          Memuat Sistem Informasi Manajemen Persediaan Gudang...
        </p>
        <p className="text-xs text-slate-500 mt-1">{OFFICIAL_COOP_NAME}</p>
      </div>
    );
  }

  if (!firebaseUser) {
    return <LoginPage />;
  }

  if (needsVerification) {
    return (
      <div className="min-h-screen bg-[#F4F7FB] flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white rounded-2xl border border-slate-200 shadow-sm p-8 text-center">
          <div className="w-12 h-12 rounded-xl bg-blue-50 text-[#2878C8] flex items-center justify-center mx-auto mb-4">
            <MailCheck className="w-6 h-6" />
          </div>
          <h2 className="text-lg font-bold text-[#142D50]">Verifikasi Email Diperlukan</h2>
          <p className="text-xs text-slate-600 mt-2 leading-relaxed">
            Demi keamanan data gudang {OFFICIAL_COOP_NAME}, silakan verifikasi alamat email{' '}
            <strong>{firebaseUser.email}</strong> melalui tautan yang dikirim ke kotak masuk Anda.
          </p>
          <div className="mt-6 space-y-2.5">
            <button
              type="button"
              onClick={refreshAuthUser}
              className="w-full py-2.5 px-4 rounded-lg bg-[#2878C8] text-white text-xs font-semibold hover:bg-[#1e60a3] inline-flex items-center justify-center gap-2"
            >
              <RefreshCw className="w-4 h-4" />
              Saya Sudah Verifikasi (Muat Ulang)
            </button>
            <button
              type="button"
              onClick={async () => {
                await resendVerificationEmail();
                showToast('success', 'Email Verifikasi Dikirim Ulang');
              }}
              className="w-full py-2.5 px-4 rounded-lg border border-slate-200 text-xs font-semibold text-[#142D50] hover:bg-slate-50"
            >
              Kirim Ulang Tautan Verifikasi
            </button>
            <button
              type="button"
              onClick={signOut}
              className="w-full py-2 text-xs text-slate-500 hover:text-red-600"
            >
              Keluar
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (profile && !profile.isActive) {
    return (
      <div className="min-h-screen bg-[#F4F7FB] flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white rounded-2xl border border-slate-200 shadow-sm p-8 text-center">
          <div className="w-12 h-12 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center mx-auto mb-4">
            <ShieldAlert className="w-6 h-6" />
          </div>
          <h2 className="text-lg font-bold text-[#142D50]">Menunggu Aktivasi Admin</h2>
          <p className="text-xs text-slate-600 mt-2 leading-relaxed">
            Akun <strong>{profile.email}</strong> telah terdaftar, namun belum diaktifkan oleh Admin {OFFICIAL_COOP_NAME}. Hubungi Pengelola Koperasi untuk mengaktifkan hak akses Anda.
          </p>
          <button
            type="button"
            onClick={signOut}
            className="mt-6 inline-flex items-center gap-2 px-5 py-2.5 rounded-lg border border-slate-200 text-xs font-semibold text-[#142D50] hover:bg-slate-50"
          >
            <LogOut className="w-4 h-4" />
            Keluar dari Akun
          </button>
        </div>
      </div>
    );
  }

  const handleQuickAddItem = () => {
    setQuickAddTrigger((n) => n + 1);
    setActiveSection('items');
  };

  return (
    <LayoutShell
      activeSection={activeSection}
      onSelectSection={(sec) => {
        setQuickAddTrigger(0);
        setActiveSection(sec);
      }}
    >
      {activeSection === 'dashboard' && (
        <DashboardView
          onNavigate={(sec) => {
            setQuickAddTrigger(0);
            setActiveSection(sec);
          }}
          onQuickAddItem={handleQuickAddItem}
        />
      )}
      {activeSection === 'items' && (
        <ItemsView key={quickAddTrigger} openAddTrigger={quickAddTrigger} />
      )}
      {activeSection === 'incoming' && <IncomingView />}
      {activeSection === 'outgoing' && <OutgoingView />}
      {activeSection === 'stock' && <WarehouseStockView />}
      {activeSection === 'adjustments' && <StockAdjustmentView />}
      {activeSection === 'history' && <TransactionHistoryView />}
      {activeSection === 'reports' && <ReportsView />}
      {activeSection === 'users' && <UsersView />}
      {activeSection === 'settings' && <SettingsView />}
    </LayoutShell>
  );
};

export default function App() {
  return (
    <ErrorBoundary>
      <ToastProvider>
        <AuthProvider>
          <AppContent />
        </AuthProvider>
      </ToastProvider>
    </ErrorBoundary>
  );
}
