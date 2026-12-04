import React, { useMemo, useState } from 'react';
import { FileDown, FileSpreadsheet } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import {
  formatDateID,
  formatNumber,
  formatRupiah,
  getPeriodRange,
  PeriodPreset,
  todayISO,
} from '../lib/formatters';
import { computeHistoricalWarehouseState } from '../lib/inventoryEngine';
import { exportOfficialPdfReport, PdfColumn } from '../lib/pdfExport';
import { exportComprehensiveReportExcel } from '../lib/excelExport';

type ReportKind =
  | 'BARANG_MASUK'
  | 'BARANG_KELUAR'
  | 'STOK_AKHIR'
  | 'MUTASI_BARANG'
  | 'DETAIL_BARANG'
  | 'PENYESUAIAN_STOK'
  | 'NILAI_PERSEDIAAN'
  | 'REKAPITULASI';

const REPORT_TYPES: { id: ReportKind; label: string }[] = [
  { id: 'BARANG_MASUK', label: '1. Laporan Barang Masuk' },
  { id: 'BARANG_KELUAR', label: '2. Laporan Barang Keluar' },
  { id: 'STOK_AKHIR', label: '3. Laporan Stok Akhir (Historis)' },
  { id: 'MUTASI_BARANG', label: '4. Laporan Mutasi Barang' },
  { id: 'DETAIL_BARANG', label: '5. Laporan Detail Barang' },
  { id: 'PENYESUAIAN_STOK', label: '6. Laporan Penyesuaian Stok' },
  { id: 'NILAI_PERSEDIAAN', label: '7. Laporan Nilai Persediaan' },
  { id: 'REKAPITULASI', label: '8. Rekapitulasi Transaksi' },
];

const PERIOD_PRESETS: { id: PeriodPreset; label: string }[] = [
  { id: 'HARI_INI', label: 'Hari Ini' },
  { id: 'KEMARIN', label: 'Kemarin' },
  { id: 'MINGGU_INI', label: 'Minggu Ini' },
  { id: 'BULAN_INI', label: 'Bulan Ini' },
  { id: 'BULAN_LALU', label: 'Bulan Lalu' },
  { id: 'TAHUN_INI', label: 'Tahun Ini' },
  { id: 'KHUSUS', label: 'Rentang Tanggal Khusus' },
];

