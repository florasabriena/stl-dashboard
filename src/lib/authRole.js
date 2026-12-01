/**
 * Pemeriksaan role setelah login. Role dibaca dari custom claim `role` pada
 * ID token yang ditetapkan layanan server (tepercaya), bukan dari data klien.
 */
import { getIdTokenResult } from 'firebase/auth';
import { ROLES } from '../config/constants.js';

export async function resolveRole(user) {
  try {
    const result = await getIdTokenResult(user, true);
    const role = result.claims?.role;
    if (role === ROLES.OPERATOR) return { ok: true, role };
    if (role === ROLES.AMBULANCE) return { ok: false, code: 'not-operator', role };
    return { ok: false, code: 'invalid-role', role: null };
  } catch (err) {
    const c = err?.code;
    if (c === 'auth/network-request-failed') return { ok: false, code: 'network' };
    if (c === 'auth/user-disabled') return { ok: false, code: 'disabled' };
    if (c === 'auth/user-not-found') return { ok: false, code: 'unknown-account' };
    return { ok: false, code: 'check-failed' };
  }
}

export function roleDenialMessage(code) {
  switch (code) {
    case 'not-operator':
      return 'Akun ambulans tidak memiliki akses ke dasbor operator. Gunakan aplikasi Android untuk akun ini.';
    case 'invalid-role':
      return 'Akun ini belum memiliki role yang valid. Hubungi operator untuk menetapkan role.';
    case 'disabled':
      return 'Akun ini telah dinonaktifkan. Hubungi operator.';
    case 'unknown-account':
      return 'Akun tidak dikenal. Periksa kembali email Anda.';
    case 'network':
      return 'Gagal memeriksa hak akses karena jaringan bermasalah. Coba masuk lagi.';
    default:
      return 'Hak akses akun tidak dapat diperiksa. Coba masuk lagi.';
  }
}
