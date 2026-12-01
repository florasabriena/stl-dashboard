import React, { useMemo, useState } from 'react';
import { Chip, CardHeader, EmptyNote } from './ui.jsx';
import {
  AMBULANCE_IDENTITIES,
  AMBULANCE_SPEED_KMH,
  AMBULANCE_CONTRACT,
  IDEAL_SECONDS_PER_CHECKPOINT,
} from '../config/constants.js';

const IDEAL = IDEAL_SECONDS_PER_CHECKPOINT; // 0,45 dtk per 5 m pada 40 km/jam
const WAIT_FACTOR = 2; // interval > 2x ideal dianggap menunggu/berhenti bila tidak ada penanda dari sumber

const f2 = (v) => (v == null ? '-' : v.toFixed(2));
const sign = (v) => (v >= 0 ? '+' : '');

/**
 * Tabel catatan waktu per 5 meter.
 * - Mode Simulasi: dari state lokal browser; dapat dibersihkan.
 * - Mode Terhubung: dari node checkpoint Firebase (belum disepakati); tidak dapat dihapus dari dasbor.
 */
export default function CheckpointPanel({
  mode,
  movementLogs = [],
  onClearMovementLogs,
  slots = [],
  checkpoints = { available: false, rowsByUid: {} },
}) {
  const isLive = mode === 'terhubung';
  const [filter, setFilter] = useState('all');

  const rows = useMemo(() => {
    if (!isLive) {
      return movementLogs.map((r) => ({
        id: r.id,
        owner: r.ambulanceLabel,
        sub: `${r.direction}, ${r.patientType === 'darurat' ? 'Darurat' : 'Non-Darurat'}`,
        segment: r.segmentLabel,
        intervalS: r.deltaSeconds,
        cumulativeS: r.cumulativeSeconds ?? null,
        speedKmh: r.speedKmh ?? null,
        waiting: r.deltaSeconds > IDEAL * WAIT_FACTOR,
        deltaIdealS: r.deltaSeconds - IDEAL,
        sortKey: r.cumulativeSeconds ?? 0,
        ownerKey: r.ambulanceLabel,
      }));
    }
    const out = [];
    for (const s of slots) {
      const list = checkpoints.rowsByUid[s.uid] || [];
      for (const r of list) {
        out.push({
          id: r.id,
          owner: s.label,
          sub: null,
          segment: r.segment,
          intervalS: r.intervalS,
          cumulativeS: r.cumulativeS,
          speedKmh: r.speedKmh,
          waiting: r.waiting || (r.intervalS != null && r.intervalS > IDEAL * WAIT_FACTOR),
          deltaIdealS: r.deltaIdealS,
          sortKey: r.atMs ?? r.cumulativeS ?? 0,
          ownerKey: s.label,
        });
      }
    }
    return out;
  }, [isLive, movementLogs, slots, checkpoints]);

  // Pilihan filter: tiga identitas tetap (live) atau label yang ada di log (simulasi)
  const filterOptions = useMemo(() => {
    const labels = isLive
      ? AMBULANCE_IDENTITIES.map((i) => i.label)
      : [...new Set(movementLogs.map((r) => r.ambulanceLabel))];
    return [{ key: 'all', label: 'Semua' }, ...labels.map((l) => ({ key: l, label: l }))];
  }, [isLive, movementLogs]);

  // Urut berdasarkan waktu checkpoint terbaru, lalu identitas ambulans
  const visible = useMemo(() => {
    const filtered = filter === 'all' ? rows : rows.filter((r) => r.ownerKey === filter);
    return [...filtered]
      .sort((a, b) => b.sortKey - a.sortKey || a.owner.localeCompare(b.owner))
      .slice(0, 60);
  }, [rows, filter]);

  const unavailable = isLive && !AMBULANCE_CONTRACT.checkpoints.enabled;
  const activeFilter = filterOptions.some((o) => o.key === filter) ? filter : 'all';

  return (
    <div className="rounded-3xl border border-border-line bg-surface p-5">
      <CardHeader
        title="Catatan waktu perpindahan per 5 meter"
        subtitle={`Target ${AMBULANCE_SPEED_KMH} km/jam, ideal ${IDEAL.toFixed(2).replace('.', ',')} dtk per 5 m`}
        right={
          isLive ? (
            <Chip tone="blue" icon="database">Firebase</Chip>
          ) : (
            <>
              <Chip tone="blue">Simulasi lokal</Chip>
              {movementLogs.length > 0 && onClearMovementLogs && (
                <button
                  type="button"
                  onClick={onClearMovementLogs}
                  className="h-7 px-3 rounded-full text-xs font-semibold text-text-main border border-border-line bg-surface hover:bg-surface-2 cursor-pointer"
                >
                  Bersihkan log simulasi
                </button>
              )}
            </>
          )
        }
      />

      {/* Filter per ambulans */}
      <div className="flex flex-wrap gap-1 p-1 rounded-full bg-surface-2 mb-3 w-fit max-w-full" role="tablist" aria-label="Filter ambulans">
        {filterOptions.map((o) => (
          <button
            key={o.key}
            type="button"
            role="tab"
            aria-selected={activeFilter === o.key}
            onClick={() => setFilter(o.key)}
            className={`h-8 px-3.5 rounded-full text-xs font-semibold cursor-pointer transition-colors ${
              activeFilter === o.key ? 'bg-accent text-white' : 'text-text-main/80 hover:text-text-main'
            }`}
          >
            {o.label}
          </button>
        ))}
      </div>

      {unavailable ? (
        <EmptyNote icon="database">
          Data checkpoint Android belum tersedia. Node Firebase untuk catatan per 5 meter belum
          disepakati, jadi tabel ini belum memasang listener. Tabel simulasi tetap ada di Mode Simulasi.
        </EmptyNote>
      ) : visible.length === 0 ? (
        <EmptyNote icon="route">
          {isLive
            ? 'Belum ada catatan checkpoint dari ambulans.'
            : 'Belum ada catatan pergerakan. Panggil ambulans untuk merekam waktu perpindahan tiap 5 meter.'}
        </EmptyNote>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse min-w-[560px]">
            <thead>
              <tr className="text-text-muted border-b border-border-line">
                <th className="py-2 px-2 font-semibold">Ambulans</th>
                <th className="py-2 px-2 font-semibold">Segmen</th>
                <th className="py-2 px-2 font-semibold">Interval</th>
                <th className="py-2 px-2 font-semibold">Kumulatif</th>
                <th className="py-2 px-2 font-semibold">Kecepatan</th>
                <th className="py-2 px-2 font-semibold">Selisih ideal</th>
                <th className="py-2 px-2 font-semibold">Gerak</th>
              </tr>
            </thead>
            <tbody>
              {visible.map((r) => (
                <tr key={r.id} className="border-b border-border-line/50 last:border-0 tabular-nums">
                  <td className="py-2 px-2 font-semibold text-text-main">
                    {r.owner}
                    {r.sub && <div className="text-[10px] font-medium text-text-muted">{r.sub}</div>}
                  </td>
                  <td className="py-2 px-2 text-text-main">{r.segment}</td>
                  <td className="py-2 px-2 font-bold text-text-main">{f2(r.intervalS)} dtk</td>
                  <td className="py-2 px-2 text-text-muted">{r.cumulativeS == null ? '-' : `${f2(r.cumulativeS)} dtk`}</td>
                  <td className="py-2 px-2 text-text-muted">{r.speedKmh == null ? '-' : `${r.speedKmh.toFixed(0)} km/jam`}</td>
                  <td className={`py-2 px-2 ${r.deltaIdealS != null && Math.abs(r.deltaIdealS) <= 0.05 ? 'text-text-muted' : 'text-warning'}`}>
                    {r.deltaIdealS == null ? '-' : `${sign(r.deltaIdealS)}${r.deltaIdealS.toFixed(2)} dtk`}
                  </td>
                  <td className="py-2 px-2">
                    {r.waiting ? <Chip tone="amber" icon="clock">Menunggu</Chip> : <Chip tone="green" icon="route">Bergerak</Chip>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {isLive && !unavailable && (
        <p className="text-[11px] text-text-muted mt-3">
          Data Firebase tidak dapat dihapus dari dasbor. Pembaruan berulang tidak menggandakan baris.
        </p>
      )}
    </div>
  );
}
