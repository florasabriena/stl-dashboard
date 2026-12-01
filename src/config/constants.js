/**
 * Dashboard Smart Traffic Light Rawamangun
 * Konstanta Konfigurasi Sistem
 * Sumber data: docs/firebase-schema.md (bagian 3, 4, 5) dan docs/PRD.md
 */

/**
 * 13 State ESP32 persis dari tabel di docs/firebase-schema.md bagian 3
 * Lampu: R = merah, Y = kuning, G = hijau, RY = merah dan kuning bersamaan.
 * Durasi: 2 s (RY), 15 s (G), 3 s (Y), 2 s (R/All Red).
 * Siklus normal: 3 x 22 s = 66 s.
 * Layar pembuka 3 s, STARTUP_ALL_RED 3 s.
 */
export const FSM_STATES = [
  {
    state: 'STARTUP_ALL_RED',
    duration: 3,
    phase: 'STARTUP ALL RED',
    condition: 'SEMUA MERAH',
    tla: 'R',
    tlb: 'R',
    tlc: 'R',
    phaseGroup: 'STARTUP',
    isTransition: false,
  },
  {
    state: 'A_RED_YELLOW',
    duration: 2,
    phase: 'FASE A - TLA (1,2)',
    condition: 'MERAH + KUNING',
    tla: 'RY',
    tlb: 'R',
    tlc: 'R',
    phaseGroup: 'A',
    isTransition: false,
  },
  {
    state: 'A_GREEN',
    duration: 15,
    phase: 'FASE A - TLA (1,2)',
    condition: 'HIJAU',
    tla: 'G',
    tlb: 'R',
    tlc: 'R',
    phaseGroup: 'A',
    isTransition: false,
  },
  {
    state: 'A_YELLOW',
    duration: 3,
    phase: 'FASE A - TLA (1,2)',
    condition: 'KUNING',
    tla: 'Y',
    tlb: 'R',
    tlc: 'R',
    phaseGroup: 'A',
    isTransition: false,
  },
  {
    state: 'ALL_RED_A_TO_B',
    duration: 2,
    phase: 'TRANSISI A -> B',
    condition: 'SEMUA MERAH',
    tla: 'R',
    tlb: 'R',
    tlc: 'R',
    phaseGroup: 'TRANSITION',
    isTransition: true,
  },
  {
    state: 'B_RED_YELLOW',
    duration: 2,
    phase: 'FASE B - TLB (5,6)',
    condition: 'MERAH + KUNING',
    tla: 'R',
    tlb: 'RY',
    tlc: 'R',
    phaseGroup: 'B',
    isTransition: false,
  },
  {
    state: 'B_GREEN',
    duration: 15,
    phase: 'FASE B - TLB (5,6)',
    condition: 'HIJAU',
    tla: 'R',
    tlb: 'G',
    tlc: 'R',
    phaseGroup: 'B',
    isTransition: false,
  },
  {
    state: 'B_YELLOW',
    duration: 3,
    phase: 'FASE B - TLB (5,6)',
    condition: 'KUNING',
    tla: 'R',
    tlb: 'Y',
    tlc: 'R',
    phaseGroup: 'B',
    isTransition: false,
  },
  {
    state: 'ALL_RED_B_TO_C',
    duration: 2,
    phase: 'TRANSISI B -> C',
    condition: 'SEMUA MERAH',
    tla: 'R',
    tlb: 'R',
    tlc: 'R',
    phaseGroup: 'TRANSITION',
    isTransition: true,
  },
  {
    state: 'C_RED_YELLOW',
    duration: 2,
    phase: 'FASE C - TLC (3,4)',
    condition: 'MERAH + KUNING',
    tla: 'R',
    tlb: 'R',
    tlc: 'RY',
    phaseGroup: 'C',
    isTransition: false,
  },
  {
    state: 'C_GREEN',
    duration: 15,
    phase: 'FASE C - TLC (3,4)',
    condition: 'HIJAU',
    tla: 'R',
    tlb: 'R',
    tlc: 'G',
    phaseGroup: 'C',
    isTransition: false,
  },
  {
    state: 'C_YELLOW',
    duration: 3,
    phase: 'FASE C - TLC (3,4)',
    condition: 'KUNING',
    tla: 'R',
    tlb: 'R',
    tlc: 'Y',
    phaseGroup: 'C',
    isTransition: false,
  },
  {
    state: 'ALL_RED_C_TO_A',
    duration: 2,
    phase: 'TRANSISI C -> A',
    condition: 'SEMUA MERAH',
    tla: 'R',
    tlb: 'R',
    tlc: 'R',
    phaseGroup: 'TRANSITION',
    isTransition: true,
  },
];

