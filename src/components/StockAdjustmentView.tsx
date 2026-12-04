import React, { useMemo, useState } from 'react';
import { Check, XCircle, Save, Search } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from './ToastProvider';
import {
  formatDateID,
  formatNumber,
  formatRupiah,
  todayISO,
  translateFirestoreError,
} from '../lib/formatters';
import { createStockAdjustment, decideStockAdjustment } from '../lib/inventoryEngine';
import { StockAdjustment } from '../types/inventory';

export const StockAdjustmentView: React.FC = () => {
  const { profile, items, adjustments } = useAuth();
  const { showToast, confirmAction } = useToast();
  const isAdmin = profile?.role === 'ADMIN';

  const [adjDate, setAdjDate] = useState(todayISO());
  const [itemId, setItemId] = useState('');
  const [actualStock, setActualStock] = useState('0');
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [search, setSearch] = useState('');

  const selectedItem = useMemo(() => items.find((i) => i.id === itemId), [items, itemId]);
  const systemStock = selectedItem ? selectedItem.currentStock : 0;
  const actualNum = Number(actualStock);
  const diff = selectedItem && Number.isFinite(actualNum) ? actualNum - systemStock : 0;

  const actor = useMemo(
    () => ({
      uid: profile?.uid || '',
      fullName: profile?.fullName || 'Pengguna',
      role: profile?.role || 'PETUGAS',
    }),
    [profile]
  );

  const filteredAdjustments = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return adjustments;
    return adjustments.filter(
      (a) =>
        a.adjustmentNumber.toLowerCase().includes(q) ||
        a.itemName.toLowerCase().includes(q) ||
        a.itemCode.toLowerCase().includes(q) ||
        a.reason.toLowerCase().includes(q)
    );
  }, [adjustments, search]);

  const handleSelectItem = (id: string) => {
    setItemId(id);
    const it = items.find((i) => i.id === id);
    if (it) setActualStock(String(it.currentStock));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedItem) {
      showToast('warning', 'Barang Belum Dipilih', 'Pilih barang yang akan disesuaikan.');
      return;
    }
    if (diff === 0) {
      showToast('warning', 'Tidak Ada Selisih', 'Stok aktual sama dengan stok sistem.');
      return;
    }
    if (reason.trim().length < 5) {
      showToast('warning', 'Alasan Wajib Diisi', 'Jelaskan alasan penyesuaian stok minimal 5 karakter.');
      return;
    }

    const ok = await confirmAction({
      title: isAdmin ? 'Simpan & Terapkan Penyesuaian Stok?' : 'Ajukan Penyesuaian Stok ke Admin?',
      message: isAdmin
        ? `Stok ${selectedItem.name} akan disesuaikan dari ${systemStock} menjadi ${actualNum} ${selectedItem.unit}. Riwayat tidak dapat dihapus.`
        : `Pengajuan penyesuaian stok ${selectedItem.name} (${systemStock} -> ${actualNum}) akan dikirim untuk persetujuan Admin.`,
      confirmLabel: isAdmin ? 'Simpan Penyesuaian' : 'Kirim Pengajuan',
    });
    if (!ok) return;

    setSaving(true);
    try {
      await createStockAdjustment(actor, {
        adjustmentDate: adjDate,
        itemId: selectedItem.id,
        actualStock: actualNum,
        reason: reason.trim(),
      });
      showToast(
        'success',
        isAdmin ? 'Penyesuaian Stok Disimpan' : 'Pengajuan Terkirim',
        isAdmin
          ? 'Stok sistem telah diperbarui sesuai hasil penyesuaian.'
          : 'Menunggu persetujuan Admin sebelum mengubah stok sistem.'
      );
      setItemId('');
      setActualStock('0');
      setReason('');
    } catch (err) {
      showToast('error', 'Gagal Menyimpan Penyesuaian', translateFirestoreError(err));
    } finally {
      setSaving(false);
    }
  };

  const handleDecision = async (adj: StockAdjustment, decision: 'DISETUJUI' | 'DITOLAK') => {
    const ok = await confirmAction({
      title: decision === 'DISETUJUI' ? 'Setujui Penyesuaian Stok?' : 'Tolak Penyesuaian Stok?',
      message:
        decision === 'DISETUJUI'
          ? `Stok ${adj.itemName} akan disesuaikan menjadi ${adj.actualStock} ${adj.unit}.`
          : `Pengajuan penyesuaian ${adj.adjustmentNumber} akan ditolak.`,
      confirmLabel: decision === 'DISETUJUI' ? 'Setujui' : 'Tolak',
      destructive: decision === 'DITOLAK',
    });
    if (!ok) return;

    try {
      await decideStockAdjustment(actor, adj, decision);
      showToast('success', decision === 'DISETUJUI' ? 'Penyesuaian Disetujui' : 'Penyesuaian Ditolak');
    } catch (err) {
      showToast('error', 'Gagal Memproses Persetujuan', translateFirestoreError(err));
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold text-[#142D50]">Penyesuaian Stok (Stock Opname)</h2>
        <p className="text-xs text-slate-500 mt-0.5">
          Penyelarasan antara stok tercatat sistem dengan hasil perhitungan fisik gudang beserta alasan resmi dan persetujuan Admin
        </p>
      </div>

      {/* Form Penyesuaian */}
      <form onSubmit={handleSubmit} className="bg-white rounded-xl border border-slate-200 p-6 space-y-4 shadow-xs">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div>
            <label className="block text-xs font-semibold text-[#142D50] mb-1">Tanggal *</label>
            <input
              required
              type="date"
              value={adjDate}
              onChange={(e) => setAdjDate(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200"
            />
          </div>
          <div className="lg:col-span-2">
            <label className="block text-xs font-semibold text-[#142D50] mb-1">Pilih Barang *</label>
            <select
              required
              value={itemId}
              onChange={(e) => handleSelectItem(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 bg-white"
            >
              <option value="">-- Pilih Barang --</option>
              {items
                .filter((i) => i.isActive)
                .map((it) => (
                  <option key={it.id} value={it.id}>
                    {it.code} - {it.name} (Stok Sistem: {formatNumber(it.currentStock)} {it.unit})
                  </option>
                ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#142D50] mb-1">
              Stok Aktual Fisik *
            </label>
            <input
              required
              type="number"
              min="0"
              step="any"
              value={actualStock}
              onChange={(e) => setActualStock(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 tabular-nums"
            />
          </div>
        </div>

        {selectedItem && (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 bg-slate-50 p-4 rounded-xl border border-slate-200 text-xs">
            <div>
              <span className="text-slate-500">Stok Sistem Saat Ini:</span>
              <p className="font-bold text-[#142D50] text-sm tabular-nums">
                {formatNumber(systemStock)} {selectedItem.unit}
              </p>
            </div>
            <div>
              <span className="text-slate-500">Selisih & Jenis Penyesuaian:</span>
              <p
                className={`font-bold text-sm tabular-nums ${
                  diff > 0 ? 'text-emerald-700' : diff < 0 ? 'text-red-600' : 'text-slate-500'
                }`}
              >
                {diff > 0 ? `+${formatNumber(diff)} (Penambahan)` : diff < 0 ? `${formatNumber(diff)} (Pengurangan)` : '0 (Tidak ada selisih)'}
              </p>
            </div>
            <div>
              <span className="text-slate-500">Estimasi Dampak Nilai:</span>
              <p className="font-bold text-[#142D50] text-sm tabular-nums">
                {formatRupiah(
                  Math.abs(diff) *
                    (selectedItem.currentAvgCost > 0
                      ? selectedItem.currentAvgCost
                      : selectedItem.referencePrice || 0)
                )}
              </p>
            </div>
          </div>
        )}

        <div>
          <label className="block text-xs font-semibold text-[#142D50] mb-1">
            Alasan Penyesuaian (Wajib) *
          </label>
          <textarea
            required
            rows={2}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Jelaskan hasil stock opname, selisih fisik, kerusakan, atau koreksi pencatatan..."
            className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200"
          />
        </div>

        <div className="flex items-center justify-between pt-2">
          <p className="text-xs text-slate-500">
            Petugas: <strong className="text-[#142D50]">{profile?.fullName}</strong> ·{' '}
            {isAdmin ? 'Langsung disetujui oleh Admin' : 'Memerlukan persetujuan Admin'}
          </p>
          <button
            type="submit"
            disabled={saving || !selectedItem || diff === 0}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#2878C8] hover:bg-[#1e60a3] text-white text-sm font-semibold disabled:opacity-50"
          >
            <Save className="w-4 h-4" />
            {saving ? 'Menyimpan...' : isAdmin ? 'Simpan Penyesuaian' : 'Ajukan Penyesuaian'}
          </button>
        </div>
      </form>

      {/* Search & History */}
      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-xs">
        <div className="p-4 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <h3 className="text-sm font-bold text-[#142D50]">Riwayat Penyesuaian Stok</h3>
          <div className="relative w-full sm:w-72">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari nomor, barang, atau alasan..."
              className="w-full pl-9 pr-3 py-1.5 text-xs rounded-lg border border-slate-200"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
              <tr>
                <th className="py-3 px-4 font-semibold">No. Penyesuaian</th>
                <th className="py-3 px-4 font-semibold">Tanggal</th>
                <th className="py-3 px-4 font-semibold">Barang</th>
                <th className="py-3 px-4 font-semibold text-right">Sistem</th>
                <th className="py-3 px-4 font-semibold text-right">Aktual</th>
                <th className="py-3 px-4 font-semibold text-right">Selisih</th>
                <th className="py-3 px-4 font-semibold">Alasan Penyesuaian</th>
                <th className="py-3 px-4 font-semibold">Petugas</th>
                <th className="py-3 px-4 font-semibold">Persetujuan Admin</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredAdjustments.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-8 text-center text-slate-500">
                    Belum ada riwayat penyesuaian stok.
                  </td>
                </tr>
              ) : (
                filteredAdjustments.map((adj) => (
                  <tr key={adj.id} className="hover:bg-slate-50/70">
                    <td className="py-2.5 px-4 font-mono font-semibold text-[#142D50]">
                      {adj.adjustmentNumber}
                    </td>
                    <td className="py-2.5 px-4 tabular-nums text-slate-600">
                      {formatDateID(adj.adjustmentDate, 'DD MMM YYYY')}
                    </td>
                    <td className="py-2.5 px-4">
                      <p className="font-semibold text-[#142D50]">{adj.itemName}</p>
                      <p className="text-[11px] font-mono text-slate-500">{adj.itemCode}</p>
                    </td>
                    <td className="py-2.5 px-4 text-right tabular-nums">
                      {formatNumber(adj.systemStock)} {adj.unit}
                    </td>
                    <td className="py-2.5 px-4 text-right tabular-nums font-semibold">
                      {formatNumber(adj.actualStock)} {adj.unit}
                    </td>
                    <td
                      className={`py-2.5 px-4 text-right tabular-nums font-bold ${
                        adj.difference > 0 ? 'text-emerald-700' : 'text-red-600'
                      }`}
                    >
                      {adj.difference > 0 ? `+${formatNumber(adj.difference)}` : formatNumber(adj.difference)}
                    </td>
                    <td className="py-2.5 px-4 max-w-xs text-slate-700">{adj.reason}</td>
                    <td className="py-2.5 px-4 text-slate-600">{adj.officerName}</td>
                    <td className="py-2.5 px-4">
                      {adj.approvalStatus === 'MENUNGGU' && isAdmin ? (
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleDecision(adj, 'DISETUJUI')}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-emerald-600 text-white font-semibold hover:bg-emerald-700"
                          >
                            <Check className="w-3 h-3" /> Setujui
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDecision(adj, 'DITOLAK')}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-red-600 text-white font-semibold hover:bg-red-700"
                          >
                            <XCircle className="w-3 h-3" /> Tolak
                          </button>
                        </div>
                      ) : (
                        <div>
                          <span
                            className={`font-semibold ${
                              adj.approvalStatus === 'DISETUJUI'
                                ? 'text-emerald-700'
                                : adj.approvalStatus === 'DITOLAK'
                                ? 'text-red-600'
                                : 'text-amber-700'
                            }`}
                          >
                            {adj.approvalStatus === 'DISETUJUI'
                              ? 'Disetujui'
                              : adj.approvalStatus === 'DITOLAK'
                              ? 'Ditolak'
                              : 'Menunggu Admin'}
                          </span>
                          {adj.approvedByName && (
                            <p className="text-[11px] text-slate-400">{adj.approvedByName}</p>
                          )}
                        </div>
                      )}
                    </td>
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
