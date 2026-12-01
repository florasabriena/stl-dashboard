import React from 'react';
import Icon from './Icons.jsx';
import { Chip, InfoRow, CardHeader, EmptyNote, Notice } from './ui.jsx';
import { SESSION_STATUS_LABEL } from '../lib/ambulanceSessions.js';
import { formatToWIB } from '../lib/liveData.js';
import { AMBULANCE_CONTRACT, QUEUE_DENSITY_LEVELS } from '../config/constants.js';

const STATUS_TONE = {
  active: 'green',
  arrived: 'blue',
  cancelled: 'amber',
  manual_finish: 'neutral',
  failed: 'red',
  unknown: 'neutral',
};

function FreshnessChip({ a }) {
  if (!a.hasSession) return null;
  if (a.sessionStatus !== 'active') return null;
  if (a.freshness === 'live') return <Chip tone="green" icon="wifi">Live</Chip>;
  if (a.freshness === 'stale')
    return <Chip tone="amber" icon="clock">Data lama {a.ageSeconds} dtk</Chip>;
  return <Chip tone="red" icon="wifiOff">Sesi kedaluwarsa</Chip>;
}

function PatientChip({ type }) {
  if (type === 'darurat') return <Chip tone="red">Darurat</Chip>;
  if (type === 'non-darurat') return <Chip tone="amber">Non-Darurat</Chip>;
  return <Chip tone="neutral">Pasien tidak diketahui</Chip>;
}

const fmtM = (v) => (v == null ? '-' : `${v.toFixed(1)} m`);
const fmtKmh = (v) => (v == null ? '-' : `${v.toFixed(0)} km/jam`);
const fmtTime = (ms) => (ms ? formatToWIB(new Date(ms).toISOString()) : '-');

