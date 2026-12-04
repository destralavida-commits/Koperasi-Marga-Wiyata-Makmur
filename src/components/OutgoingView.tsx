import React, { useMemo, useState } from 'react';
import {
  Plus,
  Trash2,
  Search,
  Printer,
  Eye,
  FileDown,
  FileSpreadsheet,
  Save,
  X,
  AlertCircle,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from './ToastProvider';
import {
  formatDateID,
  formatNumber,
  formatRupiah,
  OUTGOING_PURPOSES,
  todayISO,
  translateFirestoreError,
} from '../lib/formatters';
import { recordBarangKeluar } from '../lib/inventoryEngine';
import { exportOfficialPdfReport, exportTransactionReceiptPdf } from '../lib/pdfExport';
import { exportSingleSheetExcel } from '../lib/excelExport';
import { WarehouseTransaction } from '../types/inventory';

interface OutgoingLineForm {
  itemId: string;
  quantity: number;
  notes: string;
}

export const OutgoingView: React.FC = () => {
  const { profile, settings, items, transactions, transactionDetails } = useAuth();
  const { showToast, confirmAction } = useToast();

  const [showForm, setShowForm] = useState(true);
  const [txDate, setTxDate] = useState(todayISO());
  const [targetUnit, setTargetUnit] = useState('');
  const [recipientName, setRecipientName] = useState('');
  const [purpose, setPurpose] = useState(OUTGOING_PURPOSES[0]);
  const [notes, setNotes] = useState('');
  const [lines, setLines] = useState<OutgoingLineForm[]>([
    { itemId: '', quantity: 1, notes: '' },
  ]);
  const [saving, setSaving] = useState(false);

  // Filters
  const [search, setSearch] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [selectedTx, setSelectedTx] = useState<WarehouseTransaction | null>(null);

  const activeItems = useMemo(() => items.filter((i) => i.isActive), [items]);
  const outgoingTransactions = useMemo(
    () => transactions.filter((t) => t.type === 'BARANG_KELUAR'),
    [transactions]
  );

  const detailsByTxId = useMemo(() => {
    const map = new Map<string, typeof transactionDetails>();
    for (const d of transactionDetails) {
      const list = map.get(d.transactionId) || [];
      list.push(d);
      map.set(d.transactionId, list);
    }
    return map;
  }, [transactionDetails]);

  const filteredTransactions = useMemo(() => {
    const q = search.trim().toLowerCase();
    return outgoingTransactions.filter((t) => {
      if (dateFrom && t.transactionDate < dateFrom) return false;
      if (dateTo && t.transactionDate > dateTo) return false;
      if (q) {
        const dets = detailsByTxId.get(t.id) || [];
        const itemMatch = dets.some(
          (d) =>
            d.itemName.toLowerCase().includes(q) ||
            d.itemCode.toLowerCase().includes(q)
        );
        return (
          t.transactionNumber.toLowerCase().includes(q) ||
          (t.supplierOrUnit || '').toLowerCase().includes(q) ||
          (t.recipientName || '').toLowerCase().includes(q) ||
          itemMatch
        );
      }
      return true;
    });
  }, [outgoingTransactions, search, dateFrom, dateTo, detailsByTxId]);

  // Compute total requested qty per item across lines to detect cumulative overflow
  const requestedPerItem = useMemo(() => {
    const map = new Map<string, number>();
    for (const l of lines) {
      if (!l.itemId) continue;
      map.set(l.itemId, (map.get(l.itemId) || 0) + (Number(l.quantity) || 0));
    }
    return map;
  }, [lines]);

  const hasInsufficientStock = useMemo(() => {
    for (const [itemId, reqQty] of requestedPerItem.entries()) {
      const item = items.find((i) => i.id === itemId);
      if (!item || reqQty > item.currentStock) return true;
    }
    return false;
  }, [requestedPerItem, items]);

  const actor = useMemo(
    () => ({
      uid: profile?.uid || '',
      fullName: profile?.fullName || 'Petugas',
      role: profile?.role || 'PETUGAS',
    }),
    [profile]
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!targetUnit.trim() || !recipientName.trim()) {
      showToast('warning', 'Data Tujuan Belum Lengkap', 'Isi bagian/unit tujuan dan nama penerima.');
      return;
    }
    const validLines = lines.filter((l) => l.itemId && l.quantity > 0);
    if (validLines.length === 0) {
      showToast('warning', 'Daftar Barang Kosong', 'Pilih minimal satu barang dengan jumlah keluar > 0.');
      return;
    }
    if (hasInsufficientStock) {
      showToast('error', 'Stok Tidak Mencukupi', 'Jumlah barang keluar melebihi stok gudang yang tersedia.');
      return;
    }

    const ok = await confirmAction({
      title: 'Simpan Pengeluaran Barang Internal?',
      message: `Mengeluarkan ${validLines.length} baris barang untuk bagian "${targetUnit.trim()}" (Penerima: ${recipientName.trim()}). Stok akan dikurangi secara otomatis.`,
      confirmLabel: 'Simpan Pengeluaran',
    });
    if (!ok) return;

    setSaving(true);
    try {
      const res = await recordBarangKeluar(actor, {
        transactionDate: txDate,
        targetUnit: targetUnit.trim(),
        recipientName: recipientName.trim(),
        purpose,
        notes: notes.trim(),
        lines: validLines,
      });
      showToast('success', 'Barang Keluar Tersimpan', `Nomor transaksi: ${res.txNumber}`);
      setTargetUnit('');
      setRecipientName('');
      setNotes('');
      setLines([{ itemId: '', quantity: 1, notes: '' }]);
    } catch (err) {
      showToast('error', 'Gagal Menyimpan Barang Keluar', translateFirestoreError(err));
    } finally {
      setSaving(false);
    }
  };

  const handleExportPdf = async () => {
    await exportOfficialPdfReport({
      settings,
      title: 'Laporan Transaksi Barang Keluar Internal',
      periodLabel:
        dateFrom || dateTo
          ? `${dateFrom ? formatDateID(dateFrom) : 'Awal'} s.d. ${dateTo ? formatDateID(dateTo) : 'Sekarang'}`
          : 'Seluruh Periode',
      orientation: 'landscape',
      columns: [
        { header: 'No', align: 'center', width: 10 },
        { header: 'No. Transaksi', align: 'left', width: 30 },
        { header: 'Tanggal', align: 'left', width: 24 },
        { header: 'Unit Tujuan', align: 'left', width: 36 },
        { header: 'Penerima', align: 'left', width: 32 },
        { header: 'Keperluan', align: 'left', width: 42 },
        { header: 'Total Qty', align: 'right', width: 20 },
        { header: 'Nilai Pokok', align: 'right', width: 32 },
        { header: 'Petugas', align: 'left', width: 28 },
      ],
      rows: filteredTransactions.map((t, idx) => [
        String(idx + 1),
        t.transactionNumber,
        formatDateID(t.transactionDate, 'DD MMM YYYY'),
        t.supplierOrUnit || '-',
        t.recipientName || '-',
        t.purpose || '-',
        formatNumber(t.totalQuantity),
        formatRupiah(t.totalAmount),
        t.createdByName,
      ]),
      summary: [
        { label: 'Jumlah Transaksi', value: String(filteredTransactions.length) },
        {
          label: 'Total Nilai Distribusi (Selesai)',
          value: formatRupiah(
            filteredTransactions
              .filter((t) => t.status === 'SELESAI')
              .reduce((s, t) => s + t.totalAmount, 0)
          ),
        },
      ],
      fileName: `Laporan_Barang_Keluar_${todayISO()}.pdf`,
      printedBy: profile?.fullName,
    });
  };

  const handleExportExcel = async () => {
    const activeRows = filteredTransactions.filter((t) => t.status === 'SELESAI');
    await exportSingleSheetExcel({
      settings,
      sheetName: 'Barang Keluar',
      title: 'Laporan Transaksi Barang Keluar Internal',
      periodLabel:
        dateFrom || dateTo
          ? `${dateFrom || 'Awal'} s.d. ${dateTo || 'Sekarang'}`
          : 'Seluruh Periode',
      headers: [
        'No',
        'Nomor Transaksi',
        'Tanggal Keluar',
        'Bagian / Unit Tujuan',
        'Nama Penerima',
        'Keperluan Penggunaan',
        'Total Kuantitas',
        'Nilai Persediaan',
        'Petugas Pencatat',
        'Status',
      ],
      rows: filteredTransactions.map((t, i) => [
        i + 1,
        t.transactionNumber,
        formatDateID(t.transactionDate),
        t.supplierOrUnit || '-',
        t.recipientName || '-',
        t.purpose || '-',
        t.totalQuantity,
        t.totalAmount,
        t.createdByName,
        t.status,
      ]),
      numberCols: [0, 6],
      currencyCols: [7],
      summaryRow: [
        '',
        'TOTAL (SELESAI)',
        '',
        '',
        '',
        '',
        activeRows.reduce((s, t) => s + t.totalQuantity, 0),
        activeRows.reduce((s, t) => s + t.totalAmount, 0),
        '',
        '',
      ],
      fileName: `Barang_Keluar_${todayISO()}.xlsx`,
    });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-[#142D50]">Pencatatan Barang Keluar Internal</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Distribusi barang untuk kebutuhan operasional dan administrasi internal koperasi (non-penjualan)
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowForm((v) => !v)}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#2878C8] hover:bg-[#1e60a3] text-white text-xs sm:text-sm font-semibold whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            {showForm ? 'Sembunyikan Formulir' : 'Catat Barang Keluar'}
          </button>
          <button
            type="button"
            onClick={handleExportPdf}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-[#142D50] hover:bg-slate-50 whitespace-nowrap"
          >
            <FileDown className="w-4 h-4 text-red-600" />
            Ekspor PDF
          </button>
          <button
            type="button"
            onClick={handleExportExcel}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-[#142D50] hover:bg-slate-50 whitespace-nowrap"
          >
            <FileSpreadsheet className="w-4 h-4 text-emerald-600" />
            Ekspor Excel
          </button>
        </div>
      </div>

      {showForm && (
        <form onSubmit={handleSubmit} className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2 bg-slate-50/70">
            <h3 className="text-sm font-bold text-[#142D50]">Formulir Pengeluaran Barang Internal</h3>
            <span className="text-xs text-slate-500">
              Petugas Pencatat: <strong className="text-[#142D50]">{profile?.fullName}</strong>
            </span>
          </div>

          <div className="p-6 space-y-5">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div>
                <label className="block text-xs font-semibold text-[#142D50] mb-1">
                  Tanggal Keluar *
                </label>
                <input
                  required
                  type="date"
                  value={txDate}
                  onChange={(e) => setTxDate(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#142D50] mb-1">
                  Bagian / Unit Tujuan *
                </label>
                <input
                  required
                  type="text"
                  value={targetUnit}
                  onChange={(e) => setTargetUnit(e.target.value)}
                  placeholder="Contoh: Bagian Administrasi & Umum"
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#142D50] mb-1">
                  Nama Penerima *
                </label>
                <input
                  required
                  type="text"
                  value={recipientName}
                  onChange={(e) => setRecipientName(e.target.value)}
                  placeholder="Nama staf penerima"
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#142D50] mb-1">
                  Keperluan Penggunaan *
                </label>
                <select
                  value={purpose}
                  onChange={(e) => setPurpose(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 bg-white"
                >
                  {OUTGOING_PURPOSES.map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-2 lg:col-span-4">
                <label className="block text-xs font-semibold text-[#142D50] mb-1">
                  Keterangan Tambahan
                </label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Catatan detail penggunaan barang"
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200"
                />
              </div>
            </div>

            <div className="border border-slate-200 rounded-xl overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <tr>
                    <th className="py-2.5 px-3 font-semibold">Pilih Barang *</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Stok Tersedia</th>
                    <th className="py-2.5 px-3 font-semibold">Satuan</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Jumlah Keluar *</th>
                    <th className="py-2.5 px-3 font-semibold">Catatan Baris</th>
                    <th className="py-2.5 px-3 text-right">Hapus</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {lines.map((line, idx) => {
                    const item = items.find((i) => i.id === line.itemId);
                    const totalReq = line.itemId ? requestedPerItem.get(line.itemId) || 0 : 0;
                    const overStock = item ? totalReq > item.currentStock : false;
                    return (
                      <tr key={idx} className={overStock ? 'bg-red-50/40' : ''}>
                        <td className="py-2.5 px-3 min-w-[260px]">
                          <select
                            value={line.itemId}
                            onChange={(e) =>
                              setLines((prev) =>
                                prev.map((l, i) =>
                                  i === idx ? { ...l, itemId: e.target.value } : l
                                )
                              )
                            }
                            className="w-full px-2.5 py-2 rounded-lg border border-slate-200 bg-white text-xs"
                          >
                            <option value="">-- Pilih Barang --</option>
                            {activeItems.map((it) => (
                              <option key={it.id} value={it.id} disabled={it.currentStock <= 0}>
                                {it.code} - {it.name} (Tersedia: {formatNumber(it.currentStock)} {it.unit})
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="py-2.5 px-3 text-right tabular-nums font-semibold">
                          {item ? (
                            <span className={item.currentStock <= 0 ? 'text-red-600' : 'text-[#142D50]'}>
                              {formatNumber(item.currentStock)}
                            </span>
                          ) : (
                            '-'
                          )}
                        </td>
                        <td className="py-2.5 px-3 font-medium text-slate-700">
                          {item?.unit || '-'}
                        </td>
                        <td className="py-2.5 px-3">
                          <input
                            type="number"
                            min="0.01"
                            step="any"
                            value={line.quantity}
                            onChange={(e) =>
                              setLines((prev) =>
                                prev.map((l, i) =>
                                  i === idx ? { ...l, quantity: Number(e.target.value) } : l
                                )
                              )
                            }
                            className={`w-24 ml-auto block px-2.5 py-1.5 text-right rounded-lg border tabular-nums ${
                              overStock ? 'border-red-400 bg-red-50 text-red-700' : 'border-slate-200'
                            }`}
                          />
                          {overStock && (
                            <p className="text-[11px] text-red-600 text-right mt-1">
                              Melebihi stok ({formatNumber(item?.currentStock)})
                            </p>
                          )}
                        </td>
                        <td className="py-2.5 px-3">
                          <input
                            type="text"
                            value={line.notes}
                            onChange={(e) =>
                              setLines((prev) =>
                                prev.map((l, i) => (i === idx ? { ...l, notes: e.target.value } : l))
                              )
                            }
                            placeholder="Opsional"
                            className="w-full min-w-[140px] px-2.5 py-1.5 rounded-lg border border-slate-200"
                          />
                        </td>
                        <td className="py-2.5 px-3 text-right">
                          <button
                            type="button"
                            disabled={lines.length === 1}
                            onClick={() => setLines((prev) => prev.filter((_, i) => i !== idx))}
                            className="p-1.5 rounded text-slate-400 hover:text-red-600 disabled:opacity-30"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {hasInsufficientStock && (
              <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700 flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>
                  Transaksi tidak dapat disimpan karena terdapat jumlah keluar yang melebihi stok tersedia.
                </span>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-4 pt-2">
              <button
                type="button"
                onClick={() =>
                  setLines((prev) => [...prev, { itemId: '', quantity: 1, notes: '' }])
                }
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 text-xs font-semibold text-[#142D50] hover:bg-slate-50"
              >
                <Plus className="w-4 h-4 text-[#2878C8]" />
                Tambah Barang ke Transaksi
              </button>

              <button
                type="submit"
                disabled={saving || hasInsufficientStock}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#2878C8] hover:bg-[#1e60a3] text-white text-sm font-semibold disabled:opacity-60"
              >
                <Save className="w-4 h-4" />
                {saving ? 'Menyimpan...' : 'Simpan Barang Keluar'}
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Search & Filter */}
      <div className="bg-white rounded-xl border border-slate-200 p-4 flex flex-col md:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari nomor transaksi, unit tujuan, penerima, atau nama barang..."
            className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-slate-200"
          />
        </div>
        <div className="flex items-center gap-2">
          <input
            type="date"
            value={dateFrom}
            onChange={(e) => setDateFrom(e.target.value)}
            className="px-3 py-2 text-xs rounded-lg border border-slate-200"
          />
          <span className="text-xs text-slate-400">s.d.</span>
          <input
            type="date"
            value={dateTo}
            onChange={(e) => setDateTo(e.target.value)}
            className="px-3 py-2 text-xs rounded-lg border border-slate-200"
          />
        </div>
      </div>

      {/* Table */}
      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-xs">
        {filteredTransactions.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500">
            Belum ada data transaksi barang keluar yang sesuai filter.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="py-3 px-4 font-semibold">Nomor Transaksi</th>
                  <th className="py-3 px-4 font-semibold">Tanggal</th>
                  <th className="py-3 px-4 font-semibold">Bagian / Unit Tujuan</th>
                  <th className="py-3 px-4 font-semibold">Penerima</th>
                  <th className="py-3 px-4 font-semibold">Keperluan</th>
                  <th className="py-3 px-4 font-semibold text-right">Total Qty</th>
                  <th className="py-3 px-4 font-semibold">Petugas</th>
                  <th className="py-3 px-4 font-semibold">Status</th>
                  <th className="py-3 px-4 font-semibold text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredTransactions.map((tx) => (
                  <tr key={tx.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4 font-mono font-semibold text-[#142D50]">
                      {tx.transactionNumber}
                    </td>
                    <td className="py-3 px-4 tabular-nums text-slate-600">
                      {formatDateID(tx.transactionDate, 'DD MMM YYYY')}
                    </td>
                    <td className="py-3 px-4 font-medium text-[#142D50]">
                      {tx.supplierOrUnit || '-'}
                    </td>
                    <td className="py-3 px-4 text-slate-700">{tx.recipientName || '-'}</td>
                    <td className="py-3 px-4 text-slate-600">{tx.purpose || '-'}</td>
                    <td className="py-3 px-4 text-right tabular-nums font-medium">
                      {formatNumber(tx.totalQuantity)}
                    </td>
                    <td className="py-3 px-4 text-slate-600">{tx.createdByName}</td>
                    <td className="py-3 px-4">
                      <span
                        className={`font-semibold ${
                          tx.status === 'SELESAI' ? 'text-emerald-700' : 'text-red-600'
                        }`}
                      >
                        {tx.status === 'SELESAI' ? 'Selesai' : 'Dibatalkan'}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => setSelectedTx(tx)}
                        title="Lihat Detail"
                        className="p-1.5 rounded-lg text-slate-500 hover:text-[#2878C8] hover:bg-blue-50"
                      >
                        <Eye className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          exportTransactionReceiptPdf(settings, tx, detailsByTxId.get(tx.id) || [])
                        }
                        title="Cetak Bukti Barang Keluar"
                        className="p-1.5 rounded-lg text-slate-500 hover:text-[#142D50] hover:bg-slate-100 ml-1"
                      >
                        <Printer className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Detail Modal */}
      {selectedTx && (
        <div className="fixed inset-0 z-50 bg-[#142D50]/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xl max-w-2xl w-full overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
              <div>
                <p className="text-xs font-mono text-[#2878C8]">{selectedTx.transactionNumber}</p>
                <h3 className="text-base font-bold text-[#142D50]">Detail Barang Keluar</h3>
              </div>
              <button
                type="button"
                onClick={() => setSelectedTx(null)}
                className="p-1 text-slate-400 hover:text-slate-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-6 space-y-4 max-h-[75vh] overflow-y-auto text-xs">
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 bg-slate-50 p-4 rounded-xl border border-slate-200">
                <div>
                  <span className="text-slate-500">Tanggal:</span>
                  <p className="font-semibold text-[#142D50]">{formatDateID(selectedTx.transactionDate)}</p>
                </div>
                <div>
                  <span className="text-slate-500">Unit Tujuan:</span>
                  <p className="font-semibold text-[#142D50]">{selectedTx.supplierOrUnit || '-'}</p>
                </div>
                <div>
                  <span className="text-slate-500">Penerima:</span>
                  <p className="font-semibold text-[#142D50]">{selectedTx.recipientName || '-'}</p>
                </div>
                <div className="sm:col-span-3">
                  <span className="text-slate-500">Keperluan:</span>
                  <p className="font-semibold text-[#142D50]">{selectedTx.purpose || '-'}</p>
                </div>
              </div>
              <table className="w-full text-left border border-slate-200">
                <thead className="bg-slate-50 border-b border-slate-200">
                  <tr>
                    <th className="py-2 px-3">Kode</th>
                    <th className="py-2 px-3">Nama Barang</th>
                    <th className="py-2 px-3 text-right">Qty</th>
                    <th className="py-2 px-3 text-right">Harga Rata-Rata</th>
                    <th className="py-2 px-3 text-right">Nilai Pokok</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(detailsByTxId.get(selectedTx.id) || []).map((d) => (
                    <tr key={d.id}>
                      <td className="py-2 px-3 font-mono">{d.itemCode}</td>
                      <td className="py-2 px-3 font-medium">{d.itemName}</td>
                      <td className="py-2 px-3 text-right tabular-nums">
                        {formatNumber(d.quantity)} {d.unit}
                      </td>
                      <td className="py-2 px-3 text-right tabular-nums">{formatRupiah(d.unitPrice)}</td>
                      <td className="py-2 px-3 text-right tabular-nums font-semibold">
                        {formatRupiah(d.totalPrice)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() =>
                    exportTransactionReceiptPdf(settings, selectedTx, detailsByTxId.get(selectedTx.id) || [])
                  }
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#142D50] text-white font-semibold"
                >
                  <Printer className="w-4 h-4" />
                  Cetak Bukti PDF
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
