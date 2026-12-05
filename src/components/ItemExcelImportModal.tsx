import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  FileText,
  Info,
  Save,
  ShieldCheck,
  SkipForward,
  Upload,
  X,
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
  downloadAssetReportCsvTemplate,
  downloadAssetReportXlsxTemplate,
  downloadItemImportTemplate,
  ParsedItemImportRow,
  ParsedItemImportStatus,
  parseItemImportExcel,
} from '../lib/excelExport';
import {
  ImportItemsBatchResult,
  importItemsFromExcelBatch,
  InitialStockRowInput,
  recordInitialStockBatch,
} from '../lib/inventoryEngine';

interface ItemExcelImportModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const ItemExcelImportModal: React.FC<ItemExcelImportModalProps> = ({
  isOpen,
  onClose,
}) => {
  const { profile, items, categories, settings } = useAuth();
  const { showToast, confirmAction } = useToast();

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [autoCreateCategory, setAutoCreateCategory] = useState(true);
  const [recordInitialStock, setRecordInitialStock] = useState(true);
  const [initialStockDate, setInitialStockDate] = useState(todayISO());
  const [parsedRows, setParsedRows] = useState<ParsedItemImportRow[]>([]);
  const [statusFilter, setStatusFilter] = useState<'ALL' | ParsedItemImportStatus>('ALL');
  const [downloadingTemplate, setDownloadingTemplate] = useState<
    'csv' | 'xlsx' | 'tabular' | null
  >(null);
  const [parsing, setParsing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [importResult, setImportResult] = useState<
    (ImportItemsBatchResult & { initialStockCount: number; initialStockValue: number }) | null
  >(null);
  const [skippedOnReadCount, setSkippedOnReadCount] = useState(0);

  const actor = useMemo(
    () => ({
      uid: profile?.uid || '',
      fullName: profile?.fullName || 'Admin',
      role: profile?.role || 'ADMIN',
    }),
    [profile]
  );

  // Re-evaluate uploaded CSV / Excel file whenever autoCreateCategory toggles
  useEffect(() => {
    if (!selectedFile) return;
    let cancelled = false;
    setParsing(true);
    parseItemImportExcel(selectedFile, items, categories, settings.units, {
      autoCreateCategory,
    })
      .then((rows) => {
        if (cancelled) return;
        setParsedRows(rows);
        if (rows.length === 0) {
          showToast(
            'warning',
            'Data Barang Tidak Ditemukan',
            'Pastikan file menggunakan format Laporan Asset Barang (Kategori : ..., No | Kode / Produk | Stok | Satuan | Harga Beli) atau Template Tambah Barang.'
          );
        }
      })
      .catch((err) => {
        if (cancelled) return;
        setParsedRows([]);
        showToast('error', 'Gagal Membaca File', translateFirestoreError(err));
      })
      .finally(() => {
        if (!cancelled) setParsing(false);
      });

    return () => {
      cancelled = true;
    };
  }, [selectedFile, autoCreateCategory]);

  if (!isOpen) return null;

  const newRows = parsedRows.filter((r) => r.status === 'NEW');
  const skippedRows = parsedRows.filter((r) => r.status === 'SKIP_EXISTS');
  const errorRows = parsedRows.filter((r) => r.status === 'ERROR');

  const newRowsWithStock = newRows.filter((r) => r.initialStock > 0);
  const totalNewAssetValue = newRows.reduce(
    (sum, r) => sum + r.initialStock * r.referencePrice,
    0
  );
  const totalFileAssetValue = parsedRows
    .filter((r) => r.status !== 'ERROR')
    .reduce((sum, r) => sum + r.initialStock * r.referencePrice, 0);

  const visibleRows =
    statusFilter === 'ALL'
      ? parsedRows
      : parsedRows.filter((r) => r.status === statusFilter);

  const handleDownloadCsvTemplate = () => {
    setDownloadingTemplate('csv');
    try {
      downloadAssetReportCsvTemplate({ categories, settings });
      showToast(
        'success',
        'Template CSV Diunduh',
        'Format file sudah sama persis dengan Laporan Asset Barang. Isi data barang lalu unggah kembali.'
      );
    } catch (err) {
      showToast('error', 'Gagal Mengunduh Template CSV', translateFirestoreError(err));
    } finally {
      setDownloadingTemplate(null);
    }
  };

  const handleDownloadAssetXlsxTemplate = async () => {
    setDownloadingTemplate('xlsx');
    try {
      await downloadAssetReportXlsxTemplate({ categories, settings });
      showToast(
        'success',
        'Template Excel Diunduh',
        'Template Excel menggunakan format Laporan Asset Barang (Kategori, Kode | Produk, Stok, Satuan, Harga Beli).'
      );
    } catch (err) {
      showToast('error', 'Gagal Mengunduh Template Excel', translateFirestoreError(err));
    } finally {
      setDownloadingTemplate(null);
    }
  };

  const handleDownloadTabularTemplate = async () => {
    setDownloadingTemplate('tabular');
    try {
      await downloadItemImportTemplate({
        categories,
        units: settings.units,
        items,
        settings,
      });
      showToast(
        'success',
        'Template Lengkap Diunduh',
        'Isi data barang pada sheet Template_Tambah_Barang lalu unggah kembali.'
      );
    } catch (err) {
      showToast('error', 'Gagal Mengunduh Template', translateFirestoreError(err));
    } finally {
      setDownloadingTemplate(null);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportResult(null);
    setStatusFilter('ALL');
    setSelectedFile(file);
    e.target.value = '';
  };

  const handleCommitImport = async () => {
    if (newRows.length === 0) {
      showToast(
        'warning',
        'Tidak Ada Barang Baru',
        'Pastikan terdapat minimal 1 baris barang baru yang valid untuk ditambahkan.'
      );
      return;
    }

    const newCatNames = Array.from(
      new Set(newRows.filter((r) => r.willCreateCategory).map((r) => r.resolvedCategoryName))
    );

    const willRecordStock = recordInitialStock && newRowsWithStock.length > 0;
    const ok = await confirmAction({
      title: 'Tambahkan Barang Baru ke Gudang?',
      message: `${newRows.length} barang baru akan ditambahkan ke Master Data Barang.${
        newCatNames.length > 0
          ? ` ${newCatNames.length} kategori baru (${newCatNames.slice(0, 6).join(', ')}${
              newCatNames.length > 6 ? ', ...' : ''
            }) akan dibuat otomatis.`
          : ''
      }${
        willRecordStock
          ? ` Stok awal otomatis dicatat untuk ${newRowsWithStock.length} barang (total nilai ${formatRupiah(
              totalNewAssetValue
            )}).`
          : ''
      }${
        skippedRows.length > 0
          ? ` Sebanyak ${skippedRows.length} barang yang sudah ada dilewati tanpa diubah.`
          : ''
      }`,
      confirmLabel: `Tambahkan ${newRows.length} Barang`,
    });
    if (!ok) return;

    setSaving(true);
    try {
      const res = await importItemsFromExcelBatch(
        actor,
        newRows.map((r) => ({
          code: r.resolvedCode,
          isAutoCode: r.isAutoCode,
          name: r.name,
          categoryInputName: r.resolvedCategoryName,
          matchedCategoryId: r.matchedCategoryId,
          matchedCategoryName: r.matchedCategoryId ? r.resolvedCategoryName : undefined,
          suggestedCategoryPrefix: r.suggestedCategoryPrefix,
          brand: r.brand,
          modelType: r.modelType,
          specifications: r.specifications,
          unit: r.unit,
          referencePrice: r.referencePrice,
          minStock: r.minStock,
          rackLocation: r.rackLocation,
          notes: r.notes,
          isActive: r.isActive,
        })),
        { currentSettings: settings }
      );

      let savedStockCount = 0;
      let savedStockVal = 0;

      if (willRecordStock && res.createdItems.length > 0) {
        const createdByCode = new Map<string, string>();
        const createdByName = new Map<string, string>();
        res.createdItems.forEach((ci) => {
          createdByCode.set(ci.code.trim().toUpperCase(), ci.id);
          createdByName.set(ci.name.trim().toLowerCase(), ci.id);
        });

        const stockBatchRows: InitialStockRowInput[] = [];
        for (const row of newRowsWithStock) {
          const itemId =
            createdByCode.get(row.resolvedCode.trim().toUpperCase()) ||
            createdByName.get(row.name.trim().toLowerCase());
          if (!itemId) continue;
          stockBatchRows.push({
            itemId,
            quantity: row.initialStock,
            unitPrice: row.referencePrice,
            notes: 'Stok awal otomatis dari impor daftar barang',
          });
          savedStockCount++;
          savedStockVal += row.initialStock * row.referencePrice;
        }

        if (stockBatchRows.length > 0) {
          await recordInitialStockBatch(
            actor,
            initialStockDate || todayISO(),
            stockBatchRows,
            `Stok awal otomatis dari impor ${selectedFile?.name || 'file'}`
          );
        }
      }

      setSkippedOnReadCount(skippedRows.length);
      setImportResult({
        ...res,
        initialStockCount: savedStockCount,
        initialStockValue: savedStockVal,
      });
      setSelectedFile(null);
      setParsedRows([]);
      showToast(
        'success',
        'Impor Barang Selesai',
        `${res.createdItemsCount} barang baru berhasil ditambahkan${
          savedStockCount > 0 ? ` beserta stok awal untuk ${savedStockCount} barang` : ''
        }.`
      );
    } catch (err) {
      showToast('error', 'Gagal Menambahkan Barang', translateFirestoreError(err));
    } finally {
      setSaving(false);
    }
  };

  const handleResetAndClose = () => {
    if (saving) return;
    setSelectedFile(null);
    setParsedRows([]);
    setImportResult(null);
    setStatusFilter('ALL');
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 bg-[#142D50]/50 flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xl max-w-6xl w-full my-6 overflow-hidden flex flex-col max-h-[92vh]">
        {/* Modal Header */}
        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between bg-slate-50/70">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#18A6A0]/15 text-[#18A6A0] flex items-center justify-center shrink-0">
              <FileSpreadsheet className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-[#142D50]">
                Tambah Barang dari CSV / Excel
              </h3>
              <p className="text-xs text-slate-500">
                Mendukung langsung format Laporan Asset Barang (CSV / XLSX) maupun template tabel resmi
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleResetAndClose}
            disabled={saving}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 disabled:opacity-40"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="p-6 space-y-5 overflow-y-auto flex-1">
          {/* Non-destructive Safety Banner */}
          <div className="bg-blue-50/80 border border-blue-200 rounded-xl p-3.5 flex items-start gap-3 text-xs text-[#142D50]">
            <ShieldCheck className="w-4 h-4 text-[#2878C8] shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold">
                Format Laporan Aset Siap Pakai & Aman untuk Data Lama
              </p>
              <p className="text-slate-600 mt-0.5 leading-relaxed">
                Anda dapat mengunggah langsung file CSV / Excel berformat{' '}
                <span className="font-semibold">Laporan Asset Barang</span> (
                <code className="bg-white/80 px-1 rounded border border-blue-100">
                  Kategori : ...
                </code>
                ,{' '}
                <code className="bg-white/80 px-1 rounded border border-blue-100">
                  Kode | Nama Produk
                </code>
                , <span className="font-semibold">Stok</span>,{' '}
                <span className="font-semibold">Satuan</span>,{' '}
                <span className="font-semibold">Harga Beli</span>). Barang yang sudah
                terdaftar di sistem otomatis dilewati tanpa mengubah data lama.
              </p>
            </div>
          </div>

          {/* 2-Step Action Cards */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="border border-slate-200 rounded-xl p-4 bg-slate-50/50 flex flex-col justify-between gap-3">
              <div>
                <span className="text-[11px] font-bold uppercase tracking-wider text-[#2878C8]">
                  Langkah 1
                </span>
                <h4 className="text-sm font-bold text-[#142D50] mt-0.5">
                  Unduh Contoh Format Laporan Aset (Opsional)
                </h4>
                <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                  Jika sudah memiliki file CSV / Excel laporan aset koperasi (seperti{' '}
                  <span className="font-semibold">ASET DES26.csv</span>), Anda bisa langsung
                  mengunggahnya di Langkah 2. Atau unduh contoh format di bawah ini:
                </p>
              </div>
              <div className="space-y-2">
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={handleDownloadCsvTemplate}
                    disabled={downloadingTemplate !== null}
                    className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-[#142D50] hover:bg-slate-50 transition-colors disabled:opacity-60"
                  >
                    <FileText className="w-4 h-4 text-[#18A6A0]" />
                    {downloadingTemplate === 'csv'
                      ? 'Menyiapkan...'
                      : 'Format Laporan Aset (.csv)'}
                  </button>
                  <button
                    type="button"
                    onClick={handleDownloadAssetXlsxTemplate}
                    disabled={downloadingTemplate !== null}
                    className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-[#142D50] hover:bg-slate-50 transition-colors disabled:opacity-60"
                  >
                    <Download className="w-4 h-4 text-[#2878C8]" />
                    {downloadingTemplate === 'xlsx'
                      ? 'Menyiapkan...'
                      : 'Format Laporan Aset (.xlsx)'}
                  </button>
                </div>
                <button
                  type="button"
                  onClick={handleDownloadTabularTemplate}
                  disabled={downloadingTemplate !== null}
                  className="text-[11px] text-[#2878C8] hover:underline font-medium"
                >
                  {downloadingTemplate === 'tabular'
                    ? 'Menyiapkan template lengkap...'
                    : 'Atau unduh template tabel spesifikasi lengkap (.xlsx)'}
                </button>
              </div>
            </div>

            <div className="border border-slate-200 rounded-xl p-4 bg-slate-50/50 flex flex-col justify-between gap-3">
              <div>
                <span className="text-[11px] font-bold uppercase tracking-wider text-[#18A6A0]">
                  Langkah 2
                </span>
                <h4 className="text-sm font-bold text-[#142D50] mt-0.5">
                  Unggah File (.csv / .xlsx) & Pengaturan Impor
                </h4>
                <div className="mt-2 space-y-2">
                  <label className="flex items-start gap-2 text-xs text-[#142D50] cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={autoCreateCategory}
                      onChange={(e) => setAutoCreateCategory(e.target.checked)}
                      className="rounded border-slate-300 text-[#2878C8] mt-0.5"
                    />
                    <span>Buat kategori baru otomatis jika belum terdaftar</span>
                  </label>

                  <label className="flex items-start gap-2 text-xs text-[#142D50] cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={recordInitialStock}
                      onChange={(e) => setRecordInitialStock(e.target.checked)}
                      className="rounded border-slate-300 text-[#2878C8] mt-0.5"
                    />
                    <span>
                      Catat Stok Awal otomatis untuk barang baru dengan{' '}
                      <span className="font-semibold">Stok &gt; 0</span>
                    </span>
                  </label>

                  {recordInitialStock && (
                    <div className="pl-6 flex items-center gap-2 text-xs">
                      <span className="text-slate-500">Tanggal Stok Awal:</span>
                      <input
                        type="date"
                        value={initialStockDate}
                        onChange={(e) => setInitialStockDate(e.target.value)}
                        className="px-2 py-1 rounded-md border border-slate-200 bg-white text-xs text-[#142D50]"
                      />
                    </div>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <label className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#18A6A0] hover:bg-[#148d88] text-white text-xs font-semibold cursor-pointer transition-colors">
                  <Upload className="w-4 h-4" />
                  {parsing ? 'Membaca File...' : 'Pilih File CSV / Excel'}
                  <input
                    type="file"
                    accept=".csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                    onChange={handleFileChange}
                    disabled={parsing || saving}
                    className="hidden"
                  />
                </label>
                {selectedFile && (
                  <span
                    className="text-xs text-slate-600 truncate max-w-[230px]"
                    title={selectedFile.name}
                  >
                    {selectedFile.name}
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Import Result Summary */}
          {importResult && (
            <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-4 flex items-start gap-3 text-xs text-emerald-900">
              <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <p className="font-bold text-sm">
                  {importResult.createdItemsCount} Barang Baru Berhasil Ditambahkan
                </p>
                <p className="text-emerald-800 leading-relaxed">
                  {importResult.createdCategoriesCount > 0 &&
                    `${importResult.createdCategoriesCount} kategori baru dibuat otomatis. `}
                  {importResult.initialStockCount > 0 &&
                    `Stok awal tercatat untuk ${importResult.initialStockCount} barang (total nilai aset ${formatRupiah(
                      importResult.initialStockValue
                    )}). `}
                  {importResult.addedUnits.length > 0 &&
                    `Satuan baru ditambahkan: ${importResult.addedUnits.join(', ')}. `}
                  {skippedOnReadCount + importResult.skippedExistingCount > 0 &&
                    `${
                      skippedOnReadCount + importResult.skippedExistingCount
                    } baris yang sudah ada dilewati tanpa mengubah data lama.`}
                </p>
              </div>
            </div>
          )}

          {/* Preview Section */}
          {parsedRows.length > 0 && (
            <div className="border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
                  <span className="font-bold text-[#142D50]">
                    Pratinjau ({parsedRows.length} barang terbaca)
                  </span>
                  <span className="text-emerald-700 font-semibold">
                    Siap Ditambahkan: {newRows.length}
                  </span>
                  {recordInitialStock && newRowsWithStock.length > 0 && (
                    <span className="text-[#2878C8] font-semibold">
                      Stok Awal &gt; 0: {newRowsWithStock.length} item (
                      {formatRupiah(totalNewAssetValue)})
                    </span>
                  )}
                  <span className="text-amber-700 font-semibold">
                    Dilewati (Sudah Ada): {skippedRows.length}
                  </span>
                  <span className="text-red-600 font-semibold">
                    Error: {errorRows.length}
                  </span>
                </div>

                <div className="flex items-center gap-1 bg-white border border-slate-200 rounded-lg p-0.5 text-[11px] self-start lg:self-auto">
                  {(
                    [
                      { key: 'ALL', label: 'Semua' },
                      { key: 'NEW', label: `Baru (${newRows.length})` },
                      { key: 'SKIP_EXISTS', label: `Dilewati (${skippedRows.length})` },
                      { key: 'ERROR', label: `Error (${errorRows.length})` },
                    ] as const
                  ).map((tab) => (
                    <button
                      key={tab.key}
                      type="button"
                      onClick={() => setStatusFilter(tab.key)}
                      className={`px-2.5 py-1 rounded-md font-semibold transition-colors ${
                        statusFilter === tab.key
                          ? 'bg-[#142D50] text-white'
                          : 'text-slate-600 hover:text-[#142D50]'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="overflow-auto max-h-[340px]">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 sticky top-0 z-10">
                    <tr>
                      <th className="py-2.5 px-3 font-semibold">Baris</th>
                      <th className="py-2.5 px-3 font-semibold">Kode</th>
                      <th className="py-2.5 px-3 font-semibold">Nama Barang</th>
                      <th className="py-2.5 px-3 font-semibold">Kategori</th>
                      <th className="py-2.5 px-3 font-semibold text-right">Stok</th>
                      <th className="py-2.5 px-3 font-semibold">Satuan</th>
                      <th className="py-2.5 px-3 font-semibold text-right">Harga Beli</th>
                      <th className="py-2.5 px-3 font-semibold text-right">Sub Total</th>
                      <th className="py-2.5 px-3 font-semibold">Status Validasi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {visibleRows.length === 0 ? (
                      <tr>
                        <td colSpan={9} className="py-8 text-center text-slate-400">
                          Tidak ada baris pada filter ini.
                        </td>
                      </tr>
                    ) : (
                      visibleRows.map((r) => (
                        <tr
                          key={r.rowNumber}
                          className={
                            r.status === 'ERROR'
                              ? 'bg-red-50/40'
                              : r.status === 'SKIP_EXISTS'
                              ? 'bg-amber-50/30'
                              : 'hover:bg-slate-50/60'
                          }
                        >
                          <td className="py-2.5 px-3 tabular-nums text-slate-500">
                            {r.rowNumber}
                          </td>
                          <td className="py-2.5 px-3 font-mono whitespace-nowrap">
                            <span className="font-semibold text-[#142D50]">
                              {r.resolvedCode || '-'}
                            </span>
                            {r.isAutoCode && (
                              <span className="block text-[10px] font-sans text-[#2878C8]">
                                (Otomatis)
                              </span>
                            )}
                          </td>
                          <td className="py-2.5 px-3 max-w-xs">
                            <p className="font-semibold text-[#142D50]">{r.name || '-'}</p>
                            {(r.brand || r.modelType || r.specifications) && (
                              <p className="text-[11px] text-slate-500 truncate">
                                {[r.brand, r.modelType, r.specifications]
                                  .filter(Boolean)
                                  .join(' · ')}
                              </p>
                            )}
                          </td>
                          <td className="py-2.5 px-3 whitespace-nowrap">
                            <span className="text-[#142D50]">
                              {r.resolvedCategoryName || '-'}
                            </span>
                            {r.willCreateCategory && (
                              <span className="block text-[10px] font-semibold text-[#18A6A0]">
                                + Kategori Baru ({r.suggestedCategoryPrefix})
                              </span>
                            )}
                          </td>
                          <td className="py-2.5 px-3 text-right tabular-nums font-medium">
                            {formatNumber(r.initialStock)}
                          </td>
                          <td className="py-2.5 px-3 font-medium whitespace-nowrap">
                            {r.unit || '-'}
                            {r.isNewUnit && r.status === 'NEW' && (
                              <span className="block text-[10px] text-[#2878C8]">
                                (Satuan baru)
                              </span>
                            )}
                          </td>
                          <td className="py-2.5 px-3 text-right tabular-nums whitespace-nowrap">
                            {formatRupiah(r.referencePrice)}
                          </td>
                          <td className="py-2.5 px-3 text-right tabular-nums font-medium whitespace-nowrap">
                            {formatRupiah(r.initialStock * r.referencePrice)}
                          </td>
                          <td className="py-2.5 px-3 max-w-xs">
                            {r.status === 'NEW' && (
                              <span className="inline-flex items-center gap-1 text-emerald-700 font-semibold">
                                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                                Siap Ditambahkan
                                {!r.isActive && ' (Nonaktif)'}
                              </span>
                            )}
                            {r.status === 'SKIP_EXISTS' && (
                              <span className="inline-flex items-start gap-1 text-amber-700">
                                <SkipForward className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                                <span>{r.messages.join('; ')}</span>
                              </span>
                            )}
                            {r.status === 'ERROR' && (
                              <span className="inline-flex items-start gap-1 text-red-600">
                                <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                                <span>{r.messages.join('; ')}</span>
                              </span>
                            )}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>

              {totalFileAssetValue > 0 && (
                <div className="px-4 py-2.5 bg-slate-50 border-t border-slate-200 flex items-center justify-between text-xs">
                  <span className="text-slate-500">
                    Total nilai aset seluruh baris valid di file:
                  </span>
                  <span className="font-bold text-[#142D50]">
                    {formatRupiah(totalFileAssetValue)}
                  </span>
                </div>
              )}
            </div>
          )}

          {parsedRows.length === 0 && !importResult && !parsing && (
            <div className="border border-dashed border-slate-200 rounded-xl p-6 text-center text-xs text-slate-500 flex flex-col items-center gap-1.5">
              <Info className="w-5 h-5 text-slate-400" />
              <p className="font-medium text-[#142D50]">
                Belum ada file CSV / Excel yang dipilih
              </p>
              <p>
                Pilih file <span className="font-semibold">.csv</span> atau{' '}
                <span className="font-semibold">.xlsx</span> berformat Laporan Asset Barang di
                Langkah 2 untuk melihat pratinjau barang dan nilai stok sebelum disimpan.
              </p>
            </div>
          )}
        </div>

        {/* Modal Footer */}
        <div className="px-6 py-4 border-t border-slate-100 bg-slate-50/70 flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs text-slate-500">
            {newRows.length > 0
              ? `${newRows.length} barang baru siap ditambahkan${
                  recordInitialStock && newRowsWithStock.length > 0
                    ? ` (termasuk stok awal ${newRowsWithStock.length} barang)`
                    : ''
                }.`
              : 'Data barang lama di gudang tidak akan berubah selama proses impor.'}
          </div>
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={handleResetAndClose}
              disabled={saving}
              className="px-4 py-2 rounded-lg border border-slate-200 bg-white text-xs sm:text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              Tutup
            </button>
            <button
              type="button"
              disabled={saving || parsing || newRows.length === 0}
              onClick={handleCommitImport}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#2878C8] hover:bg-[#1e60a3] text-white text-xs sm:text-sm font-semibold disabled:opacity-50 transition-colors"
            >
              <Save className="w-4 h-4" />
              {saving
                ? 'Menyimpan Barang...'
                : `Tambahkan ${newRows.length} Barang Baru`}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
