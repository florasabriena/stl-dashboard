import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import {
  normalizeSession,
  normalizeSessionStatus,
  normalizePatientType,
  normalizeDirection,
  normalizeCheckpoint,
  freshnessOf,
  parseTimeMs,
} from '../src/lib/ambulanceNormalize.js';
import { IDEAL_SECONDS_PER_CHECKPOINT } from '../src/config/constants.js';

test('waktu ideal 5 m pada 40 km/jam = 0,45 dtk', () => {
  assert.ok(Math.abs(IDEAL_SECONDS_PER_CHECKPOINT - 0.45) < 1e-9);
});

test('normalizeSession menggabungkan simulation dan live', () => {
  const s = normalizeSession('uid1', {
    simulation: { ambulance_slot: 2, patient_type: 'Darurat', direction: 'Utara' },
    live: { distance_remaining_m: 88.5, speed_kmh: 40, status: 'active', lat: -6.195, lng: 106.883 },
  });
  assert.equal(s.slot, 2);
  assert.equal(s.label, 'Ambulans 2');
  assert.equal(s.patientType, 'darurat');
  assert.equal(s.direction, 'Utara');
  assert.equal(s.distanceRemaining, 88.5);
  assert.equal(s.sessionStatus, 'active');
  assert.equal(s.hasPosition, true);
});

test('normalizeSession aman untuk data kosong dan field tidak terduga', () => {
  const s = normalizeSession('abcdef123', {});
  assert.equal(s.slot, null);
  assert.equal(s.patientType, 'unknown');
  assert.equal(s.direction, null);
  assert.equal(s.distanceRemaining, null);
  assert.equal(s.hasPosition, false);
  const t = normalizeSession('u', { live: { lat: 'abc', speed_kmh: '' } });
  assert.equal(t.lat, null);
  assert.equal(t.speedKmh, null);
});

test('identitas dicocokkan lewat akun bila sesi tidak memuat slot', () => {
  const s = normalizeSession('uidX', { live: {} }, { uidX: { slot: 3 } });
  assert.equal(s.slot, 3);
});

test('status sesi dibedakan', () => {
  assert.equal(normalizeSessionStatus('ACTIVE'), 'active');
  assert.equal(normalizeSessionStatus('arrived'), 'arrived');
  assert.equal(normalizeSessionStatus('dibatalkan'), 'cancelled');
  assert.equal(normalizeSessionStatus('manual_finish'), 'manual_finish');
  assert.equal(normalizeSessionStatus('failed'), 'failed');
  assert.equal(normalizeSessionStatus(''), 'unknown');
});

test('jenis pasien dan arah', () => {
  assert.equal(normalizePatientType('Non-Darurat'), 'non-darurat');
  assert.equal(normalizePatientType('darurat'), 'darurat');
  assert.equal(normalizeDirection('north'), 'Utara');
  assert.equal(normalizeDirection('xyz'), null);
});

test('timestamp ISO, detik, dan milidetik', () => {
  assert.equal(parseTimeMs(1700000000), 1700000000000);
  assert.equal(parseTimeMs(1700000000000), 1700000000000);
  assert.equal(parseTimeMs('2026-01-01T00:00:00Z'), Date.parse('2026-01-01T00:00:00Z'));
  assert.equal(parseTimeMs('bukan waktu'), null);
});

test('kesegaran data: live, lama, kedaluwarsa', () => {
  const now = Date.now();
  assert.equal(freshnessOf(2, now, now), 'live');
  assert.equal(freshnessOf(30, now, now), 'stale');
  assert.equal(freshnessOf(500, now, now), 'expired');
  // timestamp sangat lama walau baru diterima browser
  assert.equal(freshnessOf(30, now - 10 * 60 * 1000, now), 'expired');
});

test('checkpoint: selisih dari ideal dan status menunggu', () => {
  const ok = normalizeCheckpoint('u', 'k1', { distance_m: 10, interval_s: 0.5, cumulative_s: 1.0, speed_kmh: 40 });
  assert.equal(ok.segment, '5–10 m');
  assert.ok(Math.abs(ok.deltaIdealS - 0.05) < 1e-9);
  assert.equal(ok.waiting, false);
  const wait = normalizeCheckpoint('u', 'k2', { distance_m: 15, interval_s: 6, moving: false });
  assert.equal(wait.waiting, true);
  assert.equal(normalizeCheckpoint('u', 'k3', { interval_s: 1 }), null);
});

test('dasbor tidak memuat operasi tulis Firebase RTDB', () => {
  const walk = (dir) =>
    readdirSync(dir).flatMap((n) => {
      const p = join(dir, n);
      return statSync(p).isDirectory() ? walk(p) : /\.(js|jsx)$/.test(n) ? [p] : [];
    });
  for (const f of walk('src')) {
    const code = readFileSync(f, 'utf8');
    const m = code.match(/import\s*\{([^}]*)\}\s*from\s*'firebase\/database'/);
    if (!m) continue;
    const names = m[1].split(',').map((x) => x.trim().split(/\s+as\s+/)[0]);
    for (const banned of ['set', 'push', 'update', 'remove', 'runTransaction']) {
      assert.ok(!names.includes(banned), `${f} mengimpor ${banned}`);
    }
  }
});

test('dasbor tidak memakai emoji pada kode antarmuka', () => {
  const emoji = /[\u{1F300}-\u{1FAFF}\u2600-\u27BF\u2B50\uFE0F]/u;
  const walk = (dir) =>
    readdirSync(dir).flatMap((n) => {
      const p = join(dir, n);
      return statSync(p).isDirectory() ? walk(p) : /\.(js|jsx)$/.test(n) ? [p] : [];
    });
  for (const f of walk('src')) {
    assert.ok(!emoji.test(readFileSync(f, 'utf8')), `${f} berisi emoji`);
  }
});

test('kontrak: field yang ditulis aplikasi Android terbaca dashboard', () => {
  const s = normalizeSession('uid1', {
    simulation: {
      ambulance_id: 'amb-1', ambulance_name: 'Ambulans 1', approach_direction: 'Utara',
      target_traffic_light: 'TL2', controller_group: 'A', status: 'running',
      priority_request_status: 'queued', priority_group: 'A',
    },
    live: {
      latitude: -6.1955, longitude: 106.874, distance_travelled_m: 12.5,
      distance_remaining_m: 137.5, status: 'WAITING', updated_at: Date.now(),
    },
  });
  assert.equal(s.direction, 'Utara');
  assert.equal(s.targetLamp, 'TL2');
  assert.equal(s.distanceTraveled, 12.5);
  assert.equal(s.sessionStatus, 'active');
  assert.equal(s.isWaiting, true);
  assert.equal(s.priority.requestStatus, 'queued');
});

test('kontrak: checkpoint aplikasi (distance_end_m, delta_seconds) terbaca', () => {
  const c = normalizeCheckpoint('uid1', 'cp_00003', {
    distance_end_m: 15, delta_seconds: 0.45, cumulative_seconds: 1.35,
    waiting_seconds: 0, includes_wait: false,
  });
  assert.equal(c.distanceM, 15);
  assert.equal(c.intervalS, 0.45);
  assert.equal(c.waiting, false);
});
