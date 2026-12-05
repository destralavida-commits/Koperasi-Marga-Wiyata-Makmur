import React, { useEffect, useMemo, useState } from 'react';
import { Upload, Save, Plus, X, Download, RotateCcw } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from './ToastProvider';
import { CooperativeLogo } from './CooperativeLogo';
import { ResetAllItemsModal } from './ResetAllItemsModal';
import {
  DEFAULT_COOP_LOGO_URL,
  OFFICIAL_APP_TITLE,
  OFFICIAL_COOP_NAME,
  todayISO,
  translateFirestoreError,
} from '../lib/formatters';
import {
  buildBackupPayload,
  saveAppSettings,
  uploadOfficialLogo,
} from '../lib/inventoryEngine';

export const SettingsView: React.FC = () => {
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
  const isAdmin = profile?.role === 'ADMIN';

  const [coopName, setCoopName] = useState(settings.cooperativeName);
  const [address, setAddress] = useState(settings.address || '');
  const [phone, setPhone] = useState(settings.phone || '');
  const [logoUrl, setLogoUrl] = useState(settings.logoUrl || DEFAULT_COOP_LOGO_URL);
  const [logoDataUrl, setLogoDataUrl] = useState(settings.logoDataUrl || '');
  const [appTitle, setAppTitle] = useState(settings.appTitle);
  const [reportIdentity, setReportIdentity] = useState(settings.reportIdentity || '');
  const [signerLeftTitle, setSignerLeftTitle] = useState(settings.signerLeftTitle);
  const [signerLeftName, setSignerLeftName] = useState(settings.signerLeftName || '');
  const [signerRightTitle, setSignerRightTitle] = useState(settings.signerRightTitle);
  const [signerRightName, setSignerRightName] = useState(settings.signerRightName || '');
  const [currencyFormat, setCurrencyFormat] = useState(settings.currencyFormat || 'IDR');
  const [dateFormat, setDateFormat] = useState(settings.dateFormat || 'DD MMMM YYYY');
  const [units, setUnits] = useState<string[]>(settings.units);
  const [newUnit, setNewUnit] = useState('');
  const [lowStockAlertEnabled, setLowStockAlertEnabled] = useState(settings.lowStockAlertEnabled);
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [saving, setSaving] = useState(false);
  const [resetModalOpen, setResetModalOpen] = useState(false);

  useEffect(() => {
    setCoopName(settings.cooperativeName || OFFICIAL_COOP_NAME);
    setAddress(settings.address || '');
    setPhone(settings.phone || '');
    setLogoUrl(settings.logoUrl || (settings.logoDataUrl ? '' : DEFAULT_COOP_LOGO_URL));
    setLogoDataUrl(settings.logoDataUrl || '');
    setAppTitle(settings.appTitle || OFFICIAL_APP_TITLE);
    setReportIdentity(settings.reportIdentity || '');
    setSignerLeftTitle(settings.signerLeftTitle || 'Pengelola Koperasi');
    setSignerLeftName(settings.signerLeftName || '');
    setSignerRightTitle(settings.signerRightTitle || 'Petugas Gudang');
    setSignerRightName(settings.signerRightName || '');
    setCurrencyFormat(settings.currencyFormat || 'IDR');
    setDateFormat(settings.dateFormat || 'DD MMMM YYYY');
    setUnits(settings.units || ['PCS']);
    setLowStockAlertEnabled(settings.lowStockAlertEnabled);
  }, [settings]);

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
      <div className="bg-red-50 border border-red-200 rounded-xl p-6 text-sm text-red-700">
        Halaman Pengaturan Aplikasi hanya dapat diakses oleh Admin Koperasi.
      </div>
    );
  }

  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      showToast('warning', 'Format Tidak Didukung', 'Unggah file gambar PNG, JPG, atau WEBP.');
      return;
    }
    setUploadingLogo(true);
    try {
      const res = await uploadOfficialLogo(file);
      setLogoUrl(res.logoUrl);
      setLogoDataUrl(res.logoDataUrl);
      showToast(
        'success',
        'Logo Siap Disimpan',
        'Pratinjau logo diperbarui. Klik Simpan Pengaturan untuk menerapkannya di seluruh aplikasi dan dokumen.'
      );
    } catch (err) {
      showToast('error', 'Gagal Mengunggah Logo', translateFirestoreError(err));
    } finally {
      setUploadingLogo(false);
      e.target.value = '';
    }
  };

  const handleAddUnit = () => {
    const clean = newUnit.trim().toUpperCase();
    if (!clean) return;
    if (units.includes(clean)) {
      showToast('warning', 'Satuan Sudah Ada');
      return;
    }
    if (units.length >= 30) {
      showToast('warning', 'Maksimal 30 Satuan');
      return;
    }
    setUnits((prev) => [...prev, clean]);
    setNewUnit('');
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!coopName.trim()) {
      showToast('warning', 'Nama Koperasi Wajib Diisi');
      return;
    }
    setSaving(true);
    try {
      await saveAppSettings(
        actor,
        {
          cooperativeName: coopName.trim(),
          address: address.trim(),
          phone: phone.trim(),
          logoUrl,
          logoDataUrl,
          appTitle: appTitle.trim() || OFFICIAL_APP_TITLE,
          reportIdentity: reportIdentity.trim(),
          signerLeftTitle: signerLeftTitle.trim() || 'Pengelola Koperasi',
          signerLeftName: signerLeftName.trim(),
          signerRightTitle: signerRightTitle.trim() || 'Petugas Gudang',
          signerRightName: signerRightName.trim(),
          currencyFormat,
          dateFormat,
          units,
          lowStockAlertEnabled,
        },
        settings
      );
      showToast(
        'success',
        'Pengaturan Disimpan',
        'Identitas dan logo resmi koperasi otomatis diperbarui di seluruh aplikasi, PDF, dan Excel.'
      );
    } catch (err) {
      showToast('error', 'Gagal Menyimpan Pengaturan', translateFirestoreError(err));
    } finally {
      setSaving(false);
    }
  };

  const handleDownloadBackup = () => {
    const payload = buildBackupPayload({
      categories,
      items,
      transactions,
      details: transactionDetails,
      movements,
      adjustments,
      settings,
    });
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Backup_Gudang_Koperasi_Marga_Wiyata_Makmur_${todayISO()}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    showToast('success', 'Cadangan Data Diunduh');
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold text-[#142D50]">Pengaturan Aplikasi & Identitas Resmi</h2>
        <p className="text-xs text-slate-500 mt-0.5">
          Konfigurasi identitas resmi Koperasi Marga Wiyata Makmur, logo dokumen, penandatangan laporan, dan satuan
        </p>
      </div>

      <form onSubmit={handleSave} className="space-y-6">
        {/* Logo Card */}
        <section className="bg-white rounded-xl border border-slate-200 p-6 shadow-xs">
          <h3 className="text-sm font-bold text-[#142D50] mb-4">Logo Resmi Koperasi</h3>
          <div className="flex flex-col sm:flex-row sm:items-center gap-6">
            <CooperativeLogo logoUrl={logoUrl} logoDataUrl={logoDataUrl} size="xl" />
            <div className="space-y-2.5">
              <p className="text-xs text-slate-600 max-w-lg leading-relaxed">
                Logo yang diunggah akan langsung digunakan pada halaman login, sidebar dashboard, kop laporan PDF resmi, serta ekspor Excel.
              </p>
              <div className="flex flex-wrap items-center gap-2.5">
                <label className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#2878C8] hover:bg-[#1e60a3] text-white text-xs font-semibold cursor-pointer">
                  <Upload className="w-4 h-4" />
                  {uploadingLogo ? 'Mengunggah...' : 'Unggah / Ganti Logo'}
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleLogoUpload}
                    disabled={uploadingLogo}
                    className="hidden"
                  />
                </label>
                {(logoDataUrl || (logoUrl && logoUrl !== DEFAULT_COOP_LOGO_URL)) && (
                  <button
                    type="button"
                    onClick={() => {
                      setLogoUrl(DEFAULT_COOP_LOGO_URL);
                      setLogoDataUrl('');
                    }}
                    className="px-3 py-2 rounded-lg border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50"
                  >
                    Gunakan Logo Bawaan Koperasi
                  </button>
                )}
              </div>
            </div>
          </div>
        </section>

        {/* Identitas & Penandatangan */}
        <section className="bg-white rounded-xl border border-slate-200 p-6 shadow-xs space-y-4">
          <h3 className="text-sm font-bold text-[#142D50]">Identitas Koperasi & Laporan</h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-[#142D50] mb-1">
                Nama Lengkap Koperasi (Jangan Disingkat) *
              </label>
              <input
                required
                type="text"
                value={coopName}
                onChange={(e) => setCoopName(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 font-semibold"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#142D50] mb-1">
                Judul Aplikasi *
              </label>
              <input
                required
                type="text"
                value={appTitle}
                onChange={(e) => setAppTitle(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#142D50] mb-1">
                Alamat Koperasi
              </label>
              <input
                type="text"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#142D50] mb-1">
                Nomor Telepon / Kontak
              </label>
              <input
                type="text"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200"
              />
            </div>
            <div className="md:col-span-2">
              <label className="block text-xs font-semibold text-[#142D50] mb-1">
                Identitas Laporan Tambahan
              </label>
              <input
                type="text"
                value={reportIdentity}
                onChange={(e) => setReportIdentity(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200"
              />
            </div>
          </div>

          <div className="pt-4 border-t border-slate-100 grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-[#142D50] mb-1">
                Jabatan Penandatangan Kiri (PDF) *
              </label>
              <input
                required
                type="text"
                value={signerLeftTitle}
                onChange={(e) => setSignerLeftTitle(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#142D50] mb-1">
                Nama Penandatangan Kiri
              </label>
              <input
                type="text"
                value={signerLeftName}
                onChange={(e) => setSignerLeftName(e.target.value)}
                placeholder="Kosongkan untuk garis tanda tangan"
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#142D50] mb-1">
                Jabatan Penandatangan Kanan (PDF) *
              </label>
              <input
                required
                type="text"
                value={signerRightTitle}
                onChange={(e) => setSignerRightTitle(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#142D50] mb-1">
                Nama Penandatangan Kanan
              </label>
              <input
                type="text"
                value={signerRightName}
                onChange={(e) => setSignerRightName(e.target.value)}
                placeholder="Kosongkan untuk garis tanda tangan"
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200"
              />
            </div>
          </div>
        </section>

        {/* Format, Units, Notification */}
        <section className="bg-white rounded-xl border border-slate-200 p-6 shadow-xs space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-[#142D50] mb-1">
                Format Mata Uang
              </label>
              <select
                value={currencyFormat}
                onChange={(e) => setCurrencyFormat(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 bg-white"
              >
                <option value="IDR">Rupiah Indonesia (Rp)</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#142D50] mb-1">
                Format Tanggal
              </label>
              <select
                value={dateFormat}
                onChange={(e) => setDateFormat(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 bg-white"
              >
                <option value="DD MMMM YYYY">DD MMMM YYYY (Contoh: 03 Desember 2026)</option>
                <option value="DD/MM/YYYY">DD/MM/YYYY</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#142D50] mb-2">
              Daftar Satuan Barang Fleksibel
            </label>
            <div className="flex flex-wrap gap-2 mb-3">
              {units.map((u) => (
                <span
                  key={u}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-slate-200 bg-slate-50 text-xs font-mono font-semibold text-[#142D50]"
                >
                  {u}
                  {units.length > 1 && (
                    <button
                      type="button"
                      onClick={() => setUnits((prev) => prev.filter((x) => x !== u))}
                      className="text-slate-400 hover:text-red-600"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  )}
                </span>
              ))}
            </div>
            <div className="flex items-center gap-2 max-w-xs">
              <input
                type="text"
                value={newUnit}
                onChange={(e) => setNewUnit(e.target.value.toUpperCase())}
                placeholder="Tambah satuan (misal: GALON)"
                className="flex-1 px-3 py-1.5 text-xs rounded-lg border border-slate-200 font-mono"
              />
              <button
                type="button"
                onClick={handleAddUnit}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-[#142D50] hover:bg-slate-50"
              >
                <Plus className="w-3.5 h-3.5" /> Tambah
              </button>
            </div>
          </div>

          <label className="flex items-center gap-2.5 text-xs font-semibold text-[#142D50] pt-2 border-t border-slate-100">
            <input
              type="checkbox"
              checked={lowStockAlertEnabled}
              onChange={(e) => setLowStockAlertEnabled(e.target.checked)}
            />
            Aktifkan peringatan otomatis stok minimum pada Dashboard dan Stok Gudang
          </label>

          <div className="flex justify-end pt-2">
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#2878C8] hover:bg-[#1e60a3] text-white text-sm font-semibold disabled:opacity-60"
            >
              <Save className="w-4 h-4" />
              {saving ? 'Menyimpan...' : 'Simpan Pengaturan'}
            </button>
          </div>
        </section>
      </form>

      {/* Backup Data Card */}
      <section className="bg-white rounded-xl border border-slate-200 p-6 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h3 className="text-sm font-bold text-[#142D50]">Cadangan Data (Backup Arsip JSON)</h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Unduh salinan lengkap seluruh koleksi master barang, transaksi, buku besar pergerakan stok, dan pengaturan.
          </p>
        </div>
        <button
          type="button"
          onClick={handleDownloadBackup}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-[#142D50] hover:bg-slate-50 whitespace-nowrap shrink-0"
        >
          <Download className="w-4 h-4 text-[#2878C8]" />
          Unduh Cadangan Data
        </button>
      </section>

      {/* Reset & Kosongkan Data Barang Gudang */}
      <section className="bg-red-50/50 rounded-xl border border-red-200 p-6 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h3 className="text-sm font-bold text-red-800">Reset & Kosongkan Semua Barang</h3>
          <p className="text-xs text-red-700/80 mt-0.5">
            Menghapus seluruh master data barang (baik yang sudah bertransaksi maupun belum) beserta riwayat transaksi, mutasi stok, dan penyesuaian stok.
          </p>
        </div>
        <button
          type="button"
          disabled={items.length === 0 && transactions.length === 0}
          onClick={() => setResetModalOpen(true)}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-semibold whitespace-nowrap shrink-0 disabled:opacity-40"
        >
          <RotateCcw className="w-4 h-4" />
          Reset Semua Barang
        </button>
      </section>

      <ResetAllItemsModal
        isOpen={resetModalOpen}
        onClose={() => setResetModalOpen(false)}
      />
    </div>
  );
};
