import React, { useMemo, useState } from 'react';
import { UserPlus, Edit2, Shield, X, Search } from 'lucide-react';
import { doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from './ToastProvider';
import { createSecondaryAuthAccount, db } from '../lib/firebase';
import { formatDateTimeID, translateFirestoreError } from '../lib/formatters';
import { updateUserProfileByAdmin } from '../lib/inventoryEngine';
import { UserProfile, UserRole } from '../types/inventory';

export const UsersView: React.FC = () => {
  const { profile, users, auditLogs } = useAuth();
  const { showToast } = useToast();
  const isAdmin = profile?.role === 'ADMIN';

  const [tab, setTab] = useState<'USERS' | 'AUDIT'>('USERS');
  const [searchAudit, setSearchAudit] = useState('');

  // Create User Modal
  const [createOpen, setCreateOpen] = useState(false);
  const [newEmail, setNewEmail] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newFullName, setNewFullName] = useState('');
  const [newUsername, setNewUsername] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [newPosition, setNewPosition] = useState('Petugas Gudang');
  const [newRole, setNewRole] = useState<UserRole>('PETUGAS');
  const [creating, setCreating] = useState(false);

  // Edit User Modal
  const [editTarget, setEditTarget] = useState<UserProfile | null>(null);
  const [editFullName, setEditFullName] = useState('');
  const [editUsername, setEditUsername] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editPosition, setEditPosition] = useState('');
  const [editRole, setEditRole] = useState<UserRole>('PETUGAS');
  const [editActive, setEditActive] = useState(true);
  const [updating, setUpdating] = useState(false);

  const actor = useMemo(
    () => ({
      uid: profile?.uid || '',
      fullName: profile?.fullName || 'Admin',
      role: profile?.role || 'ADMIN',
    }),
    [profile]
  );

  const filteredLogs = useMemo(() => {
    const q = searchAudit.trim().toLowerCase();
    if (!q) return auditLogs;
    return auditLogs.filter(
      (l) =>
        l.summary.toLowerCase().includes(q) ||
        l.action.toLowerCase().includes(q) ||
        l.performedByName.toLowerCase().includes(q)
    );
  }, [auditLogs, searchAudit]);

  if (!isAdmin) {
    return (
      <div className="bg-red-50 border border-red-200 rounded-xl p-6 text-sm text-red-700">
        Halaman Manajemen Pengguna hanya dapat diakses oleh Admin Koperasi.
      </div>
    );
  }

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPassword.length < 6) {
      showToast('warning', 'Kata Sandi Terlalu Pendek', 'Minimal 6 karakter untuk kata sandi Firebase.');
      return;
    }
    setCreating(true);
    try {
      const { uid, verificationSent } = await createSecondaryAuthAccount(
        newEmail.trim().toLowerCase(),
        newPassword
      );
      await setDoc(doc(db, 'users', uid), {
        uid,
        email: newEmail.trim().toLowerCase(),
        username: (newUsername.trim() || newEmail.split('@')[0]).slice(0, 60),
        fullName: newFullName.trim().slice(0, 120),
        role: newRole,
        isActive: true,
        phone: newPhone.trim().slice(0, 40),
        position: newPosition.trim().slice(0, 100),
        warehouseId: 'MAIN_GUDANG',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      showToast(
        'success',
        'Akun Pengguna Dibuat',
        verificationSent
          ? `Akun ${newEmail} berhasil dibuat dan email verifikasi telah dikirim.`
          : `Akun ${newEmail} berhasil dibuat.`
      );
      setCreateOpen(false);
      setNewEmail('');
      setNewPassword('');
      setNewFullName('');
      setNewUsername('');
      setNewPhone('');
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes('auth/operation-not-allowed')) {
        showToast(
          'error',
          'Penyedia Email/Password Belum Aktif',
          'Aktifkan Email/Password di Firebase Console → Authentication → Sign-in method, atau minta petugas login pertama kali via Google lalu aktifkan akunnya dari tabel ini.'
        );
      } else {
        showToast('error', 'Gagal Membuat Akun', translateFirestoreError(err));
      }
    } finally {
      setCreating(false);
    }
  };

  const openEditModal = (u: UserProfile) => {
    setEditTarget(u);
    setEditFullName(u.fullName);
    setEditUsername(u.username);
    setEditPhone(u.phone || '');
    setEditPosition(u.position || '');
    setEditRole(u.role);
    setEditActive(u.isActive);
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editTarget) return;
    setUpdating(true);
    try {
      await updateUserProfileByAdmin(actor, editTarget, {
        fullName: editFullName,
        username: editUsername,
        phone: editPhone,
        position: editPosition,
        role: editRole,
        isActive: editActive,
      });
      showToast('success', 'Data Pengguna Diperbarui');
      setEditTarget(null);
    } catch (err) {
      showToast('error', 'Gagal Memperbarui Pengguna', translateFirestoreError(err));
    } finally {
      setUpdating(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-[#142D50]">Manajemen Pengguna & Audit Log</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Pengelolaan akun Admin dan Petugas Gudang beserta rekam jejak audit sistem
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
            <button
              type="button"
              onClick={() => setTab('USERS')}
              className={`px-3.5 py-1.5 text-xs font-semibold rounded-md ${
                tab === 'USERS' ? 'bg-white text-[#142D50] shadow-xs' : 'text-slate-600'
              }`}
            >
              Daftar Pengguna ({users.length})
            </button>
            <button
              type="button"
              onClick={() => setTab('AUDIT')}
              className={`px-3.5 py-1.5 text-xs font-semibold rounded-md ${
                tab === 'AUDIT' ? 'bg-white text-[#142D50] shadow-xs' : 'text-slate-600'
              }`}
            >
              Jejak Audit ({auditLogs.length})
            </button>
          </div>
          {tab === 'USERS' && (
            <button
              type="button"
              onClick={() => setCreateOpen(true)}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#2878C8] hover:bg-[#1e60a3] text-white text-xs sm:text-sm font-semibold whitespace-nowrap"
            >
              <UserPlus className="w-4 h-4" />
              Tambah Pengguna
            </button>
          )}
        </div>
      </div>

      {tab === 'USERS' ? (
        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-xs">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="py-3 px-4 font-semibold">Nama Lengkap</th>
                  <th className="py-3 px-4 font-semibold">Email</th>
                  <th className="py-3 px-4 font-semibold">Username</th>
                  <th className="py-3 px-4 font-semibold">Jabatan</th>
                  <th className="py-3 px-4 font-semibold">Peran</th>
                  <th className="py-3 px-4 font-semibold">Status</th>
                  <th className="py-3 px-4 font-semibold text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {users.map((u) => (
                  <tr key={u.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4 font-semibold text-[#142D50]">{u.fullName}</td>
                    <td className="py-3 px-4 text-slate-600">{u.email}</td>
                    <td className="py-3 px-4 font-mono text-slate-600">{u.username}</td>
                    <td className="py-3 px-4 text-slate-600">{u.position || '-'}</td>
                    <td className="py-3 px-4">
                      <span
                        className={`inline-flex items-center gap-1 font-semibold ${
                          u.role === 'ADMIN' ? 'text-[#2878C8]' : 'text-[#142D50]'
                        }`}
                      >
                        <Shield className="w-3.5 h-3.5" />
                        {u.role}
                      </span>
                    </td>
                    <td className="py-3 px-4">
                      <span
                        className={`font-semibold ${
                          u.isActive ? 'text-emerald-700' : 'text-amber-700'
                        }`}
                      >
                        {u.isActive ? 'Aktif' : 'Nonaktif / Menunggu'}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => openEditModal(u)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-[#142D50] hover:bg-slate-50"
                      >
                        <Edit2 className="w-3.5 h-3.5" />
                        Atur
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-xs">
          <div className="p-4 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <h3 className="text-sm font-bold text-[#142D50]">Catatan Audit Sistem (Permanen)</h3>
            <div className="relative w-full sm:w-72">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchAudit}
                onChange={(e) => setSearchAudit(e.target.value)}
                placeholder="Cari aksi, ringkasan, atau petugas..."
                className="w-full pl-9 pr-3 py-1.5 text-xs rounded-lg border border-slate-200"
              />
            </div>
          </div>
          <div className="overflow-x-auto max-h-[560px]">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 sticky top-0 text-slate-600">
                <tr>
                  <th className="py-3 px-4 font-semibold">Waktu</th>
                  <th className="py-3 px-4 font-semibold">Pengguna</th>
                  <th className="py-3 px-4 font-semibold">Aksi</th>
                  <th className="py-3 px-4 font-semibold">Ringkasan Perubahan</th>
                  <th className="py-3 px-4 font-semibold">Alasan</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredLogs.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-8 text-center text-slate-500">
                      Belum ada catatan audit.
                    </td>
                  </tr>
                ) : (
                  filteredLogs.map((log) => (
                    <tr key={log.id} className="hover:bg-slate-50/70">
                      <td className="py-2.5 px-4 tabular-nums text-slate-500 whitespace-nowrap">
                        {formatDateTimeID(log.createdAt)}
                      </td>
                      <td className="py-2.5 px-4 whitespace-nowrap">
                        <span className="font-semibold text-[#142D50]">{log.performedByName}</span>
                        <span className="text-slate-400 ml-1">({log.performedByRole})</span>
                      </td>
                      <td className="py-2.5 px-4 font-mono text-[#2878C8] whitespace-nowrap">
                        {log.action}
                      </td>
                      <td className="py-2.5 px-4 text-[#142D50]">{log.summary}</td>
                      <td className="py-2.5 px-4 text-slate-500">{log.reason || '-'}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Create User Modal */}
      {createOpen && (
        <div className="fixed inset-0 z-50 bg-[#142D50]/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xl max-w-lg w-full overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
              <h3 className="text-base font-bold text-[#142D50]">Buat Akun Pengguna Baru</h3>
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleCreateUser} className="p-6 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-[#142D50] mb-1">
                    Nama Lengkap *
                  </label>
                  <input
                    required
                    type="text"
                    value={newFullName}
                    onChange={(e) => setNewFullName(e.target.value)}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#142D50] mb-1">Email *</label>
                  <input
                    required
                    type="email"
                    value={newEmail}
                    onChange={(e) => setNewEmail(e.target.value)}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#142D50] mb-1">
                    Kata Sandi Awal *
                  </label>
                  <input
                    required
                    type="password"
                    minLength={6}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#142D50] mb-1">
                    Username
                  </label>
                  <input
                    type="text"
                    value={newUsername}
                    onChange={(e) => setNewUsername(e.target.value)}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#142D50] mb-1">Peran *</label>
                  <select
                    value={newRole}
                    onChange={(e) => setNewRole(e.target.value as UserRole)}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 bg-white"
                  >
                    <option value="PETUGAS">PETUGAS</option>
                    <option value="ADMIN">ADMIN</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#142D50] mb-1">Jabatan</label>
                  <input
                    type="text"
                    value={newPosition}
                    onChange={(e) => setNewPosition(e.target.value)}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#142D50] mb-1">Telepon</label>
                  <input
                    type="text"
                    value={newPhone}
                    onChange={(e) => setNewPhone(e.target.value)}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setCreateOpen(false)}
                  className="px-4 py-2 rounded-lg border border-slate-200 text-xs font-semibold"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={creating}
                  className="px-4 py-2 rounded-lg bg-[#2878C8] text-white text-xs font-semibold disabled:opacity-60"
                >
                  {creating ? 'Membuat...' : 'Buat Akun'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit User Modal */}
      {editTarget && (
        <div className="fixed inset-0 z-50 bg-[#142D50]/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xl max-w-md w-full overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
              <h3 className="text-base font-bold text-[#142D50]">Atur Hak Akses Pengguna</h3>
              <button
                type="button"
                onClick={() => setEditTarget(null)}
                className="p-1 text-slate-400 hover:text-slate-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSaveEdit} className="p-6 space-y-4">
              <p className="text-xs text-slate-500 font-mono">{editTarget.email}</p>
              <div>
                <label className="block text-xs font-semibold text-[#142D50] mb-1">
                  Nama Lengkap *
                </label>
                <input
                  required
                  type="text"
                  value={editFullName}
                  onChange={(e) => setEditFullName(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#142D50] mb-1">
                    Username *
                  </label>
                  <input
                    required
                    type="text"
                    value={editUsername}
                    onChange={(e) => setEditUsername(e.target.value)}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#142D50] mb-1">Peran</label>
                  <select
                    value={editRole}
                    onChange={(e) => setEditRole(e.target.value as UserRole)}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 bg-white"
                  >
                    <option value="PETUGAS">PETUGAS</option>
                    <option value="ADMIN">ADMIN</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#142D50] mb-1">Jabatan</label>
                  <input
                    type="text"
                    value={editPosition}
                    onChange={(e) => setEditPosition(e.target.value)}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#142D50] mb-1">Telepon</label>
                  <input
                    type="text"
                    value={editPhone}
                    onChange={(e) => setEditPhone(e.target.value)}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200"
                  />
                </div>
              </div>
              <label className="flex items-center gap-2 text-xs font-semibold text-[#142D50]">
                <input
                  type="checkbox"
                  checked={editActive}
                  onChange={(e) => setEditActive(e.target.checked)}
                />
                Akun Aktif (diizinkan masuk dan mengakses sistem gudang)
              </label>
              <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setEditTarget(null)}
                  className="px-4 py-2 rounded-lg border border-slate-200 text-xs font-semibold"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={updating}
                  className="px-4 py-2 rounded-lg bg-[#2878C8] text-white text-xs font-semibold disabled:opacity-60"
                >
                  {updating ? 'Menyimpan...' : 'Simpan Perubahan'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
