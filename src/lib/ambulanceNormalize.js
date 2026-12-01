/**
 * Fungsi murni untuk menormalkan sesi ambulans dan checkpoint (tanpa Firebase/React),
 * sehingga mudah diuji. Lihat ambulanceSessions.js untuk listener dan hook.
 */
import {
  AMBULANCE_CONTRACT,
  AMBULANCE_FRESHNESS,
  AMBULANCE_IDENTITIES,
  IDEAL_SECONDS_PER_CHECKPOINT,
  CHECKPOINT_STEP_METERS,
} from '../config/constants.js';

/* ----------------------------- util normalisasi ----------------------------- */

function pick(obj, keys) {
  if (!obj || typeof obj !== 'object') return undefined;
  for (const k of keys) {
    if (obj[k] !== undefined && obj[k] !== null && obj[k] !== '') return obj[k];
  }
  return undefined;
}

function toNumber(v) {
  if (v === undefined || v === null || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

/** Teks dari Firebase: dipotong dan dirapikan. React sudah meng-escape saat dirender. */
export function cleanText(v, max = 60) {
  if (v === undefined || v === null) return '';
  return String(v).replace(/[\u0000-\u001F\u007F]/g, ' ').trim().slice(0, max);
}

/** Menerima ISO 8601, epoch detik, atau epoch milidetik. */
export function parseTimeMs(v) {
  if (v === undefined || v === null || v === '') return null;
  if (typeof v === 'number' || /^\d+(\.\d+)?$/.test(String(v))) {
    const n = Number(v);
    if (!Number.isFinite(n) || n <= 0) return null;
    return n < 1e11 ? Math.round(n * 1000) : Math.round(n);
  }
  const t = new Date(String(v)).getTime();
  return Number.isNaN(t) ? null : t;
}

export function normalizePatientType(v) {
  const s = cleanText(v).toLowerCase();
  if (!s) return 'unknown';
  if (s.includes('non')) return 'non-darurat';
  if (s.includes('darurat') || s.includes('emerg')) return 'darurat';
  return 'unknown';
}

const DIRECTION_ALIASES = {
  utara: 'Utara', north: 'Utara', n: 'Utara',
  selatan: 'Selatan', south: 'Selatan', s: 'Selatan',
  timur: 'Timur', east: 'Timur', e: 'Timur',
  barat: 'Barat', west: 'Barat', w: 'Barat',
};

const TL_FALLBACK = {
  TL1: { direction: 'Selatan', group: 'A' },
  TL2: { direction: 'Utara', group: 'A' },
  TL3: { direction: 'Timur', group: 'C' },
  TL4: { direction: 'Barat', group: 'C' },
  TL5: { direction: 'Utara', group: 'B' },
  TL6: { direction: 'Selatan', group: 'B' },
};

export function normalizeDirection(v) {
  const s = cleanText(v).toLowerCase();
  return DIRECTION_ALIASES[s] || null;
}

/** Status sesi: active | arrived | cancelled | manual_finish | failed | unknown */
export function normalizeSessionStatus(v) {
  const s = cleanText(v).toLowerCase();
  if (!s) return 'unknown';
  if (/(cancel|batal)/.test(s)) return 'cancelled';
  if (/(manual|selesai|finish|done)/.test(s) && !/arriv|tiba/.test(s)) return 'manual_finish';
  if (/(arriv|tiba|sampai|passed|lewat)/.test(s)) return 'arrived';
  if (/(fail|gagal|error)/.test(s)) return 'failed';
  if (/(active|aktif|running|berjalan|moving|waiting|menunggu|ongoing|started)/.test(s)) return 'active';
  return 'unknown';
}

export const SESSION_STATUS_LABEL = {
  active: 'Aktif',
  arrived: 'Tiba',
  cancelled: 'Dibatalkan',
  manual_finish: 'Selesai manual',
  failed: 'Gagal',
  unknown: 'Tidak diketahui',
};

function resolveSlot(rawSlot, rawLabel, uid, accountsByUid) {
  for (const candidate of [rawSlot, rawLabel]) {
    if (candidate === undefined) continue;
    const m = String(candidate).match(/([1-3])\b/);
    if (m) return Number(m[1]);
  }
  return accountsByUid?.[uid]?.slot ?? null;
}

/**
 * Mengubah satu node /ambulance/sessions/{uid} menjadi bentuk yang dipahami UI.
 * Aman terhadap data kosong, field opsional, dan tipe yang tidak terduga.
 */
export function normalizeSession(uid, raw, accountsByUid = {}) {
  const f = AMBULANCE_CONTRACT.fields;
  const sim = raw && typeof raw.simulation === 'object' ? raw.simulation : null;
  const live = raw && typeof raw.live === 'object' ? raw.live : null;
  // live menimpa simulation; field tingkat atas sesi dipakai sebagai cadangan.
  const merged = { ...(raw && typeof raw === 'object' ? raw : {}), ...(sim || {}), ...(live || {}) };

  const slot = resolveSlot(pick(merged, f.slot), pick(merged, f.label), uid, accountsByUid);
  const identity = AMBULANCE_IDENTITIES.find((i) => i.slot === slot);
  const updatedRaw = pick(live, f.updatedAt) ?? pick(merged, f.updatedAt);
  const sessionStatus = normalizeSessionStatus(
    pick(live, f.sessionStatus) ?? pick(merged, f.sessionStatus)
  );

  const rawTargetLamp = cleanText(pick(merged, f.targetLamp)).toUpperCase();
  const tlMeta = TL_FALLBACK[rawTargetLamp] || null;
  const resolvedDirection =
    normalizeDirection(pick(merged, f.direction)) || tlMeta?.direction || null;
  const rawGroup = cleanText(pick(merged, f.targetGroup)).toUpperCase();
  const resolvedGroup =
    (['A', 'B', 'C'].includes(rawGroup) ? rawGroup : null) ||
    tlMeta?.group ||
    null;

  return {
    uid,
    slot,
    label: identity ? identity.label : cleanText(pick(merged, f.label)) || `UID ${cleanText(uid, 6)}`,
    patientType: normalizePatientType(pick(merged, f.patientType)),
    direction: resolvedDirection,
    targetLamp: rawTargetLamp || null,
    targetGroup: resolvedGroup,
    simStatus: cleanText(pick(merged, f.simStatus)) || null,
    // WAITING = ambulans berhenti di garis henti menunggu hijau.
    isWaiting: /^(waiting|menunggu)$/i.test(cleanText(pick(live, f.sessionStatus))),
    priority: {
      requestStatus: cleanText(pick(merged, f.priorityRequestStatus)).toLowerCase() || null,
      group: cleanText(pick(merged, f.priorityGroup)).toUpperCase() || null,
      ackStatus: cleanText(pick(merged, f.priorityAckStatus)) || null,
      error: cleanText(pick(merged, f.priorityError)) || null,
      retryCount: toNumber(pick(merged, f.priorityRetryCount)) ?? 0,
      releaseStatus: cleanText(pick(merged, f.priorityReleaseStatus)).toLowerCase() || null,
    },
    sessionStatus,
    priorityRequestStatus: cleanText(sim?.priority_request_status) || null,
    lat: toNumber(pick(merged, f.lat)),
    lng: toNumber(pick(merged, f.lng)),
    distanceTraveled: toNumber(pick(merged, f.distanceTraveled)),
    distanceRemaining: toNumber(pick(merged, f.distanceRemaining)),
    speedKmh: toNumber(pick(merged, f.speedKmh)),
    updatedAtMs: parseTimeMs(updatedRaw),
    updatedAtRaw: updatedRaw === undefined ? null : String(updatedRaw),
    hasPosition: toNumber(pick(merged, f.lat)) !== null && toNumber(pick(merged, f.lng)) !== null,
    hasLive: !!live,
  };
}

export function freshnessOf(ageSeconds, updatedAtMs, now) {
  const { staleSeconds, expiredSeconds } = AMBULANCE_FRESHNESS;
  if (updatedAtMs && now - updatedAtMs > expiredSeconds * 1000 && ageSeconds > staleSeconds) {
    return 'expired';
  }
  if (ageSeconds > expiredSeconds) return 'expired';
  if (ageSeconds > staleSeconds) return 'stale';
  return 'live';
}

/* --------------------------- checkpoint tiap 5 meter --------------------------- */

export function normalizeCheckpoint(uid, key, raw) {
  if (!raw || typeof raw !== 'object') return null;
  const distance = toNumber(
    pick(raw, ['distance_end_m', 'distance_m', 'distance', 'meter', 'checkpoint_m'])
  );
  if (distance === null) return null;
  const startM = toNumber(pick(raw, ['distance_start_m']));
  const interval = toNumber(
    pick(raw, ['delta_seconds', 'interval_s', 'interval', 'segment_seconds', 'dt'])
  );
  const cumulative = toNumber(
    pick(raw, ['cumulative_seconds', 'cumulative_s', 'cumulative', 'elapsed_s', 'total_s'])
  );
  const stateRaw = cleanText(pick(raw, ['motion', 'state', 'status'])).toLowerCase();
  const movingFlag = pick(raw, ['moving', 'is_moving']);
  const waitingSeconds = toNumber(pick(raw, ['waiting_seconds']));
  const waiting =
    raw.includes_wait === true ||
    (waitingSeconds !== null && waitingSeconds > 0) ||
    movingFlag === false ||
    /(wait|stop|berhenti|tunggu|diam)/.test(stateRaw);
  return {
    id: `${uid}:${key}`,
    uid,
    distanceM: distance,
    segment: `${startM != null ? startM : Math.max(0, distance - CHECKPOINT_STEP_METERS)}–${distance} m`,
    intervalS: interval,
    cumulativeS: cumulative,
    speedKmh: toNumber(pick(raw, ['speed_kmh', 'speed'])),
    waiting,
    deltaIdealS: interval === null ? null : interval - IDEAL_SECONDS_PER_CHECKPOINT,
    atMs: parseTimeMs(pick(raw, ['recorded_at', 'at', 'timestamp', 'ts', 'updated_at'])),
  };
}

