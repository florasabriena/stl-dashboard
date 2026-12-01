/**
 * Modul LiveData - Listener HANYA-BACA Firebase RTDB
 * Berdasarkan dokumen: docs/firebase-schema.md
 *
 * Aturan penting:
 * - HANYA MEMBACA data. Tidak pernah menulis ke database atau ESP32.
 * - Listener dipasang pada path spesifik:
 *     /esp32/status
 *     /backend/status
 *     /commands (limitToLast 50)
 *     /responses (limitToLast 50)
 *     .info/connected
 *   JANGAN memasang listener di root database.
 * - ESP32 basi bila updated_at tidak berubah >10 detik.
 * - Backend mati bila last_seen tidak berubah >30 detik, walau online true.
 * - Ukur umur dari saat browser terakhir menerima nilai yang berubah.
 * - Tangani state/phase/condition "UNKNOWN" dan remaining_seconds yang kosong.
 * - Escape semua teks dari Firebase agar aman dari injeksi.
 */
import { ref, onValue, query, limitToLast } from 'firebase/database';
import { db } from './firebase.js';
import { THRESHOLDS } from '../config/constants.js';

/**
 * Sanitasi string untuk mencegah injeksi HTML / XSS
 */
export function escapeText(str) {
  if (str == null) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

/**
 * Memformat string ISO 8601 UTC menjadi format waktu lokal WIB (Asia/Jakarta, UTC+7)
 */
export function formatToWIB(isoString) {
  if (!isoString) return '--:--:--';
  try {
    const d = new Date(isoString);
    if (isNaN(d.getTime())) return escapeText(String(isoString));
    return new Intl.DateTimeFormat('id-ID', {
      timeZone: 'Asia/Jakarta',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    }).format(d);
  } catch {
    return escapeText(String(isoString));
  }
}

/**
 * Memformat epoch millisecond (angka) menjadi waktu lokal WIB (Asia/Jakarta, UTC+7)
 */
export function formatEpochToWIB(epochMs) {
  if (epochMs == null || isNaN(Number(epochMs))) return '--:--:--';
  try {
    const d = new Date(Number(epochMs));
    if (isNaN(d.getTime())) return '--:--:--';
    return new Intl.DateTimeFormat('id-ID', {
      timeZone: 'Asia/Jakarta',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    }).format(d);
  } catch {
    return '--:--:--';
  }
}

/**
 * Memformat format tanggal lengkap WIB (Asia/Jakarta)
 */
export function formatFullWIB(isoString) {
  if (!isoString) return '-';
  try {
    const d = new Date(isoString);
    if (isNaN(d.getTime())) return escapeText(String(isoString));
    return new Intl.DateTimeFormat('id-ID', {
      timeZone: 'Asia/Jakarta',
      dateStyle: 'short',
      timeStyle: 'medium',
      hour12: false,
    }).format(d);
  } catch {
    return escapeText(String(isoString));
  }
}

/**
 * Berlangganan status koneksi soket Firebase RTDB (.info/connected)
 */
export function subscribeToFirebaseConnection(callback) {
  const connectedRef = ref(db, '.info/connected');
  return onValue(connectedRef, (snapshot) => {
    const isConnected = !!snapshot.val();
    callback(isConnected);
  });
}

/**
 * Berlangganan status pengendali ESP32 (/esp32/status)
 * Menangani kasus "UNKNOWN" dan remaining_seconds yang kosong.
 */
export function subscribeToEsp32Status(callback) {
  const statusRef = ref(db, 'esp32/status');
  return onValue(statusRef, (snapshot) => {
    const data = snapshot.val();
    if (!data) {
      callback(null);
      return;
    }

    // Tangani kemungkinan field kosong atau "UNKNOWN"
    const parsedState = {
      rawOnline: !!data.online, // Catatan: online tidak pernah false, jangan dipakai menentukan hidup
      state: data.state ? String(data.state).trim() : 'UNKNOWN',
      phase: data.phase ? String(data.phase).trim() : 'UNKNOWN',
      condition: data.condition ? String(data.condition).trim() : 'UNKNOWN',
      remaining_seconds:
        data.remaining_seconds != null && !isNaN(Number(data.remaining_seconds))
          ? Number(data.remaining_seconds)
          : null,
      priority_active: !!data.priority_active,
      priority_group: data.priority_group ? String(data.priority_group).trim() : '-',
      priority_hold: !!data.priority_hold,
      priorityActive: !!data.priority_active,
      priorityGroup: data.priority_group && data.priority_group !== '-' ? String(data.priority_group) : null,
      priorityHold: !!data.priority_hold,
      priorityStage: data.priority_stage ? String(data.priority_stage) : 'NONE',
      priorityPendingGroup:
        data.priority_pending_group && data.priority_pending_group !== '-'
          ? String(data.priority_pending_group)
          : null,
      updated_at: data.updated_at ? String(data.updated_at) : null,
      receivedAt: Date.now(), // Jam browser saat data diterima untuk hitung mundur lokal
    };

    callback(parsedState);
  });
}

/**
 * Berlangganan status Python Backend (/backend/status)
 */
export function subscribeToBackendStatus(callback) {
  const statusRef = ref(db, 'backend/status');
  return onValue(statusRef, (snapshot) => {
    const data = snapshot.val();
    if (!data) {
      callback(null);
      return;
    }

    const parsedState = {
      online: !!data.online,
      serial_connected: !!data.serial_connected,
      serial_port: data.serial_port ? escapeText(data.serial_port) : 'COM3',
      message: data.message ? escapeText(data.message) : '',
      last_seen: data.last_seen ? String(data.last_seen) : null,
      receivedAt: Date.now(), // Jam browser saat data diterima untuk ukur kesegaran
    };

    callback(parsedState);
  });
}

/**
 * Berlangganan daftar perintah (/commands) dengan batasan 50 data terakhir
 */
export function subscribeToCommands(callback) {
  const commandsQuery = query(ref(db, 'commands'), limitToLast(50));
  return onValue(commandsQuery, (snapshot) => {
    const data = snapshot.val();
    if (!data) {
      callback([]);
      return;
    }

    const list = Object.entries(data).map(([id, item]) => ({
      id: escapeText(id),
      cmd: item.cmd ? escapeText(String(item.cmd).toUpperCase().trim()) : 'UNKNOWN',
      status: item.status ? escapeText(item.status) : 'pending',
      processing_at: item.processing_at || null,
      completed_at: item.completed_at || null,
      raw: item,
    }));

    callback(list);
  });
}

/**
 * Berlangganan daftar respons (/responses) dengan batasan 50 data terakhir
 */
export function subscribeToResponses(callback) {
  const responsesQuery = query(ref(db, 'responses'), limitToLast(50));
  return onValue(responsesQuery, (snapshot) => {
    const data = snapshot.val();
    if (!data) {
      callback([]);
      return;
    }

    const list = Object.entries(data).map(([id, item]) => ({
      id: escapeText(id),
      type: item.type ? escapeText(String(item.type).toUpperCase().trim()) : 'ACK',
      cmd: item.cmd ? escapeText(String(item.cmd).toUpperCase().trim()) : '',
      message: item.message ? escapeText(item.message) : '',
      received_at: item.received_at || null,
      state: item.state ? escapeText(item.state) : null,
      phase: item.phase ? escapeText(item.phase) : null,
      condition: item.condition ? escapeText(item.condition) : null,
      remaining_seconds:
        item.remaining_seconds != null ? Number(item.remaining_seconds) : null,
      priority_active: item.priority_active,
      priority_group: item.priority_group,
      priority_hold: item.priority_hold,
      priority_stage: item.priority_stage,
      group: item.group,
      status: item.status,
      raw: item,
    }));

    callback(list);
  });
}

/**
 * Menggabungkan dan menyusun log untuk mode Terhubung:
 * - Bersumber hanya dari /commands dan /responses
 * - Menampilkan ACK, NAK, TIMEOUT
 * - Pesan TIMEOUT berupa kalimat penjelasan
 * - Tidak menampilkan SET_PHASE atau DONE
 */
export function buildConnectedLogList(commands = [], responses = []) {
  const logEntries = [];

  // 1. Log dari Perintah (/commands)
  for (const cmd of commands) {
    const timeStr = formatToWIB(cmd.processing_at || cmd.completed_at);
    logEntries.push({
      id: `cmd-${cmd.id}`,
      time: timeStr,
      timestamp: new Date(cmd.processing_at || cmd.completed_at || 0).getTime(),
      type: 'CMD',
      msg: `{"cmd":"${cmd.cmd}","id":"${cmd.id}"}`,
      isSimulation: false,
    });
  }

  // 2. Log dari Respons (/responses)
  for (const res of responses) {
    const timeStr = formatToWIB(res.received_at);
    let jsonlPayload = '';

    if (res.type === 'ACK') {
      if (res.cmd === 'STATUS') {
        jsonlPayload = JSON.stringify({
          type: 'ACK',
          id: res.id,
          cmd: res.cmd,
          state: res.state || 'UNKNOWN',
          phase: res.phase || 'UNKNOWN',
          condition: res.condition || 'UNKNOWN',
          remaining_seconds: res.remaining_seconds,
          priority_active: res.priority_active,
          priority_group: res.priority_group,
          priority_hold: res.priority_hold,
          priority_stage: res.priority_stage,
        });
      } else {
        jsonlPayload = JSON.stringify({
          type: 'ACK',
          id: res.id,
          cmd: res.cmd || 'PING',
          // PONG hanya untuk PING; PRIORITY/RELEASE menampilkan group & status ACK.
          message: !res.cmd || res.cmd === 'PING' ? res.message || 'PONG' : res.message,
          group: res.group,
          status: res.status,
        });
      }
    } else if (res.type === 'TIMEOUT') {
      // Pada TIMEOUT, message berupa kalimat penjelas
      const explanation = res.message || `Tidak menerima ACK/NAK untuk ${res.cmd} (request_id=${res.id}).`;
      jsonlPayload = JSON.stringify({
        type: 'TIMEOUT',
        id: res.id,
        cmd: res.cmd,
        message: explanation,
      });
    } else {
      // NAK
      jsonlPayload = JSON.stringify({
        type: 'NAK',
        id: res.id,
        message: res.message || 'UNKNOWN_COMMAND',
      });
    }

    logEntries.push({
      id: `res-${res.id}`,
      time: timeStr,
      timestamp: new Date(res.received_at || 0).getTime(),
      type: res.type, // 'ACK' | 'NAK' | 'TIMEOUT'
      msg: jsonlPayload,
      isSimulation: false,
    });
  }

  // Urutkan berdasarkan waktu (terbaru di atas)
  return logEntries.sort((a, b) => b.timestamp - a.timestamp);
}

/**
 * Pemetaan kepala lampu TL1..TL6 ke arah kedatangan, lajur kanvas, dan grup ESP32
 * Sesuai dengan /map_config di Firebase dan firmware ESP32.
 */
const TL_METADATA = {
  TL1: { direction: 'Selatan', laneId: 'S1', group: 'A' },
  TL2: { direction: 'Utara', laneId: 'N1', group: 'A' },
  TL3: { direction: 'Timur', laneId: 'E1', group: 'C' },
  TL4: { direction: 'Barat', laneId: 'W1', group: 'C' },
  TL5: { direction: 'Utara', laneId: 'N2', group: 'B' },
  TL6: { direction: 'Selatan', laneId: 'S2', group: 'B' },
};

const APPROACH_TO_DIRECTION = {
  utara: 'Utara',
  north: 'Utara',
  n: 'Utara',
  selatan: 'Selatan',
  south: 'Selatan',
  s: 'Selatan',
  timur: 'Timur',
  east: 'Timur',
  e: 'Timur',
  barat: 'Barat',
  west: 'Barat',
  w: 'Barat',
};

export function normalizeApproachDirection(rawDir) {
  if (!rawDir) return null;
  const key = String(rawDir).trim().toLowerCase();
  return APPROACH_TO_DIRECTION[key] || null;
}

/**
 * Menentukan arah kedatangan, targetTrafficLight, targetGroup, dan laneId
 * dari data sesi /ambulance/sessions/{uid} dan /map_config.
 */
export function resolveSessionRoute(session = {}, mapConfig = null) {
  const sim = session.simulation || {};
  const live = session.live || {};

  const rawTL = String(
    live.target_traffic_light || sim.target_traffic_light || ''
  )
    .trim()
    .toUpperCase();
  const tlMeta = TL_METADATA[rawTL] || null;
  const mapTlMeta = mapConfig?.traffic_lights?.[rawTL] || null;

  // 1. Prioritaskan approach_direction dari simulation/live, lalu map_config, lalu TL_METADATA
  let direction =
    normalizeApproachDirection(sim.approach_direction) ||
    normalizeApproachDirection(live.approach_direction) ||
    normalizeApproachDirection(mapTlMeta?.approach) ||
    tlMeta?.direction ||
    null;

  // 2. Tentukan grup target (A, B, C)
  const rawGroup = String(
    sim.priority_group ||
      sim.controller_group ||
      mapTlMeta?.group ||
      tlMeta?.group ||
      ''
  )
    .trim()
    .toUpperCase();
  const targetGroup = ['A', 'B', 'C'].includes(rawGroup) ? rawGroup : '-';

  // 3. Tentukan lajur kanvas (N1/N2/S1/S2/E1/W1)
  let laneId = tlMeta?.laneId || null;
  if (!laneId && direction) {
    if (direction === 'Utara') laneId = targetGroup === 'B' ? 'N2' : 'N1';
    else if (direction === 'Selatan') laneId = targetGroup === 'B' ? 'S2' : 'S1';
    else if (direction === 'Timur') laneId = 'E1';
    else if (direction === 'Barat') laneId = 'W1';
  }

  return {
    targetTrafficLight: rawTL || '-',
    targetGroup,
    direction,
    laneId,
  };
}

/**
 * Berlangganan konfigurasi peta & traffic light (/map_config)
 */
export function subscribeToMapConfig(callback) {
  const mapRef = ref(db, 'map_config');
  return onValue(
    mapRef,
    (snapshot) => {
      callback(snapshot.val() || null);
    },
    (error) => {
      console.warn('Gagal membaca /map_config:', error?.message);
      callback(null);
    }
  );
}

/**
 * Berlangganan hasil analisis kepadatan kendaraan dari webcam/CCTV (/webcam_analysis/latest)
 */
export function subscribeToWebcamAnalysis(callback) {
  const webcamRef = ref(db, 'webcam_analysis/latest');
  return onValue(
    webcamRef,
    (snapshot) => {
      const data = snapshot.val();
      if (!data) {
        callback(null);
        return;
      }
      callback({
        online: !!data.online,
        status: data.status ? escapeText(data.status) : 'stopped',
        source_name: data.source_name ? escapeText(data.source_name) : '-',
        total_vehicles:
          data.total_vehicles != null ? Number(data.total_vehicles) : 0,
        density_count_average:
          data.density_count_average != null
            ? Number(data.density_count_average)
            : Number(data.total_vehicles || 0),
        density_label: data.density_label
          ? escapeText(data.density_label)
          : 'Rendah',
        updated_at: data.updated_at ? String(data.updated_at) : null,
      });
    },
    (error) => {
      console.warn('Gagal membaca /webcam_analysis/latest:', error?.message);
      callback(null);
    }
  );
}

/**
 * Berlangganan sesi ambulans langsung dari Android (/ambulance/sessions)
 * Hanya-baca.
 */
export function subscribeToAmbulanceSessions(callback, onError = null) {
  const sessionsRef = ref(db, 'ambulance/sessions');
  return onValue(
    sessionsRef,
    (snapshot) => {
      const data = snapshot.val();
      if (!data || typeof data !== 'object') {
        callback([]);
        return;
      }

      const list = Object.entries(data).map(([uid, session]) => {
        const sim = session?.simulation || {};
        const live = session?.live || {};
        const rawCheckpoints = session?.checkpoints || {};

        const ambulanceName = sim.ambulance_name
          ? escapeText(sim.ambulance_name)
          : sim.ambulance_id
            ? escapeText(sim.ambulance_id)
            : `Ambulans (${uid.slice(0, 6)})`;

        const patientRaw = String(sim.patient_type || 'darurat')
          .trim()
          .toLowerCase();
        const patientType =
          patientRaw === 'non-darurat' || patientRaw === 'non_darurat'
            ? 'non-darurat'
            : 'darurat';

        const distanceRemainingM =
          live.distance_remaining_m != null &&
          !isNaN(Number(live.distance_remaining_m))
            ? Number(live.distance_remaining_m)
            : 0;

        // Perhatikan: Firebase memakai ejaan `distance_travelled_m` (double l)
        const rawTravelled =
          live.distance_travelled_m ?? live.distance_traveled_m ?? null;
        const distanceTravelledM =
          rawTravelled != null && !isNaN(Number(rawTravelled))
            ? Number(rawTravelled)
            : null;

        const speedKmh =
          live.speed_kmh != null && !isNaN(Number(live.speed_kmh))
            ? Number(live.speed_kmh)
            : 0;

        const checkpoints = Object.entries(rawCheckpoints)
          .map(([cpKey, cp]) => ({
            id: `${uid}-${cpKey}`,
            index: Number(cp.index || 0),
            ambulanceLabel: ambulanceName,
            direction:
              normalizeApproachDirection(cp.approach_direction) ||
              escapeText(cp.approach_direction || '-'),
            patientType:
              String(cp.patient_type || patientType).toLowerCase() ===
              'non-darurat'
                ? 'non-darurat'
                : 'darurat',
            segmentLabel: `${cp.distance_start_m ?? 0}–${cp.distance_end_m ?? 0} m`,
            distanceFromStopLine:
              sim.initial_distance_m != null
                ? Math.max(
                    0,
                    Number(
                      (
                        Number(sim.initial_distance_m) -
                        Number(cp.distance_end_m || 0)
                      ).toFixed(1)
                    )
                  )
                : '-',
            deltaSeconds: Number(cp.delta_seconds ?? 0),
            cumulativeSeconds: Number(cp.cumulative_seconds ?? 0),
            speedKmh: Number(cp.speed_kmh ?? 40),
            recordedAt: cp.recorded_at || 0,
          }))
          .sort((a, b) => b.index - a.index);

        return {
          uid: escapeText(uid),
          ambulanceId: escapeText(
            live.ambulance_id || sim.ambulance_id || uid
          ),
          ambulanceName,
          patientType,
          priorityLevel: patientType === 'darurat' ? 1 : 2,
          simulationStatus: String(sim.status || '').trim().toLowerCase(),
          liveStatus: String(live.status || '').trim().toUpperCase(),
          initialDistanceM:
            sim.initial_distance_m != null
              ? Number(sim.initial_distance_m)
              : 150,
          distanceRemainingM,
          distanceTravelledM,
          speedKmh,
          targetSpeedKmh: Number(
            live.target_speed_kmh || sim.target_speed_kmh || 40
          ),
          latitude:
            live.latitude != null && !isNaN(Number(live.latitude))
              ? Number(live.latitude)
              : null,
          longitude:
            live.longitude != null && !isNaN(Number(live.longitude))
              ? Number(live.longitude)
              : null,
          updatedAtMs: live.updated_at || sim.finished_at || sim.started_at || null,
          updatedAtWIB: formatEpochToWIB(
            live.updated_at || sim.finished_at || sim.started_at
          ),
          priorityRequestStatus: sim.priority_request_status
            ? escapeText(sim.priority_request_status)
            : null,
          priorityGroup: sim.priority_group
            ? escapeText(sim.priority_group)
            : null,
          checkpoints,
          simulation: sim,
          live,
        };
      });

      callback(list);
    },
    (error) => {
      console.warn('Gagal membaca /ambulance/sessions:', error?.message);
      if (onError) onError(error);
      callback([]);
    }
  );
}
