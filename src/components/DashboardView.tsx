import React, { useMemo, useState } from 'react';
import dayjs from 'dayjs';
import {
  Package,
  Warehouse,
  ArrowDownToLine,
  ArrowUpFromLine,
  Wallet,
  AlertTriangle,
  Plus,
  PackagePlus,
  PackageMinus,
  ChevronRight,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { CooperativeLogo } from './CooperativeLogo';
import {
  formatDateID,
  formatDateTimeID,
  formatNumber,
  formatRupiah,
  OFFICIAL_APP_TITLE,
  OFFICIAL_COOP_NAME,
  todayISO,
} from '../lib/formatters';
import { NavSection } from '../types/inventory';

interface DashboardViewProps {
  onNavigate: (section: NavSection) => void;
  onQuickAddItem: () => void;
}

const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];

export const DashboardView: React.FC<DashboardViewProps> = ({
  onNavigate,
  onQuickAddItem,
}) => {
  const { profile, settings, items, transactions, movements, auditLogs, dataLoading } = useAuth();
  const [hoveredMonth, setHoveredMonth] = useState<number | null>(null);

  const today = todayISO();
  const currentYear = dayjs().year();
  const isAdmin = profile?.role === 'ADMIN';

  const stats = useMemo(() => {
    const activeItems = items.filter((i) => i.isActive);
    const totalJenisBarang = activeItems.length;
    const totalStokTersedia = activeItems.reduce((sum, i) => sum + (Number(i.currentStock) || 0), 0);
    const totalNilaiPersediaan = activeItems.reduce(
      (sum, i) => sum + (Number(i.currentTotalValue) || 0),
      0
    );

    const todayTx = transactions.filter((t) => t.status === 'SELESAI' && t.transactionDate === today);
    const barangMasukHariIni = todayTx
      .filter((t) => t.type === 'BARANG_MASUK')
      .reduce((sum, t) => sum + t.totalQuantity, 0);
    const barangKeluarHariIni = todayTx
      .filter((t) => t.type === 'BARANG_KELUAR')
      .reduce((sum, t) => sum + t.totalQuantity, 0);

    const barangMenipis = activeItems.filter(
      (i) => i.currentStock > 0 && i.currentStock <= i.minStock
    );
    const barangHabis = activeItems.filter((i) => i.currentStock <= 0);

    return {
      totalJenisBarang,
      totalStokTersedia,
      barangMasukHariIni,
      barangKeluarHariIni,
      totalNilaiPersediaan,
      barangMenipis,
      barangHabis,
    };
  }, [items, transactions, today]);

  const monthlyChart = useMemo(() => {
    const masuk = new Array(12).fill(0);
    const keluar = new Array(12).fill(0);

    for (const m of movements) {
      const d = dayjs(m.movementDate);
      if (d.year() !== currentYear) continue;
      const idx = d.month();
      if (m.movementType === 'MASUK' || m.movementType === 'STOK_AWAL') {
        masuk[idx] += m.quantityAbs;
      } else if (m.movementType === 'KELUAR') {
        keluar[idx] += m.quantityAbs;
      }
    }

    const maxVal = Math.max(10, ...masuk, ...keluar);
    return { masuk, keluar, maxVal };
  }, [movements, currentYear]);

  const recentTransactions = useMemo(() => transactions.slice(0, 7), [transactions]);

  const recentActivities = useMemo(() => {
    if (isAdmin && auditLogs.length > 0) {
      return auditLogs.slice(0, 6).map((l) => ({
        id: l.id,
        title: l.summary,
        actor: l.performedByName,
        role: l.performedByRole,
        time: formatDateTimeID(l.createdAt),
      }));
    }
    return transactions.slice(0, 6).map((t) => ({
      id: t.id,
      title: `${t.type.replace('_', ' ')} (${t.transactionNumber}) · ${formatNumber(t.totalQuantity)} unit`,
      actor: t.createdByName,
      role: 'PETUGAS' as const,
      time: formatDateTimeID(t.createdAt),
    }));
  }, [isAdmin, auditLogs, transactions]);

  const txTypeLabel = (type: string) => {
    switch (type) {
      case 'STOK_AWAL':
        return 'Stok Awal';
      case 'BARANG_MASUK':
        return 'Barang Masuk';
      case 'BARANG_KELUAR':
        return 'Barang Keluar';
      case 'PENYESUAIAN':
        return 'Penyesuaian';
      case 'PEMBATALAN':
        return 'Pembatalan';
      default:
        return type;
    }
  };

  return (
    <div className="space-y-6">
      {/* Main Blue Gradient Banner */}
      <section
        className="rounded-2xl text-white p-6 sm:p-8 shadow-sm relative overflow-hidden"
        style={{
          background:
            'linear-gradient(135deg, #142D50 0%, #2878C8 62%, #18A6A0 100%)',
        }}
      >
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-6 relative z-10">
          <div className="flex items-start sm:items-center gap-4">
            <CooperativeLogo
              logoUrl={settings.logoUrl}
              logoDataUrl={settings.logoDataUrl}
              size="lg"
              variant="dark"
            />
            <div>
              <p className="text-xs font-medium text-sky-100">
                {OFFICIAL_APP_TITLE}
              </p>
              <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-white mt-0.5">
                {settings.cooperativeName || OFFICIAL_COOP_NAME}
              </h2>
              <p className="text-xs sm:text-sm text-sky-100/90 mt-1">
                Selamat datang, {profile?.fullName || 'Pengguna'} · Posisi per {formatDateID(today)}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            {isAdmin && (
              <button
                type="button"
                onClick={onQuickAddItem}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-white text-[#142D50] text-xs sm:text-sm font-semibold hover:bg-slate-100 transition-colors whitespace-nowrap"
              >
                <Plus className="w-4 h-4 text-[#2878C8]" />
                Tambah Barang
              </button>
            )}
            <button
              type="button"
              onClick={() => onNavigate('incoming')}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#18A6A0] text-white text-xs sm:text-sm font-semibold hover:bg-[#148d88] transition-colors whitespace-nowrap"
            >
              <PackagePlus className="w-4 h-4" />
              Barang Masuk
            </button>
            <button
              type="button"
              onClick={() => onNavigate('outgoing')}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-white/15 border border-white/25 text-white text-xs sm:text-sm font-semibold hover:bg-white/25 transition-colors whitespace-nowrap"
            >
              <PackageMinus className="w-4 h-4" />
              Barang Keluar
            </button>
          </div>
        </div>
      </section>

      {/* 6 KPI Stat Cards */}
      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
        <div className="bg-white rounded-xl border border-slate-200/80 shadow-xs p-5 flex items-start justify-between">
          <div>
            <p className="text-xs font-medium text-slate-500">Total Jenis Barang</p>
            <p className="text-2xl font-bold text-[#142D50] mt-1.5 tabular-nums">
              {dataLoading ? '...' : formatNumber(stats.totalJenisBarang)}
            </p>
            <p className="text-xs text-slate-500 mt-1">Master barang aktif</p>
          </div>
          <div className="w-10 h-10 rounded-lg bg-blue-50 text-[#2878C8] flex items-center justify-center shrink-0">
            <Package className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200/80 shadow-xs p-5 flex items-start justify-between">
          <div>
            <p className="text-xs font-medium text-slate-500">Total Stok Tersedia</p>
            <p className="text-2xl font-bold text-[#142D50] mt-1.5 tabular-nums">
              {dataLoading ? '...' : formatNumber(stats.totalStokTersedia)}
            </p>
            <p className="text-xs text-slate-500 mt-1">Akumulasi seluruh unit gudang</p>
          </div>
          <div className="w-10 h-10 rounded-lg bg-teal-50 text-[#18A6A0] flex items-center justify-center shrink-0">
            <Warehouse className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200/80 shadow-xs p-5 flex items-start justify-between">
          <div>
            <p className="text-xs font-medium text-slate-500">Barang Masuk Hari Ini</p>
            <p className="text-2xl font-bold text-[#142D50] mt-1.5 tabular-nums">
              {dataLoading ? '...' : formatNumber(stats.barangMasukHariIni)}
            </p>
            <p className="text-xs text-slate-500 mt-1">Penerimaan tercatat hari ini</p>
          </div>
          <div className="w-10 h-10 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
            <ArrowDownToLine className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200/80 shadow-xs p-5 flex items-start justify-between">
          <div>
            <p className="text-xs font-medium text-slate-500">Barang Keluar Hari Ini</p>
            <p className="text-2xl font-bold text-[#142D50] mt-1.5 tabular-nums">
              {dataLoading ? '...' : formatNumber(stats.barangKeluarHariIni)}
            </p>
            <p className="text-xs text-slate-500 mt-1">Distribusi internal hari ini</p>
          </div>
          <div className="w-10 h-10 rounded-lg bg-sky-50 text-[#3D91D5] flex items-center justify-center shrink-0">
            <ArrowUpFromLine className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200/80 shadow-xs p-5 flex items-start justify-between">
          <div>
            <p className="text-xs font-medium text-slate-500">Total Nilai Persediaan</p>
            <p className="text-2xl font-bold text-[#142D50] mt-1.5 tabular-nums">
              {dataLoading ? '...' : formatRupiah(stats.totalNilaiPersediaan)}
            </p>
            <p className="text-xs text-slate-500 mt-1">Rata-rata tertimbang bergerak</p>
          </div>
          <div className="w-10 h-10 rounded-lg bg-indigo-50 text-[#142D50] flex items-center justify-center shrink-0">
            <Wallet className="w-5 h-5" />
          </div>
        </div>

        <button
          type="button"
          onClick={() => onNavigate('stock')}
          className="text-left bg-white rounded-xl border border-slate-200/80 shadow-xs p-5 flex items-start justify-between hover:border-[#2878C8]/50 transition-colors"
        >
          <div>
            <p className="text-xs font-medium text-slate-500">Barang dengan Stok Menipis</p>
            <p className="text-2xl font-bold text-[#142D50] mt-1.5 tabular-nums">
              {dataLoading ? '...' : formatNumber(stats.barangMenipis.length)}
            </p>
            <p className="text-xs text-amber-700 mt-1">
              {stats.barangHabis.length} barang berstatus habis
            </p>
          </div>
          <div className="w-10 h-10 rounded-lg bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
            <AlertTriangle className="w-5 h-5" />
          </div>
        </button>
      </section>

      {/* Main Analytics + Stock Alerts Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Monthly Chart */}
        <section className="lg:col-span-2 bg-white rounded-xl border border-slate-200/80 shadow-xs p-6">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 mb-6">
            <div>
              <h3 className="text-base font-bold text-[#142D50]">
                Grafik Barang Masuk dan Keluar per Bulan ({currentYear})
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Perbandingan kuantitas penerimaan dan pengeluaran internal dari database
              </p>
            </div>
            <div className="flex items-center gap-4 text-xs text-slate-600">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-3 rounded-xs bg-[#2878C8]" />
                Barang Masuk
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-3 rounded-xs bg-[#18A6A0]" />
                Barang Keluar
              </span>
            </div>
          </div>

          <div className="h-60 flex items-end gap-2 sm:gap-3 pt-6 pb-2 border-b border-slate-200 relative">
            {MONTH_NAMES.map((label, idx) => {
              const inVal = monthlyChart.masuk[idx];
              const outVal = monthlyChart.keluar[idx];
              const inH = Math.round((inVal / monthlyChart.maxVal) * 100);
              const outH = Math.round((outVal / monthlyChart.maxVal) * 100);
              return (
                <div
                  key={label}
                  onMouseEnter={() => setHoveredMonth(idx)}
                  onMouseLeave={() => setHoveredMonth(null)}
                  className="flex-1 h-full flex flex-col items-center justify-end relative group"
                >
                  {hoveredMonth === idx && (
                    <div className="absolute -top-2 z-20 bg-[#142D50] text-white text-[11px] rounded-lg px-2.5 py-1.5 shadow-md whitespace-nowrap pointer-events-none">
                      <p className="font-semibold">{label} {currentYear}</p>
                      <p className="tabular-nums">Masuk: {formatNumber(inVal)}</p>
                      <p className="tabular-nums">Keluar: {formatNumber(outVal)}</p>
                    </div>
                  )}
                  <div className="w-full flex items-end justify-center gap-1 h-[180px]">
                    <div
                      className="w-2.5 sm:w-3.5 bg-[#2878C8] rounded-t-sm transition-all duration-200"
                      style={{ height: `${Math.max(inVal > 0 ? 4 : 1, inH)}%` }}
                    />
                    <div
                      className="w-2.5 sm:w-3.5 bg-[#18A6A0] rounded-t-sm transition-all duration-200"
                      style={{ height: `${Math.max(outVal > 0 ? 4 : 1, outH)}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
          <div className="flex items-center gap-2 sm:gap-3 pt-2">
            {MONTH_NAMES.map((label) => (
              <div key={label} className="flex-1 text-center text-[11px] font-medium text-slate-500">
                {label}
              </div>
            ))}
          </div>
        </section>

        {/* Low Stock & Out of Stock Alerts */}
        <section className="bg-white rounded-xl border border-slate-200/80 shadow-xs p-6 flex flex-col">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-base font-bold text-[#142D50]">Peringatan Stok Gudang</h3>
            <button
              type="button"
              onClick={() => onNavigate('stock')}
              className="text-xs font-semibold text-[#2878C8] hover:underline inline-flex items-center gap-0.5"
            >
              Lihat Semua
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="space-y-4 flex-1 overflow-y-auto max-h-[260px] pr-1">
            <div>
              <p className="text-xs font-semibold text-red-700 mb-2">
                Barang Habis ({stats.barangHabis.length})
              </p>
              {stats.barangHabis.length === 0 ? (
                <p className="text-xs text-slate-400">Tidak ada barang dengan stok kosong.</p>
              ) : (
                <ul className="space-y-2">
                  {stats.barangHabis.slice(0, 4).map((item) => (
                    <li
                      key={item.id}
                      className="flex items-center justify-between text-xs py-1.5 border-b border-slate-100 last:border-0"
                    >
                      <div className="min-w-0 pr-2">
                        <p className="font-semibold text-[#142D50] truncate">{item.name}</p>
                        <p className="text-slate-500 font-mono">{item.code}</p>
                      </div>
                      <span className="font-semibold text-red-600 tabular-nums shrink-0">
                        0 {item.unit}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="pt-2 border-t border-slate-100">
              <p className="text-xs font-semibold text-amber-700 mb-2">
                Barang Hampir Habis ({stats.barangMenipis.length})
              </p>
              {stats.barangMenipis.length === 0 ? (
                <p className="text-xs text-slate-400">Semua stok berada di atas batas minimum.</p>
              ) : (
                <ul className="space-y-2">
                  {stats.barangMenipis.slice(0, 4).map((item) => (
                    <li
                      key={item.id}
                      className="flex items-center justify-between text-xs py-1.5 border-b border-slate-100 last:border-0"
                    >
                      <div className="min-w-0 pr-2">
                        <p className="font-semibold text-[#142D50] truncate">{item.name}</p>
                        <p className="text-slate-500">Min: {item.minStock} {item.unit}</p>
                      </div>
                      <span className="font-semibold text-amber-700 tabular-nums shrink-0">
                        {formatNumber(item.currentStock)} {item.unit}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </section>
      </div>

      {/* Bottom Tables: Transaksi Terbaru & Aktivitas Pengguna */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <section className="lg:col-span-2 bg-white rounded-xl border border-slate-200/80 shadow-xs overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
            <h3 className="text-base font-bold text-[#142D50]">Transaksi Terbaru</h3>
            <button
              type="button"
              onClick={() => onNavigate('history')}
              className="text-xs font-semibold text-[#2878C8] hover:underline inline-flex items-center gap-0.5"
            >
              Riwayat Lengkap
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
          {recentTransactions.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">
              Belum ada transaksi gudang tercatat. Mulai dengan mencatat stok awal atau barang masuk.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                  <tr>
                    <th className="py-3 px-4 font-semibold">No. Transaksi</th>
                    <th className="py-3 px-4 font-semibold">Tanggal</th>
                    <th className="py-3 px-4 font-semibold">Jenis</th>
                    <th className="py-3 px-4 font-semibold text-right">Qty</th>
                    <th className="py-3 px-4 font-semibold text-right">Nilai</th>
                    <th className="py-3 px-4 font-semibold">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {recentTransactions.map((tx) => (
                    <tr key={tx.id} className="hover:bg-slate-50/70">
                      <td className="py-2.5 px-4 font-mono font-medium text-[#142D50]">
                        {tx.transactionNumber}
                      </td>
                      <td className="py-2.5 px-4 text-slate-600 tabular-nums">
                        {formatDateID(tx.transactionDate, 'DD MMM YYYY')}
                      </td>
                      <td className="py-2.5 px-4 text-slate-700 font-medium">
                        {txTypeLabel(tx.type)}
                      </td>
                      <td className="py-2.5 px-4 text-right tabular-nums font-medium">
                        {formatNumber(tx.totalQuantity)}
                      </td>
                      <td className="py-2.5 px-4 text-right tabular-nums font-medium">
                        {formatRupiah(tx.totalAmount)}
                      </td>
                      <td className="py-2.5 px-4">
                        <span
                          className={`font-semibold ${
                            tx.status === 'SELESAI' ? 'text-emerald-700' : 'text-red-600'
                          }`}
                        >
                          {tx.status === 'SELESAI' ? 'Selesai' : 'Dibatalkan'}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="bg-white rounded-xl border border-slate-200/80 shadow-xs p-6">
          <h3 className="text-base font-bold text-[#142D50] mb-4">Aktivitas Pengguna</h3>
          {recentActivities.length === 0 ? (
            <p className="text-xs text-slate-400">Belum ada aktivitas tercatat.</p>
          ) : (
            <ul className="space-y-3.5">
              {recentActivities.map((act) => (
                <li key={act.id} className="pb-3 border-b border-slate-100 last:border-0 last:pb-0">
                  <p className="text-xs font-semibold text-[#142D50] leading-snug">
                    {act.title}
                  </p>
                  <div className="mt-1 flex items-center gap-2 text-[11px] text-slate-500">
                    <span>{act.actor}</span>
                    <span aria-hidden="true">·</span>
                    <span>{act.role}</span>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">{act.time}</span>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
};
