import React, { useMemo, useState } from 'react';
import {
  Search,
  Eye,
  Printer,
  RotateCcw,
  FileDown,
  FileSpreadsheet,
  X,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from './ToastProvider';
import {
  formatDateID,
  formatDateTimeID,
  formatNumber,
  formatRupiah,
  todayISO,
  translateFirestoreError,
} from '../lib/formatters';
import { reverseTransaction } from '../lib/inventoryEngine';
import { exportOfficialPdfReport, exportTransactionReceiptPdf } from '../lib/pdfExport';
import { exportSingleSheetExcel } from '../lib/excelExport';
import { TransactionType, WarehouseTransaction } from '../types/inventory';

const TYPE_LABELS: Record<TransactionType, string> = {
  STOK_AWAL: 'Stok Awal',
  BARANG_MASUK: 'Barang Masuk',
  BARANG_KELUAR: 'Barang Keluar',
  PENYESUAIAN: 'Penyesuaian Stok',
  PEMBATALAN: 'Pembatalan / Koreksi',
};

export const TransactionHistoryView: React.FC = () => {
  const { profile, settings, transactions, transactionDetails } = useAuth();
  const { showToast, confirmAction } = useToast();
  const isAdmin = profile?.role === 'ADMIN';

  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<'ALL' | TransactionType>('ALL');
  const [userFilter, setUserFilter] = useState('ALL');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [page, setPage] = useState(1);
  const pageSize = 15;

  const [detailTx, setDetailTx] = useState<WarehouseTransaction | null>(null);
  const [reverseTarget, setReverseTarget] = useState<WarehouseTransaction | null>(null);
  const [reverseReason, setReverseReason] = useState('');
  const [reversing, setReversing] = useState(false);

  const detailsByTxId = useMemo(() => {
    const map = new Map<string, typeof transactionDetails>();
    for (const d of transactionDetails) {
      const list = map.get(d.transactionId) || [];
      list.push(d);
      map.set(d.transactionId, list);
    }
    return map;
  }, [transactionDetails]);

  const distinctUsers = useMemo(() => {
    const map = new Map<string, string>();
    transactions.forEach((t) => {
      if (t.createdByUid) map.set(t.createdByUid, t.createdByName);
    });
    return Array.from(map.entries());
  }, [transactions]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return transactions.filter((t) => {
      if (typeFilter !== 'ALL' && t.type !== typeFilter) return false;
      if (userFilter !== 'ALL' && t.createdByUid !== userFilter) return false;
      if (dateFrom && t.transactionDate < dateFrom) return false;
      if (dateTo && t.transactionDate > dateTo) return false;
      if (q) {
        const dets = detailsByTxId.get(t.id) || [];
        const itemMatch = dets.some(
          (d) => d.itemName.toLowerCase().includes(q) || d.itemCode.toLowerCase().includes(q)
        );
        return (
          t.transactionNumber.toLowerCase().includes(q) ||
          (t.supplierOrUnit || '').toLowerCase().includes(q) ||
          (t.createdByName || '').toLowerCase().includes(q) ||
          itemMatch
        );
      }
      return true;
    });
  }, [transactions, typeFilter, userFilter, dateFrom, dateTo, search, detailsByTxId]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const paged = filtered.slice((page - 1) * pageSize, page * pageSize);

  const actor = useMemo(
    () => ({
      uid: profile?.uid || '',
      fullName: profile?.fullName || 'Admin',
      role: profile?.role || 'ADMIN',
    }),
    [profile]
  );

  const summarizeItems = (txId: string) => {
    const dets = detailsByTxId.get(txId) || [];
    if (dets.length === 0) return '-';
    if (dets.length === 1) return `${dets[0].itemName} (${dets[0].unit})`;
    return `${dets[0].itemName} + ${dets.length - 1} barang lainnya`;
  };

  const handleReverseSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reverseTarget) return;
    if (reverseReason.trim().length < 5) {
      showToast('warning', 'Alasan Wajib Diisi', 'Masukkan alasan pembatalan minimal 5 karakter.');
      return;
    }

    const ok = await confirmAction({
      title: `Batalkan Transaksi ${reverseTarget.transactionNumber}?`,
      message:
        'Transaksi asli tidak dihapus melainkan ditandai Dibatalkan, dan sistem akan membuat dokumen koreksi pembalik stok secara otomatis.',
      confirmLabel: 'Proses Pembatalan',
      destructive: true,
    });
    if (!ok) return;

    setReversing(true);
    try {
      const reversalNum = await reverseTransaction(actor, reverseTarget, reverseReason.trim());
      showToast(
        'success',
        'Transaksi Dibatalkan',
        `Dokumen koreksi ${reversalNum} telah dicatat.`
      );
      setReverseTarget(null);
      setReverseReason('');
    } catch (err) {
      showToast('error', 'Pembatalan Gagal', translateFirestoreError(err));
    } finally {
      setReversing(false);
    }
  };

  const handleExportPdf = async () => {
    await exportOfficialPdfReport({
      settings,
      title: 'Riwayat Transaksi Persediaan Gudang',
      periodLabel:
        dateFrom || dateTo
          ? `${dateFrom ? formatDateID(dateFrom) : 'Awal'} s.d. ${dateTo ? formatDateID(dateTo) : 'Sekarang'}`
          : 'Seluruh Periode',
      orientation: 'landscape',
      columns: [
        { header: 'No. Transaksi', align: 'left', width: 32 },
        { header: 'Tanggal', align: 'left', width: 24 },
        { header: 'Jenis Transaksi', align: 'left', width: 32 },
        { header: 'Ringkasan Barang', align: 'left', width: 52 },
        { header: 'Jumlah', align: 'right', width: 18 },
        { header: 'Nilai Transaksi', align: 'right', width: 30 },
        { header: 'Petugas', align: 'left', width: 30 },
        { header: 'Status', align: 'left', width: 22 },
      ],
      rows: filtered.map((t) => [
        t.transactionNumber,
        formatDateID(t.transactionDate, 'DD MMM YYYY'),
        TYPE_LABELS[t.type],
        summarizeItems(t.id),
        formatNumber(t.totalQuantity),
        formatRupiah(t.totalAmount),
        t.createdByName,
        t.status,
      ]),
      summary: [{ label: 'Total Dokumen Transaksi', value: String(filtered.length) }],
      fileName: `Riwayat_Transaksi_${todayISO()}.pdf`,
      printedBy: profile?.fullName,
    });
  };

  const handleExportExcel = async () => {
    await exportSingleSheetExcel({
      settings,
      sheetName: 'Riwayat Transaksi',
      title: 'Riwayat Seluruh Transaksi Gudang',
      periodLabel:
        dateFrom || dateTo ? `${dateFrom || 'Awal'} s.d. ${dateTo || 'Sekarang'}` : 'Seluruh Periode',
      headers: [
        'No',
        'Nomor Transaksi',
        'Tanggal',
        'Jenis Transaksi',
        'Ringkasan Barang',
        'Asal / Unit Tujuan',
        'Total Qty',
        'Nilai Transaksi',
        'Petugas',
        'Status',
      ],
      rows: filtered.map((t, i) => [
        i + 1,
        t.transactionNumber,
        formatDateID(t.transactionDate),
        TYPE_LABELS[t.type],
        summarizeItems(t.id),
        t.supplierOrUnit || '-',
        t.totalQuantity,
        t.totalAmount,
        t.createdByName,
        t.status,
      ]),
      numberCols: [0, 6],
      currencyCols: [7],
      fileName: `Riwayat_Transaksi_${todayISO()}.xlsx`,
    });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-[#142D50]">Riwayat Transaksi Gudang</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Catatan historis permanen seluruh pergerakan persediaan beserta mekanisme pembatalan/koreksi
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleExportPdf}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-[#142D50] hover:bg-slate-50"
          >
            <FileDown className="w-4 h-4 text-red-600" />
            Ekspor PDF
          </button>
          <button
            type="button"
            onClick={handleExportExcel}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-[#142D50] hover:bg-slate-50"
          >
            <FileSpreadsheet className="w-4 h-4 text-emerald-600" />
            Ekspor Excel
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="bg-white rounded-xl border border-slate-200 p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="relative lg:col-span-2">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Cari nomor transaksi, nama barang, atau pemasok/unit..."
            className="w-full pl-9 pr-3 py-2 text-xs rounded-lg border border-slate-200"
          />
        </div>
        <select
          value={typeFilter}
          onChange={(e) => {
            setTypeFilter(e.target.value as 'ALL' | TransactionType);
            setPage(1);
          }}
          className="px-3 py-2 text-xs rounded-lg border border-slate-200 bg-white"
        >
          <option value="ALL">Semua Jenis Transaksi</option>
          <option value="STOK_AWAL">Stok Awal</option>
          <option value="BARANG_MASUK">Barang Masuk</option>
          <option value="BARANG_KELUAR">Barang Keluar</option>
          <option value="PENYESUAIAN">Penyesuaian Stok</option>
          <option value="PEMBATALAN">Pembatalan / Koreksi</option>
        </select>
        <select
          value={userFilter}
          onChange={(e) => {
            setUserFilter(e.target.value);
            setPage(1);
          }}
          className="px-3 py-2 text-xs rounded-lg border border-slate-200 bg-white"
        >
          <option value="ALL">Semua Petugas</option>
          {distinctUsers.map(([uid, name]) => (
            <option key={uid} value={uid}>
              {name}
            </option>
          ))}
        </select>
        <div className="flex items-center gap-1.5">
          <input
            type="date"
            value={dateFrom}
            onChange={(e) => {
              setDateFrom(e.target.value);
              setPage(1);
            }}
            className="w-full px-2 py-2 text-xs rounded-lg border border-slate-200"
          />
          <input
            type="date"
            value={dateTo}
            onChange={(e) => {
              setDateTo(e.target.value);
              setPage(1);
            }}
            className="w-full px-2 py-2 text-xs rounded-lg border border-slate-200"
          />
        </div>
      </div>

      {/* Table */}
      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
              <tr>
                <th className="py-3 px-4 font-semibold">Nomor Transaksi</th>
                <th className="py-3 px-4 font-semibold">Tanggal</th>
                <th className="py-3 px-4 font-semibold">Jenis Transaksi</th>
                <th className="py-3 px-4 font-semibold">Barang</th>
                <th className="py-3 px-4 font-semibold text-right">Jumlah</th>
                <th className="py-3 px-4 font-semibold text-right">Nilai Transaksi</th>
                <th className="py-3 px-4 font-semibold">Petugas</th>
                <th className="py-3 px-4 font-semibold">Status</th>
                <th className="py-3 px-4 font-semibold text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {paged.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-10 text-center text-slate-500">
                    Tidak ada transaksi yang sesuai filter.
                  </td>
                </tr>
              ) : (
                paged.map((tx) => (
                  <tr key={tx.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4 font-mono font-semibold text-[#142D50] whitespace-nowrap">
                      {tx.transactionNumber}
                    </td>
                    <td className="py-3 px-4 tabular-nums text-slate-600 whitespace-nowrap">
                      {formatDateID(tx.transactionDate, 'DD MMM YYYY')}
                    </td>
                    <td className="py-3 px-4 font-medium text-[#142D50]">
                      {TYPE_LABELS[tx.type]}
                    </td>
                    <td className="py-3 px-4 max-w-xs truncate text-slate-700">
                      {summarizeItems(tx.id)}
                    </td>
                    <td className="py-3 px-4 text-right tabular-nums font-medium">
                      {formatNumber(tx.totalQuantity)}
                    </td>
                    <td className="py-3 px-4 text-right tabular-nums font-semibold">
                      {formatRupiah(tx.totalAmount)}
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
                        onClick={() => setDetailTx(tx)}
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
                        title="Cetak Bukti PDF"
                        className="p-1.5 rounded-lg text-slate-500 hover:text-[#142D50] hover:bg-slate-100 ml-1"
                      >
                        <Printer className="w-4 h-4" />
                      </button>
                      {isAdmin && tx.status === 'SELESAI' && tx.type !== 'PEMBATALAN' && (
                        <button
                          type="button"
                          onClick={() => {
                            setReverseTarget(tx);
                            setReverseReason('');
                          }}
                          title="Batalkan / Reversal Transaksi"
                          className="p-1.5 rounded-lg text-slate-500 hover:text-red-600 hover:bg-red-50 ml-1"
                        >
                          <RotateCcw className="w-4 h-4" />
                        </button>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {filtered.length > pageSize && (
          <div className="px-4 py-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-600">
            <span>
              Menampilkan {(page - 1) * pageSize + 1} -{' '}
              {Math.min(page * pageSize, filtered.length)} dari {filtered.length} transaksi
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => p - 1)}
                className="px-3 py-1 rounded border border-slate-200 disabled:opacity-40"
              >
                Sebelumnya
              </button>
              <span className="tabular-nums">
                Hal {page} / {totalPages}
              </span>
              <button
                type="button"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => p + 1)}
                className="px-3 py-1 rounded border border-slate-200 disabled:opacity-40"
              >
                Berikutnya
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Detail Modal */}
      {detailTx && (
        <div className="fixed inset-0 z-50 bg-[#142D50]/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xl max-w-2xl w-full overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
              <div>
                <p className="text-xs font-mono text-[#2878C8]">{detailTx.transactionNumber}</p>
                <h3 className="text-base font-bold text-[#142D50]">
                  Detail Transaksi · {TYPE_LABELS[detailTx.type]}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setDetailTx(null)}
                className="p-1 text-slate-400 hover:text-slate-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-6 space-y-4 max-h-[75vh] overflow-y-auto text-xs">
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 bg-slate-50 p-4 rounded-xl border border-slate-200">
                <div>
                  <span className="text-slate-500">Tanggal:</span>
                  <p className="font-semibold text-[#142D50]">{formatDateID(detailTx.transactionDate)}</p>
                </div>
                <div>
                  <span className="text-slate-500">Waktu Catat:</span>
                  <p className="font-semibold text-[#142D50]">{formatDateTimeID(detailTx.createdAt)}</p>
                </div>
                <div>
                  <span className="text-slate-500">Petugas:</span>
                  <p className="font-semibold text-[#142D50]">{detailTx.createdByName}</p>
                </div>
                <div>
                  <span className="text-slate-500">Asal / Unit Tujuan:</span>
                  <p className="font-semibold text-[#142D50]">{detailTx.supplierOrUnit || '-'}</p>
                </div>
                <div>
                  <span className="text-slate-500">Penerima / Ref:</span>
                  <p className="font-semibold text-[#142D50]">
                    {detailTx.recipientName || detailTx.referenceNumber || '-'}
                  </p>
                </div>
                <div>
                  <span className="text-slate-500">Status:</span>
                  <p
                    className={`font-bold ${
                      detailTx.status === 'SELESAI' ? 'text-emerald-700' : 'text-red-600'
                    }`}
                  >
                    {detailTx.status}
                  </p>
                </div>
              </div>

              {detailTx.reversalReason && (
                <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-red-700">
                  <strong>Alasan Pembatalan/Koreksi:</strong> {detailTx.reversalReason}
                </div>
              )}

              <table className="w-full text-left border border-slate-200">
                <thead className="bg-slate-50 border-b border-slate-200">
                  <tr>
                    <th className="py-2 px-3">Kode</th>
                    <th className="py-2 px-3">Nama Barang</th>
                    <th className="py-2 px-3 text-right">Qty</th>
                    <th className="py-2 px-3 text-right">Stok Sblm → Ssdh</th>
                    <th className="py-2 px-3 text-right">Harga Satuan</th>
                    <th className="py-2 px-3 text-right">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(detailsByTxId.get(detailTx.id) || []).map((d) => (
                    <tr key={d.id}>
                      <td className="py-2 px-3 font-mono">{d.itemCode}</td>
                      <td className="py-2 px-3 font-medium">{d.itemName}</td>
                      <td className="py-2 px-3 text-right tabular-nums">
                        {formatNumber(d.quantity)} {d.unit}
                      </td>
                      <td className="py-2 px-3 text-right tabular-nums text-slate-500">
                        {formatNumber(d.stockBefore)} → {formatNumber(d.stockAfter)}
                      </td>
                      <td className="py-2 px-3 text-right tabular-nums">{formatRupiah(d.unitPrice)}</td>
                      <td className="py-2 px-3 text-right tabular-nums font-semibold">
                        {formatRupiah(d.totalPrice)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>

              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() =>
                    exportTransactionReceiptPdf(settings, detailTx, detailsByTxId.get(detailTx.id) || [])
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

      {/* Reversal Modal */}
      {reverseTarget && (
        <div className="fixed inset-0 z-50 bg-[#142D50]/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xl max-w-md w-full p-6">
            <h3 className="text-base font-bold text-[#142D50]">
              Pembatalan Transaksi {reverseTarget.transactionNumber}
            </h3>
            <p className="text-xs text-slate-600 mt-1.5 leading-relaxed">
              Transaksi historis tetap tersimpan sebagai jejak audit. Sistem akan membuat transaksi koreksi pembalik stok secara otomatis.
            </p>
            <form onSubmit={handleReverseSubmit} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-[#142D50] mb-1">
                  Alasan Pembatalan (Wajib) *
                </label>
                <textarea
                  required
                  rows={3}
                  value={reverseReason}
                  onChange={(e) => setReverseReason(e.target.value)}
                  placeholder="Contoh: Kesalahan pencatatan jumlah nota dari pemasok"
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setReverseTarget(null)}
                  className="px-4 py-2 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={reversing}
                  className="px-4 py-2 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-semibold disabled:opacity-60"
                >
                  {reversing ? 'Memproses...' : 'Batalkan & Buat Koreksi'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
