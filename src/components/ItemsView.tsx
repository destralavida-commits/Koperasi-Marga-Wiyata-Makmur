import React, { useMemo, useState } from 'react';
import {
  Plus,
  Search,
  Edit2,
  Eye,
  Power,
  Trash2,
  FolderKanban,
  FileSpreadsheet,
  RotateCcw,
  X,
  ArrowUpDown,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from './ToastProvider';
import {
  formatDateTimeID,
  formatNumber,
  formatRupiah,
  generateItemCode,
  translateFirestoreError,
} from '../lib/formatters';
import {
  createItem,
  deleteUnusedItem,
  deleteUnusedItemsBatch,
  removeCategory,
  saveCategory,
  toggleItemActive,
  updateItem,
} from '../lib/inventoryEngine';
import { Category, Item } from '../types/inventory';
import { ItemExcelImportModal } from './ItemExcelImportModal';
import { ResetAllItemsModal } from './ResetAllItemsModal';

interface ItemsViewProps {
  openAddTrigger?: number;
}

export const ItemsView: React.FC<ItemsViewProps> = ({ openAddTrigger }) => {
  const { profile, items, categories, transactions, settings } = useAuth();
  const { showToast, confirmAction } = useToast();
  const isAdmin = profile?.role === 'ADMIN';

  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ACTIVE' | 'INACTIVE'>('ALL');
  const [sortBy, setSortBy] = useState<'code' | 'name' | 'stock' | 'updated'>('code');
  const [sortAsc, setSortAsc] = useState(true);
  const [page, setPage] = useState(1);
  const pageSize = 15;

  // Modals
  const [itemModalOpen, setItemModalOpen] = useState(Boolean(openAddTrigger));
  const [editingItem, setEditingItem] = useState<Item | null>(null);
  const [detailItem, setDetailItem] = useState<Item | null>(null);
  const [catModalOpen, setCatModalOpen] = useState(false);
  const [excelModalOpen, setExcelModalOpen] = useState(false);
  const [resetModalOpen, setResetModalOpen] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [deletingBatch, setDeletingBatch] = useState(false);

  // Item form state
  const [formCode, setFormCode] = useState('');
  const [formName, setFormName] = useState('');
  const [formCategoryId, setFormCategoryId] = useState('');
  const [formBrand, setFormBrand] = useState('');
  const [formModelType, setFormModelType] = useState('');
  const [formSpecs, setFormSpecs] = useState('');
  const [formUnit, setFormUnit] = useState(settings.units[0] || 'PCS');
  const [formRefPrice, setFormRefPrice] = useState('0');
  const [formMinStock, setFormMinStock] = useState('5');
  const [formRack, setFormRack] = useState('');
  const [formPhotoUrl, setFormPhotoUrl] = useState('');
  const [formNotes, setFormNotes] = useState('');
  const [formActive, setFormActive] = useState(true);
  const [savingItem, setSavingItem] = useState(false);

  // Category form state
  const [editingCat, setEditingCat] = useState<Category | null>(null);
  const [catName, setCatName] = useState('');
  const [catPrefix, setCatPrefix] = useState('');
  const [catDesc, setCatDesc] = useState('');
  const [catActive, setCatActive] = useState(true);
  const [savingCat, setSavingCat] = useState(false);

  const actor = useMemo(
    () => ({
      uid: profile?.uid || '',
      fullName: profile?.fullName || 'Pengguna',
      role: profile?.role || 'PETUGAS',
    }),
    [profile]
  );

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = items.filter((item) => {
      if (catFilter !== 'ALL' && item.categoryId !== catFilter) return false;
      if (statusFilter === 'ACTIVE' && !item.isActive) return false;
      if (statusFilter === 'INACTIVE' && item.isActive) return false;
      if (q) {
        return (
          item.code.toLowerCase().includes(q) ||
          item.name.toLowerCase().includes(q) ||
          (item.brand || '').toLowerCase().includes(q) ||
          (item.specifications || '').toLowerCase().includes(q)
        );
      }
      return true;
    });

    list.sort((a, b) => {
      let cmp = 0;
      if (sortBy === 'code') cmp = a.code.localeCompare(b.code);
      else if (sortBy === 'name') cmp = a.name.localeCompare(b.name);
      else if (sortBy === 'stock') cmp = a.currentStock - b.currentStock;
      else if (sortBy === 'updated') {
        const ta = a.updatedAt?.toMillis() || 0;
        const tb = b.updatedAt?.toMillis() || 0;
        cmp = ta - tb;
      }
      return sortAsc ? cmp : -cmp;
    });
    return list;
  }, [items, search, catFilter, statusFilter, sortBy, sortAsc]);

  const totalPages = Math.max(1, Math.ceil(filteredItems.length / pageSize));
  const pagedItems = filteredItems.slice((page - 1) * pageSize, page * pageSize);

  const openNewItemModal = () => {
    const activeCats = categories.filter((c) => c.isActive);
    const defaultCat = activeCats[0] || categories[0];
    const autoCode = generateItemCode(
      defaultCat?.codePrefix || 'BRG',
      items.map((i) => i.code)
    );
    setEditingItem(null);
    setFormCode(autoCode);
    setFormName('');
    setFormCategoryId(defaultCat?.id || '');
    setFormBrand('');
    setFormModelType('');
    setFormSpecs('');
    setFormUnit(settings.units[0] || 'PCS');
    setFormRefPrice('0');
    setFormMinStock('5');
    setFormRack('');
    setFormPhotoUrl('');
    setFormNotes('');
    setFormActive(true);
    setItemModalOpen(true);
  };

  const openEditItemModal = (item: Item) => {
    setEditingItem(item);
    setFormCode(item.code);
    setFormName(item.name);
    setFormCategoryId(item.categoryId);
    setFormBrand(item.brand || '');
    setFormModelType(item.modelType || '');
    setFormSpecs(item.specifications || '');
    setFormUnit(item.unit);
    setFormRefPrice(String(item.referencePrice || 0));
    setFormMinStock(String(item.minStock || 0));
    setFormRack(item.rackLocation || '');
    setFormPhotoUrl(item.photoUrl || '');
    setFormNotes(item.notes || '');
    setFormActive(item.isActive);
    setItemModalOpen(true);
  };

  const handleCategoryChangeInForm = (newCatId: string) => {
    setFormCategoryId(newCatId);
    if (!editingItem) {
      const cat = categories.find((c) => c.id === newCatId);
      if (cat) {
        setFormCode(generateItemCode(cat.codePrefix, items.map((i) => i.code)));
      }
    }
  };

  const handleSaveItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin) return;
    if (!formCategoryId) {
      showToast('warning', 'Kategori Diperlukan', 'Buat atau pilih kategori barang terlebih dahulu.');
      return;
    }
    const cleanCode = formCode.trim().toUpperCase();
    const cleanName = formName.trim();
    if (cleanCode.length < 2 || cleanName.length < 2) {
      showToast('warning', 'Data Belum Lengkap', 'Kode barang dan nama barang minimal 2 karakter.');
      return;
    }

    const dup = items.find(
      (i) => i.code.toUpperCase() === cleanCode && i.id !== editingItem?.id
    );
    if (dup) {
      showToast('error', 'Kode Barang Duplikat', `Kode ${cleanCode} sudah digunakan oleh ${dup.name}.`);
      return;
    }

    const cat = categories.find((c) => c.id === formCategoryId);
    if (!cat) {
      showToast('error', 'Kategori Tidak Valid', 'Kategori tidak ditemukan.');
      return;
    }

    setSavingItem(true);
    try {
      const payload = {
        code: cleanCode,
        name: cleanName,
        categoryId: cat.id,
        categoryName: cat.name,
        brand: formBrand.trim(),
        modelType: formModelType.trim(),
        specifications: formSpecs.trim(),
        unit: formUnit.trim().toUpperCase(),
        referencePrice: Math.max(0, Number(formRefPrice) || 0),
        minStock: Math.max(0, Number(formMinStock) || 0),
        rackLocation: formRack.trim(),
        photoUrl: formPhotoUrl.trim(),
        notes: formNotes.trim(),
        isActive: formActive,
      };

      if (editingItem) {
        await updateItem(actor, editingItem, payload);
        showToast('success', 'Barang Diperbarui', `${cleanName} berhasil diperbarui.`);
      } else {
        await createItem(actor, payload);
        showToast('success', 'Barang Ditambahkan', `${cleanName} (${cleanCode}) berhasil disimpan.`);
      }
      setItemModalOpen(false);
    } catch (err) {
      showToast('error', 'Gagal Menyimpan Barang', translateFirestoreError(err));
    } finally {
      setSavingItem(false);
    }
  };

  const handleToggleActive = async (item: Item) => {
    const ok = await confirmAction({
      title: item.isActive ? 'Nonaktifkan Barang?' : 'Aktifkan Kembali Barang?',
      message: item.isActive
        ? `Barang "${item.name}" tidak akan dapat dipilih pada transaksi baru, namun riwayat tetap terjaga.`
        : `Barang "${item.name}" akan diaktifkan kembali.`,
      confirmLabel: item.isActive ? 'Nonaktifkan' : 'Aktifkan',
    });
    if (!ok) return;
    try {
      await toggleItemActive(actor, item);
      showToast('success', 'Status Barang Diperbarui');
    } catch (err) {
      showToast('error', 'Gagal Mengubah Status', translateFirestoreError(err));
    }
  };

  const handleDeleteItem = async (item: Item) => {
    if (item.hasTransactions) {
      if (item.isActive) {
        const deactivateOk = await confirmAction({
          title: 'Barang Memiliki Riwayat Transaksi',
          message: `Barang "${item.code} - ${item.name}" sudah memiliki riwayat transaksi sehingga tidak dapat dihapus permanen demi menjaga keutuhan laporan stok. Apakah Anda ingin menonaktifkan barang ini agar tidak muncul pada transaksi baru?`,
          confirmLabel: 'Nonaktifkan Barang',
        });
        if (!deactivateOk) return;
        try {
          await toggleItemActive(actor, item);
          showToast('success', 'Barang Dinonaktifkan', `${item.name} telah dinonaktifkan.`);
        } catch (err) {
          showToast('error', 'Gagal Menonaktifkan', translateFirestoreError(err));
        }
      } else {
        showToast(
          'warning',
          'Tidak Dapat Dihapus Permanen',
          'Barang ini sudah berstatus Nonaktif dan memiliki riwayat transaksi sehingga arsipnya tetap dipertahankan untuk keutuhan laporan.'
        );
      }
      return;
    }

    const ok = await confirmAction({
      title: 'Hapus Barang Permanen?',
      message: `Barang "${item.code} - ${item.name}" belum memiliki transaksi dan akan dihapus permanen dari Master Data Barang.`,
      confirmLabel: 'Hapus Permanen',
      destructive: true,
    });
    if (!ok) return;
    try {
      await deleteUnusedItem(actor, item);
      setSelectedIds((prev) => prev.filter((id) => id !== item.id));
      if (editingItem?.id === item.id) setItemModalOpen(false);
      if (detailItem?.id === item.id) setDetailItem(null);
      showToast('success', 'Barang Dihapus', `${item.code} - ${item.name} telah dihapus.`);
    } catch (err) {
      showToast('error', 'Gagal Menghapus', translateFirestoreError(err));
    }
  };

  const selectedItems = useMemo(
    () => items.filter((it) => selectedIds.includes(it.id)),
    [items, selectedIds]
  );
  const selectedDeletableCount = useMemo(
    () => selectedItems.filter((it) => !it.hasTransactions).length,
    [selectedItems]
  );
  const filteredDeletableItems = useMemo(
    () => filteredItems.filter((it) => !it.hasTransactions),
    [filteredItems]
  );

  const toggleSelectItem = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const pagedIds = pagedItems.map((it) => it.id);
  const allPagedSelected =
    pagedIds.length > 0 && pagedIds.every((id) => selectedIds.includes(id));

  const toggleSelectAllOnPage = () => {
    if (allPagedSelected) {
      setSelectedIds((prev) => prev.filter((id) => !pagedIds.includes(id)));
    } else {
      setSelectedIds((prev) => Array.from(new Set([...prev, ...pagedIds])));
    }
  };

  const handleBulkDelete = async () => {
    if (selectedItems.length === 0) return;
    if (selectedDeletableCount === 0) {
      showToast(
        'warning',
        'Tidak Dapat Dihapus Permanen',
        'Semua barang yang dipilih sudah memiliki riwayat transaksi. Gunakan tombol Nonaktifkan Barang pada masing-masing barang.'
      );
      return;
    }

    const skippedCount = selectedItems.length - selectedDeletableCount;
    const ok = await confirmAction({
      title: `Hapus ${selectedDeletableCount} Barang Terpilih?`,
      message: `Sebanyak ${selectedDeletableCount} barang yang belum memiliki transaksi akan dihapus permanen.${
        skippedCount > 0
          ? ` (${skippedCount} barang yang sudah memiliki riwayat transaksi akan dilewati.)`
          : ''
      }`,
      confirmLabel: `Hapus ${selectedDeletableCount} Barang`,
      destructive: true,
    });
    if (!ok) return;

    setDeletingBatch(true);
    try {
      const res = await deleteUnusedItemsBatch(actor, selectedItems);
      setSelectedIds([]);
      showToast(
        'success',
        'Barang Berhasil Dihapus',
        `${res.deletedCount} barang berhasil dihapus permanen.${
          res.skippedWithTxCount > 0
            ? ` ${res.skippedWithTxCount} barang bertransaksi dilewati.`
            : ''
        }`
      );
    } catch (err) {
      showToast('error', 'Gagal Menghapus Barang', translateFirestoreError(err));
    } finally {
      setDeletingBatch(false);
    }
  };

  // Category Handlers
  const handleSaveCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (catName.trim().length < 2 || catPrefix.trim().length < 2) {
      showToast('warning', 'Input Kategori Kurang', 'Nama kategori dan awalan kode minimal 2 karakter.');
      return;
    }
    setSavingCat(true);
    try {
      await saveCategory(
        actor,
        {
          id: editingCat?.id,
          name: catName.trim(),
          codePrefix: catPrefix.trim().toUpperCase(),
          description: catDesc.trim(),
          isActive: catActive,
        },
        editingCat || undefined
      );
      showToast('success', editingCat ? 'Kategori Diperbarui' : 'Kategori Ditambahkan');
      setEditingCat(null);
      setCatName('');
      setCatPrefix('');
      setCatDesc('');
      setCatActive(true);
    } catch (err) {
      showToast('error', 'Gagal Menyimpan Kategori', translateFirestoreError(err));
    } finally {
      setSavingCat(false);
    }
  };

  const handleDeleteCategory = async (cat: Category) => {
    const used = items.some((i) => i.categoryId === cat.id);
    if (used) {
      showToast('warning', 'Kategori Digunakan', 'Kategori masih terhubung dengan data barang.');
      return;
    }
    const ok = await confirmAction({
      title: 'Hapus Kategori?',
      message: `Kategori "${cat.name}" akan dihapus.`,
      destructive: true,
      confirmLabel: 'Hapus',
    });
    if (!ok) return;
    try {
      await removeCategory(actor, cat);
      showToast('success', 'Kategori Dihapus');
    } catch (err) {
      showToast('error', 'Gagal Menghapus Kategori', translateFirestoreError(err));
    }
  };

  return (
    <div className="space-y-6">
      {/* Header Toolbar */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-[#142D50]">Master Data Barang</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Daftar inventaris barang gudang beserta spesifikasi, satuan, dan stok minimum
          </p>
        </div>
        {isAdmin && (
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => setCatModalOpen(true)}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-slate-200 bg-white text-xs sm:text-sm font-semibold text-[#142D50] hover:bg-slate-50 transition-colors whitespace-nowrap"
            >
              <FolderKanban className="w-4 h-4 text-[#2878C8]" />
              Kelola Kategori ({categories.length})
            </button>
            <button
              type="button"
              onClick={() => setExcelModalOpen(true)}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-[#18A6A0]/40 bg-[#18A6A0]/10 hover:bg-[#18A6A0]/20 text-xs sm:text-sm font-semibold text-[#142D50] transition-colors whitespace-nowrap"
            >
              <FileSpreadsheet className="w-4 h-4 text-[#18A6A0]" />
              Tambah dari CSV / Excel
            </button>
            {(items.length > 0 || transactions.length > 0) && (
              <button
                type="button"
                onClick={() => setResetModalOpen(true)}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-red-200 bg-red-50 hover:bg-red-100 text-xs sm:text-sm font-semibold text-red-700 transition-colors whitespace-nowrap"
              >
                <RotateCcw className="w-4 h-4" />
                Reset Semua Barang
              </button>
            )}
            <button
              type="button"
              onClick={openNewItemModal}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#2878C8] hover:bg-[#1e60a3] text-white text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              Tambah Barang
            </button>
          </div>
        )}
      </div>

      {/* Category empty prompt for Admin */}
      {isAdmin && categories.length === 0 && (
        <div className="bg-blue-50 border border-blue-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="text-xs text-[#142D50]">
            <p className="font-bold">Belum ada kategori barang terdaftar.</p>
            <p className="text-slate-600 mt-0.5">
              Tambahkan kategori terlebih dahulu (contoh: Alat Tulis Kantor, Perlengkapan Operasional, Kebersihan) sebelum menambah barang.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setCatModalOpen(true)}
            className="px-4 py-2 rounded-lg bg-[#2878C8] text-white text-xs font-semibold hover:bg-[#1e60a3] whitespace-nowrap shrink-0"
          >
            Buat Kategori Pertama
          </button>
        </div>
      )}

      {/* Filter & Search Bar */}
      <div className="bg-white rounded-xl border border-slate-200 p-4 flex flex-col md:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Cari kode, nama barang, merek, atau spesifikasi..."
            className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-slate-200 focus:outline-none focus:ring-2 focus:ring-[#2878C8]/25 focus:border-[#2878C8]"
          />
        </div>
        <select
          value={catFilter}
          onChange={(e) => {
            setCatFilter(e.target.value);
            setPage(1);
          }}
          className="px-3 py-2 text-sm rounded-lg border border-slate-200 bg-white text-[#142D50]"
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
          onChange={(e) => {
            setStatusFilter(e.target.value as 'ALL' | 'ACTIVE' | 'INACTIVE');
            setPage(1);
          }}
          className="px-3 py-2 text-sm rounded-lg border border-slate-200 bg-white text-[#142D50]"
        >
          <option value="ALL">Semua Status</option>
          <option value="ACTIVE">Aktif</option>
          <option value="INACTIVE">Nonaktif</option>
        </select>
        <button
          type="button"
          onClick={() => {
            if (sortBy === 'code') setSortAsc((v) => !v);
            else {
              setSortBy('code');
              setSortAsc(true);
            }
          }}
          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap"
        >
          <ArrowUpDown className="w-3.5 h-3.5" />
          Urut: {sortBy === 'code' ? 'Kode' : sortBy === 'name' ? 'Nama' : sortBy === 'stock' ? 'Stok' : 'Terbaru'} ({sortAsc ? 'A-Z' : 'Z-A'})
        </button>
      </div>

      {/* Bulk Selection Bar */}
      {isAdmin && selectedIds.length > 0 && (
        <div className="bg-red-50/80 border border-red-200 rounded-xl px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="text-xs text-[#142D50]">
            <span className="font-bold">{selectedItems.length} barang dipilih</span>
            {selectedItems.length !== selectedDeletableCount && (
              <span className="text-slate-600 ml-2">
                ({selectedDeletableCount} dapat dihapus permanen,{' '}
                {selectedItems.length - selectedDeletableCount} sudah bertransaksi)
              </span>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {filteredDeletableItems.length > selectedDeletableCount && (
              <button
                type="button"
                onClick={() => setSelectedIds(filteredDeletableItems.map((it) => it.id))}
                className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-[#142D50] hover:bg-slate-50"
              >
                Pilih Semua yang Bisa Dihapus ({filteredDeletableItems.length})
              </button>
            )}
            <button
              type="button"
              onClick={() => setSelectedIds([])}
              className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-600 hover:bg-slate-50"
            >
              Batal Pilih
            </button>
            <button
              type="button"
              disabled={deletingBatch || selectedDeletableCount === 0}
              onClick={handleBulkDelete}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-semibold disabled:opacity-50"
            >
              <Trash2 className="w-3.5 h-3.5" />
              {deletingBatch
                ? 'Menghapus...'
                : `Hapus Terpilih (${selectedDeletableCount})`}
            </button>
          </div>
        </div>
      )}

      {/* Table */}
      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-xs">
        {pagedItems.length === 0 ? (
          <div className="p-10 text-center">
            <p className="text-sm font-semibold text-[#142D50]">Tidak ada data barang</p>
            <p className="text-xs text-slate-500 mt-1">
              {items.length === 0
                ? 'Mulai dengan membuat kategori lalu tambahkan data barang gudang.'
                : 'Ubah kata kunci pencarian atau filter kategori/status.'}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  {isAdmin && (
                    <th className="py-3 pl-4 pr-2 w-9">
                      <input
                        type="checkbox"
                        checked={allPagedSelected}
                        onChange={toggleSelectAllOnPage}
                        title="Pilih semua pada halaman ini"
                        className="rounded border-slate-300 text-[#2878C8]"
                      />
                    </th>
                  )}
                  <th className="py-3 px-4 font-semibold cursor-pointer" onClick={() => { setSortBy('code'); setSortAsc((v) => !v); }}>
                    Kode
                  </th>
                  <th className="py-3 px-4 font-semibold cursor-pointer" onClick={() => { setSortBy('name'); setSortAsc((v) => !v); }}>
                    Nama & Spesifikasi
                  </th>
                  <th className="py-3 px-4 font-semibold">Kategori</th>
                  <th className="py-3 px-4 font-semibold">Satuan</th>
                  <th className="py-3 px-4 font-semibold text-right">Harga Ref.</th>
                  <th className="py-3 px-4 font-semibold text-right cursor-pointer" onClick={() => { setSortBy('stock'); setSortAsc((v) => !v); }}>
                    Stok Saat Ini
                  </th>
                  <th className="py-3 px-4 font-semibold">Lokasi Rak</th>
                  <th className="py-3 px-4 font-semibold">Status</th>
                  <th className="py-3 px-4 font-semibold text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {pagedItems.map((item) => (
                  <tr
                    key={item.id}
                    className={`hover:bg-slate-50/80 ${
                      selectedIds.includes(item.id) ? 'bg-blue-50/40' : ''
                    }`}
                  >
                    {isAdmin && (
                      <td className="py-3 pl-4 pr-2">
                        <input
                          type="checkbox"
                          checked={selectedIds.includes(item.id)}
                          onChange={() => toggleSelectItem(item.id)}
                          aria-label={`Pilih ${item.name}`}
                          className="rounded border-slate-300 text-[#2878C8]"
                        />
                      </td>
                    )}
                    <td className="py-3 px-4 font-mono font-semibold text-[#142D50] whitespace-nowrap">
                      {item.code}
                    </td>
                    <td className="py-3 px-4 max-w-xs">
                      <p className="font-semibold text-[#142D50]">{item.name}</p>
                      <p className="text-[11px] text-slate-500 truncate">
                        {[item.brand, item.modelType, item.specifications].filter(Boolean).join(' · ') || '-'}
                      </p>
                    </td>
                    <td className="py-3 px-4 text-slate-700">{item.categoryName}</td>
                    <td className="py-3 px-4 font-medium text-slate-700">{item.unit}</td>
                    <td className="py-3 px-4 text-right tabular-nums text-slate-700">
                      {formatRupiah(item.referencePrice)}
                    </td>
                    <td className="py-3 px-4 text-right tabular-nums font-semibold">
                      <span
                        className={
                          item.currentStock <= 0
                            ? 'text-red-600'
                            : item.currentStock <= item.minStock
                            ? 'text-amber-700'
                            : 'text-[#142D50]'
                        }
                      >
                        {formatNumber(item.currentStock)}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-slate-600">{item.rackLocation || '-'}</td>
                    <td className="py-3 px-4">
                      <span
                        className={`font-semibold ${
                          item.isActive ? 'text-emerald-700' : 'text-slate-400'
                        }`}
                      >
                        {item.isActive ? 'Aktif' : 'Nonaktif'}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => setDetailItem(item)}
                          title="Detail Barang"
                          className="p-1.5 rounded-lg text-slate-500 hover:text-[#2878C8] hover:bg-blue-50"
                        >
                          <Eye className="w-4 h-4" />
                        </button>
                        {isAdmin && (
                          <>
                            <button
                              type="button"
                              onClick={() => openEditItemModal(item)}
                              title="Edit Barang"
                              className="p-1.5 rounded-lg text-slate-500 hover:text-[#2878C8] hover:bg-blue-50"
                            >
                              <Edit2 className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleToggleActive(item)}
                              title={item.isActive ? 'Nonaktifkan Barang' : 'Aktifkan Barang'}
                              className="p-1.5 rounded-lg text-slate-500 hover:text-amber-600 hover:bg-amber-50"
                            >
                              <Power className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteItem(item)}
                              title={
                                item.hasTransactions
                                  ? 'Sudah bertransaksi (klik untuk info / nonaktifkan)'
                                  : 'Hapus Barang Permanen'
                              }
                              className={`p-1.5 rounded-lg ${
                                item.hasTransactions
                                  ? 'text-slate-300 hover:text-amber-600 hover:bg-amber-50'
                                  : 'text-slate-500 hover:text-red-600 hover:bg-red-50'
                              }`}
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Pagination */}
        {filteredItems.length > pageSize && (
          <div className="px-4 py-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-600">
            <span>
              Menampilkan {(page - 1) * pageSize + 1} -{' '}
              {Math.min(page * pageSize, filteredItems.length)} dari {filteredItems.length} barang
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => p - 1)}
                className="px-3 py-1 rounded border border-slate-200 disabled:opacity-40 hover:bg-slate-50"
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
                className="px-3 py-1 rounded border border-slate-200 disabled:opacity-40 hover:bg-slate-50"
              >
                Berikutnya
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Add/Edit Item Modal */}
      {itemModalOpen && (
        <div className="fixed inset-0 z-50 bg-[#142D50]/50 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xl max-w-2xl w-full my-8 overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
              <h3 className="text-base font-bold text-[#142D50]">
                {editingItem ? 'Edit Data Barang' : 'Tambah Barang Baru'}
              </h3>
              <button
                type="button"
                onClick={() => setItemModalOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSaveItem} className="p-6 space-y-4 max-h-[78vh] overflow-y-auto">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-[#142D50] mb-1">
                    Kategori Barang *
                  </label>
                  <select
                    required
                    value={formCategoryId}
                    onChange={(e) => handleCategoryChangeInForm(e.target.value)}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 bg-white"
                  >
                    <option value="">-- Pilih Kategori --</option>
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} ({c.codePrefix})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#142D50] mb-1">
                    Kode Barang (Otomatis / Unik) *
                  </label>
                  <input
                    required
                    type="text"
                    value={formCode}
                    onChange={(e) => setFormCode(e.target.value.toUpperCase())}
                    className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-200"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-[#142D50] mb-1">
                    Nama Barang *
                  </label>
                  <input
                    required
                    type="text"
                    value={formName}
                    onChange={(e) => setFormName(e.target.value)}
                    placeholder="Contoh: Kertas HVS A4 80 Gram"
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#142D50] mb-1">Merek</label>
                  <input
                    type="text"
                    value={formBrand}
                    onChange={(e) => setFormBrand(e.target.value)}
                    placeholder="Contoh: Sinar Dunia"
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#142D50] mb-1">
                    Tipe / Model
                  </label>
                  <input
                    type="text"
                    value={formModelType}
                    onChange={(e) => setFormModelType(e.target.value)}
                    placeholder="Contoh: A4 80gsm"
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-[#142D50] mb-1">
                    Spesifikasi Lengkap
                  </label>
                  <textarea
                    rows={2}
                    value={formSpecs}
                    onChange={(e) => setFormSpecs(e.target.value)}
                    placeholder="Ukuran, berat, warna, kapasitas, atau detail teknis lainnya"
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#142D50] mb-1">
                    Satuan Barang *
                  </label>
                  <select
                    value={formUnit}
                    onChange={(e) => setFormUnit(e.target.value)}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 bg-white"
                  >
                    {settings.units.map((u) => (
                      <option key={u} value={u}>
                        {u}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#142D50] mb-1">
                    Harga Referensi Satuan (Rp)
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={formRefPrice}
                    onChange={(e) => setFormRefPrice(e.target.value)}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#142D50] mb-1">
                    Stok Minimum *
                  </label>
                  <input
                    required
                    type="number"
                    min="0"
                    value={formMinStock}
                    onChange={(e) => setFormMinStock(e.target.value)}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#142D50] mb-1">
                    Lokasi Penyimpanan / Rak
                  </label>
                  <input
                    type="text"
                    value={formRack}
                    onChange={(e) => setFormRack(e.target.value)}
                    placeholder="Contoh: Rak A-02"
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-[#142D50] mb-1">
                    URL Foto Barang (Opsional)
                  </label>
                  <input
                    type="url"
                    value={formPhotoUrl}
                    onChange={(e) => setFormPhotoUrl(e.target.value)}
                    placeholder="https://..."
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-[#142D50] mb-1">
                    Keterangan
                  </label>
                  <input
                    type="text"
                    value={formNotes}
                    onChange={(e) => setFormNotes(e.target.value)}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200"
                  />
                </div>
                <div className="sm:col-span-2 flex items-center gap-2">
                  <input
                    id="item-active-chk"
                    type="checkbox"
                    checked={formActive}
                    onChange={(e) => setFormActive(e.target.checked)}
                    className="rounded border-slate-300 text-[#2878C8]"
                  />
                  <label htmlFor="item-active-chk" className="text-xs font-medium text-[#142D50]">
                    Barang berstatus Aktif (dapat dipilih pada transaksi gudang)
                  </label>
                </div>
              </div>

              <div className="pt-4 border-t border-slate-100 flex items-center justify-between gap-2.5">
                <div>
                  {editingItem && (
                    <button
                      type="button"
                      onClick={() => handleDeleteItem(editingItem)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-red-200 text-red-600 hover:bg-red-50 text-xs sm:text-sm font-semibold"
                    >
                      <Trash2 className="w-4 h-4" />
                      Hapus Barang
                    </button>
                  )}
                </div>
                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => setItemModalOpen(false)}
                    className="px-4 py-2 rounded-lg border border-slate-200 text-sm font-medium text-slate-700 hover:bg-slate-50"
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    disabled={savingItem}
                    className="px-4 py-2 rounded-lg bg-[#2878C8] hover:bg-[#1e60a3] text-white text-sm font-semibold disabled:opacity-60"
                  >
                    {savingItem ? 'Menyimpan...' : 'Simpan Data Barang'}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Detail Item Modal */}
      {detailItem && (
        <div className="fixed inset-0 z-50 bg-[#142D50]/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xl max-w-xl w-full overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
              <div>
                <p className="text-xs font-mono text-[#2878C8]">{detailItem.code}</p>
                <h3 className="text-base font-bold text-[#142D50]">{detailItem.name}</h3>
              </div>
              <button
                type="button"
                onClick={() => setDetailItem(null)}
                className="p-1 text-slate-400 hover:text-slate-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-6 space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <span className="text-slate-500">Kategori:</span>
                  <p className="font-semibold text-[#142D50]">{detailItem.categoryName}</p>
                </div>
                <div>
                  <span className="text-slate-500">Satuan:</span>
                  <p className="font-semibold text-[#142D50]">{detailItem.unit}</p>
                </div>
                <div>
                  <span className="text-slate-500">Merek / Tipe:</span>
                  <p className="font-semibold text-[#142D50]">
                    {[detailItem.brand, detailItem.modelType].filter(Boolean).join(' · ') || '-'}
                  </p>
                </div>
                <div>
                  <span className="text-slate-500">Lokasi Rak:</span>
                  <p className="font-semibold text-[#142D50]">{detailItem.rackLocation || '-'}</p>
                </div>
                <div>
                  <span className="text-slate-500">Stok Saat Ini:</span>
                  <p className="font-bold text-[#142D50] tabular-nums">
                    {formatNumber(detailItem.currentStock)} {detailItem.unit} (Min: {detailItem.minStock})
                  </p>
                </div>
                <div>
                  <span className="text-slate-500">Nilai Persediaan:</span>
                  <p className="font-bold text-[#142D50] tabular-nums">
                    {formatRupiah(detailItem.currentTotalValue)} (Rata-rata: {formatRupiah(detailItem.currentAvgCost)})
                  </p>
                </div>
              </div>
              <div className="pt-2 border-t border-slate-100">
                <span className="text-slate-500">Spesifikasi Lengkap:</span>
                <p className="text-[#142D50] mt-0.5 leading-relaxed">
                  {detailItem.specifications || 'Tidak ada catatan spesifikasi.'}
                </p>
              </div>
              <div className="pt-2 border-t border-slate-100">
                <span className="text-slate-500">Keterangan:</span>
                <p className="text-[#142D50] mt-0.5">{detailItem.notes || '-'}</p>
              </div>
              <div className="pt-2 border-t border-slate-100 flex justify-between text-[11px] text-slate-400">
                <span>Dibuat: {formatDateTimeID(detailItem.createdAt)}</span>
                <span>Diperbarui: {formatDateTimeID(detailItem.updatedAt)}</span>
              </div>
              {isAdmin && (
                <div className="pt-3 border-t border-slate-100 flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => handleDeleteItem(detailItem)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-red-200 text-red-600 hover:bg-red-50 text-xs font-semibold"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    {detailItem.hasTransactions ? 'Nonaktifkan / Hapus' : 'Hapus Barang'}
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Kelola Kategori Modal */}
      {catModalOpen && (
        <div className="fixed inset-0 z-50 bg-[#142D50]/50 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xl max-w-2xl w-full my-8 overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
              <h3 className="text-base font-bold text-[#142D50]">Kelola Kategori Barang</h3>
              <button
                type="button"
                onClick={() => setCatModalOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-6 space-y-6 max-h-[78vh] overflow-y-auto">
              <form onSubmit={handleSaveCategory} className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-3">
                <p className="text-xs font-bold text-[#142D50]">
                  {editingCat ? `Ubah Kategori: ${editingCat.name}` : 'Tambah Kategori Baru'}
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="sm:col-span-2">
                    <input
                      required
                      type="text"
                      value={catName}
                      onChange={(e) => setCatName(e.target.value)}
                      placeholder="Nama Kategori (misal: Alat Tulis Kantor)"
                      className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 bg-white"
                    />
                  </div>
                  <div>
                    <input
                      required
                      type="text"
                      maxLength={8}
                      value={catPrefix}
                      onChange={(e) => setCatPrefix(e.target.value.toUpperCase())}
                      placeholder="Awalan Kode (misal: ATK)"
                      className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-200 bg-white"
                    />
                  </div>
                </div>
                <input
                  type="text"
                  value={catDesc}
                  onChange={(e) => setCatDesc(e.target.value)}
                  placeholder="Deskripsi kategori (opsional)"
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 bg-white"
                />
                <div className="flex items-center justify-between">
                  <label className="inline-flex items-center gap-2 text-xs text-[#142D50]">
                    <input
                      type="checkbox"
                      checked={catActive}
                      onChange={(e) => setCatActive(e.target.checked)}
                    />
                    Aktif
                  </label>
                  <div className="flex items-center gap-2">
                    {editingCat && (
                      <button
                        type="button"
                        onClick={() => {
                          setEditingCat(null);
                          setCatName('');
                          setCatPrefix('');
                          setCatDesc('');
                          setCatActive(true);
                        }}
                        className="px-3 py-1.5 text-xs rounded-lg border border-slate-200 bg-white"
                      >
                        Batal Edit
                      </button>
                    )}
                    <button
                      type="submit"
                      disabled={savingCat}
                      className="px-4 py-1.5 text-xs font-semibold rounded-lg bg-[#2878C8] text-white hover:bg-[#1e60a3]"
                    >
                      {savingCat ? 'Menyimpan...' : editingCat ? 'Simpan Perubahan' : 'Tambah Kategori'}
                    </button>
                  </div>
                </div>
              </form>

              <div className="border border-slate-200 rounded-xl overflow-hidden">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200">
                    <tr>
                      <th className="py-2.5 px-3 font-semibold">Awalan</th>
                      <th className="py-2.5 px-3 font-semibold">Nama Kategori</th>
                      <th className="py-2.5 px-3 font-semibold">Status</th>
                      <th className="py-2.5 px-3 font-semibold text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {categories.length === 0 ? (
                      <tr>
                        <td colSpan={4} className="py-6 text-center text-slate-400">
                          Belum ada kategori.
                        </td>
                      </tr>
                    ) : (
                      categories.map((c) => (
                        <tr key={c.id}>
                          <td className="py-2.5 px-3 font-mono font-semibold text-[#142D50]">
                            {c.codePrefix}
                          </td>
                          <td className="py-2.5 px-3">
                            <p className="font-semibold text-[#142D50]">{c.name}</p>
                            {c.description && <p className="text-[11px] text-slate-500">{c.description}</p>}
                          </td>
                          <td className="py-2.5 px-3">
                            <span className={c.isActive ? 'text-emerald-700 font-semibold' : 'text-slate-400'}>
                              {c.isActive ? 'Aktif' : 'Nonaktif'}
                            </span>
                          </td>
                          <td className="py-2.5 px-3 text-right">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingCat(c);
                                setCatName(c.name);
                                setCatPrefix(c.codePrefix);
                                setCatDesc(c.description || '');
                                setCatActive(c.isActive);
                              }}
                              className="p-1 text-slate-500 hover:text-[#2878C8]"
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteCategory(c)}
                              className="p-1 text-slate-500 hover:text-red-600 ml-1"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      )}
      {/* Modal Impor Barang Baru dari Excel */}
      <ItemExcelImportModal
        isOpen={excelModalOpen}
        onClose={() => setExcelModalOpen(false)}
      />

      {/* Modal Reset & Kosongkan Semua Barang */}
      <ResetAllItemsModal
        isOpen={resetModalOpen}
        onClose={() => {
          setResetModalOpen(false);
          setSelectedIds([]);
        }}
      />
    </div>
  );
};