export const ReportsView: React.FC = () => {
  const {
    profile,
    settings,
    items,
    transactions,
    movements,
    adjustments,
  } = useAuth();

  const [reportKind, setReportKind] = useState<ReportKind>('STOK_AKHIR');
  const [periodPreset, setPeriodPreset] = useState<PeriodPreset>('BULAN_INI');
  const [customStart, setCustomStart] = useState(todayISO().slice(0, 8) + '01');
  const [customEnd, setCustomEnd] = useState(todayISO());
  const [exporting, setExporting] = useState(false);

  const range = useMemo(
    () => getPeriodRange(periodPreset, customStart, customEnd),
    [periodPreset, customStart, customEnd]
  );

  // Historical stock position calculated up to range.endDate
  const stockSummary = useMemo(
    () => computeHistoricalWarehouseState(items, movements, range.startDate, range.endDate),
    [items, movements, range]
  );

  const periodTransactions = useMemo(
    () =>
      transactions.filter(
        (t) =>
          t.transactionDate >= range.startDate &&
          t.transactionDate <= range.endDate
      ),
    [transactions, range]
  );

  const completedInPeriod = useMemo(
    () => periodTransactions.filter((t) => t.status === 'SELESAI'),
    [periodTransactions]
  );

  const periodMovements = useMemo(
    () =>
      movements.filter(
        (m) =>
          m.movementDate >= range.startDate &&
          m.movementDate <= range.endDate
      ),
    [movements, range]
  );

  const periodAdjustments = useMemo(
    () =>
      adjustments.filter(
        (a) =>
          a.adjustmentDate >= range.startDate &&
          a.adjustmentDate <= range.endDate
      ),
    [adjustments, range]
  );

  // Period KPI Summary
  const kpi = useMemo(() => {
    const masukTx = completedInPeriod.filter((t) => t.type === 'BARANG_MASUK');
    const keluarTx = completedInPeriod.filter((t) => t.type === 'BARANG_KELUAR');
    const totalMasuk = masukTx.reduce((s, t) => s + t.totalQuantity, 0);
    const nilaiPembelian = masukTx.reduce((s, t) => s + t.totalAmount, 0);
    const totalKeluar = keluarTx.reduce((s, t) => s + t.totalQuantity, 0);
    const jumlahStokAkhir = stockSummary.reduce((s, r) => s + r.stokAkhir, 0);
    const nilaiPersediaan = stockSummary.reduce((s, r) => s + r.nilaiPersediaan, 0);

    return {
      jumlahTransaksi: completedInPeriod.length,
      totalMasuk,
      totalKeluar,
      nilaiPembelian,
      jumlahStokAkhir,
      nilaiPersediaan,
    };
  }, [completedInPeriod, stockSummary]);

  // Build preview + PDF columns & rows for selected reportKind
  const reportTable = useMemo<{
    title: string;
    orientation: 'portrait' | 'landscape';
    columns: PdfColumn[];
    rows: (string | number)[][];
  }>(() => {
    switch (reportKind) {
      case 'BARANG_MASUK': {
        const list = completedInPeriod.filter((t) => t.type === 'BARANG_MASUK');
        return {
          title: 'Laporan Barang Masuk',
          orientation: 'landscape',
          columns: [
            { header: 'No', align: 'center', width: 9 },
            { header: 'No. Transaksi', align: 'left', width: 30 },
            { header: 'Tanggal', align: 'left', width: 25 },
            { header: 'Pemasok / Asal', align: 'left', width: 45 },
            { header: 'No. Referensi', align: 'left', width: 28 },
            { header: 'Qty Masuk', align: 'right', width: 20 },
            { header: 'Nilai Pembelian', align: 'right', width: 32 },
            { header: 'Petugas', align: 'left', width: 30 },
          ],
          rows: list.map((t, i) => [
            String(i + 1),
            t.transactionNumber,
            formatDateID(t.transactionDate, 'DD MMM YYYY'),
            t.supplierOrUnit || '-',
            t.referenceNumber || '-',
            formatNumber(t.totalQuantity),
            formatRupiah(t.totalAmount),
            t.createdByName,
          ]),
        };
      }
      case 'BARANG_KELUAR': {
        const list = completedInPeriod.filter((t) => t.type === 'BARANG_KELUAR');
        return {
          title: 'Laporan Barang Keluar Internal',
          orientation: 'landscape',
          columns: [
            { header: 'No', align: 'center', width: 9 },
            { header: 'No. Transaksi', align: 'left', width: 30 },
            { header: 'Tanggal', align: 'left', width: 25 },
            { header: 'Unit Tujuan', align: 'left', width: 38 },
            { header: 'Penerima', align: 'left', width: 32 },
            { header: 'Keperluan', align: 'left', width: 40 },
            { header: 'Qty Keluar', align: 'right', width: 20 },
            { header: 'Nilai Persediaan', align: 'right', width: 30 },
            { header: 'Petugas', align: 'left', width: 28 },
          ],
          rows: list.map((t, i) => [
            String(i + 1),
            t.transactionNumber,
            formatDateID(t.transactionDate, 'DD MMM YYYY'),
            t.supplierOrUnit || '-',
            t.recipientName || '-',
            t.purpose || '-',
            formatNumber(t.totalQuantity),
            formatRupiah(t.totalAmount),
            t.createdByName,
          ]),
        };
      }
      case 'STOK_AKHIR':
        return {
          title: `Laporan Stok Akhir (Posisi per ${formatDateID(range.endDate)})`,
          orientation: 'landscape',
          columns: [
            { header: 'No', align: 'center', width: 8 },
            { header: 'Kode', align: 'left', width: 22 },
            { header: 'Nama Barang', align: 'left', width: 45 },
            { header: 'Kategori', align: 'left', width: 28 },
            { header: 'Satuan', align: 'left', width: 15 },
            { header: 'Stok Awal', align: 'right', width: 16 },
            { header: 'Masuk', align: 'right', width: 16 },
            { header: 'Keluar', align: 'right', width: 16 },
            { header: 'Penyesuaian', align: 'right', width: 18 },
            { header: 'Stok Akhir', align: 'right', width: 18 },
            { header: 'Status', align: 'left', width: 22 },
          ],
          rows: stockSummary.map((r, i) => [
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
            r.status,
          ]),
        };
      case 'MUTASI_BARANG':
        return {
          title: 'Laporan Mutasi Barang Gudang',
          orientation: 'landscape',
          columns: [
            { header: 'No', align: 'center', width: 8 },
            { header: 'Tanggal', align: 'left', width: 22 },
            { header: 'No. Transaksi', align: 'left', width: 28 },
            { header: 'Jenis', align: 'left', width: 28 },
            { header: 'Kode', align: 'left', width: 20 },
            { header: 'Nama Barang', align: 'left', width: 42 },
            { header: 'Perubahan', align: 'right', width: 18 },
            { header: 'Stok Akhir', align: 'right', width: 18 },
            { header: 'Nilai Mutasi', align: 'right', width: 26 },
            { header: 'Petugas', align: 'left', width: 24 },
          ],
          rows: periodMovements.map((m, i) => [
            String(i + 1),
            formatDateID(m.movementDate, 'DD MMM YYYY'),
            m.transactionNumber,
            m.movementType,
            m.itemCode,
            m.itemName,
            m.quantityChange > 0 ? `+${formatNumber(m.quantityChange)}` : formatNumber(m.quantityChange),
            formatNumber(m.stockAfter),
            formatRupiah(m.totalCost),
            m.createdByName,
          ]),
        };
      case 'DETAIL_BARANG':
        return {
          title: 'Laporan Master Detail & Spesifikasi Barang',
          orientation: 'landscape',
          columns: [
            { header: 'No', align: 'center', width: 8 },
            { header: 'Kode', align: 'left', width: 22 },
            { header: 'Nama Barang', align: 'left', width: 40 },
            { header: 'Kategori', align: 'left', width: 24 },
            { header: 'Merek / Tipe', align: 'left', width: 28 },
            { header: 'Spesifikasi', align: 'left', width: 52 },
            { header: 'Satuan', align: 'left', width: 14 },
            { header: 'Rak', align: 'left', width: 18 },
            { header: 'Min', align: 'right', width: 12 },
            { header: 'Status', align: 'left', width: 16 },
          ],
          rows: items.map((it, i) => [
            String(i + 1),
            it.code,
            it.name,
            it.categoryName,
            [it.brand, it.modelType].filter(Boolean).join(' / ') || '-',
            it.specifications || '-',
            it.unit,
            it.rackLocation || '-',
            formatNumber(it.minStock),
            it.isActive ? 'Aktif' : 'Nonaktif',
          ]),
        };
      case 'PENYESUAIAN_STOK':
        return {
          title: 'Laporan Penyesuaian Stok (Stock Opname)',
          orientation: 'landscape',
          columns: [
            { header: 'No', align: 'center', width: 8 },
            { header: 'No. Penyesuaian', align: 'left', width: 28 },
            { header: 'Tanggal', align: 'left', width: 22 },
            { header: 'Kode & Nama Barang', align: 'left', width: 45 },
            { header: 'Sistem', align: 'right', width: 16 },
            { header: 'Aktual', align: 'right', width: 16 },
            { header: 'Selisih', align: 'right', width: 16 },
            { header: 'Alasan', align: 'left', width: 48 },
            { header: 'Status', align: 'left', width: 22 },
            { header: 'Petugas', align: 'left', width: 25 },
          ],
          rows: periodAdjustments.map((a, i) => [
            String(i + 1),
            a.adjustmentNumber,
            formatDateID(a.adjustmentDate, 'DD MMM YYYY'),
            `${a.itemCode} - ${a.itemName}`,
            formatNumber(a.systemStock),
            formatNumber(a.actualStock),
            a.difference > 0 ? `+${formatNumber(a.difference)}` : formatNumber(a.difference),
            a.reason,
            a.approvalStatus,
            a.officerName,
          ]),
        };
      case 'NILAI_PERSEDIAAN':
        return {
          title: `Laporan Penilaian Nilai Persediaan (Per ${formatDateID(range.endDate)})`,
          orientation: 'portrait',
          columns: [
            { header: 'No', align: 'center', width: 9 },
            { header: 'Kode', align: 'left', width: 24 },
            { header: 'Nama Barang', align: 'left', width: 52 },
            { header: 'Stok Akhir', align: 'right', width: 22 },
            { header: 'Harga Rata-Rata', align: 'right', width: 32 },
            { header: 'Nilai Persediaan', align: 'right', width: 36 },
          ],
          rows: stockSummary.map((r, i) => [
            String(i + 1),
            r.item.code,
            r.item.name,
            `${formatNumber(r.stokAkhir)} ${r.item.unit}`,
            formatRupiah(r.hargaRataRata),
            formatRupiah(r.nilaiPersediaan),
          ]),
        };
      case 'REKAPITULASI':
      default:
        return {
          title: 'Laporan Rekapitulasi Transaksi Gudang',
          orientation: 'landscape',
          columns: [
            { header: 'No', align: 'center', width: 9 },
            { header: 'No. Transaksi', align: 'left', width: 30 },
            { header: 'Tanggal', align: 'left', width: 24 },
            { header: 'Jenis', align: 'left', width: 28 },
            { header: 'Asal / Tujuan', align: 'left', width: 44 },
            { header: 'Total Qty', align: 'right', width: 20 },
            { header: 'Nilai Transaksi', align: 'right', width: 30 },
            { header: 'Petugas', align: 'left', width: 28 },
            { header: 'Status', align: 'left', width: 20 },
          ],
          rows: periodTransactions.map((t, i) => [
            String(i + 1),
            t.transactionNumber,
            formatDateID(t.transactionDate, 'DD MMM YYYY'),
            t.type.replace('_', ' '),
            t.supplierOrUnit || '-',
            formatNumber(t.totalQuantity),
            formatRupiah(t.totalAmount),
            t.createdByName,
            t.status,
          ]),
        };
    }
  }, [reportKind, completedInPeriod, periodTransactions, stockSummary, periodMovements, items, periodAdjustments, range.endDate]);

  const handleExportPdf = async () => {
    setExporting(true);
    try {
      await exportOfficialPdfReport({
        settings,
        title: reportTable.title,
        periodLabel: range.label,
        orientation: reportTable.orientation,
        columns: reportTable.columns,
        rows: reportTable.rows,
        summary: [
          { label: 'Jumlah Transaksi Periode', value: formatNumber(kpi.jumlahTransaksi) },
          { label: 'Total Barang Masuk', value: formatNumber(kpi.totalMasuk) },
          { label: 'Total Barang Keluar', value: formatNumber(kpi.totalKeluar) },
          { label: 'Nilai Pembelian Barang', value: formatRupiah(kpi.nilaiPembelian) },
          { label: 'Jumlah Stok Akhir Periode', value: formatNumber(kpi.jumlahStokAkhir) },
          { label: 'Total Nilai Persediaan', value: formatRupiah(kpi.nilaiPersediaan) },
        ],
        fileName: `${reportKind}_${range.startDate}_${range.endDate}.pdf`,
        printedBy: profile?.fullName,
      });
    } finally {
      setExporting(false);
    }
  };

  const handleExportExcel = async () => {
    setExporting(true);
    try {
      await exportComprehensiveReportExcel({
        settings,
        periodLabel: range.label,
        startDate: range.startDate,
        endDate: range.endDate,
        transactions,
        stockSummary,
        movements,
        adjustments,
        fileName: `Laporan_Gudang_Koperasi_Marga_Wiyata_Makmur_${range.startDate}_${range.endDate}.xlsx`,
      });
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-[#142D50]">Pusat Laporan Administrasi Gudang</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Laporan historis akurat per periode dengan ekspor resmi PDF A4 dan Excel multi-lembar
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            disabled={exporting}
            onClick={handleExportPdf}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#142D50] hover:bg-[#0f223d] text-white text-xs sm:text-sm font-semibold disabled:opacity-60 whitespace-nowrap"
          >
            <FileDown className="w-4 h-4" />
            Unduh PDF Resmi
          </button>
          <button
            type="button"
            disabled={exporting}
            onClick={handleExportExcel}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#18A6A0] hover:bg-[#148d88] text-white text-xs sm:text-sm font-semibold disabled:opacity-60 whitespace-nowrap"
          >
            <FileSpreadsheet className="w-4 h-4" />
            Unduh Excel Lengkap
          </button>
        </div>
      </div>

      {/* Selector Panel */}
      <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-4 shadow-xs">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="lg:col-span-2">
            <label className="block text-xs font-semibold text-[#142D50] mb-1">
              Jenis Laporan
            </label>
            <select
              value={reportKind}
              onChange={(e) => setReportKind(e.target.value as ReportKind)}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 bg-white font-medium"
            >
              {REPORT_TYPES.map((rt) => (
                <option key={rt.id} value={rt.id}>
                  {rt.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#142D50] mb-1">
              Pilihan Periode
            </label>
            <select
              value={periodPreset}
              onChange={(e) => setPeriodPreset(e.target.value as PeriodPreset)}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 bg-white"
            >
              {PERIOD_PRESETS.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#142D50] mb-1">
              Rentang Aktif
            </label>
            <p className="px-3 py-2 text-xs rounded-lg bg-slate-50 border border-slate-200 text-[#142D50] font-medium truncate">
              {range.label}
            </p>
          </div>
        </div>

        {periodPreset === 'KHUSUS' && (
          <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-slate-100">
            <div>
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                Tanggal Mulai
              </label>
              <input
                type="date"
                value={customStart}
                onChange={(e) => setCustomStart(e.target.value)}
                className="px-3 py-1.5 text-sm rounded-lg border border-slate-200"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                Tanggal Akhir
              </label>
              <input
                type="date"
                value={customEnd}
                onChange={(e) => setCustomEnd(e.target.value)}
                className="px-3 py-1.5 text-sm rounded-lg border border-slate-200"
              />
            </div>
          </div>
        )}
      </div>

      {/* Period Summary Strip */}
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
        <div className="bg-white rounded-xl border border-slate-200 p-4">
          <p className="text-[11px] text-slate-500">Jumlah Transaksi</p>
          <p className="text-lg font-bold text-[#142D50] mt-1 tabular-nums">
            {formatNumber(kpi.jumlahTransaksi)}
          </p>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-4">
          <p className="text-[11px] text-slate-500">Total Barang Masuk</p>
          <p className="text-lg font-bold text-emerald-700 mt-1 tabular-nums">
            {formatNumber(kpi.totalMasuk)}
          </p>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-4">
          <p className="text-[11px] text-slate-500">Total Barang Keluar</p>
          <p className="text-lg font-bold text-[#2878C8] mt-1 tabular-nums">
            {formatNumber(kpi.totalKeluar)}
          </p>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-4">
          <p className="text-[11px] text-slate-500">Nilai Pembelian</p>
          <p className="text-base font-bold text-[#142D50] mt-1 tabular-nums">
            {formatRupiah(kpi.nilaiPembelian)}
          </p>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-4">
          <p className="text-[11px] text-slate-500">Jumlah Stok Akhir</p>
          <p className="text-lg font-bold text-[#142D50] mt-1 tabular-nums">
            {formatNumber(kpi.jumlahStokAkhir)}
          </p>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-4">
          <p className="text-[11px] text-slate-500">Nilai Persediaan</p>
          <p className="text-base font-bold text-[#142D50] mt-1 tabular-nums">
            {formatRupiah(kpi.nilaiPersediaan)}
          </p>
        </div>
      </div>

      {/* Preview Table */}
      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-xs">
        <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
          <div>
            <h3 className="text-sm font-bold text-[#142D50]">{reportTable.title}</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Periode: {range.label} · {reportTable.rows.length} baris data
            </p>
          </div>
        </div>
        <div className="overflow-x-auto max-h-[520px]">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 sticky top-0 text-slate-600">
              <tr>
                {reportTable.columns.map((col, idx) => (
                  <th
                    key={idx}
                    className={`py-3 px-3 font-semibold whitespace-nowrap ${
                      col.align === 'right'
                        ? 'text-right'
                        : col.align === 'center'
                        ? 'text-center'
                        : 'text-left'
                    }`}
                  >
                    {col.header}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {reportTable.rows.length === 0 ? (
                <tr>
                  <td
                    colSpan={reportTable.columns.length}
                    className="py-10 text-center text-slate-500"
                  >
                    Tidak ada data pada periode laporan ini.
                  </td>
                </tr>
              ) : (
                reportTable.rows.map((row, rIdx) => (
                  <tr key={rIdx} className="hover:bg-slate-50/70">
                    {row.map((cell, cIdx) => {
                      const align = reportTable.columns[cIdx]?.align || 'left';
                      return (
                        <td
                          key={cIdx}
                          className={`py-2.5 px-3 tabular-nums ${
                            align === 'right'
                              ? 'text-right'
                              : align === 'center'
                              ? 'text-center'
                              : 'text-left'
                          }`}
                        >
                          {cell}
                        </td>
                      );
                    })}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
