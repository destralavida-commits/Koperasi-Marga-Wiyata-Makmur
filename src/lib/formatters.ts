import dayjs from 'dayjs';
import 'dayjs/locale/id';
import { Timestamp } from 'firebase/firestore';

dayjs.locale('id');

export const OFFICIAL_COOP_NAME = 'Koperasi Marga Wiyata Makmur';
export const OFFICIAL_APP_TITLE =
  'Sistem Informasi Manajemen Persediaan Gudang';
export const OFFICIAL_FULL_IDENTITY =
  'Sistem Informasi Manajemen Persediaan Gudang Koperasi Marga Wiyata Makmur';
export const DEFAULT_COOP_LOGO_URL =
  '/assets/aistudio/Logo-Koperasi-Warna-PNG-www.dekopin.coop__a0306cb2.png';

export const DEFAULT_UNITS = [
  'PCS',
  'UNIT',
  'BOX',
  'DUS',
  'RIM',
  'PACK',
  'KG',
  'LITER',
  'METER',
  'SET',
];

export const OUTGOING_PURPOSES = [
  'Kebutuhan administrasi',
  'Kebutuhan operasional',
  'Pemeliharaan peralatan',
  'Distribusi perlengkapan internal',
  'Kebutuhan kegiatan koperasi',
  'Keperluan internal lainnya',
];

export function formatRupiah(amount: number | undefined | null): string {
  const val = Number.isFinite(Number(amount)) ? Number(amount) : 0;
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(Math.round(val));
}

export function formatNumber(amount: number | undefined | null): string {
  const val = Number.isFinite(Number(amount)) ? Number(amount) : 0;
  return new Intl.NumberFormat('id-ID', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  }).format(val);
}

export function formatDateID(dateInput: string | Date | Timestamp | null | undefined, formatStr = 'DD MMMM YYYY'): string {
  if (!dateInput) return '-';
  if (dateInput instanceof Timestamp) {
    return dayjs(dateInput.toDate()).format(formatStr);
  }
  return dayjs(dateInput).format(formatStr);
}

export function formatDateTimeID(dateInput: string | Date | Timestamp | null | undefined): string {
  if (!dateInput) return '-';
  if (dateInput instanceof Timestamp) {
    return dayjs(dateInput.toDate()).format('DD MMM YYYY HH:mm');
  }
  return dayjs(dateInput).format('DD MMM YYYY HH:mm');
}

export function todayISO(): string {
  return dayjs().format('YYYY-MM-DD');
}

export type PeriodPreset =
  | 'HARI_INI'
  | 'KEMARIN'
  | 'MINGGU_INI'
  | 'BULAN_INI'
  | 'BULAN_LALU'
  | 'TAHUN_INI'
  | 'KHUSUS';

export function getPeriodRange(
  preset: PeriodPreset,
  customStart?: string,
  customEnd?: string
): { startDate: string; endDate: string; label: string } {
  const now = dayjs();
  switch (preset) {
    case 'HARI_INI': {
      const d = now.format('YYYY-MM-DD');
      return { startDate: d, endDate: d, label: `Hari Ini (${formatDateID(d)})` };
    }
    case 'KEMARIN': {
      const d = now.subtract(1, 'day').format('YYYY-MM-DD');
      return { startDate: d, endDate: d, label: `Kemarin (${formatDateID(d)})` };
    }
    case 'MINGGU_INI': {
      const start = now.startOf('week').format('YYYY-MM-DD');
      const end = now.endOf('week').format('YYYY-MM-DD');
      return { startDate: start, endDate: end, label: `Minggu Ini (${formatDateID(start)} - ${formatDateID(end)})` };
    }
    case 'BULAN_INI': {
      const start = now.startOf('month').format('YYYY-MM-DD');
      const end = now.endOf('month').format('YYYY-MM-DD');
      return { startDate: start, endDate: end, label: `Bulan ${now.format('MMMM YYYY')}` };
    }
    case 'BULAN_LALU': {
      const prev = now.subtract(1, 'month');
      const start = prev.startOf('month').format('YYYY-MM-DD');
      const end = prev.endOf('month').format('YYYY-MM-DD');
      return { startDate: start, endDate: end, label: `Bulan ${prev.format('MMMM YYYY')}` };
    }
    case 'TAHUN_INI': {
      const start = now.startOf('year').format('YYYY-MM-DD');
      const end = now.endOf('year').format('YYYY-MM-DD');
      return { startDate: start, endDate: end, label: `Tahun ${now.format('YYYY')}` };
    }
    case 'KHUSUS':
    default: {
      const s = customStart || now.startOf('month').format('YYYY-MM-DD');
      const e = customEnd || now.format('YYYY-MM-DD');
      const start = s <= e ? s : e;
      const end = s <= e ? e : s;
      return {
        startDate: start,
        endDate: end,
        label: `${formatDateID(start)} s.d. ${formatDateID(end)}`,
      };
    }
  }
}

export function makeSafeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8).toUpperCase();
  return `${prefix}_${Date.now()}_${rand}`.replace(/[^a-zA-Z0-9_-]/g, '_');
}

export function makeTransactionNumber(
  prefix: 'SA' | 'BM' | 'BK' | 'PS' | 'PB',
  dateStr?: string
): string {
  const d = dayjs(dateStr || todayISO()).format('YYMMDD');
  const suffix = Math.floor(1000 + Math.random() * 9000);
  return `${prefix}-${d}-${suffix}`;
}

export function generateItemCode(prefix: string, existingCodes: string[]): string {
  const cleanPrefix = (prefix || 'BRG').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6) || 'BRG';
  let maxNum = 0;
  const regex = new RegExp(`^${cleanPrefix}-(\\d+)$`);
  for (const code of existingCodes) {
    const m = code.toUpperCase().match(regex);
    if (m) {
      const n = parseInt(m[1], 10);
      if (n > maxNum) maxNum = n;
    }
  }
  return `${cleanPrefix}-${String(maxNum + 1).padStart(4, '0')}`;
}

export function translateFirestoreError(error: unknown): string {
  const msg = error instanceof Error ? error.message : String(error);
  try {
    const parsed = JSON.parse(msg);
    if (parsed?.error) {
      if (String(parsed.error).includes('Missing or insufficient permissions')) {
        return 'Akses ditolak: Anda tidak memiliki izin untuk melakukan tindakan ini.';
      }
      return String(parsed.error);
    }
  } catch {
    // plain string
  }
  if (msg.includes('permission-denied') || msg.includes('Missing or insufficient permissions')) {
    return 'Akses ditolak: Anda tidak memiliki izin untuk melakukan operasi ini.';
  }
  if (msg.includes('Quota exceeded')) {
    return 'Kuota pembacaan/penulisan database harian telah tercapai. Silakan coba kembali besok atau tingkatkan paket Firebase.';
  }
  return msg;
}
