import React, { useMemo, useState } from 'react';
import { AlertTriangle, Download, RotateCcw, Trash2, X } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from './ToastProvider';
import { todayISO, translateFirestoreError } from '../lib/formatters';
import {
  buildBackupPayload,
  resetAllWarehouseItemsAndTransactions,
} from '../lib/inventoryEngine';

interface ResetAllItemsModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const ResetAllItemsModal: React.FC<ResetAllItemsModalProps> = ({
  isOpen,
  onClose,
}) => {
  const {
    profile,
    settings,
    categories,
    items,
    transactions,
    transactionDetails,
    movements,
    adjustments,
  } = useAuth();
  const { showToast } = useToast();

  const [includeCategories, setIncludeCategories] = useState(false);
  const [confirmText, setConfirmText] = useState('');
  const [resetting, setResetting] = useState(false);

  const actor = useMemo(
    () => ({
      uid: profile?.uid || '',
      fullName: profile?.fullName || 'Admin',
      role: profile?.role || 'ADMIN',
    }),
    [profile]
  );

  if (!isOpen) return null;

  const transactedItemsCount = items.filter((i) => i.hasTransactions).length;
  const unusedItemsCount = items.length - transactedItemsCount;
  const totalDocsToClear =
    items.length +
    transactions.length +
    transactionDetails.length +
    movements.length +
    adjustments.length +
    (includeCategories ? categories.length : 0);

  const canConfirm =
    confirmText.trim().toUpperCase() === 'RESET' &&
    totalDocsToClear > 0 &&
    !resetting;

  const handleBackupFirst = () => {
    const payload = buildBackupPayload({
      categories,
      items,
      transactions,
      details: transactionDetails,
      movements,
      adjustments,
      settings,
    });
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Backup_Sebelum_Reset_Koperasi_Marga_Wiyata_Makmur_${todayISO()}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    showToast('success', 'Cadangan Data Diunduh');
  };

  const handleReset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canConfirm) return;
    setResetting(true);
    try {
      const res = await resetAllWarehouseItemsAndTransactions(actor, {
        includeCategories,
      });
      showToast(
        'success',
        'Semua Barang Berhasil Dikosongkan',
        `${res.deletedItems} barang, ${res.deletedTransactions} transaksi, dan ${res.deletedMovements} mutasi stok telah dihapus.`
      );
      setConfirmText('');
      setIncludeCategories(false);
      onClose();
    } catch (err) {
      showToast(
        'error',
        'Gagal Mereset Data Barang',
        translateFirestoreError(err)
      );
    } finally {
      setResetting(false);
    }
  };

  const handleClose = () => {
    if (resetting) return;
    setConfirmText('');
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 bg-[#142D50]/60 flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-white rounded-2xl border border-red-200 shadow-xl max-w-lg w-full my-8 overflow-hidden">
        <div className="px-6 py-4 border-b border-red-100 bg-red-50/70 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-red-100 text-red-600 flex items-center justify-center shrink-0">
              <RotateCcw className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-[#142D50]">
                Reset & Kosongkan Semua Barang
              </h3>
              <p className="text-xs text-red-700">
                Menghapus seluruh data barang baik yang sudah transaksi maupun belum
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleClose}
            disabled={resetting}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 disabled:opacity-40"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleReset} className="p-6 space-y-4 text-xs">
          <div className="bg-amber-50 border border-amber-200 rounded-xl p-3.5 flex items-start gap-2.5 text-amber-900">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <p className="leading-relaxed">
              Tindakan ini bersifat <span className="font-bold">permanen</span> dan tidak dapat dibatalkan. Agar laporan dan saldo stok tetap konsisten (nol bersih), seluruh riwayat transaksi, rincian transaksi, mutasi stok, dan penyesuaian stok terkait juga akan dikosongkan.
            </p>
          </div>

          {/* Summary of data to clear */}
          <div className="border border-slate-200 rounded-xl divide-y divide-slate-100 bg-slate-50/60">
            <div className="px-4 py-2.5 flex items-center justify-between">
              <span className="text-slate-600">Total Master Barang</span>
              <span className="font-bold text-[#142D50] tabular-nums">
                {items.length} barang ({transactedItemsCount} bertransaksi, {unusedItemsCount} belum)
              </span>
            </div>
            <div className="px-4 py-2.5 flex items-center justify-between">
              <span className="text-slate-600">Riwayat Transaksi & Rincian</span>
              <span className="font-bold text-[#142D50] tabular-nums">
                {transactions.length} transaksi ({transactionDetails.length} detail)
              </span>
            </div>
            <div className="px-4 py-2.5 flex items-center justify-between">
              <span className="text-slate-600">Mutasi & Penyesuaian Stok</span>
              <span className="font-bold text-[#142D50] tabular-nums">
                {movements.length} mutasi, {adjustments.length} penyesuaian
              </span>
            </div>
            <div className="px-4 py-2.5 flex items-center justify-between">
              <span className="text-slate-600">Pengaturan, Logo & Akun Pengguna</span>
              <span className="font-semibold text-emerald-700">Tetap Dipertahankan</span>
            </div>
          </div>

          <label className="flex items-center gap-2.5 p-3 rounded-xl border border-slate-200 bg-white cursor-pointer select-none">
            <input
              type="checkbox"
              checked={includeCategories}
              onChange={(e) => setIncludeCategories(e.target.checked)}
              className="rounded border-slate-300 text-red-600"
            />
            <span className="text-[#142D50] font-medium">
              Sekalian hapus semua kategori barang ({categories.length} kategori)
            </span>
          </label>

          <div className="flex items-center justify-between gap-2 pt-1">
            <span className="text-slate-500">Disarankan simpan cadangan dulu:</span>
            <button
              type="button"
              onClick={handleBackupFirst}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white font-semibold text-[#142D50] hover:bg-slate-50"
            >
              <Download className="w-3.5 h-3.5 text-[#2878C8]" />
              Unduh Cadangan JSON
            </button>
          </div>

          <div>
            <label className="block font-semibold text-[#142D50] mb-1.5">
              Ketik <span className="font-mono text-red-600">RESET</span> untuk mengonfirmasi pengosongan data:
            </label>
            <input
              type="text"
              value={confirmText}
              onChange={(e) => setConfirmText(e.target.value)}
              placeholder="Ketik RESET"
              autoComplete="off"
              className="w-full px-3 py-2 text-sm font-mono uppercase rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-red-500/25 focus:border-red-500"
            />
          </div>

          <div className="pt-3 border-t border-slate-100 flex items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={handleClose}
              disabled={resetting}
              className="px-4 py-2 rounded-lg border border-slate-200 text-xs sm:text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={!canConfirm}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs sm:text-sm font-semibold disabled:opacity-40 transition-colors"
            >
              <Trash2 className="w-4 h-4" />
              {resetting
                ? 'Mengosongkan Data...'
                : 'Ya, Reset & Kosongkan Semua'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
