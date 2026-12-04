import React, { useState } from 'react';
import { Eye, EyeOff, Lock, Mail, ShieldCheck, AlertCircle, LogIn } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { CooperativeLogo } from './CooperativeLogo';
import { OFFICIAL_APP_TITLE, OFFICIAL_COOP_NAME } from '../lib/formatters';

export const LoginPage: React.FC = () => {
  const { publicBrand, signInWithGoogle, signInWithEmailOrUsername, connectionError } = useAuth();
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [showEmailConsoleHint, setShowEmailConsoleHint] = useState(false);

  const mapAuthError = (err: unknown): string => {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg.includes('auth/invalid-credential') || msg.includes('auth/wrong-password') || msg.includes('auth/user-not-found')) {
      return 'Email atau kata sandi yang Anda masukkan tidak sesuai.';
    }
    if (msg.includes('auth/operation-not-allowed') || msg.includes('auth/configuration-not-found')) {
      setShowEmailConsoleHint(true);
      return 'Login Email/Password belum diaktifkan di Firebase Console. Silakan gunakan tombol Masuk dengan Google atau aktifkan penyedia Email/Password pada Firebase Authentication.';
    }
    if (msg.includes('auth/popup-closed-by-user')) {
      return 'Jendela masuk Google ditutup sebelum proses selesai.';
    }
    if (msg.includes('auth/too-many-requests')) {
      return 'Terlalu banyak percobaan masuk. Silakan tunggu beberapa saat sebelum mencoba lagi.';
    }
    return msg;
  };

  const handleEmailLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setShowEmailConsoleHint(false);
    setLoading(true);
    try {
      await signInWithEmailOrUsername(identifier, password);
    } catch (err) {
      setErrorMsg(mapAuthError(err));
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleLogin = async () => {
    setErrorMsg(null);
    setLoading(true);
    try {
      await signInWithGoogle();
    } catch (err) {
      setErrorMsg(mapAuthError(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F4F7FB] flex flex-col lg:flex-row">
      {/* Left Brand Showcase Panel */}
      <div className="relative lg:w-[46%] bg-[#142D50] text-white flex flex-col justify-between overflow-hidden min-h-[280px] lg:min-h-screen">
        <img
          src="/src/assets/images/login_warehouse_backdrop_1796361703382.jpg"
          alt="Gudang Koperasi Marga Wiyata Makmur"
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover opacity-30"
        />
        <div
          className="absolute inset-0"
          style={{
            background:
              'linear-gradient(155deg, rgba(20,45,80,0.92) 0%, rgba(40,120,200,0.78) 65%, rgba(24,166,160,0.72) 100%)',
          }}
        />

        <div className="relative z-10 p-8 lg:p-12">
          <div className="flex items-center gap-4">
            <CooperativeLogo
              logoUrl={publicBrand.logoUrl}
              logoDataUrl={publicBrand.logoDataUrl}
              size="lg"
              variant="dark"
            />
            <div>
              <p className="text-xs font-medium text-sky-200 tracking-wide">
                Aplikasi Resmi Internal
              </p>
              <h2 className="text-base font-bold text-white leading-snug">
                {publicBrand.cooperativeName || OFFICIAL_COOP_NAME}
              </h2>
            </div>
          </div>

          <div className="mt-10 lg:mt-20 max-w-md">
            <h1 className="text-2xl lg:text-3xl font-bold leading-tight text-white [text-wrap:balance]">
              {publicBrand.appTitle || OFFICIAL_APP_TITLE}
            </h1>
            <p className="mt-2 text-lg font-semibold text-[#7CE7E2]">
              {OFFICIAL_COOP_NAME}
            </p>
            <p className="mt-5 text-sm text-slate-200 leading-relaxed">
              Pengelolaan terpusat untuk pendataan master barang, stok awal,
              pencatatan barang masuk, distribusi operasional internal,
              penyesuaian stok, serta pelaporan administrasi PDF dan Excel.
            </p>
          </div>
        </div>

        <div className="relative z-10 p-8 lg:p-12 border-t border-white/15 flex flex-wrap items-center gap-x-6 gap-y-2 text-xs text-slate-200">
          <span className="inline-flex items-center gap-1.5">
            <ShieldCheck className="w-4 h-4 text-[#18A6A0]" />
            Satu Gudang Terpusat
          </span>
          <span aria-hidden="true">·</span>
          <span>Penilaian Rata-Rata Tertimbang</span>
          <span aria-hidden="true">·</span>
          <span>Jejak Audit Permanen</span>
        </div>
      </div>

      {/* Right Login Form Panel */}
      <div className="flex-1 flex items-center justify-center p-6 sm:p-10 lg:p-16">
        <div className="w-full max-w-md bg-white rounded-2xl border border-slate-200 shadow-sm p-8 sm:p-10">
          <div className="flex items-center gap-3.5 pb-6 border-b border-slate-100">
            <CooperativeLogo
              logoUrl={publicBrand.logoUrl}
              logoDataUrl={publicBrand.logoDataUrl}
              size="md"
              variant="light"
            />
            <div className="min-w-0">
              <p className="text-xs font-semibold text-[#2878C8]">Portal Gudang Internal</p>
              <p className="text-sm font-bold text-[#142D50] truncate">
                {OFFICIAL_COOP_NAME}
              </p>
            </div>
          </div>

          <div className="mt-6">
            <h2 className="text-xl font-bold text-[#142D50]">Masuk ke Sistem</h2>
            <p className="text-sm text-slate-500 mt-1">
              Masuk menggunakan akun Admin atau Petugas Gudang terdaftar.
            </p>
          </div>

          {connectionError && (
            <div className="mt-4 p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-800 flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <span>{connectionError}</span>
            </div>
          )}

          {errorMsg && (
            <div className="mt-4 p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
              <div className="space-y-1.5">
                <p>{errorMsg}</p>
                {showEmailConsoleHint && (
                  <p className="text-[11px] text-red-600/90">
                    Petunjuk Admin: Buka Firebase Console → Authentication → Sign-in method → Aktifkan penyedia Email/Password jika ingin memakai login sandi.
                  </p>
                )}
              </div>
            </div>
          )}

          <form onSubmit={handleEmailLogin} className="mt-6 space-y-4">
            <div>
              <label
                htmlFor="login-identifier"
                className="block text-xs font-semibold text-[#142D50] mb-1.5"
              >
                Email atau Username
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  id="login-identifier"
                  type="text"
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  placeholder="nama@koperasi.id"
                  autoComplete="username"
                  className="w-full pl-10 pr-3.5 py-2.5 text-sm rounded-lg border border-slate-200 text-[#142D50] placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#2878C8]/25 focus:border-[#2878C8]"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="login-password"
                className="block text-xs font-semibold text-[#142D50] mb-1.5"
              >
                Kata Sandi
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  id="login-password"
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Masukkan kata sandi"
                  autoComplete="current-password"
                  className="w-full pl-10 pr-11 py-2.5 text-sm rounded-lg border border-slate-200 text-[#142D50] placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#2878C8]/25 focus:border-[#2878C8]"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-[#142D50] p-1"
                  aria-label={showPassword ? 'Sembunyikan kata sandi' : 'Tampilkan kata sandi'}
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full py-2.5 px-4 rounded-lg bg-[#2878C8] hover:bg-[#1e60a3] disabled:opacity-60 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
            >
              <LogIn className="w-4 h-4" />
              {loading ? 'Memproses...' : 'Masuk'}
            </button>
          </form>

          <div className="my-5 flex items-center gap-3">
            <div className="flex-1 h-px bg-slate-200" />
            <span className="text-xs text-slate-400">atau</span>
            <div className="flex-1 h-px bg-slate-200" />
          </div>

          <button
            type="button"
            onClick={handleGoogleLogin}
            disabled={loading}
            className="w-full py-2.5 px-4 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-60 text-[#142D50] text-sm font-semibold inline-flex items-center justify-center gap-2.5 transition-colors whitespace-nowrap"
          >
            <svg className="w-4 h-4" viewBox="0 0 24 24" aria-hidden="true">
              <path
                fill="#4285F4"
                d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
              />
              <path
                fill="#34A853"
                d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
              />
              <path
                fill="#FBBC05"
                d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
              />
              <path
                fill="#EA4335"
                d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
              />
            </svg>
            Masuk dengan Akun Google
          </button>

          <p className="mt-6 text-center text-[11px] text-slate-400 leading-relaxed">
            Sistem Informasi Manajemen Persediaan Gudang
            <br />
            {OFFICIAL_COOP_NAME}
          </p>
        </div>
      </div>
    </div>
  );
};
