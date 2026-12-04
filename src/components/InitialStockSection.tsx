import React, { useMemo, useState } from 'react';
import {
  Download,
  Upload,
  Plus,
  Trash2,
  CheckCircle2,
  AlertCircle,
  Save,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from './ToastProvider';
import {
  formatNumber,
  formatRupiah,
  todayISO,
  translateFirestoreError,
} from '../lib/formatters';
import {
  downloadInitialStockTemplate,
  ParsedInitialStockRow,
  parseInitialStockExcel,
} from '../lib/excelExport';
import { recordInitialStockBatch } from '../lib/inventoryEngine';

interface ManualRow {
  itemId: string;
  quantity: number;
  unitPrice: number;
  notes: string;
}

export const InitialStockSection: React.FC = () => {
  const { profile, items } = useAuth();
  const { showToast, confirmAction } = useToast();
  const isAdmin = profile?.role === 'ADMIN';

  const [mode, setMode] = useState<'MANUAL' | 'EXCEL'>('MANUAL');
  const [initialDate, setInitialDate] = useState(todayISO());
  const [globalNotes, setGlobalNotes] = useState('');
  const [saving, setSaving] = useState(false);

  // Manual rows
  const [manualRows, setManualRows] = useState<ManualRow[]>([
    { itemId: '', quantity: 1, unitPrice: 0, notes: '' },
  ]);

  // Excel import preview
  const [parsedRows, setParsedRows] = useState<ParsedInitialStockRow[]>([]);
  const [importSummary, setImportSummary] = useState<string | null>(null);

  const selectedPeriod = initialDate.slice(0, 7);
  const activeItems = useMemo(() => items.filter((i) => i.isActive), [items]);

  const actor = useMemo(
    () => ({
      uid: profile?.uid || '',
      fullName: profile?.fullName || 'Admin',
      role: profile?.role || 'ADMIN',
    }),
    [profile]
  );

  if (!isAdmin) {
    return (
      <div className="bg-amber-50 border border-amber-200 rounded-xl p-6 text-sm text-amber-800">
        Pengaturan dan pencatatan stok awal hanya dapat dilakukan oleh pengguna dengan peran Admin.
      </div>
    );
  }

  const handleItemSelect = (idx: number, itemId: string) => {
    const found = items.find((i) => i.id === itemId);
    setManualRows((prev) =>
      prev.map((row, i) =>
        i === idx
          ? {
              ...row,
              itemId,
              unitPrice: found ? found.referencePrice || 0 : row.unitPrice,
            }
          : row
      )
    );
  };

  const handleSaveManual = async (e: React.FormEvent) => {
    e.preventDefault();
    const validRows = manualRows.filter((r) => r.itemId && r.quantity > 0);
    if (validRows.length === 0) {
      showToast('warning', 'Data Belum Lengkap', 'Pilih minimal satu barang dengan jumlah stok > 0.');
      return;
    }

    const seen = new Set<string>();
    for (const r of validRows) {
      if (seen.has(r.itemId)) {
        showToast('error', 'Barang Duplikat', 'Setiap barang hanya boleh muncul satu kali dalam input stok awal.');
        return;
      }
      seen.add(r.itemId);
    }

    const ok = await confirmAction({
      title: 'Simpan Pencatatan Stok Awal?',
      message: `Sebanyak ${validRows.length} jenis barang akan dicatat sebagai stok awal periode ${selectedPeriod}.`,
      confirmLabel: 'Simpan Stok Awal',
    });
    if (!ok) return;

    setSaving(true);
    try {
      await recordInitialStockBatch(actor, initialDate, validRows, globalNotes);
      showToast('success', 'Stok Awal Tersimpan', 'Data stok awal berhasil dicatat ke buku besar persediaan.');
      setManualRows([{ itemId: '', quantity: 1, unitPrice: 0, notes: '' }]);
      setGlobalNotes('');
    } catch (err) {
      showToast('error', 'Gagal Menyimpan Stok Awal', translateFirestoreError(err));
    } finally {
      setSaving(false);
    }
  };

  const handleExcelFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportSummary(null);
    try {
      const result = await parseInitialStockExcel(file, items, selectedPeriod);
      setParsedRows(result);
      if (result.length === 0) {
        showToast('warning', 'File Kosong', 'Tidak ditemukan baris data barang pada file Excel.');
      }
    } catch (err) {
      showToast('error', 'Gagal Membaca Excel', translateFirestoreError(err));
    }
    e.target.value = '';
  };

  const validExcelRows = parsedRows.filter((r) => r.errors.length === 0 && r.matchedItem);
  const errorExcelRows = parsedRows.filter((r) => r.errors.length > 0);

  const handleCommitExcelImport = async () => {
    if (validExcelRows.length === 0) {
      showToast('warning', 'Tidak Ada Baris Valid', 'Perbaiki kesalahan pada file Excel terlebih dahulu.');
      return;
    }
    const ok = await confirmAction({
      title: 'Impor Stok Awal dari Excel?',
      message: `${validExcelRows.length} baris valid akan disimpan ke periode ${selectedPeriod}.${
        errorExcelRows.length > 0 ? ` (${errorExcelRows.length} baris bermasalah akan dilewati.)` : ''
      }`,
      confirmLabel: 'Proses Impor',
    });
    if (!ok) return;

    setSaving(true);
    try {
      await recordInitialStockBatch(
        actor,
        initialDate,
        validExcelRows.map((r) => ({
          itemId: r.matchedItem!.id,
          quantity: r.quantity,
          unitPrice: r.unitPrice,
          notes: r.notes,
        })),
        globalNotes || `Impor Excel stok awal periode ${selectedPeriod}`
      );
      const totalVal = validExcelRows.reduce((s, r) => s + r.quantity * r.unitPrice, 0);
      setImportSummary(
        `Impor selesai: ${validExcelRows.length} barang berhasil dicatat (Total Nilai ${formatRupiah(totalVal)}), ${errorExcelRows.length} baris dilewati.`
      );
      setParsedRows([]);
      showToast('success', 'Impor Stok Awal Berhasil');
    } catch (err) {
      showToast('error', 'Gagal Mengimpor Stok Awal', translateFirestoreError(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Mode Selector + Period Date */}
      <div className="bg-white rounded-xl border border-slate-200 p-5 flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg self-start">
          <button
            type="button"
            onClick={() => setMode('MANUAL')}
            className={`px-4 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
              mode === 'MANUAL' ? 'bg-white text-[#142D50] shadow-xs' : 'text-slate-600 hover:text-[#142D50]'
            }`}
          >
            Input Manual
          </button>
          <button
            type="button"
            onClick={() => setMode('EXCEL')}
            className={`px-4 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
              mode === 'EXCEL' ? 'bg-white text-[#142D50] shadow-xs' : 'text-slate-600 hover:text-[#142D50]'
            }`}
          >
            Impor Excel (.xlsx)
          </button>
        </div>

        <div className="flex flex-wrap items-end gap-3">
          <div>
            <label className="block text-xs font-semibold text-[#142D50] mb-1">
              Tanggal Stok Awal (Periode {selectedPeriod})
            </label>
            <input
              type="date"
              value={initialDate}
              onChange={(e) => setInitialDate(e.target.value)}
              className="px-3 py-2 text-sm rounded-lg border border-slate-200"
            />
          </div>
          <div className="min-w-[220px]">
            <label className="block text-xs font-semibold text-[#142D50] mb-1">
              Keterangan Umum
            </label>
            <input
              type="text"
              value={globalNotes}
              onChange={(e) => setGlobalNotes(e.target.value)}
              placeholder="Misal: Saldo awal pembukuan gudang"
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200"
            />
          </div>
        </div>
      </div>

      {mode === 'MANUAL' ? (
        <form onSubmit={handleSaveManual} className="bg-white rounded-xl border border-slate-200 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="py-3 px-4 font-semibold">Barang *</th>
                  <th className="py-3 px-4 font-semibold">Satuan</th>
                  <th className="py-3 px-4 font-semibold text-right">Jumlah Stok *</th>
                  <th className="py-3 px-4 font-semibold text-right">Harga Beli Satuan (Rp) *</th>
                  <th className="py-3 px-4 font-semibold text-right">Total Nilai Stok</th>
                  <th className="py-3 px-4 font-semibold">Keterangan</th>
                  <th className="py-3 px-4 font-semibold text-right">Hapus</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {manualRows.map((row, idx) => {
                  const selectedItem = items.find((i) => i.id === row.itemId);
                  const alreadyHasPeriod = selectedItem?.initialStockPeriod === selectedPeriod;
                  const totalVal = (Number(row.quantity) || 0) * (Number(row.unitPrice) || 0);
                  return (
                    <tr key={idx}>
                      <td className="py-2.5 px-4 min-w-[240px]">
                        <select
                          value={row.itemId}
                          onChange={(e) => handleItemSelect(idx, e.target.value)}
                          className="w-full px-2.5 py-2 rounded-lg border border-slate-200 bg-white text-xs"
                        >
                          <option value="">-- Pilih Barang --</option>
                          {activeItems.map((it) => (
                            <option key={it.id} value={it.id}>
                              {it.code} - {it.name}
                            </option>
                          ))}
                        </select>
                        {alreadyHasPeriod && (
                          <p className="text-[11px] text-red-600 mt-1">
                            Sudah ada stok awal di periode {selectedPeriod}
                          </p>
                        )}
                      </td>
                      <td className="py-2.5 px-4 font-medium text-slate-700">
                        {selectedItem?.unit || '-'}
                      </td>
                      <td className="py-2.5 px-4">
                        <input
                          type="number"
                          min="0.01"
                          step="any"
                          value={row.quantity}
                          onChange={(e) =>
                            setManualRows((prev) =>
                              prev.map((r, i) =>
                                i === idx ? { ...r, quantity: Number(e.target.value) } : r
                              )
                            )
                          }
                          className="w-24 ml-auto block px-2.5 py-1.5 text-right rounded-lg border border-slate-200 tabular-nums"
                        />
                      </td>
                      <td className="py-2.5 px-4">
                        <input
                          type="number"
                          min="0"
                          value={row.unitPrice}
                          onChange={(e) =>
                            setManualRows((prev) =>
                              prev.map((r, i) =>
                                i === idx ? { ...r, unitPrice: Number(e.target.value) } : r
                              )
                            )
                          }
                          className="w-32 ml-auto block px-2.5 py-1.5 text-right rounded-lg border border-slate-200 tabular-nums"
                        />
                      </td>
                      <td className="py-2.5 px-4 text-right font-semibold text-[#142D50] tabular-nums">
                        {formatRupiah(totalVal)}
                      </td>
                      <td className="py-2.5 px-4">
                        <input
                          type="text"
                          value={row.notes}
                          onChange={(e) =>
                            setManualRows((prev) =>
                              prev.map((r, i) => (i === idx ? { ...r, notes: e.target.value } : r))
                            )
                          }
                          placeholder="Catatan"
                          className="w-full min-w-[140px] px-2.5 py-1.5 rounded-lg border border-slate-200"
                        />
                      </td>
                      <td className="py-2.5 px-4 text-right">
                        <button
                          type="button"
                          disabled={manualRows.length === 1}
                          onClick={() =>
                            setManualRows((prev) => prev.filter((_, i) => i !== idx))
                          }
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
          <div className="p-4 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              onClick={() =>
                setManualRows((prev) => [
                  ...prev,
                  { itemId: '', quantity: 1, unitPrice: 0, notes: '' },
                ])
              }
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-[#142D50] hover:bg-slate-50"
            >
              <Plus className="w-4 h-4 text-[#2878C8]" />
              Tambah Baris Barang
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#2878C8] hover:bg-[#1e60a3] text-white text-xs sm:text-sm font-semibold disabled:opacity-60"
            >
              <Save className="w-4 h-4" />
              {saving ? 'Menyimpan...' : 'Simpan Stok Awal'}
            </button>
          </div>
        </form>
      ) : (
        <div className="space-y-4">
          {/* Excel Import Controls */}
          <div className="bg-white rounded-xl border border-slate-200 p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h3 className="text-sm font-bold text-[#142D50]">
                Impor Stok Awal Menggunakan Template Excel
              </h3>
              <p className="text-xs text-slate-500 mt-1">
                Unduh template resmi, isi jumlah dan harga beli satuan, lalu unggah kembali untuk validasi otomatis.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              <button
                type="button"
                onClick={() => downloadInitialStockTemplate(items)}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-[#142D50] hover:bg-slate-50 whitespace-nowrap"
              >
                <Download className="w-4 h-4 text-[#2878C8]" />
                Unduh Template Excel
              </button>
              <label className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#18A6A0] hover:bg-[#148d88] text-white text-xs font-semibold cursor-pointer whitespace-nowrap">
                <Upload className="w-4 h-4" />
                Unggah File Excel
                <input
                  type="file"
                  accept=".xlsx"
                  onChange={handleExcelFile}
                  className="hidden"
                />
              </label>
            </div>
          </div>

          {importSummary && (
            <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-4 text-xs text-emerald-800 flex items-center gap-2.5">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>{importSummary}</span>
            </div>
          )}

          {parsedRows.length > 0 && (
            <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-4 text-xs">
                  <span className="font-bold text-[#142D50]">
                    Pratinjau Data Impor ({parsedRows.length} baris)
                  </span>
                  <span className="text-emerald-700 font-semibold">
                    Valid: {validExcelRows.length}
                  </span>
                  <span className="text-red-600 font-semibold">
                    Kesalahan: {errorExcelRows.length}
                  </span>
                </div>
                <button
                  type="button"
                  disabled={saving || validExcelRows.length === 0}
                  onClick={handleCommitExcelImport}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#2878C8] hover:bg-[#1e60a3] text-white text-xs font-semibold disabled:opacity-50"
                >
                  <Save className="w-4 h-4" />
                  {saving ? 'Memproses Impor...' : `Simpan ${validExcelRows.length} Baris Valid`}
                </button>
              </div>
              <div className="overflow-x-auto max-h-[380px]">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 sticky top-0">
                    <tr>
                      <th className="py-2.5 px-3 font-semibold">Baris</th>
                      <th className="py-2.5 px-3 font-semibold">Kode</th>
                      <th className="py-2.5 px-3 font-semibold">Nama Barang</th>
                      <th className="py-2.5 px-3 font-semibold">Satuan</th>
                      <th className="py-2.5 px-3 font-semibold text-right">Jumlah</th>
                      <th className="py-2.5 px-3 font-semibold text-right">Harga Beli</th>
                      <th className="py-2.5 px-3 font-semibold text-right">Total Nilai</th>
                      <th className="py-2.5 px-3 font-semibold">Status Validasi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {parsedRows.map((r) => {
                      const ok = r.errors.length === 0;
                      return (
                        <tr key={r.rowNumber} className={ok ? '' : 'bg-red-50/40'}>
                          <td className="py-2 px-3 tabular-nums text-slate-500">{r.rowNumber}</td>
                          <td className="py-2 px-3 font-mono font-semibold">{r.code || '-'}</td>
                          <td className="py-2 px-3">{r.name || '-'}</td>
                          <td className="py-2 px-3">{r.unit || '-'}</td>
                          <td className="py-2 px-3 text-right tabular-nums">{formatNumber(r.quantity)}</td>
                          <td className="py-2 px-3 text-right tabular-nums">{formatRupiah(r.unitPrice)}</td>
                          <td className="py-2 px-3 text-right tabular-nums font-semibold">
                            {formatRupiah(r.quantity * r.unitPrice)}
                          </td>
                          <td className="py-2 px-3">
                            {ok ? (
                              <span className="inline-flex items-center gap-1 text-emerald-700 font-semibold">
                                <CheckCircle2 className="w-3.5 h-3.5" /> Valid
                              </span>
                            ) : (
                              <span className="inline-flex items-start gap-1 text-red-600">
                                <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                                <span>{r.errors.join('; ')}</span>
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
