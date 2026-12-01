import React, { useState } from 'react';
import Icon from './Icons.jsx';
import { Chip, CardHeader, Notice } from './ui.jsx';
import { AMBULANCE_IDENTITIES } from '../config/constants.js';
import {
  createAmbulanceAccount,
  setAmbulanceAccountDisabled,
  adminApiErrorMessage,
} from '../lib/ambulanceAdminApi.js';
import { formatFullWIB } from '../lib/liveData.js';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const PASSWORD_MIN = 8;

function generatePassword(length = 16) {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789#$%&*?';
  const bytes = new Uint32Array(length);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => chars[b % chars.length]).join('');
}

function CreateForm({ slot, label, onCreated }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    const cleanEmail = email.trim().toLowerCase();
    if (!EMAIL_RE.test(cleanEmail)) return setError('Format email tidak valid.');
    if (password.length < PASSWORD_MIN)
      return setError(`Kata sandi awal minimal ${PASSWORD_MIN} karakter.`);

    setBusy(true);
    try {
      const account = await createAmbulanceAccount({ slot, email: cleanEmail, password });
      // Kata sandi tidak disimpan di dasbor: bersihkan segera setelah dikirim.
      setPassword('');
      setEmail('');
      setShowPw(false);
      onCreated(account);
    } catch (err) {
      setError(adminApiErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const copyPassword = async () => {
    try {
      await navigator.clipboard.writeText(password);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      setError('Tidak dapat menyalin. Salin manual dari kolom kata sandi.');
    }
  };

  const inputCls =
    'w-full h-11 rounded-full bg-surface-2 border border-border-line px-4 text-sm text-text-main placeholder:text-text-disabled outline-hidden focus:border-accent focus:bg-surface transition-colors';

  return (
    <form onSubmit={submit} className="mt-3 space-y-3" noValidate>
      <div>
        <label htmlFor={`acc-email-${slot}`} className="block text-[13px] font-medium text-text-muted mb-1.5">
          Email {label}
        </label>
        <input
          id={`acc-email-${slot}`}
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder={`ambulans${slot}@contoh.com`}
          autoComplete="off"
          className={inputCls}
        />
      </div>
      <div>
        <label htmlFor={`acc-pw-${slot}`} className="block text-[13px] font-medium text-text-muted mb-1.5">
          Kata sandi awal
        </label>
        <div className="flex items-center gap-2">
          <input
            id={`acc-pw-${slot}`}
            type={showPw ? 'text' : 'password'}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder={`Minimal ${PASSWORD_MIN} karakter`}
            autoComplete="new-password"
            className={inputCls}
          />
          <button
            type="button"
            onClick={() => setShowPw((v) => !v)}
            aria-label={showPw ? 'Sembunyikan kata sandi' : 'Tampilkan kata sandi'}
            className="h-11 w-11 shrink-0 rounded-full border border-border-line bg-surface text-text-main hover:bg-surface-2 flex items-center justify-center cursor-pointer"
          >
            <Icon name={showPw ? 'eyeOff' : 'eye'} />
          </button>
        </div>
        <div className="flex flex-wrap items-center gap-2 mt-2">
          <button
            type="button"
            onClick={() => {
              setPassword(generatePassword());
              setShowPw(true);
            }}
            className="inline-flex items-center gap-1.5 h-8 px-3 rounded-full border border-border-line bg-surface text-xs font-semibold text-text-main hover:bg-surface-2 cursor-pointer"
          >
            <Icon name="key" size={14} /> Buat kata sandi acak
          </button>
          {password && (
            <button
              type="button"
              onClick={copyPassword}
              className="inline-flex items-center gap-1.5 h-8 px-3 rounded-full border border-border-line bg-surface text-xs font-semibold text-text-main hover:bg-surface-2 cursor-pointer"
            >
              <Icon name={copied ? 'check' : 'copy'} size={14} /> {copied ? 'Tersalin' : 'Salin'}
            </button>
          )}
        </div>
        <p className="text-[11px] text-text-muted mt-2 leading-relaxed">
          Kata sandi dikirim sekali ke layanan server dan tidak disimpan atau dicatat di dasbor.
          Serahkan ke kru ambulans lewat jalur yang aman.
        </p>
      </div>

      {error && <Notice tone="red" icon="alert">{error}</Notice>}

      <button
        type="submit"
        disabled={busy}
        className="w-full h-12 rounded-full bg-accent text-white text-[15px] font-bold hover:bg-accent-hover transition-colors disabled:bg-[#D9DADD] disabled:text-[#8B8F96] disabled:cursor-not-allowed cursor-pointer"
      >
        {busy ? 'Membuat akun...' : `Buat akun ${label}`}
      </button>
    </form>
  );
}

function AccountRow({ identity, account, onCreated, onToggled }) {
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const toggle = async () => {
    setBusy(true);
    setError('');
    try {
      const updated = await setAmbulanceAccountDisabled(identity.slot, !account.disabled);
      onToggled(updated || { ...account, disabled: !account.disabled });
      setConfirming(false);
    } catch (err) {
      setError(adminApiErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="rounded-3xl border border-border-line bg-surface p-5">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <span
            className={`w-11 h-11 rounded-full flex items-center justify-center shrink-0 ${
              account && !account.disabled ? 'bg-accent-tint text-accent' : 'bg-surface-2 text-text-muted'
            }`}
          >
            <Icon name="ambulance" size={22} />
          </span>
          <div className="min-w-0">
            <div className="text-[15px] font-bold text-text-main">{identity.label}</div>
            <div className="text-xs text-text-muted truncate">
              {account ? account.email : 'Belum memiliki akun'}
            </div>
          </div>
        </div>
        {!account ? (
          <Chip tone="neutral">Belum dibuat</Chip>
        ) : account.disabled ? (
          <Chip tone="red" icon="power">Nonaktif</Chip>
        ) : (
          <Chip tone="green" icon="check">Aktif</Chip>
        )}
      </div>

      {account ? (
        <>
          <dl className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2 text-xs">
            <div>
              <dt className="text-text-muted font-medium">UID</dt>
              <dd className="font-bold text-text-main tabular-nums break-all">{account.uid}</dd>
            </div>
            <div>
              <dt className="text-text-muted font-medium">Identitas terhubung</dt>
              <dd className="font-bold text-text-main">{identity.label}</dd>
            </div>
            {account.createdAt && (
              <div>
                <dt className="text-text-muted font-medium">Dibuat</dt>
                <dd className="font-bold text-text-main tabular-nums">{formatFullWIB(account.createdAt)} WIB</dd>
              </div>
            )}
          </dl>

          {error && <div className="mt-3"><Notice tone="red" icon="alert">{error}</Notice></div>}

          <div className="mt-4 flex flex-wrap items-center gap-2">
            {!confirming ? (
              <button
                type="button"
                onClick={() => setConfirming(true)}
                className={`h-10 px-5 rounded-full text-sm font-semibold border cursor-pointer transition-colors ${
                  account.disabled
                    ? 'bg-accent text-white border-accent hover:bg-accent-hover'
                    : 'bg-surface text-error border-border-line hover:bg-error-bg'
                }`}
              >
                {account.disabled ? 'Aktifkan akun' : 'Nonaktifkan akun'}
              </button>
            ) : (
              <>
                <span className="text-xs font-medium text-text-muted">
                  {account.disabled
                    ? 'Aktifkan kembali akun ini?'
                    : 'Akun tidak bisa masuk dan sesi baru ditolak. Lanjutkan?'}
                </span>
                <button
                  type="button"
                  onClick={toggle}
                  disabled={busy}
                  className="h-10 px-5 rounded-full text-sm font-bold bg-accent text-white hover:bg-accent-hover disabled:opacity-60 cursor-pointer"
                >
                  {busy ? 'Memproses...' : 'Ya, lanjutkan'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setConfirming(false);
                    setError('');
                  }}
                  className="h-10 px-5 rounded-full text-sm font-semibold border border-border-line bg-surface text-text-main hover:bg-surface-2 cursor-pointer"
                >
                  Batal
                </button>
              </>
            )}
          </div>
        </>
      ) : (
        <CreateForm slot={identity.slot} label={identity.label} onCreated={onCreated} />
      )}
    </div>
  );
}

export default function AmbulanceAccountManagement({ accountsState }) {
  const { accounts, status, error, reload, upsert } = accountsState;
  const [flash, setFlash] = useState('');

  const bySlot = {};
  for (const a of accounts) bySlot[a.slot] = a;

  const handleCreated = (account) => {
    upsert(account);
    setFlash(`Akun ${AMBULANCE_IDENTITIES.find((i) => i.slot === account?.slot)?.label || ''} berhasil dibuat.`);
    setTimeout(() => setFlash(''), 4000);
  };

  return (
    <div className="max-w-3xl mx-auto flex flex-col gap-5">
      <div className="rounded-3xl border border-border-line bg-surface p-5">
        <CardHeader
          title="Akun ambulans"
          subtitle="Tiga identitas tetap. Pembuatan dan perubahan akun dilakukan lewat layanan server yang memverifikasi role operator."
          right={
            <button
              type="button"
              onClick={reload}
              disabled={status === 'loading' || status === 'unconfigured'}
              className="inline-flex items-center gap-1.5 h-9 px-4 rounded-full border border-border-line bg-surface text-sm font-semibold text-text-main hover:bg-surface-2 disabled:opacity-50 cursor-pointer"
            >
              <Icon name="refresh" size={15} /> Muat ulang
            </button>
          }
        />
        <div className="flex flex-wrap gap-2">
          <Chip tone="blue" icon="shield">Khusus operator</Chip>
          <Chip tone="neutral" icon="lock">Kata sandi tidak ditampilkan</Chip>
        </div>

        {status === 'unconfigured' && (
          <div className="mt-4">
            <Notice tone="amber" icon="alert">
              Layanan server belum dikonfigurasi. Isi <code>VITE_AMBULANCE_ADMIN_API_URL</code> di{' '}
              <code>.env.local</code>, lalu jalankan ulang dasbor. Panduan ada di{' '}
              <code>server/ambulance-admin/README.md</code>.
            </Notice>
          </div>
        )}
        {status === 'loading' && (
          <p className="mt-4 text-xs text-text-muted">Memuat daftar akun...</p>
        )}
        {status === 'error' && (
          <div className="mt-4">
            <Notice tone="red" icon="alert">{adminApiErrorMessage(error)}</Notice>
          </div>
        )}
        {flash && (
          <div className="mt-4">
            <Notice tone="green" icon="check">{flash}</Notice>
          </div>
        )}
      </div>

      {AMBULANCE_IDENTITIES.map((identity) => (
        <AccountRow
          key={identity.slot}
          identity={identity}
          account={bySlot[identity.slot] || null}
          onCreated={handleCreated}
          onToggled={upsert}
        />
      ))}
    </div>
  );
}