/**
 * Konstanta durasi
 */
export const STARTUP_DURATION = 3; // Detik STARTUP_ALL_RED
export const PHASE_DURATION = 22;  // Detik per fase: 2 (RY) + 15 (G) + 3 (Y) + 2 (All Red)
export const CYCLE_DURATION = 66;  // Detik siklus penuh: 3 fase x 22 s

/**
 * 3 Grup Lampu Fisik dan Pemetaan GPIO ESP32 (docs/firebase-schema.md bagian 4)
 * ESP32 melapor per grup, bukan per TL1-TL6. Total 3 modul LED dan 9 GPIO.
 */
export const LAMP_GROUPS = {
  TLA: {
    name: 'TLA',
    lanes: 'TL1 + TL2',
    heads: ['TL1', 'TL2'],
    direction: 'Utara & Selatan (Lurus)',
    gpio: { r: 4, y: 13, g: 14 },
  },
  TLB: {
    name: 'TLB',
    lanes: 'TL5 + TL6',
    heads: ['TL5', 'TL6'],
    direction: 'Utara & Selatan (Belok Kanan)',
    gpio: { r: 26, y: 27, g: 32 },
  },
  TLC: {
    name: 'TLC',
    lanes: 'TL3 + TL4',
    heads: ['TL3', 'TL4'],
    direction: 'Timur & Barat',
    gpio: { r: 18, y: 19, g: 23 },
  },
};

/**
 * Pemetaan tiap kepala lampu TL1–TL6 ke grupnya.
 * Kepala lampu TL1 dan TL2 mengikuti TLA, TL5 dan TL6 mengikuti TLB, TL3 dan TL4 mengikuti TLC.
 */
export const TL_HEAD_TO_GROUP = {
  TL1: 'TLA',
  TL2: 'TLA',
  TL3: 'TLC',
  TL4: 'TLC',
  TL5: 'TLB',
  TL6: 'TLB',
};

/**
 * Pemetaan arah kedatangan ambulans ke fase tujuan (PRD 6.2 & AGENTS.md)
 * Pengguna memilih ARAH, bukan nomor TL.
 * - Utara -> TL2 (lurus) -> Fase A
 * - Selatan -> TL1 (lurus) -> Fase A
 * - Timur -> TL3 -> Fase C
 * - Barat -> TL4 -> Fase C
 */
export const DIRECTION_TO_PHASE = {
  Utara: {
    direction: 'Utara',
    lane: 'TL2',
    laneType: 'Utara ke Selatan (Lurus)',
    targetPhase: 'A',
    targetGroup: 'TLA',
    targetGreenState: 'A_GREEN',
  },
  Selatan: {
    direction: 'Selatan',
    lane: 'TL1',
    laneType: 'Selatan ke Utara (Lurus)',
    targetPhase: 'A',
    targetGroup: 'TLA',
    targetGreenState: 'A_GREEN',
  },
  Timur: {
    direction: 'Timur',
    lane: 'TL3',
    laneType: 'Timur ke Barat',
    targetPhase: 'C',
    targetGroup: 'TLC',
    targetGreenState: 'C_GREEN',
  },
  Barat: {
    direction: 'Barat',
    lane: 'TL4',
    laneType: 'Barat ke Timur',
    targetPhase: 'C',
    targetGroup: 'TLC',
    targetGreenState: 'C_GREEN',
  },
};

/**
 * Perangkat Keras Aktual ESP32 DevKit V1
 */
export const HARDWARE_CONFIG = {
  totalModules: 3,
  totalGpio: 9,
  lcdI2C: {
    model: 'LCD 16x2 I2C',
    sda: 21,
    scl: 22,
    address: '0x27',
  },
  serial: {
    port: 'COM3',
    baudRate: 115200,
    config: '8N1',
  },
};

/**
 * Ambang Kedaluwarsa Data & Timeout (docs/firebase-schema.md bagian 5)
 */
