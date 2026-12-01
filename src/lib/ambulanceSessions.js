/**
 * Sesi ambulans dari aplikasi Android (Mode Terhubung). HANYA-BACA.
 *
 * Jalur yang dibaca (sudah ditulis aplikasi Android, lihat docs/firebase-schema.md):
 *   /ambulance/sessions/{uid}/simulation
 *   /ambulance/sessions/{uid}/live
 *
 * Akses baca seluruh sesi hanya untuk role operator (aturan RTDB, lihat docs).
 * Modul ini tidak pernah menulis ke database. Nama field dicari lewat daftar
 * alias di AMBULANCE_CONTRACT sehingga perubahan kontrak cukup di satu tempat.
 */
import { useEffect, useMemo, useState } from 'react';
import { ref, onValue } from 'firebase/database';
import { db } from './firebase.js';
import { AMBULANCE_CONTRACT, AMBULANCE_IDENTITIES } from '../config/constants.js';
import { normalizeSession, normalizeCheckpoint, freshnessOf } from './ambulanceNormalize.js';

export {
  cleanText,
  parseTimeMs,
  normalizeSession,
  normalizeSessionStatus,
  normalizePatientType,
  normalizeDirection,
  normalizeCheckpoint,
  freshnessOf,
  SESSION_STATUS_LABEL,
} from './ambulanceNormalize.js';

/* --------------------------------- listener --------------------------------- */

/** Listener baca-saja ke seluruh sesi ambulans (hanya untuk operator). */
export function subscribeToAmbulanceSessions(onData, onError) {
  const sessionsRef = ref(db, AMBULANCE_CONTRACT.sessionsPath);
  return onValue(
    sessionsRef,
    (snapshot) => {
      const v = snapshot.val();
      onData(v && typeof v === 'object' ? v : {});
    },
    (err) => onError?.(err)
  );
}

/**
 * Hook sesi tiga ambulans. Listener dipasang hanya saat `enabled` dan dilepas
 * saat nonaktif, unmount, atau logout.
 *
 * @param {object} opts
 * @param {boolean} opts.enabled  true bila Mode Terhubung dan pengguna operator
 * @param {Array} opts.accounts   daftar akun dari layanan server ({slot, uid, disabled})
 */
export function useAmbulanceSessions({ enabled, accounts = [] }) {
  const [entries, setEntries] = useState({}); // uid -> { raw, changedAt }
  const [status, setStatus] = useState('idle'); // idle | connecting | ready | error
  const [errorCode, setErrorCode] = useState(null);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (!enabled) return undefined;
    const lastSig = {};
    const unsub = subscribeToAmbulanceSessions(
      (data) => {
        const receivedAt = Date.now();
        setEntries((prev) => {
          const next = {};
          for (const [uid, raw] of Object.entries(data)) {
            const sig = JSON.stringify(raw?.live ?? raw);
            const before = prev[uid];
            const changed = !before || lastSig[uid] !== sig;
            lastSig[uid] = sig;
            next[uid] = { raw, changedAt: changed ? receivedAt : before.changedAt };
          }
          return next;
        });
        setStatus('ready');
        setErrorCode(null);
      },
      (err) => {
        setStatus('error');
        setErrorCode(err?.code || 'unknown');
      }
    );
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => {
      unsub();
      clearInterval(timer);
      setEntries({});
      setStatus('idle');
    };
  }, [enabled]);

  // Status "connecting" diturunkan, tanpa setState sinkron di dalam efek.
  const effectiveStatus = enabled ? (status === 'idle' ? 'connecting' : status) : 'idle';

  const ambulances = useMemo(() => {
    if (!enabled) return [];
    const accountsByUid = {};
    const accountsBySlot = {};
    for (const a of accounts) {
      if (a.uid) accountsByUid[a.uid] = a;
      accountsBySlot[a.slot] = a;
    }

    const normalized = Object.entries(entries).map(([uid, { raw, changedAt }]) => {
      const n = normalizeSession(uid, raw, accountsByUid);
      const ageSeconds = Math.max(0, Math.floor((now - changedAt) / 1000));
      return {
        ...n,
        ageSeconds,
        freshness: freshnessOf(ageSeconds, n.updatedAtMs, now),
        accountDisabled: !!accountsByUid[uid]?.disabled,
        isIdentified: n.slot !== null,
      };
    });

    // Tiga slot tetap, selalu tampil walau belum ada sesi.
    const slots = AMBULANCE_IDENTITIES.map((identity) => {
      const matches = normalized.filter((n) => n.slot === identity.slot);
      // Bila ada beberapa sesi pada satu slot, ambil yang terbaru diperbarui.
      matches.sort((a, b) => (b.updatedAtMs ?? 0) - (a.updatedAtMs ?? 0));
      const session = matches[0] || null;
      const account = accountsBySlot[identity.slot] || null;
      return {
        slot: identity.slot,
        label: identity.label,
        uid: session?.uid || account?.uid || null,
        accountDisabled: !!account?.disabled,
        hasSession: !!session,
        duplicates: matches.length - 1,
        ...(session || {}),
        // Pastikan identitas tetap milik slot, bukan hasil tebakan.
        slotLabel: identity.label,
      };
    });
    const unidentified = normalized.filter((n) => n.slot === null);
    return { slots, unidentified };
  }, [enabled, entries, accounts, now]);

  const lastUpdateMs = useMemo(() => {
    const list = Object.values(entries);
    if (!list.length) return null;
    return Math.max(...list.map((e) => e.changedAt));
  }, [entries]);

  return {
    status: effectiveStatus,
    errorCode,
    slots: ambulances.slots || [],
    unidentified: ambulances.unidentified || [],
    lastUpdateMs,
  };
}

/**
 * Checkpoint Firebase. Belum ada node yang disepakati: selama
 * AMBULANCE_CONTRACT.checkpoints.enabled=false hook tidak memasang listener.
 */
export function useAmbulanceCheckpoints({ enabled, uids }) {
  const cfg = AMBULANCE_CONTRACT.checkpoints;
  const available = !!(cfg.enabled && typeof cfg.path === 'function');
  const [rowsByUid, setRowsByUid] = useState({});
  const uidKey = uids.filter(Boolean).sort().join('|');

  useEffect(() => {
    if (!enabled || !available || !uidKey) return undefined;
    const unsubs = uidKey.split('|').map((uid) =>
      onValue(
        ref(db, cfg.path(uid)),
        (snap) => {
          const data = snap.val() || {};
          const seen = new Set();
          const rows = [];
          for (const [key, raw] of Object.entries(data)) {
            const row = normalizeCheckpoint(uid, key, raw);
            if (!row) continue;
            const dedupeKey = `${row.distanceM}:${row.cumulativeS}`; // pembaruan berulang
            if (seen.has(dedupeKey)) continue;
            seen.add(dedupeKey);
            rows.push(row);
          }
          setRowsByUid((prev) => ({ ...prev, [uid]: rows }));
        },
        () => setRowsByUid((prev) => ({ ...prev, [uid]: [] }))
      )
    );
    return () => {
      unsubs.forEach((u) => u());
      setRowsByUid({});
    };
  }, [enabled, available, uidKey, cfg]);

  return { available, rowsByUid };
}
