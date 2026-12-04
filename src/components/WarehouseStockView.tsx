import React, { useMemo, useState } from 'react';
import {
  Search,
  AlertTriangle,
  FileDown,
  FileSpreadsheet,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import {
  formatDateID,
  formatNumber,
  formatRupiah,
  getPeriodRange,
  todayISO,
} from '../lib/formatters';
import { computeHistoricalWarehouseState } from '../lib/inventoryEngine';
import { exportOfficialPdfReport } from '../lib/pdfExport';
import { exportSingleSheetExcel } from '../lib/excelExport';
import { InitialStockSection } from './InitialStockSection';

export const WarehouseStockView: React.FC = () => {
  const { profile, settings, items, categories, movements } = useAuth();
  const isAdmin = profile?.role === 'ADMIN';

  const [tab, setTab] = useState<'STOCK' | 'INITIAL'>('STOCK');
  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'Tersedia' | 'Stok Menipis' | 'Stok Habis'>('ALL');
  const defaultRange = getPeriodRange('BULAN_INI');
  const [startDate, setStartDate] = useState(defaultRange.startDate);
  const [endDate, setEndDate] = useState(todayISO());

  const stockRows = useMemo(
    () => computeHistoricalWarehouseState(items, movements, startDate, endDate),
    [items, movements, startDate, endDate]
  );

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return stockRows.filter((r) => {
      if (catFilter !== 'ALL' && r.item.categoryId !== catFilter) return false;
      if (statusFilter !== 'ALL' && r.status !== statusFilter) return false;
      if (q) {
        return (
          r.item.code.toLowerCase().includes(q) ||
          r.item.name.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [stockRows, search, catFilter, statusFilter]);

  const lowOrOutItems = useMemo(
    () => stockRows.filter((r) => r.item.isActive && (r.status === 'Stok Menipis' || r.status === 'Stok Habis')),
    [stockRows]
  );

  const totals = useMemo(() => {
    return filteredRows.reduce(
      (acc, r) => ({
        stokAwal: acc.stokAwal + r.stokAwal,
        masuk: acc.masuk + r.totalMasuk,
        keluar: acc.keluar + r.totalKeluar,
        penyesuaian: acc.penyesuaian + r.penyesuaianNet,
        stokAkhir: acc.stokAkhir + r.stokAkhir,
        nilai: acc.nilai + r.nilaiPersediaan,
      }),
      { stokAwal: 0, masuk: 0, keluar: 0, penyesuaian: 0, stokAkhir: 0, nilai: 0 }
    );
  }, [filteredRows]);

  const handleExportPdf = async () => {
    await exportOfficialPdfReport({
      settings,
      title: 'Laporan Posisi Stok Gudang & Nilai Persediaan',
      periodLabel: `${formatDateID(startDate)} s.d. ${formatDateID(endDate)}`,
      orientation: 'landscape',
      columns: [
        { header: 'No', align: 'center', width: 9 },
        { header: 'Kode', align: 'left', width: 22 },
        { header: 'Nama Barang', align: 'left', width: 42 },
        { header: 'Kategori', align: 'left', width: 26 },
        { header: 'Satuan', align: 'left', width: 15 },
        { header: 'Awal', align: 'right', width: 15 },
        { header: 'Masuk', align: 'right', width: 15 },
        { header: 'Keluar', align: 'right', width: 15 },
        { header: 'Penyesuaian', align: 'right', width: 18 },
        { header: 'Akhir', align: 'right', width: 16 },
        { header: 'Harga Rata2', align: 'right', width: 25 },
        { header: 'Nilai Persediaan', align: 'right', width: 28 },
        { header: 'Status', align: 'left', width: 22 },
      ],
      rows: filteredRows.map((r, i) => [
        String(i + 1),
        r.item.code,
        r.item.name,
        r.item.categoryName,
        r.item.unit,
        formatNumber(r.stokAwal),
        formatNumber(r.totalMasuk),
        formatNumber(r.totalKeluar),
        formatNumber(r.penyesuaianNet),
        formatNumber(r.stokAkhir),
        formatRupiah(r.hargaRataRata),
        formatRupiah(r.nilaiPersediaan),
        r.status,
      ]),
      summary: [
        { label: 'Total Jenis Barang', value: String(filteredRows.length) },
        { label: 'Total Stok Akhir', value: formatNumber(totals.stokAkhir) },
        { label: 'Total Nilai Persediaan', value: formatRupiah(totals.nilai) },
      ],
      fileName: `Stok_Gudang_${endDate}.pdf`,
      printedBy: profile?.fullName,
    });
  };

  const handleExportExcel = async () => {
    await exportSingleSheetExcel({
      settings,
      sheetName: 'Stok Gudang',
      title: 'Laporan Posisi Stok Gudang & Nilai Persediaan',
      periodLabel: `${formatDateID(startDate)} s.d. ${formatDateID(endDate)}`,
      headers: [
        'No',
        'Kode Barang',
        'Nama Barang',
        'Kategori',
        'Satuan',
        'Stok Awal',
        'Total Masuk',
        'Total Keluar',
        'Penyesuaian Stok',
        'Stok Akhir',
        'Harga Rata-Rata',
        'Nilai Persediaan',
        'Status Stok',
      ],
      rows: filteredRows.map((r, i) => [
        i + 1,
        r.item.code,
        r.item.name,
        r.item.categoryName,
        r.item.unit,
        r.stokAwal,
        r.totalMasuk,
        r.totalKeluar,
        r.penyesuaianNet,
        r.stokAkhir,
        Math.round(r.hargaRataRata),
        Math.round(r.nilaiPersediaan),
        r.status,
      ]),
      numberCols: [0, 5, 6, 7, 8, 9],
      currencyCols: [10, 11],
      summaryRow: [
        '',
        'TOTAL',
        '',
        '',
        '',
        totals.stokAwal,
        totals.masuk,
        totals.keluar,
        totals.penyesuaian,
        totals.stokAkhir,
        '',
        Math.round(totals.nilai),
        '',
      ],
      fileName: `Stok_Gudang_${endDate}.xlsx`,
    });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-[#142D50]">Stok Gudang & Stok Awal</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Rekapitulasi stok dihitung otomatis dari buku besar pergerakan barang (rata-rata tertimbang bergerak)
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg self-start">
          <button
            type="button"
            onClick={() => setTab('STOCK')}
            className={`px-4 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
              tab === 'STOCK' ? 'bg-white text-[#142D50] shadow-xs' : 'text-slate-600 hover:text-[#142D50]'
            }`}
          >
            Posisi Stok Gudang
          </button>
          {isAdmin && (
            <button
              type="button"
              onClick={() => setTab('INITIAL')}
              className={`px-4 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                tab === 'INITIAL' ? 'bg-white text-[#142D50] shadow-xs' : 'text-slate-600 hover:text-[#142D50]'
              }`}
            >
              Stok Awal & Impor Excel
            </button>
          )}
        </div>
      </div>

      {tab === 'INITIAL' ? (
        <InitialStockSection />
      ) : (
        <>
          {settings.lowStockAlertEnabled && lowOrOutItems.length > 0 && (
            <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 flex items-start gap-3">
              <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
              <div className="text-xs text-amber-900">
                <p className="font-bold">
                  Peringatan Batas Minimum Stok ({lowOrOutItems.length} barang)
                </p>
                <p className="mt-0.5 text-amber-800">
                  {lowOrOutItems
                    .slice(0, 5)
                    .map((r) => `${r.item.name} (${formatNumber(r.stokAkhir)} ${r.item.unit})`)
                    .join(' · ')}
                  {lowOrOutItems.length > 5 ? ` · dan ${lowOrOutItems.length - 5} barang lainnya.` : ''}
                </p>
              </div>
            </div>
          )}

          {/* Filter & Export Bar */}
          <div className="bg-white rounded-xl border border-slate-200 p-4 flex flex-wrap items-center gap-3">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Cari kode atau nama barang..."
                className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-slate-200"
              />
            </div>
            <select
              value={catFilter}
              onChange={(e) => setCatFilter(e.target.value)}
              className="px-3 py-2 text-xs rounded-lg border border-slate-200 bg-white"
            >
              <option value="ALL">Semua Kategori</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
            <select
              value={statusFilter}
              onChange={(e) =>
                setStatusFilter(
                  e.target.value as 'ALL' | 'Tersedia' | 'Stok Menipis' | 'Stok Habis'
                )
              }
              className="px-3 py-2 text-xs rounded-lg border border-slate-200 bg-white"
            >
              <option value="ALL">Semua Status</option>
              <option value="Tersedia">Tersedia</option>
              <option value="Stok Menipis">Stok Menipis</option>
              <option value="Stok Habis">Stok Habis</option>
            </select>
            <div className="flex items-center gap-1.5 text-xs">
              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="px-2.5 py-2 rounded-lg border border-slate-200"
                title="Tanggal awal mutasi"
              />
              <span className="text-slate-400">s.d.</span>
              <input
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="px-2.5 py-2 rounded-lg border border-slate-200"
                title="Tanggal akhir posisi stok"
              />
            </div>
            <button
              type="button"
              onClick={handleExportPdf}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 text-xs font-semibold text-[#142D50] hover:bg-slate-50"
            >
              <FileDown className="w-4 h-4 text-red-600" />
              PDF
            </button>
            <button
              type="button"
              onClick={handleExportExcel}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 text-xs font-semibold text-[#142D50] hover:bg-slate-50"
            >
              <FileSpreadsheet className="w-4 h-4 text-emerald-600" />
              Excel
            </button>
          </div>

          {/* 13-Column Stock Table */}
          <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-xs">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <tr>
                    <th className="py-3 px-3 font-semibold text-center">No</th>
                    <th className="py-3 px-3 font-semibold">Kode</th>
                    <th className="py-3 px-3 font-semibold">Nama Barang</th>
                    <th className="py-3 px-3 font-semibold">Kategori</th>
                    <th className="py-3 px-3 font-semibold">Satuan</th>
                    <th className="py-3 px-3 font-semibold text-right">Stok Awal</th>
                    <th className="py-3 px-3 font-semibold text-right">Masuk</th>
                    <th className="py-3 px-3 font-semibold text-right">Keluar</th>
                    <th className="py-3 px-3 font-semibold text-right">Penyesuaian</th>
                    <th className="py-3 px-3 font-semibold text-right">Stok Akhir</th>
                    <th className="py-3 px-3 font-semibold text-right">Harga Rata2</th>
                    <th className="py-3 px-3 font-semibold text-right">Nilai Persediaan</th>
                    <th className="py-3 px-3 font-semibold">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredRows.length === 0 ? (
                    <tr>
                      <td colSpan={13} className="py-10 text-center text-slate-500">
                        Tidak ada data stok barang sesuai filter.
                      </td>
                    </tr>
                  ) : (
                    filteredRows.map((r, idx) => (
                      <tr key={r.item.id} className="hover:bg-slate-50/70">
                        <td className="py-2.5 px-3 text-center tabular-nums text-slate-500">
                          {idx + 1}
                        </td>
                        <td className="py-2.5 px-3 font-mono font-semibold text-[#142D50] whitespace-nowrap">
                          {r.item.code}
                        </td>
                        <td className="py-2.5 px-3 font-medium text-[#142D50]">{r.item.name}</td>
                        <td className="py-2.5 px-3 text-slate-600">{r.item.categoryName}</td>
                        <td className="py-2.5 px-3 text-slate-700">{r.item.unit}</td>
                        <td className="py-2.5 px-3 text-right tabular-nums">
                          {formatNumber(r.stokAwal)}
                        </td>
                        <td className="py-2.5 px-3 text-right tabular-nums text-emerald-700">
                          {formatNumber(r.totalMasuk)}
                        </td>
                        <td className="py-2.5 px-3 text-right tabular-nums text-[#2878C8]">
                          {formatNumber(r.totalKeluar)}
                        </td>
                        <td className="py-2.5 px-3 text-right tabular-nums">
                          {r.penyesuaianNet > 0 ? `+${formatNumber(r.penyesuaianNet)}` : formatNumber(r.penyesuaianNet)}
                        </td>
                        <td className="py-2.5 px-3 text-right tabular-nums font-bold text-[#142D50]">
                          {formatNumber(r.stokAkhir)}
                        </td>
                        <td className="py-2.5 px-3 text-right tabular-nums text-slate-700">
                          {formatRupiah(r.hargaRataRata)}
                        </td>
                        <td className="py-2.5 px-3 text-right tabular-nums font-semibold text-[#142D50]">
                          {formatRupiah(r.nilaiPersediaan)}
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          <span
                            className={`font-semibold ${
                              r.status === 'Tersedia'
                                ? 'text-emerald-700'
                                : r.status === 'Stok Menipis'
                                ? 'text-amber-700'
                                : 'text-red-600'
                            }`}
                          >
                            {r.status}
                          </span>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
                {filteredRows.length > 0 && (
                  <tfoot className="bg-slate-50 border-t-2 border-slate-200 font-bold text-[#142D50]">
                    <tr>
                      <td colSpan={5} className="py-3 px-3 text-right">
                        TOTAL
                      </td>
                      <td className="py-3 px-3 text-right tabular-nums">{formatNumber(totals.stokAwal)}</td>
                      <td className="py-3 px-3 text-right tabular-nums">{formatNumber(totals.masuk)}</td>
                      <td className="py-3 px-3 text-right tabular-nums">{formatNumber(totals.keluar)}</td>
                      <td className="py-3 px-3 text-right tabular-nums">{formatNumber(totals.penyesuaian)}</td>
                      <td className="py-3 px-3 text-right tabular-nums">{formatNumber(totals.stokAkhir)}</td>
                      <td className="py-3 px-3 text-right">-</td>
                      <td className="py-3 px-3 text-right tabular-nums">{formatRupiah(totals.nilai)}</td>
                      <td className="py-3 px-3" />
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
};