export const THRESHOLDS = {
  esp32StaleSeconds: 5,        // esp32/status.updated_at tidak berubah > 5 s = basi (backend poll tiap 1 s)
  backendOfflineSeconds: 30,   // backend/status.last_seen tidak berubah > 30 s = mati
  serialTimeoutSeconds: 4,     // Timeout balasan ESP32 ke backend
  maxHoldPrioritySeconds: 60,  // Batas aman tahan hijau ambulans; SAMA dengan firmware (PRIORITY_MAX_GREEN_HOLD_MS)
  postClearHoldSeconds: 2,     // Tambahan tahan hijau setelah ambulans lewat (PRD 10)
};

/**
 * Lokasi Geografis Persimpangan Rawamangun
 */
export const MAP_CONFIG = {
  name: 'Persimpangan Rawamangun Muka / Jl. Pemuda',
  // Titik tengah sudut P1-P4 dari /map_config (Firebase).
  latitude: -6.196964,
  longitude: 106.874146,
  timezone: 'Asia/Jakarta', // WIB (UTC+7)
  zoom: 17,
};

/**
 * Parameter Simulasi (PRD bagian 10) & Konfigurasi Ambulans
 */
export const AMBULANCE_SPEED_KMH = 40; // Kecepatan standar ambulans (40 km/jam)
export const AMBULANCE_SPEED_MPS = AMBULANCE_SPEED_KMH / 3.6; // ~11.111 m/s
export const PIXELS_PER_METER = 1.5; // Skala kanvas: 1.5 px = 1 meter (150 m = 225 px)
export const AMBULANCE_SPAWN_DISTANCE_METERS = 150; // Jarak awal ambulans sebelum garis henti (m); sama dengan backend & aplikasi
export const PRIORITY_TRIGGER_DISTANCE_METERS = 150; // Jarak pemicu PRIORITY (backend selalu 150 m)

/**
 * Klasifikasi kepadatan antrean (data YOLO).
 * Jarak pemicu lampu hijau SAMA untuk semua tingkat: 150 m, sesuai backend
 * (PRIORITY_TRIGGER_DISTANCE_METERS). Kepadatan hanya menjadi informasi.
 */
export const QUEUE_DENSITY_LEVELS = {
  RENDAH: {
    id: 'rendah',
    label: 'Rendah',
    rule: '≤ 5 kendaraan',
    maxCount: 5,
    triggerDistanceMeters: 150,
    color: '#138052',
  },
  SEDANG: {
    id: 'sedang',
    label: 'Sedang',
    rule: '6–15 kendaraan',
    maxCount: 15,
    triggerDistanceMeters: 150,
    color: '#D99416',
  },
  TINGGI: {
    id: 'tinggi',
    label: 'Tinggi',
    rule: '> 15 kendaraan',
    maxCount: Infinity,
    triggerDistanceMeters: 150,
    color: '#D52B3A',
  },
};

/**
 * Menentukan tingkat kepadatan antrean & jarak trigger lampu hijau berdasarkan jumlah antrean
 */
export function getQueueDensityInfo(queueCount = 0) {
  if (queueCount <= QUEUE_DENSITY_LEVELS.RENDAH.maxCount) {
    return QUEUE_DENSITY_LEVELS.RENDAH;
  }
  if (queueCount <= QUEUE_DENSITY_LEVELS.SEDANG.maxCount) {
    return QUEUE_DENSITY_LEVELS.SEDANG;
  }
  return QUEUE_DENSITY_LEVELS.TINGGI;
}

/**
 * Jenis pasien ambulans untuk penentuan prioritas skenario multi-ambulans
 */
export const PATIENT_TYPES = {
  DARURAT: {
    id: 'darurat',
    label: 'Darurat',
    priority: 1,
    description: 'Pasien gawat darurat (prioritas utama)',
  },
  NON_DARURAT: {
    id: 'non-darurat',
    label: 'Non-Darurat',
    priority: 2,
    description: 'Pasien tidak darurat / rujukan biasa (prioritas sekunder)',
  },
};

export const SIMULATION_PARAMS = {
  vehicleSpeed: 70,           // px/s
  ambulanceSpeed: AMBULANCE_SPEED_MPS * PIXELS_PER_METER, // 40 km/jam -> ~16.67 px/s
  spawnRates: {
    Baseline: 0.18,           // kendaraan/detik per lajur
    Pagi: 0.55,
    Siang: 0.30,
    Sore: 0.50,
  },
  latencies: {
    detection: 0.6,           // Deteksi (s)
    firebaseWrite: 0.9,       // Tulis Firebase (s)
    backendValidate: 1.3,     // Validasi backend (s)
    serialSend: 1.6,          // Kirim serial (s)
    ackReceive: 1.7,          // Terima ACK (s)
  },
};


