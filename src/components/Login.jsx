import React, { useState } from 'react';
import { signInWithEmailAndPassword } from 'firebase/auth';
import { auth } from '../lib/firebase.js';
import { getFirebaseAuthErrorMessage } from '../lib/authErrors.js';
import { resolveRole, roleDenialMessage } from '../lib/authRole.js';
import { signOut } from 'firebase/auth';

/**
 * Login
 * Halaman login split-screen Firebase Authentication untuk Mode Terhubung.
 * Mode Terhubung memerlukan akun terdaftar (read-only); Mode Simulasi dapat diakses sebagai tamu.
 */
export default function Login({ isOpen, onSuccess, onSwitchToSimulation, notice = '' }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [isLoading, setIsLoading] = useState(false);

  if (!isOpen) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErrorMsg('');

    if (!email.trim()) {
      setErrorMsg('Email tidak boleh kosong.');
      return;
    }
    if (!password) {
      setErrorMsg('Kata sandi tidak boleh kosong.');
      return;
    }

    setIsLoading(true);
    try {
      const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
      // Hanya akun berrole operator yang boleh masuk ke dasbor.
      const check = await resolveRole(cred.user);
      if (!check.ok) {
        await signOut(auth).catch(() => {});
        setPassword('');
        setErrorMsg(roleDenialMessage(check.code));
        return;
      }
      setEmail('');
      setPassword('');
      if (onSuccess) onSuccess();
    } catch (err) {
      setErrorMsg(getFirebaseAuthErrorMessage(err?.code));
    } finally {
      setIsLoading(false);
    }
  };

  const handleGuestMode = () => {
    setErrorMsg('');
    if (onSwitchToSimulation) {
      onSwitchToSimulation();
    }
  };

  return (
    <div className="min-h-screen w-full grid grid-cols-1 lg:grid-cols-2 bg-app-bg text-text-main">
      {/* Panel Kiri: Informasi Sistem (merah utama seperti aplikasi) */}
      <div className="flex flex-col justify-center px-8 py-12 sm:px-14 lg:px-20 bg-accent text-white">
        <div className="max-w-md mx-auto lg:mx-0">
          {/* Ikon Lampu Lalu Lintas */}
          <div className="inline-flex items-center gap-2.5 px-4 py-2.5 rounded-full bg-text-main mb-8">
            <span className="w-3.5 h-3.5 rounded-full bg-tl-red" />
            <span className="w-3.5 h-3.5 rounded-full bg-tl-yellow" />
            <span className="w-3.5 h-3.5 rounded-full bg-tl-green" />
          </div>

          <h1 className="text-4xl sm:text-5xl font-extrabold tracking-tight leading-[1.1] mb-4">
            Smart Traffic Light
            <br />
            Rawamangun
          </h1>

          <p className="text-[15px] text-white/85 leading-relaxed mb-6">
            Dasbor pemantauan lampu lalu lintas cerdas di Persimpangan
            Rawamangun Muka, dengan prioritas ambulans.
          </p>

          <span className="inline-block text-xs font-bold px-3.5 h-7 leading-7 rounded-full bg-white/15 text-white mb-8">
            Prototipe simulasi akademik
          </span>

          <ul className="space-y-3 text-[15px] font-medium">
            {[
              'Pantau fase aktif dan sisa waktu lampu secara real-time',
              'Atur kepadatan antrean dan kecepatan simulasi',
              'Panggil skenario multi-ambulans dari 3 arah',
            ].map((t) => (
              <li key={t} className="flex items-center gap-3">
                <span className="w-2 h-2 rounded-full bg-white shrink-0" />
                <span>{t}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>

      {/* Panel Kanan: Kartu Form Login */}
      <div className="flex items-center justify-center p-6 sm:p-10 bg-app-bg">
        <div className="w-full max-w-md rounded-3xl border border-border-line bg-surface p-7 sm:p-9">
          <div className="mb-7">
            <h2 className="text-2xl font-extrabold text-text-main">Masuk</h2>
            <p className="text-sm text-text-muted mt-1">
              Khusus akun operator untuk Mode Terhubung dan pengelolaan akun ambulans.
            </p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label htmlFor="login-email" className="block text-[13px] text-text-muted font-medium mb-1.5">
                Email
              </label>
              <input
                id="login-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="nama@email.com"
                autoComplete="email"
                className="w-full h-12 rounded-full bg-surface-2 border border-border-line px-5 text-sm text-text-main placeholder:text-text-disabled outline-hidden focus:border-accent focus:bg-surface transition-colors"
              />
            </div>

            <div>
              <label htmlFor="login-password" className="block text-[13px] text-text-muted font-medium mb-1.5">
                Kata sandi
              </label>
              <input
                id="login-password"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                autoComplete="current-password"
                className="w-full h-12 rounded-full bg-surface-2 border border-border-line px-5 text-sm text-text-main placeholder:text-text-disabled outline-hidden focus:border-accent focus:bg-surface transition-colors"
              />
            </div>

            {(errorMsg || notice) && (
              <div
                role="alert"
                className="rounded-2xl bg-error-bg px-4 py-3 text-sm text-error font-medium"
              >
                {errorMsg || notice}
              </div>
            )}

            <button
              type="submit"
              disabled={isLoading}
              className="w-full h-14 rounded-full bg-accent text-white text-base font-bold hover:bg-accent-hover transition-colors disabled:bg-[#D9DADD] disabled:text-[#8B8F96] cursor-pointer disabled:cursor-not-allowed"
            >
              {isLoading ? 'Memproses...' : 'Masuk'}
            </button>
          </form>

          <div className="relative my-6 flex items-center justify-center">
            <div className="w-full border-t border-border-line" />
            <span className="bg-surface px-3 text-xs text-text-muted absolute">atau</span>
          </div>

          <button
            type="button"
            onClick={handleGuestMode}
            className="w-full h-13 rounded-full bg-surface border border-border-line text-[15px] font-semibold text-text-main hover:bg-surface-2 transition-colors cursor-pointer"
          >
            Lanjut sebagai Tamu (Mode Simulasi)
          </button>

          <p className="mt-4 text-center text-xs text-text-muted">
            Mode Simulasi berjalan lokal dan tidak memerlukan akun.
          </p>
        </div>
      </div>
    </div>
  );
}