import React from 'react';

/**
 * PipelineBar
 * Menampilkan lima tahap jalur data prioritas ambulans (simulasi).
 * Catatan penting:
 * - Tidak ada tampilan prioritas ambulans di mode Terhubung (FR-06 & firebase-schema.md).
 * - Di mode Terhubung, panel ini menginformasikan bahwa prioritas ambulans hanya aktif di mode simulasi.
 */
export default function PipelineBar({
  activeStep = 0,
  isPriorityActive = false,
  mode = 'simulasi',
  liveEsp32Status = null,
  liveAmbulances = [],
}) {
  const isConnectedMode = mode === 'terhubung';

  if (isConnectedMode) {
    const hasSession = liveAmbulances.length > 0;
    const espPriority = !!liveEsp32Status?.priority_active;
    const espHold = !!liveEsp32Status?.priority_hold;
    const activeAmbulance = liveAmbulances.find((a) => !a.passed) || liveAmbulances[0];
    const reqSubmitted =
      activeAmbulance?.priorityRequestStatus === 'submitted' ||
      activeAmbulance?.priorityRequestStatus === 'queued';

    const connectedStep = espHold
      ? 5
      : espPriority
        ? 4
        : reqSubmitted
          ? 3
          : hasSession
            ? 2
            : 0;

    const connectedStages = [
      { id: 1, label: '1. Android', desc: 'GPS /ambulance' },
      { id: 2, label: '2. Firebase', desc: 'Sesi & Jarak' },
      { id: 3, label: '3. Backend', desc: 'PRIORITY / RELEASE' },
      { id: 4, label: '4. ESP32', desc: `Grup ${liveEsp32Status?.priority_group || '-'}` },
      { id: 5, label: '5. Green Hold', desc: espHold ? 'HIJAU PRIORITAS' : 'Siap' },
    ];

    return (
      <div className="rounded-3xl border border-border-line bg-surface p-4">
        <div className="flex items-center justify-between mb-3 border-b border-border-line pb-2">
          <h3 className="text-[15px] font-bold text-text-main">
            Jalur Data Sistem (Live Firebase)
          </h3>
          <span className="text-[10px] text-success bg-success/10 border border-success/30 px-2 py-0.5 rounded-full font-medium">
            Read-Only · Terhubung
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
          {connectedStages.map((stage) => {
            const isActive = connectedStep >= stage.id;
            const isCurrent = connectedStep === stage.id;

            return (
              <div
                key={stage.id}
                className={`rounded-2xl p-2.5 border text-center transition-all ${
                  isCurrent
                    ? 'border-success bg-success/20 ring-1 ring-success'
                    : isActive
                      ? 'border-success/40 bg-success/10'
                      : 'border-border-line bg-surface-2 opacity-50'
                }`}
              >
                <div
                  className={`text-xs font-bold mb-0.5 ${
                    isActive ? 'text-success' : 'text-text-main'
                  }`}
                >
                  {stage.label}
                </div>
                <div className="text-[10px] text-text-muted truncate">
                  {stage.desc}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  const stages = [
    { id: 1, label: '1. Deteksi', desc: 'YOLOv8n / Pilihan Arah' },
    { id: 2, label: '2. Firebase', desc: 'Tulis /commands' },
    { id: 3, label: '3. Backend', desc: 'Validasi & Serial' },
    { id: 4, label: '4. ESP32', desc: 'FSM & 9 GPIO LED' },
    { id: 5, label: '5. Respons', desc: 'ACK & DONE' },
  ];

  return (
    <div className="rounded-3xl border border-border-line bg-surface p-4">
      <div className="flex items-center justify-between mb-3 border-b border-border-line pb-2">
        <h3 className="text-[15px] font-bold text-text-main">
          Jalur Data Prioritas Ambulans (Simulasi)
        </h3>
        <span className="text-[10px] text-warning bg-warning/10 border border-warning/30 px-2 py-0.5 rounded-full font-medium">
          Hanya Mode Simulasi
        </span>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
        {stages.map((stage) => {
          const isActive = isPriorityActive && activeStep >= stage.id;
          const isCurrent = isPriorityActive && activeStep === stage.id;

          return (
            <div
              key={stage.id}
              className={`rounded-2xl p-2.5 border text-center transition-all ${
                isCurrent
                  ? 'border-accent bg-accent/20 ring-1 ring-accent'
                  : isActive
                  ? 'border-accent/40 bg-accent/10'
                  : 'border-border-line bg-surface-2 opacity-50'
              }`}
            >
              <div
                className={`text-xs font-bold mb-0.5 ${
                  isActive ? 'text-accent' : 'text-text-main'
                }`}
              >
                {stage.label}
              </div>
              <div className="text-[10px] text-text-muted truncate">
                {stage.desc}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}