function AmbulanceCard({ a, liveEsp32Status = null }) {
  const dim = !a.hasSession || a.accountDisabled;
  const showLive = a.hasSession && a.sessionStatus === 'active' && a.freshness === 'live';
  const espPriorityConfirmed = !!(
    liveEsp32Status?.priority_active &&
    a.targetGroup &&
    liveEsp32Status?.priority_group === a.targetGroup &&
    (liveEsp32Status?.priority_hold || liveEsp32Status?.condition === 'HIJAU')
  );
  return (
    <div className={`rounded-2xl border border-border-line p-4 ${dim ? 'bg-surface-2/60' : 'bg-surface'}`}>
      <div className="flex items-start justify-between gap-2 mb-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <span
            className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 ${showLive ? 'bg-accent-tint text-accent' : 'bg-surface-2 text-text-muted'
              }`}
          >
            <Icon name="ambulance" size={19} />
          </span>
          <div className="min-w-0">
            <div className="text-sm font-bold text-text-main">{a.label}</div>
            <div className="text-[11px] text-text-muted tabular-nums truncate">
              {a.uid ? `UID ${a.uid}` : 'Belum terhubung ke akun'}
            </div>
          </div>
        </div>
        <div className="flex flex-wrap justify-end gap-1.5">
          {a.accountDisabled && <Chip tone="red" icon="power">Akun nonaktif</Chip>}
          {a.hasSession ? (
            <Chip tone={STATUS_TONE[a.sessionStatus]}>{SESSION_STATUS_LABEL[a.sessionStatus]}</Chip>
          ) : (
            <Chip tone="neutral">Belum ada sesi</Chip>
          )}
        </div>
      </div>

      {a.hasSession ? (
        <>
          <div className="flex flex-wrap gap-1.5 mb-2">
            <PatientChip type={a.patientType} />
            <FreshnessChip a={a} />
            {a.sessionStatus === 'active' && (
              espPriorityConfirmed ? (
                <Chip tone="green" icon="check">Prioritas ESP32 Aktif (Grup {a.targetGroup})</Chip>
              ) : (
                <Chip tone="amber" icon="clock">Menunggu Prioritas ESP32</Chip>
              )
            )}
            {a.duplicates > 0 && (
              <Chip tone="amber" icon="alert">{a.duplicates + 1} sesi pada identitas ini</Chip>
            )}
          </div>
          <div className="divide-y divide-border-line/60">
            <InfoRow label="Arah kedatangan">{a.direction || '-'}</InfoRow>
            <InfoRow label="Target lampu">
              {a.targetLamp || '-'}
              {a.targetGroup ? ` (${a.targetGroup})` : ''}
            </InfoRow>
            <InfoRow label="Jarak ke persimpangan" emphasize>{fmtM(a.distanceRemaining)}</InfoRow>
            <InfoRow label="Jarak ditempuh">{fmtM(a.distanceTraveled)}</InfoRow>
            <InfoRow label="Status prioritas">
              {a.isWaiting ? 'Menunggu hijau · ' : ''}
              {a.priority?.requestStatus || '-'}
              {a.priority?.retryCount ? ` (retry ${a.priority.retryCount}x)` : ''}
              {a.priority?.releaseStatus ? ` · release ${a.priority.releaseStatus}` : ''}
            </InfoRow>
            <InfoRow label="Kecepatan">{fmtKmh(a.speedKmh)}</InfoRow>
            {a.simStatus && <InfoRow label="Status simulasi Android">{a.simStatus}</InfoRow>}
            <InfoRow label="Status ESP32">
              {a.sessionStatus === 'arrived'
                ? 'Selesai (RELEASE)'
                : espPriorityConfirmed
                  ? `Hijau Prioritas · Grup ${a.targetGroup}`
                  : `Menunggu konfirmasi ESP32${a.targetGroup ? ` (Grup ${a.targetGroup})` : ''}`}
            </InfoRow>
            <InfoRow label="Data terakhir">
              {a.updatedAtMs ? `${fmtTime(a.updatedAtMs)} WIB` : 'tanpa timestamp'}
            </InfoRow>
          </div>
          {!a.direction && (
            <p className="text-[11px] text-warning mt-2">
              Arah tidak dikenali dari data sesi, sehingga ambulans tidak digambar di persimpangan.
            </p>
          )}
        </>
      ) : (
        <p className="text-xs text-text-muted">
          Menunggu sesi dari aplikasi Android. Ambulans akan muncul di persimpangan saat sesi dimulai.
        </p>
      )}
    </div>
  );
}

function PriorityAndQueue({ liveEsp32Status = null, webcamAnalysis = null }) {
  const arbitration = AMBULANCE_CONTRACT.arbitration.enabled;
  const queueEnabled = AMBULANCE_CONTRACT.queue.enabled;
  const espPriorityActive = !!liveEsp32Status?.priority_active;
  const espPriorityGroup = liveEsp32Status?.priority_group || '-';
  const espPriorityHold = !!liveEsp32Status?.priority_hold;
  const densityLabel = webcamAnalysis?.density_label || 'Rendah';
  const avgVehicles = webcamAnalysis?.density_count_average ?? webcamAnalysis?.total_vehicles ?? 0;

  return (
    <div className="rounded-3xl border border-border-line bg-surface p-5">
      <CardHeader
        title="Antrean prioritas dan kepadatan"
        subtitle="Keputusan prioritas dan perintah lampu tetap milik Python Backend dan firmware"
        right={<Chip tone="neutral" icon="lock">Baca saja</Chip>}
      />
      <div className="flex flex-col gap-3">
        {espPriorityActive ? (
          <Notice tone="green" icon="check">
            ESP32 sedang menjalankan <strong>PRIORITAS Grup {espPriorityGroup}</strong>
            {espPriorityHold ? ' (HIJAU PRIORITAS / GREEN HOLD aktif).' : ' (transisi menuju hijau prioritas).'}
          </Notice>
        ) : !arbitration && (
          <Notice tone="blue" icon="info">
            ESP32 berada pada siklus normal. Saat ambulans bergerak dan masuk jarak trigger, Python Backend akan mengirim perintah PRIORITY ke ESP32.
          </Notice>
        )}
        {queueEnabled && webcamAnalysis ? (
          <Notice tone={densityLabel === 'Tinggi' ? 'red' : densityLabel === 'Sedang' ? 'amber' : 'green'} icon="info">
            Kepadatan aktual ({webcamAnalysis.source_name || 'Webcam/CCTV'}): <strong>{densityLabel}</strong> ({avgVehicles} kend. rata-rata · status: {webcamAnalysis.status}).
          </Notice>
        ) : (
          <Notice tone="blue" icon="info">
            Menunggu data analisis kepadatan kendaraan dari Firebase (/webcam_analysis/latest).
          </Notice>
        )}
        <div>
          <div className="text-xs font-semibold text-text-muted mb-2">Aturan referensi jarak trigger hijau</div>
          <div className="grid grid-cols-3 gap-2">
            {Object.values(QUEUE_DENSITY_LEVELS).map((lvl) => (
              <div key={lvl.id} className="rounded-2xl bg-surface-2 p-3 text-center">
                <div className="text-[11px] font-semibold text-text-muted">{lvl.label}</div>
                <div className="text-lg font-extrabold text-text-main tabular-nums">{lvl.triggerDistanceMeters} m</div>
                <div className="text-[10px] text-text-muted">{lvl.rule}</div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

/**
 * Panel pemantauan tiga ambulans dari Firebase (Mode Terhubung). Baca saja.
 */
export default function LiveAmbulancePanel({
  sessions,
  liveEsp32Status = null,
  webcamAnalysis = null,
}) {
  const { status, errorCode, slots, unidentified, lastUpdateMs } = sessions;
  const activeCount = slots.filter((s) => s.hasSession && s.sessionStatus === 'active').length;

  return (
    <>
      <div className="rounded-3xl border border-border-line bg-surface p-5">
        <CardHeader
          title="Ambulans dari aplikasi Android"
          subtitle="Sumber: Firebase /ambulance/sessions"
          right={
            <>
              <Chip tone="blue" icon="database">Firebase</Chip>
              <Chip tone="neutral" icon="clock">
                {lastUpdateMs ? `Diperbarui ${fmtTime(lastUpdateMs)} WIB` : 'Belum ada pembaruan'}
              </Chip>
            </>
          }
        />

        {status === 'connecting' && (
          <p className="text-xs text-text-muted mb-3">Menghubungkan ke sesi ambulans...</p>
        )}
        {status === 'error' && (
          <div className="mb-3">
            <Notice tone="red" icon="alert">
              {errorCode === 'PERMISSION_DENIED'
                ? 'Akses baca sesi ambulans ditolak. Pastikan akun berrole operator dan aturan RTDB mengizinkan operator membaca /ambulance/sessions.'
                : 'Gagal membaca sesi ambulans dari Firebase. Periksa koneksi lalu muat ulang halaman.'}
            </Notice>
          </div>
        )}
        {status === 'ready' && activeCount === 0 && (
          <div className="mb-3">
            <EmptyNote icon="ambulance">
              Tidak ada sesi ambulans aktif. Mulai sesi dari aplikasi Android untuk memantaunya di sini.
            </EmptyNote>
          </div>
        )}

        <div className="flex flex-col gap-3">
          {slots.map((a) => (
            <AmbulanceCard key={a.slot} a={a} liveEsp32Status={liveEsp32Status} />
          ))}
        </div>

        {unidentified.length > 0 && (
          <div className="mt-3">
            <Notice tone="amber" icon="alert">
              {unidentified.length} sesi tidak dapat dicocokkan ke Ambulans 1, 2, atau 3 dan tidak
              ditampilkan di persimpangan (UID: {unidentified.map((u) => u.uid).join(', ')}).
            </Notice>
          </div>
        )}
      </div>
      <PriorityAndQueue liveEsp32Status={liveEsp32Status} webcamAnalysis={webcamAnalysis} />
    </>
  );
}