/**
 * ------------------------------------------------------------------
 * Akun, sesi, dan kontrak data ambulans (Mode Terhubung)
 * ------------------------------------------------------------------
 */

/** Role akun yang dikenali dasbor. Role dibaca dari custom claim Firebase `role`. */
export const ROLES = {
  OPERATOR: 'operator',
  AMBULANCE: 'ambulance',
};

/** Tiga identitas ambulans tetap. */
export const AMBULANCE_IDENTITIES = [
  { slot: 1, label: 'Ambulans 1' },
  { slot: 2, label: 'Ambulans 2' },
  { slot: 3, label: 'Ambulans 3' },
];

/** Ambang kesegaran data sesi ambulans (detik). Nilai ini perlu disepakati dengan tim Android. */
export const AMBULANCE_FRESHNESS = {
  staleSeconds: 5,      // timestamp tidak berubah > 5 s: data lama (aplikasi kirim tiap 1 s)
  expiredSeconds: 120,  // tidak berubah > 120 s: sesi dianggap kedaluwarsa
};

/** Waktu ideal bergerak konstan 40 km/jam: 5 m / 11,11 m/s = 0,45 s */
export const CHECKPOINT_STEP_METERS = 5;
export const IDEAL_SECONDS_PER_CHECKPOINT = CHECKPOINT_STEP_METERS / AMBULANCE_SPEED_MPS;

/**
 * Kontrak data Firebase untuk sesi ambulans.
 *
 * Jalur yang SUDAH ditulis aplikasi Android:
 *   /ambulance/sessions/{uid}/simulation
 *   /ambulance/sessions/{uid}/live
 *
 * Nama field di bawah adalah daftar alias yang dicoba berurutan oleh adapter
 * (src/lib/ambulanceSessions.js). Sesuaikan HANYA di sini setelah kontrak final
 * dengan tim Android. Jangan menambah listener di luar jalur yang disepakati.
 */
export const AMBULANCE_CONTRACT = {
  sessionsPath: 'ambulance/sessions',
  fields: {
    slot: ['ambulance_slot', 'ambulance_no', 'ambulance_id', 'slot'],
    label: ['ambulance_name', 'label', 'name'],
    patientType: ['patient_type', 'patientType', 'patient', 'jenis_pasien'],
    direction: ['approach_direction', 'approachDirection', 'direction', 'arah', 'approach'],
    targetLamp: ['target_traffic_light', 'targetTrafficLight', 'target_lamp', 'target_tl', 'lamp', 'target'],
    targetGroup: ['priority_group', 'controller_group', 'display_group', 'target_group', 'group'],
    simStatus: ['simulation_status', 'sim_status', 'status'],
    sessionStatus: ['session_status', 'status', 'state'],
    lat: ['lat', 'latitude'],
    lng: ['lng', 'lon', 'longitude'],
    distanceTraveled: ['distance_travelled_m', 'distance_traveled_m', 'distance_traveled', 'traveled_m'],
    distanceRemaining: ['distance_remaining_m', 'distance_to_intersection_m', 'distance_remaining', 'remaining_m'],
    speedKmh: ['speed_kmh', 'speed', 'speed_kph'],
    updatedAt: ['updated_at', 'timestamp', 'ts', 'last_update'],
    // Status PRIORITY yang ditulis backend ke simulation/*
    priorityRequestStatus: ['priority_request_status'],
    priorityGroup: ['priority_group'],
    priorityAckStatus: ['priority_ack_status'],
    priorityError: ['priority_error'],
    priorityRetryCount: ['priority_retry_count'],
    priorityReleaseStatus: ['priority_release_status'],
  },
  /**
   * Aplikasi menulis checkpoint ke ambulance/checkpoints/{uid}/cp_xxxxx.
   */
  checkpoints: {
    enabled: true,
    path: (uid) => `ambulance/checkpoints/${uid}`,
  },
  queue: {
    enabled: true,
    path: 'webcam_analysis/latest',
  },
  arbitration: { enabled: false, path: null }, // ambulans terpilih, urutan, alasan
};