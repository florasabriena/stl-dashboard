/**
 * Klien layanan server pengelolaan akun ambulans.
 *
 * Frontend TIDAK memakai Firebase Admin SDK dan tidak menyimpan service-account.
 * Semua operasi lewat HTTPS ke layanan server (Cloud Function/backend) yang
 * memverifikasi role operator dari ID token. URL: VITE_AMBULANCE_ADMIN_API_URL.
 * Kata sandi hanya dikirim sekali pada pembuatan akun dan tidak pernah dicatat.
 *
 * Kontrak endpoint (lihat server/ambulance-admin/README.md):
 *   GET   /ambulance-accounts              -> { accounts: [{slot, uid, email, disabled, createdAt}] }
 *   POST  /ambulance-accounts              body { slot, email, password } -> { account }
 *   PATCH /ambulance-accounts/{slot}       body { disabled: boolean }     -> { account }
 */
import { auth } from './firebase.js';

const BASE = String(import.meta.env.VITE_AMBULANCE_ADMIN_API_URL || '').replace(/\/+$/, '');

export const isAdminApiConfigured = () => BASE.length > 0;

export class AdminApiError extends Error {
  constructor(code, status = 0) {
    super(code);
    this.code = code;
    this.status = status;
  }
}

async function request(method, path, body) {
  if (!BASE) throw new AdminApiError('not-configured');
  const user = auth.currentUser;
  if (!user) throw new AdminApiError('unauthenticated', 401);

  let res;
  try {
    const token = await user.getIdToken();
    res = await fetch(`${BASE}${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new AdminApiError('network');
  }

  let payload = null;
  try {
    payload = await res.json();
  } catch {
    /* badan kosong atau bukan JSON */
  }
  if (!res.ok) {
    const code = typeof payload?.error === 'string' ? payload.error : `http-${res.status}`;
    throw new AdminApiError(code, res.status);
  }
  return payload;
}

export async function listAmbulanceAccounts() {
  const data = await request('GET', '/ambulance-accounts');
  return Array.isArray(data?.accounts) ? data.accounts : [];
}

export async function createAmbulanceAccount({ slot, email, password }) {
  const data = await request('POST', '/ambulance-accounts', { slot, email, password });
  return data?.account || null;
}

export async function setAmbulanceAccountDisabled(slot, disabled) {
  const data = await request('PATCH', `/ambulance-accounts/${slot}`, { disabled: !!disabled });
  return data?.account || null;
}

export function adminApiErrorMessage(err) {
  const code = err?.code;
  const status = err?.status;
  if (code === 'not-configured')
    return 'Layanan server belum dikonfigurasi. Isi VITE_AMBULANCE_ADMIN_API_URL di .env.local.';
  if (code === 'network') return 'Tidak dapat menghubungi layanan server. Periksa koneksi atau alamat layanan.';
  if (code === 'unauthenticated' || status === 401) return 'Sesi login berakhir. Masuk kembali.';
  if (code === 'forbidden' || status === 403) return 'Anda tidak memiliki kewenangan untuk tindakan ini.';
  if (code === 'email-already-exists') return 'Email sudah terdaftar pada akun lain.';
  if (code === 'slot-already-assigned') return 'Identitas ini sudah memiliki akun. Nonaktifkan atau gunakan akun yang ada.';
  if (code === 'invalid-argument' || status === 400) return 'Data tidak valid. Periksa email dan kata sandi (minimal 8 karakter).';
  if (code === 'not-found' || status === 404) return 'Akun tidak ditemukan.';
  if (status >= 500) return 'Layanan server mengalami gangguan. Coba lagi nanti.';
  return 'Permintaan gagal. Coba lagi.';
}
