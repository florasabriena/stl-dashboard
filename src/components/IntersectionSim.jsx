import React, { useRef, useEffect, useState, useCallback } from 'react';
import {
  LAMP_GROUPS,
  TL_HEAD_TO_GROUP,
  DIRECTION_TO_PHASE,
  SIMULATION_PARAMS,
  AMBULANCE_SPEED_KMH,
  PIXELS_PER_METER,
  AMBULANCE_SPAWN_DISTANCE_METERS,
  QUEUE_DENSITY_LEVELS,
  getQueueDensityInfo,
} from '../config/constants.js';
import { getLampColors } from '../lib/fsm.js';

/**
 * IntersectionSim
 * Simulasi grafis persimpangan jalan Rawamangun menggunakan Canvas 2D (rasio 1:1).
 * Karakteristik persimpangan (PRD 6, 8.2, 10):
 * - Utara & Selatan: 2 lajur per arah (lurus dan belok kanan)
 * - Timur & Barat: 1 lajur per arah
 * - Lalu lintas lajur kiri (kiri jalan di Indonesia)
 * - 6 Kepala lampu:
 *     TL1 & TL2 -> Grup TLA
 *     TL5 & TL6 -> Grup TLB
 *     TL3 & TL4 -> Grup TLC
 * - Animasi kendaraan berhenti pada merah/kuning, jalan pada hijau
 * - Panggilan ambulans dengan lampu darurat merah/biru berkedip dan lingkaran berdenyut
 */
export default function IntersectionSim({
  fsmState,
  mode = 'simulasi',
  liveEsp32Status = null,
  simSpeed = 1,
  isPaused = false,
  trafficScenario = 'Baseline',
  resetVersion = 0,
  activeAmbulances = [],
  liveAmbulances = [],
  webcamAnalysis = null,
  prioritizedAmbulanceId = null,
  queueCount = 0,
  queueDensityInfo = QUEUE_DENSITY_LEVELS.RENDAH,
  onQueueCountChange,
  onAmbulancePassed,
  onAmbulanceTelemetry,
  onFiveMeterCheckpoint,
  onAmbulanceExited,
  onVehiclePassed,
  onOpenControlPanel,
}) {
  const canvasRef = useRef(null);

  // Status internal kendaraan & multi-ambulans
  const vehiclesRef = useRef([]);
  const lastSpawnTimeRef = useRef(0);
  const ambulancesRef = useRef([]);
  const lastTelemetrySyncRef = useRef(0);
  const lastReportedQueueRef = useRef(-1);
  const liveRenderRef = useRef({}); // uid -> { dist, lastMs }  (halus visual Mode Terhubung)

  // Reset kendaraan dan ambulans saat resetVersion bertambah dari Panel Kontrol
  useEffect(() => {
    if (resetVersion > 0) {
      vehiclesRef.current = [];
      ambulancesRef.current = [];
      lastReportedQueueRef.current = -1;
    }
  }, [resetVersion]);

  // Ref untuk menyimpan props terbaru agar canvas animation loop selalu membaca data ter-update
  const propsRef = useRef({});
  propsRef.current = {
    mode,
    liveEsp32Status,
    fsmState,
    isPaused,
    simSpeed,
    trafficScenario,
    queueDensityInfo,
    prioritizedAmbulanceId,
    liveAmbulances,
    webcamAnalysis,
  };

  // Sinkronisasi daftar multi-ambulans dari props
  useEffect(() => {
    const activeIds = new Set(activeAmbulances.map((a) => a.requestId));

    // Hapus ambulans yang dibatalkan dari canvas
    ambulancesRef.current = ambulancesRef.current.filter((a) =>
      activeIds.has(a.requestId)
    );

    // Tambahkan ambulans baru yang belum ada di canvas
    const spawnOffsetPx = AMBULANCE_SPAWN_DISTANCE_METERS * PIXELS_PER_METER; // 155m = 232.5px
    for (const ambProp of activeAmbulances) {
      const exists = ambulancesRef.current.some(
        (a) => a.requestId === ambProp.requestId
      );
      if (exists) continue;

      const dir = ambProp.direction;
      const lamp = ambProp.targetLamp;
      let startX = 0, startY = 0, vx = 0, vy = 0, angle = 0, laneId = '';
      let isTurningRight = false, turnState = 'none';

      if (dir === 'Utara') {
        const isRightTurn = lamp === 'TL5';
        startX = isRightTurn ? 271 : 322;
        startY = 230 - spawnOffsetPx;
        vx = 0;
        vy = SIMULATION_PARAMS.ambulanceSpeed;
        angle = Math.PI / 2;
        laneId = isRightTurn ? 'N2' : 'N1';
        isTurningRight = isRightTurn;
        turnState = isRightTurn ? 'approaching' : 'none';
      } else if (dir === 'Selatan') {
        const isRightTurn = lamp === 'TL6';
        startX = isRightTurn ? 428 : 377;
        startY = 470 + spawnOffsetPx;
        vx = 0;
        vy = -SIMULATION_PARAMS.ambulanceSpeed;
        angle = -Math.PI / 2;
        laneId = isRightTurn ? 'S2' : 'S1';
        isTurningRight = isRightTurn;
        turnState = isRightTurn ? 'approaching' : 'none';
      } else if (dir === 'Timur') {
        startX = 455 + spawnOffsetPx;
        startY = 304;
        vx = -SIMULATION_PARAMS.ambulanceSpeed;
        vy = 0;
        angle = Math.PI;
        laneId = 'E1';
      } else if (dir === 'Barat') {
        startX = 245 - spawnOffsetPx;
        startY = 396;
        vx = SIMULATION_PARAMS.ambulanceSpeed;
        vy = 0;
        angle = 0;
        laneId = 'W1';
      }

      ambulancesRef.current.push({
        id: ambProp.requestId,
        requestId: ambProp.requestId,
        label: ambProp.label || 'AMB',
        direction: dir,
        targetLamp: lamp || null,
        patientType: ambProp.patientType || 'darurat',
        priorityLevel: ambProp.priorityLevel || 1,
        laneId,
        x: startX,
        y: startY,
        vx,
        vy,
        angle,
        length: 40,
        width: 20,
        inIntersection: false,
        passed: false,
        isTurningRight,
        turnState,
        turnProgress: 0,
        flashTimer: 0,
        distanceTraveled: 0,
        lastLoggedMeters: 0,
        elapsedSimSeconds: 0,
        lastCheckpointTime: 0,
        currentSpeedKmh: AMBULANCE_SPEED_KMH,
        distanceToStopLine: AMBULANCE_SPAWN_DISTANCE_METERS,
      });
    }
  }, [activeAmbulances]);

  // Main canvas animation loop
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    let animationFrameId;
    let lastTimestamp = performance.now();

    const render = (now) => {
      const { isPaused: paused, simSpeed: speed } = propsRef.current;
      const dt = Math.min((now - lastTimestamp) / 1000, 0.1) * (paused ? 0 : speed);
      lastTimestamp = now;

      // Update simulasi kendaraan jika tidak pause
      if (!paused && dt > 0) {
        updateSimulation(dt, now);
      }

      // Gambar keseluruhan canvas
      drawScene(ctx);

      animationFrameId = requestAnimationFrame(render);
    };

    animationFrameId = requestAnimationFrame(render);
    return () => cancelAnimationFrame(animationFrameId);
  }, []);

  // Helper hitung jarak ke garis henti (meter)
  const computeDistanceToStopLineMeters = (amb) => {
    let px = 0;
    if (amb.direction === 'Utara') px = 230 - amb.y;
    else if (amb.direction === 'Selatan') px = amb.y - 470;
    else if (amb.direction === 'Timur') px = amb.x - 455;
    else if (amb.direction === 'Barat') px = 245 - amb.x;
    return Math.max(0, px / PIXELS_PER_METER);
  };

  // Helper menentukan lajur kanvas dari data ambulans Android & status ESP32 pada Mode Terhubung
  const resolveConnectedAmbulanceLanes = (liveAmbs = [], esp32 = null) => {
    const TL_TO_LANE = { TL1: 'S1', TL2: 'N1', TL3: 'E1', TL4: 'W1', TL5: 'N2', TL6: 'S2' };
    const lanes = new Set();
    for (const a of liveAmbs) {
      if (a.sessionStatus !== 'active') continue;
      if (a.targetLamp && TL_TO_LANE[a.targetLamp]) {
        lanes.add(TL_TO_LANE[a.targetLamp]);
      } else if (a.direction === 'Utara') {
        lanes.add(a.targetGroup === 'B' ? 'N2' : 'N1');
      } else if (a.direction === 'Selatan') {
        lanes.add(a.targetGroup === 'B' ? 'S2' : 'S1');
      } else if (a.direction === 'Timur') {
        lanes.add('E1');
      } else if (a.direction === 'Barat') {
        lanes.add('W1');
      }
    }
    if (lanes.size === 0 && esp32?.priority_group) {
      if (esp32.priority_group === 'A') {
        lanes.add('N1');
        lanes.add('S1');
      } else if (esp32.priority_group === 'B') {
        lanes.add('N2');
        lanes.add('S2');
      } else if (esp32.priority_group === 'C') {
        lanes.add('E1');
        lanes.add('W1');
      }
    }
    return [...lanes];
  };

  // Sinkronkan jumlah kendaraan pada lajur ambulans dengan jumlah ROI (/webcam_analysis/latest) saat Mode Prioritas
  const syncLaneToRoiCount = (laneId, roiCount) => {
    const approaching = vehiclesRef.current.filter((v) => v.laneId === laneId && !v.inIntersection);
    if (approaching.length > roiCount) {
      // Hapus kelebihan kendaraan dari barisan paling belakang (terjauh dari garis henti)
      const sorted = [...approaching].sort((a, b) => {
        if (laneId === 'N1' || laneId === 'N2') return b.y - a.y;
        if (laneId === 'S1' || laneId === 'S2') return a.y - b.y;
        if (laneId === 'E1') return a.x - b.x;
        return b.x - a.x;
      });
      const keepIds = new Set(sorted.slice(0, roiCount).map((v) => v.id));
      vehiclesRef.current = vehiclesRef.current.filter(
        (v) => v.laneId !== laneId || v.inIntersection || keepIds.has(v.id)
      );
    } else if (approaching.length < roiCount) {
      const needed = Math.min(roiCount - approaching.length, 20);
      for (let i = 0; i < needed; i++) {
        spawnVehicleInLane(laneId, true, (approaching.length + i) * 42);
      }
    }
  };

  // Update posisi kendaraan & multi-ambulans
  const updateSimulation = (dt, nowMs = performance.now()) => {
    const {
      mode: currentMode,
      liveEsp32Status: currentEsp32,
      fsmState: currentFsm,
      trafficScenario: currentScenario,
      liveAmbulances: currentLiveAmbs,
      webcamAnalysis: currentWebcam,
    } = propsRef.current;
    const currentStateCode =
      currentMode === 'terhubung'
        ? currentEsp32?.state || 'UNKNOWN'
        : currentFsm
          ? currentFsm.stateCode
          : 'STARTUP_ALL_RED';
    const lampColors = getLampColors(currentStateCode);
    const spawnRate = SIMULATION_PARAMS.spawnRates[currentScenario] || 0.18;

    if (currentMode === 'terhubung') {
      ambulancesRef.current = [];
      const isPriorityMode = !!(currentEsp32?.priorityActive || currentEsp32?.priority_active);
      const allLanes = ['N1', 'N2', 'S1', 'S2', 'E1', 'W1'];

      if (isPriorityMode) {
        const ambLanes = resolveConnectedAmbulanceLanes(currentLiveAmbs, currentEsp32);
        const roiCount = Math.max(
          0,
          Number(currentWebcam?.total_vehicles ?? currentWebcam?.density_count_average ?? 0)
        );
        for (const ambLane of ambLanes) {
          syncLaneToRoiCount(ambLane, roiCount);
        }
        const otherLanes = allLanes.filter((l) => !ambLanes.includes(l));
        lastSpawnTimeRef.current += dt;
        if (lastSpawnTimeRef.current >= 1 / Math.max(spawnRate, 0.45) && otherLanes.length > 0) {
          lastSpawnTimeRef.current = 0;
          trySpawnVehicle(otherLanes);
        }
      } else {
        // Mode Terhubung normal: terus munculkan mobil berjalan di semua jalur
        lastSpawnTimeRef.current += dt;
        if (lastSpawnTimeRef.current >= 1 / Math.max(spawnRate, 0.55)) {
          lastSpawnTimeRef.current = 0;
          trySpawnVehicle(allLanes);
        }
      }
    } else {
      // Mode Simulasi: spawn kendaraan acak
      lastSpawnTimeRef.current += dt;
      if (lastSpawnTimeRef.current >= 1 / spawnRate) {
        lastSpawnTimeRef.current = 0;
        trySpawnVehicle();
      }
    }

    // Update multi-ambulans (kecepatan 40 km/jam = ~16.67 px/s)
    const remainingAmbs = [];
    const exitedIds = [];

    for (const amb of ambulancesRef.current) {
      const flashSpeed = amb.patientType === 'darurat' ? 7 : 3;
      amb.flashTimer = (amb.flashTimer || 0) + dt * flashSpeed;
      amb.elapsedSimSeconds += dt;

      const canAmbMove = checkCanMove(amb, lampColors, true);
      if (canAmbMove) {
        const stepPx = SIMULATION_PARAMS.ambulanceSpeed * dt;
        const AMB_TURN_RADIUS = 42;
        const AMB_TURN_RATE = SIMULATION_PARAMS.ambulanceSpeed / AMB_TURN_RADIUS;

        if (amb.isTurningRight) {
          if (amb.turnState === 'approaching') {
            if (amb.laneId === 'N2') {
              amb.y += stepPx;
              if (amb.y >= 262) {
                const excess = amb.y - 262;
                amb.turnState = 'turning';
                amb.turnProgress = excess / AMB_TURN_RADIUS;
                amb.angle = Math.PI / 2 + amb.turnProgress;
                amb.x = 229 + AMB_TURN_RADIUS * Math.cos(amb.turnProgress);
                amb.y = 262 + AMB_TURN_RADIUS * Math.sin(amb.turnProgress);
              }
            } else if (amb.laneId === 'S2') {
              amb.y -= stepPx;
              if (amb.y <= 438) {
                const excess = 438 - amb.y;
                amb.turnState = 'turning';
                amb.turnProgress = excess / AMB_TURN_RADIUS;
                amb.angle = -Math.PI / 2 + amb.turnProgress;
                amb.x = 470 - AMB_TURN_RADIUS * Math.cos(amb.turnProgress);
                amb.y = 438 - AMB_TURN_RADIUS * Math.sin(amb.turnProgress);
              }
            }
          } else if (amb.turnState === 'turning') {
            amb.turnProgress += AMB_TURN_RATE * dt;
            if (amb.turnProgress >= Math.PI / 2) {
              const excessDist = (amb.turnProgress - Math.PI / 2) * AMB_TURN_RADIUS;
              amb.turnProgress = Math.PI / 2;
              amb.turnState = 'completed';
              amb.isTurningRight = false;
              if (amb.laneId === 'N2') {
                amb.y = 304;
                amb.angle = Math.PI;
                amb.vx = -SIMULATION_PARAMS.ambulanceSpeed;
                amb.vy = 0;
                amb.x = 229 - excessDist;
              } else if (amb.laneId === 'S2') {
                amb.y = 396;
                amb.angle = 0;
                amb.vx = SIMULATION_PARAMS.ambulanceSpeed;
                amb.vy = 0;
                amb.x = 470 + excessDist;
              }
            } else if (amb.laneId === 'N2') {
              amb.angle = Math.PI / 2 + amb.turnProgress;
              amb.x = 229 + AMB_TURN_RADIUS * Math.cos(amb.turnProgress);
              amb.y = 262 + AMB_TURN_RADIUS * Math.sin(amb.turnProgress);
            } else if (amb.laneId === 'S2') {
              amb.angle = -Math.PI / 2 + amb.turnProgress;
              amb.x = 470 - AMB_TURN_RADIUS * Math.cos(amb.turnProgress);
              amb.y = 438 - AMB_TURN_RADIUS * Math.sin(amb.turnProgress);
            }
          }
        } else {
          amb.x += amb.vx * dt;
          amb.y += amb.vy * dt;
        }

        const stepMeters = stepPx / PIXELS_PER_METER;
        amb.distanceTraveled += stepMeters;
        amb.currentSpeedKmh = AMBULANCE_SPEED_KMH;

        // Catat perpindahan waktu setiap 5 meter
        while (amb.distanceTraveled - amb.lastLoggedMeters >= 5) {
          const segStart = amb.lastLoggedMeters;
          const segEnd = segStart + 5;
          const deltaSec = amb.elapsedSimSeconds - amb.lastCheckpointTime;
          amb.lastLoggedMeters = segEnd;
          amb.lastCheckpointTime = amb.elapsedSimSeconds;
          if (onFiveMeterCheckpoint) {
            onFiveMeterCheckpoint({
              id: `${amb.requestId}-${segEnd}`,
              ambulanceLabel: amb.label,
              direction: amb.direction,
              patientType: amb.patientType,
              segmentLabel: `${segStart}–${segEnd} m`,
              distanceFromStopLine: Math.max(
                0,
                Number((AMBULANCE_SPAWN_DISTANCE_METERS - segEnd).toFixed(1))
              ),
              deltaSeconds: Number(deltaSec.toFixed(2)),
              cumulativeSeconds: Number(amb.elapsedSimSeconds.toFixed(2)),
              speedKmh: AMBULANCE_SPEED_KMH,
            });
          }
        }
      } else {
        amb.currentSpeedKmh = 0;
      }

      if (!amb.inIntersection) {
        if (amb.x > 245 && amb.x < 455 && amb.y > 245 && amb.y < 455) {
          amb.inIntersection = true;
        }
      }

      amb.distanceToStopLine = computeDistanceToStopLineMeters(amb);

      // Deteksi saat ambulans melintasi persimpangan
      if (!amb.passed) {
        const hasPassedCenter =
          amb.turnState === 'completed' ||
          (amb.laneId === 'N1' && amb.y > 420) ||
          (amb.laneId === 'S1' && amb.y < 280) ||
          (amb.laneId === 'E1' && amb.x < 280) ||
          (amb.laneId === 'W1' && amb.x > 420);

        if (hasPassedCenter) {
          amb.passed = true;
          if (onAmbulancePassed) {
            onAmbulancePassed(amb.requestId);
          }
        }
      }

      // Despawn ambulans jika keluar batas canvas
      if (amb.x < -80 || amb.x > 780 || amb.y < -80 || amb.y > 780) {
        exitedIds.push(amb.requestId);
      } else {
        remainingAmbs.push(amb);
      }
    }
    ambulancesRef.current = remainingAmbs;

    if (exitedIds.length > 0 && onAmbulanceExited) {
      exitedIds.forEach((id) => onAmbulanceExited(id));
    }

    // Update kendaraan umum
    const updatedVehicles = [];
    const TURN_RADIUS = 42;
    const TURN_RATE = SIMULATION_PARAMS.vehicleSpeed / TURN_RADIUS; // rad/s

    for (const v of vehiclesRef.current) {
      const canMove = checkCanMove(v, lampColors, false);
      if (canMove) {
        if (v.isTurningRight) {
          if (v.turnState === 'approaching') {
            if (v.laneId === 'N2') {
              const dist = v.speed * dt;
              v.y += dist;
              if (v.y >= 262) {
                const excess = v.y - 262;
                v.turnState = 'turning';
                v.turnProgress = excess / TURN_RADIUS;
                v.angle = Math.PI / 2 + v.turnProgress;
                v.x = 229 + TURN_RADIUS * Math.cos(v.turnProgress);
                v.y = 262 + TURN_RADIUS * Math.sin(v.turnProgress);
              }
            } else if (v.laneId === 'S2') {
              const dist = v.speed * dt;
              v.y -= dist;
              if (v.y <= 438) {
                const excess = 438 - v.y;
                v.turnState = 'turning';
                v.turnProgress = excess / TURN_RADIUS;
                v.angle = -Math.PI / 2 + v.turnProgress;
                v.x = 470 - TURN_RADIUS * Math.cos(v.turnProgress);
                v.y = 438 - TURN_RADIUS * Math.sin(v.turnProgress);
              }
            }
          } else if (v.turnState === 'turning') {
            v.turnProgress += TURN_RATE * dt;
            if (v.turnProgress >= Math.PI / 2) {
              const excessAngle = v.turnProgress - Math.PI / 2;
              const excessDist = excessAngle * TURN_RADIUS;
              v.turnProgress = Math.PI / 2;
              v.turnState = 'completed';
              v.isTurningRight = false;
              if (v.laneId === 'N2') {
                v.y = 304;
                v.angle = Math.PI;
                v.x = 229 - excessDist;
              } else if (v.laneId === 'S2') {
                v.y = 396;
                v.angle = 0;
                v.x = 470 + excessDist;
              }
            } else {
              if (v.laneId === 'N2') {
                v.angle = Math.PI / 2 + v.turnProgress;
                v.x = 229 + TURN_RADIUS * Math.cos(v.turnProgress);
                v.y = 262 + TURN_RADIUS * Math.sin(v.turnProgress);
              } else if (v.laneId === 'S2') {
                v.angle = -Math.PI / 2 + v.turnProgress;
                v.x = 470 - TURN_RADIUS * Math.cos(v.turnProgress);
                v.y = 438 - TURN_RADIUS * Math.sin(v.turnProgress);
              }
            }
          }
        } else {
          // Gerakan lurus (termasuk kendaraan lajur belok yang sudah 'completed')
          v.x += Math.cos(v.angle) * v.speed * dt;
          v.y += Math.sin(v.angle) * v.speed * dt;
        }
      }

      // Cek apakah baru masuk intersection
      if (!v.inIntersection) {
        if (v.x > 245 && v.x < 455 && v.y > 245 && v.y < 455) {
          v.inIntersection = true;
          if (onVehiclePassed) onVehiclePassed();
        }
      }

      // Pertahankan kendaraan yang belum keluar layar
      if (v.x >= -60 && v.x <= 760 && v.y >= -60 && v.y <= 760) {
        updatedVehicles.push(v);
      }
    }
    vehiclesRef.current = updatedVehicles;

    // Laporkan jumlah antrean & telemetri multi-ambulans ke dashboard setiap ~150 ms
    if (nowMs - lastTelemetrySyncRef.current >= 150) {
      lastTelemetrySyncRef.current = nowMs;

      const queuedCount = vehiclesRef.current.filter((v) => !v.inIntersection).length;
      if (propsRef.current.mode === 'simulasi' && queuedCount !== lastReportedQueueRef.current) {
        lastReportedQueueRef.current = queuedCount;
        if (onQueueCountChange) onQueueCountChange(queuedCount);
      }

      if (onAmbulanceTelemetry && ambulancesRef.current.length > 0) {
        onAmbulanceTelemetry(
          ambulancesRef.current.map((a) => ({
            requestId: a.requestId,
            distanceToStopLine: Number(a.distanceToStopLine.toFixed(1)),
            distanceTraveled: Number(a.distanceTraveled.toFixed(1)),
            currentSpeedKmh: a.currentSpeedKmh,
            passed: a.passed,
          }))
        );
      }
    }
  };

  // Cek apakah kendaraan / ambulans boleh melaju
  const checkCanMove = (v, lampColors, isAmb) => {
    const stopDistance = 14;

    // 1. Cek batas garis henti lampu merah / kuning
    // Untuk ambulans simulasi: wajib menunggu sampai lampu benar-benar HIJAU (prioritas aktif)
    const isBlockedSignal = (col) => (isAmb ? col !== 'G' : col === 'R' || col === 'Y' || col === 'RY');
    let isStopSignaled = false;

    if (v.laneId === 'N1') {
      // TL2 (Grup TLA) - Utara lurus
      isStopSignaled = isBlockedSignal(lampColors.TL2) && v.y < 230 && v.y >= 230 - stopDistance;
    } else if (v.laneId === 'N2') {
      // TL5 (Grup TLB) - Utara belok kanan
      isStopSignaled = isBlockedSignal(lampColors.TL5) && v.y < 230 && v.y >= 230 - stopDistance;
    } else if (v.laneId === 'S1') {
      // TL1 (Grup TLA) - Selatan lurus
      isStopSignaled = isBlockedSignal(lampColors.TL1) && v.y > 470 && v.y <= 470 + stopDistance;
    } else if (v.laneId === 'S2') {
      // TL6 (Grup TLB) - Selatan belok kanan
      isStopSignaled = isBlockedSignal(lampColors.TL6) && v.y > 470 && v.y <= 470 + stopDistance;
    } else if (v.laneId === 'E1') {
      // TL3 (Grup TLC) - Timur
      isStopSignaled = isBlockedSignal(lampColors.TL3) && v.x > 470 && v.x <= 470 + stopDistance;
    } else if (v.laneId === 'W1') {
      // TL4 (Grup TLC) - Barat
      isStopSignaled = isBlockedSignal(lampColors.TL4) && v.x < 230 && v.x >= 230 - stopDistance;
    }

    if (isStopSignaled && !v.inIntersection) {
      return false;
    }

    // 2. Cek jarak aman dengan kendaraan di depan
    const minSafeGap = 36;
    const TURN_RADIUS = 42;
    for (const other of vehiclesRef.current) {
      if (other === v) continue;

      // Kasus A: Lajur lurus standar N1, S1, E1, W1
      if (v.laneId === other.laneId) {
        if (v.laneId === 'N1') {
          if (other.y > v.y && other.y - v.y < minSafeGap) return false;
        } else if (v.laneId === 'S1') {
          if (other.y < v.y && v.y - other.y < minSafeGap) return false;
        } else if (v.laneId === 'E1') {
          if (other.x < v.x && v.x - other.x < minSafeGap) return false;
        } else if (v.laneId === 'W1') {
          if (other.x > v.x && other.x - v.x < minSafeGap) return false;
        }
      }

      // Kasus B: Lajur N2 (Utara belok kanan -> ke Barat)
      if (v.laneId === 'N2') {
        if (v.turnState === 'approaching') {
          if (other.laneId === 'N2') {
            if (other.turnState === 'approaching') {
              if (other.y > v.y && other.y - v.y < minSafeGap) return false;
            } else if (other.turnState === 'turning') {
              if (other.y > v.y && other.y - v.y < minSafeGap) return false;
            }
          }
        } else if (v.turnState === 'turning') {
          if (other.laneId === 'N2' && other.turnState === 'turning') {
            if (other.turnProgress > v.turnProgress && (other.turnProgress - v.turnProgress) * TURN_RADIUS < minSafeGap) {
              return false;
            }
          } else if (other.turnState === 'completed' && other.laneId === 'N2') {
            if (other.x < v.x && (v.x - other.x) < minSafeGap) return false;
          }
        } else if (v.turnState === 'completed') {
          // Bergerak lurus ke Barat di y=310 (bisa di belakang sesama N2 atau E1)
          if (Math.abs(other.y - v.y) < 15 && other.x < v.x && (v.x - other.x) < minSafeGap) {
            return false;
          }
        }
      }

      // Kasus C: Lajur S2 (Selatan belok kanan -> ke Timur)
      if (v.laneId === 'S2') {
        if (v.turnState === 'approaching') {
          if (other.laneId === 'S2') {
            if (other.turnState === 'approaching') {
              if (other.y < v.y && v.y - other.y < minSafeGap) return false;
            } else if (other.turnState === 'turning') {
              if (other.y < v.y && v.y - other.y < minSafeGap) return false;
            }
          }
        } else if (v.turnState === 'turning') {
          if (other.laneId === 'S2' && other.turnState === 'turning') {
            if (other.turnProgress > v.turnProgress && (other.turnProgress - v.turnProgress) * TURN_RADIUS < minSafeGap) {
              return false;
            }
          } else if (other.turnState === 'completed' && other.laneId === 'S2') {
            if (other.x > v.x && (other.x - v.x) < minSafeGap) return false;
          }
        } else if (v.turnState === 'completed') {
          // Bergerak lurus ke Timur di y=390 (bisa di belakang sesama S2 atau W1)
          if (Math.abs(other.y - v.y) < 15 && other.x > v.x && (other.x - v.x) < minSafeGap) {
            return false;
          }
        }
      }

      // Kasus D: E1 dan W1 yang mendeteksi mobil belok yang sudah lurus di lajur mereka
      if (v.laneId === 'E1' && other.laneId === 'N2' && other.turnState === 'completed') {
        if (Math.abs(other.y - v.y) < 15 && other.x < v.x && (v.x - other.x) < minSafeGap) {
          return false;
        }
      } else if (v.laneId === 'W1' && other.laneId === 'S2' && other.turnState === 'completed') {
        if (Math.abs(other.y - v.y) < 15 && other.x > v.x && (other.x - v.x) < minSafeGap) {
          return false;
        }
      }
    }

    // Jika kendaraan atau ambulans lain ada di depan pada lajur yang sama
    for (const amb of ambulancesRef.current) {
      if (amb === v || amb.laneId !== v.laneId) continue;
      if (v.laneId === 'N1' || v.laneId === 'N2') {
        if (amb.y > v.y && amb.y - v.y < minSafeGap) return false;
      } else if (v.laneId === 'S1' || v.laneId === 'S2') {
        if (amb.y < v.y && v.y - amb.y < minSafeGap) return false;
      } else if (v.laneId === 'E1') {
        if (amb.x < v.x && v.x - amb.x < minSafeGap) return false;
      } else if (v.laneId === 'W1') {
        if (amb.x > v.x && amb.x - v.x < minSafeGap) return false;
      }
    }

    return true;
  };

  // Spawn kendaraan pada lajur tertentu (dipakai oleh Mode Simulasi & Mode Terhubung)
  const spawnVehicleInLane = (chosenLane, forceQueuePos = false, queueOffsetPx = 0) => {
    // Jangan spawn menumpuk kendaraan yang baru muncul
    if (!forceQueuePos) {
      for (const v of vehiclesRef.current) {
        if (v.laneId === chosenLane) {
          if (chosenLane === 'N1' || chosenLane === 'N2') {
            if (v.y < 30) return;
          } else if (chosenLane === 'S1' || chosenLane === 'S2') {
            if (v.y > 670) return;
          } else if (chosenLane === 'E1') {
            if (v.x > 670) return;
          } else if (chosenLane === 'W1') {
            if (v.x < 30) return;
          }
        }
      }
    }

    let x = 0, y = 0, angle = 0, isTurningRight = false, turnState = 'none';
    const colors = ['#2C6AA0', '#45484F', '#138052', '#8A5A00', '#7A5AA6', '#9CA3AF', '#B3202F'];
    const color = colors[Math.floor(Math.random() * colors.length)];

    if (chosenLane === 'N1') {
      x = 322; y = forceQueuePos ? 205 - queueOffsetPx : -30; angle = Math.PI / 2;
    } else if (chosenLane === 'N2') {
      x = 271; y = forceQueuePos ? 205 - queueOffsetPx : -30; angle = Math.PI / 2;
      isTurningRight = true;
      turnState = 'approaching';
    } else if (chosenLane === 'S1') {
      x = 377; y = forceQueuePos ? 495 + queueOffsetPx : 730; angle = -Math.PI / 2;
    } else if (chosenLane === 'S2') {
      x = 428; y = forceQueuePos ? 495 + queueOffsetPx : 730; angle = -Math.PI / 2;
      isTurningRight = true;
      turnState = 'approaching';
    } else if (chosenLane === 'E1') {
      x = forceQueuePos ? 480 + queueOffsetPx : 730; y = 304; angle = Math.PI;
    } else if (chosenLane === 'W1') {
      x = forceQueuePos ? 220 - queueOffsetPx : -30; y = 396; angle = 0;
    }

    vehiclesRef.current.push({
      id: Math.random().toString(36).substring(2, 7),
      laneId: chosenLane,
      x,
      y,
      angle,
      speed: SIMULATION_PARAMS.vehicleSpeed,
      color,
      length: 28,
      width: 16,
      inIntersection: false,
      isTurningRight,
      turnState,
      turnProgress: 0,
    });
  };

  // Spawn kendaraan acak pada daftar lajur
  const trySpawnVehicle = (allowedLanes = ['N1', 'N2', 'S1', 'S2', 'E1', 'W1']) => {
    if (!allowedLanes.length) return;
    const chosenLane = allowedLanes[Math.floor(Math.random() * allowedLanes.length)];
    spawnVehicleInLane(chosenLane);
  };

  // Render Scene Utama pada Canvas
  const drawScene = (ctx) => {
    const W = 700;
    const H = 700;
    ctx.clearRect(0, 0, W, H);

    // 1. Latar Belakang (Tanah/Trotoar)
    ctx.fillStyle = '#E7E8EB';
    ctx.fillRect(0, 0, W, H);

    // 2. Garis Jalan Aspal
    ctx.fillStyle = '#9CA3AF';
    // Jalan Vertikal (Utara-Selatan: 2 lajur U-S = 4 lajur total ~ 180px)
    ctx.fillRect(245, 0, 210, H);
    // Jalan Horizontal (Timur-Barat: 1 lajur T-B = 2 lajur total ~ 110px)
    ctx.fillRect(0, 260, W, 180);

    // 3. Marka Jalan
    drawRoadMarkings(ctx, W, H);

    // 4. Zebra Cross (Pedestrian Crossings)
    drawZebraCrossings(ctx);

    // 4b. Penanda Zona Jarak Trigger Ambulans (50m, 100m, 150m)
    drawDistanceMarkers(ctx);

    // 5. Kepala Lampu TL1 - TL6
    const { mode: currentMode, liveEsp32Status: currentEsp32, fsmState: currentFsm } = propsRef.current;
    const currentStateCode =
      currentMode === 'terhubung'
        ? currentEsp32?.state || 'UNKNOWN'
        : currentFsm
          ? currentFsm.stateCode
          : 'STARTUP_ALL_RED';
    const lampColors = getLampColors(currentStateCode);
    drawTrafficLights(ctx, lampColors);

    // 6. Gambar Kendaraan Umum
    for (const v of vehiclesRef.current) {
      drawCar(ctx, v);
    }

    // 7. Gambar Multi-Ambulans simulasi (jika aktif)
    for (const amb of ambulancesRef.current) {
      drawAmbulance(ctx, amb);
    }

    // 8. Gambar ambulans aktual dari Firebase (Mode Terhubung)
    if (currentMode === 'terhubung') {
      drawLiveAmbulances(ctx);
    }
  };

  // Posisi ambulans aktual: dihitung dari jarak tersisa yang dikirim Android.
  // Mendukung lajur belok kanan TL5 (Utara N2) dan TL6 (Selatan S2) serta fase melintasi persimpangan.
  const livePositionFor = (direction, meters, targetLamp = null, crossingPx = 0, targetGroup = null) => {
    const isUtaraRightTurn = targetLamp === 'TL5' || (!targetLamp && targetGroup === 'B');
    const isSelatanRightTurn = targetLamp === 'TL6' || (!targetLamp && targetGroup === 'B');

    if (crossingPx > 0) {
      const TURN_RADIUS = 42;
      const ARC_LEN = (Math.PI / 2) * TURN_RADIUS;

      if (isUtaraRightTurn && direction === 'Utara') {
        if (crossingPx <= 32) {
          return { x: 271, y: 230 + crossingPx, angle: Math.PI / 2 };
        }
        const arcPx = crossingPx - 32;
        if (arcPx <= ARC_LEN) {
          const theta = arcPx / TURN_RADIUS;
          return {
            x: 229 + TURN_RADIUS * Math.cos(theta),
            y: 262 + TURN_RADIUS * Math.sin(theta),
            angle: Math.PI / 2 + theta,
          };
        }
        return { x: 229 - (arcPx - ARC_LEN), y: 304, angle: Math.PI };
      }

      if (isSelatanRightTurn && direction === 'Selatan') {
        if (crossingPx <= 32) {
          return { x: 428, y: 470 - crossingPx, angle: -Math.PI / 2 };
        }
        const arcPx = crossingPx - 32;
        if (arcPx <= ARC_LEN) {
          const theta = arcPx / TURN_RADIUS;
          return {
            x: 470 - TURN_RADIUS * Math.cos(theta),
            y: 438 - TURN_RADIUS * Math.sin(theta),
            angle: -Math.PI / 2 + theta,
          };
        }
        return { x: 470 + (arcPx - ARC_LEN), y: 396, angle: 0 };
      }

      switch (direction) {
        case 'Utara':
          return { x: 322, y: 230 + crossingPx, angle: Math.PI / 2 };
        case 'Selatan':
          return { x: 377, y: 470 - crossingPx, angle: -Math.PI / 2 };
        case 'Timur':
          return { x: 455 - crossingPx, y: 304, angle: Math.PI };
        case 'Barat':
          return { x: 245 + crossingPx, y: 396, angle: 0 };
        default:
          return null;
      }
    }

    const off = meters * PIXELS_PER_METER;
    switch (direction) {
      case 'Utara':
        return { x: isUtaraRightTurn ? 271 : 322, y: 230 - off, angle: Math.PI / 2 };
      case 'Selatan':
        return { x: isSelatanRightTurn ? 428 : 377, y: 470 + off, angle: -Math.PI / 2 };
      case 'Timur':
        return { x: 455 + off, y: 304, angle: Math.PI };
      case 'Barat':
        return { x: 245 - off, y: 396, angle: 0 };
      default:
        return null;
    }
  };

  const drawLiveAmbulances = (ctx) => {
    const list = propsRef.current.liveAmbulances || [];
    const esp = propsRef.current.liveEsp32Status || null;
    const nowMs = performance.now();
    const seen = new Set();

    for (const a of list) {
      if (!a.direction || a.distanceRemaining == null) continue;
      if (a.sessionStatus !== 'active' && a.sessionStatus !== 'arrived') continue;
      seen.add(a.uid);

      const isLive = a.freshness === 'live';
      const espPriorityConfirmed = !!(
        esp?.priority_active &&
        a.targetGroup &&
        esp?.priority_group === a.targetGroup &&
        (esp?.priority_hold || esp?.condition === 'HIJAU')
      );
      const waitingForEsp32 = a.sessionStatus === 'active' && !espPriorityConfirmed;

      const existing = liveRenderRef.current[a.uid];
      const st = existing || {
        dist: a.distanceRemaining,
        crossingPx: 0,
        exited: a.sessionStatus === 'arrived' && a.freshness === 'expired',
        lastMs: nowMs,
      };

      // Reset jika sesi baru aktif lagi
      if (a.sessionStatus === 'active' && a.distanceRemaining > 5 && st.exited) {
        st.exited = false;
        st.crossingPx = 0;
        st.dist = a.distanceRemaining;
      }

      const dtS = Math.min((nowMs - st.lastMs) / 1000, 0.1);
      st.lastMs = nowMs;

      if (st.exited) {
        liveRenderRef.current[a.uid] = st;
        continue;
      }

      if (a.sessionStatus === 'active') {
        if (isLive && !waitingForEsp32) {
          const k = 1 - Math.exp(-dtS * 6);
          st.dist += (a.distanceRemaining - st.dist) * k;
          if (a.distanceRemaining <= 0.5) {
            st.crossingPx += SIMULATION_PARAMS.ambulanceSpeed * 2 * dtS;
          }
        } else if (!isLive) {
          st.dist = a.distanceRemaining;
        }
      } else if (a.sessionStatus === 'arrived') {
        // Setelah ARRIVED, lanjutkan melintasi persimpangan sesuai arah sampai keluar kanvas
        if (st.dist > 0.5) {
          const k = 1 - Math.exp(-dtS * 8);
          st.dist += (0 - st.dist) * k;
        } else {
          st.dist = 0;
          st.crossingPx += SIMULATION_PARAMS.ambulanceSpeed * 2.2 * dtS;
        }
      }

      const pos = livePositionFor(a.direction, st.dist, a.targetLamp, st.crossingPx, a.targetGroup);
      if (!pos) {
        liveRenderRef.current[a.uid] = st;
        continue;
      }

      if (pos.x < -60 || pos.x > 760 || pos.y < -60 || pos.y > 760) {
        st.exited = true;
        liveRenderRef.current[a.uid] = st;
        continue;
      }

      liveRenderRef.current[a.uid] = st;

      drawAmbulance(ctx, {
        requestId: a.uid,
        label: a.label,
        patientType: a.patientType === 'non-darurat' ? 'non-darurat' : 'darurat',
        x: pos.x,
        y: pos.y,
        angle: pos.angle,
        length: 40,
        width: 20,
        flashTimer: !waitingForEsp32 && (isLive || st.crossingPx > 0) ? performance.now() / 140 : 0,
        passed: a.sessionStatus === 'arrived' || st.crossingPx > 0,
        distanceToStopLine: Math.max(0, st.dist),
        stale: waitingForEsp32 || (!isLive && a.sessionStatus === 'active'),
        staleLabel: waitingForEsp32
          ? 'tunggu ESP32'
          : a.freshness === 'expired'
            ? 'kedaluwarsa'
            : 'data lama',
      });
    }
    for (const uid of Object.keys(liveRenderRef.current)) {
      if (!seen.has(uid)) delete liveRenderRef.current[uid];
    }
  };

  // Gambar Garis Zona Jarak Trigger Lampu Hijau Ambulans (50m, 100m, 150m)
  const drawDistanceMarkers = (ctx) => {
    const activeMeters = queueDensityInfo?.triggerDistanceMeters || 50;
    const markers = [
      { meters: 50, color: '#138052' },
      { meters: 100, color: '#D99416' },
      { meters: 150, color: '#D52B3A' },
    ];

    ctx.save();
    ctx.font = '700 10px Inter, sans-serif';

    for (const m of markers) {
      const offset = m.meters * PIXELS_PER_METER;
      const isActive = m.meters === activeMeters;
      ctx.strokeStyle = isActive ? m.color : 'rgba(255, 255, 255, 0.55)';
      ctx.lineWidth = isActive ? 2 : 1;
      ctx.setLineDash(isActive ? [6, 4] : [3, 5]);

      // Utara (y = 230 - offset)
      const yN = 230 - offset;
      if (yN > 2) {
        ctx.beginPath();
        ctx.moveTo(245, yN);
        ctx.lineTo(348, yN);
        ctx.stroke();
        ctx.fillStyle = isActive ? m.color : 'rgba(23, 25, 28, 0.55)';
        ctx.textAlign = 'right';
        ctx.fillText(`${m.meters}m${isActive ? ' (aktif)' : ''}`, 240, yN + 3);
      }

      // Selatan (y = 470 + offset)
      const yS = 470 + offset;
      if (yS < 698) {
        ctx.beginPath();
        ctx.moveTo(352, yS);
        ctx.lineTo(455, yS);
        ctx.stroke();
        ctx.fillStyle = isActive ? m.color : 'rgba(23, 25, 28, 0.55)';
        ctx.textAlign = 'left';
        ctx.fillText(`${m.meters}m${isActive ? ' (aktif)' : ''}`, 460, yS + 3);
      }

      // Barat (x = 245 - offset)
      const xW = 245 - offset;
      if (xW > 2) {
        ctx.beginPath();
        ctx.moveTo(xW, 352);
        ctx.lineTo(xW, 440);
        ctx.stroke();
        ctx.fillStyle = isActive ? m.color : 'rgba(23, 25, 28, 0.55)';
        ctx.textAlign = 'center';
        ctx.fillText(`${m.meters}m`, xW, 453);
      }

      // Timur (x = 455 + offset)
      const xE = 455 + offset;
      if (xE < 698) {
        ctx.beginPath();
        ctx.moveTo(xE, 260);
        ctx.lineTo(xE, 348);
        ctx.stroke();
        ctx.fillStyle = isActive ? m.color : 'rgba(23, 25, 28, 0.55)';
        ctx.textAlign = 'center';
        ctx.fillText(`${m.meters}m`, xE, 254);
      }
    }

    ctx.restore();
  };

  // Gambar Marka Jalan
  const drawRoadMarkings = (ctx, W, H) => {
    ctx.save();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
    ctx.lineWidth = 2;
    ctx.setLineDash([8, 8]);

    // Garis putus-putus pembagi lajur vertikal (N1 vs N2, S1 vs S2)
    ctx.beginPath();
    // Utara: pembagi lajur lurus & belok kanan (x=297)
    ctx.moveTo(297, 0); ctx.lineTo(297, 230);
    // Selatan: pembagi lajur lurus & belok kanan (x=402)
    ctx.moveTo(402, 470); ctx.lineTo(402, H);
    ctx.stroke();

    // Garis tengah kuning ganda (pemisah arus berlawanan)
    ctx.setLineDash([]);
    ctx.strokeStyle = '#D99416';
    ctx.lineWidth = 2;

    // Utara-Selatan pemisah tengah (x=350)
    ctx.beginPath();
    ctx.moveTo(348, 0); ctx.lineTo(348, 230);
    ctx.moveTo(352, 0); ctx.lineTo(352, 230);
    ctx.moveTo(348, 470); ctx.lineTo(348, H);
    ctx.moveTo(352, 470); ctx.lineTo(352, H);
    // Timur-Barat pemisah tengah (y=350)
    ctx.moveTo(0, 348); ctx.lineTo(245, 348);
    ctx.moveTo(0, 352); ctx.lineTo(245, 352);
    ctx.moveTo(455, 348); ctx.lineTo(W, 348);
    ctx.moveTo(455, 352); ctx.lineTo(W, 352);
    ctx.stroke();

    // Garis henti putih solid (Stop Lines)
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 4;
    ctx.beginPath();
    // Utara stop line (y=230, x=245..348)
    ctx.moveTo(245, 230); ctx.lineTo(348, 230);
    // Selatan stop line (y=470, x=352..455)
    ctx.moveTo(352, 470); ctx.lineTo(455, 470);
    // Barat stop line (x=245, y=352..440)
    ctx.moveTo(245, 352); ctx.lineTo(245, 440);
    // Timur stop line (x=455, y=260..348)
    ctx.moveTo(455, 260); ctx.lineTo(455, 348);
    ctx.stroke();

    // Panah arah jalur di aspal sesuai skema NEMA (tanpa TL7 & TL8; TL3 & TL4 hanya lurus)
    drawLaneArrows(ctx);

    ctx.restore();
  };

  // Gambar panah arah lajur pada aspal (sesuai NEMA: TL1+TL2=A, TL5+TL6=B, TL3+TL4=C lurus)
  const drawLaneArrows = (ctx) => {
    const drawArrowHead = (x, y, angle) => {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(angle);
      ctx.beginPath();
      ctx.moveTo(5, 0);
      ctx.lineTo(-4, -4.5);
      ctx.lineTo(-4, 4.5);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    };

    ctx.save();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.9)';
    ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
    ctx.lineWidth = 2.2;
    ctx.lineCap = 'round';
    ctx.setLineDash([]);

    // TL2 (Utara lurus, x=322, y=185..212)
    ctx.beginPath();
    ctx.moveTo(322, 185);
    ctx.lineTo(322, 210);
    ctx.stroke();
    drawArrowHead(322, 213, Math.PI / 2);

    // TL5 (Utara belok kanan ke Barat, x=271, y=185..212)
    ctx.beginPath();
    ctx.moveTo(271, 185);
    ctx.lineTo(271, 200);
    ctx.quadraticCurveTo(271, 210, 259, 210);
    ctx.stroke();
    drawArrowHead(256, 210, Math.PI);

    // TL1 (Selatan lurus, x=377, y=515..488)
    ctx.beginPath();
    ctx.moveTo(377, 515);
    ctx.lineTo(377, 490);
    ctx.stroke();
    drawArrowHead(377, 487, -Math.PI / 2);

    // TL6 (Selatan belok kanan ke Timur, x=428, y=515..488)
    ctx.beginPath();
    ctx.moveTo(428, 515);
    ctx.lineTo(428, 500);
    ctx.quadraticCurveTo(428, 490, 440, 490);
    ctx.stroke();
    drawArrowHead(443, 490, 0);

    // TL3 (Timur hanya lurus ke Barat, x=498..472, y=304)
    ctx.beginPath();
    ctx.moveTo(498, 304);
    ctx.lineTo(474, 304);
    ctx.stroke();
    drawArrowHead(471, 304, Math.PI);

    // TL4 (Barat hanya lurus ke Timur, x=202..228, y=396)
    ctx.beginPath();
    ctx.moveTo(202, 396);
    ctx.lineTo(226, 396);
    ctx.stroke();
    drawArrowHead(229, 396, 0);

    // Label kecil nomor TL di tiap lajur
    ctx.font = '700 9px Inter, sans-serif';
    ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
    ctx.textAlign = 'center';
    ctx.fillText('TL5', 271, 177);
    ctx.fillText('TL2', 322, 177);
    ctx.fillText('TL1', 377, 529);
    ctx.fillText('TL6', 428, 529);
    ctx.fillText('TL3', 512, 307);
    ctx.fillText('TL4', 188, 399);

    ctx.restore();
  };

  // Zebra Cross
  const drawZebraCrossings = (ctx) => {
    ctx.save();
    ctx.fillStyle = '#FFFFFF';
    // Utara zebra
    for (let x = 250; x < 450; x += 16) {
      ctx.fillRect(x, 234, 10, 18);
    }
    // Selatan zebra
    for (let x = 250; x < 450; x += 16) {
      ctx.fillRect(x, 448, 10, 18);
    }
    // Barat zebra
    for (let y = 265; y < 435; y += 16) {
      ctx.fillRect(223, y, 18, 10);
    }
    // Timur zebra
    for (let y = 265; y < 435; y += 16) {
      ctx.fillRect(459, y, 18, 10);
    }
    ctx.restore();
  };

  // Gambar 6 Kepala Lampu TL1 - TL6
  // TL1, TL2, TL3, TL4 berada di tengah pada garis kuning pemisah masing-masing jalur;
  // TL5 dan TL6 berada di sisi luar lajur belok kanan (Utara & Selatan).
  const drawTrafficLights = (ctx, lampColors) => {
    // TL1: Selatan lurus (Grup TLA) - di garis kuning tengah Selatan (x=350)
    drawSingleLightPost(ctx, 350, 495, 'TL1 [A]', lampColors.TL1);
    // TL6: Selatan belok kanan (Grup TLB) - di sisi luar Selatan
    drawSingleLightPost(ctx, 468, 505, 'TL6 [B]', lampColors.TL6);
    // TL2: Utara lurus (Grup TLA) - di garis kuning tengah Utara (x=350)
    drawSingleLightPost(ctx, 350, 200, 'TL2 [A]', lampColors.TL2);
    // TL5: Utara belok kanan (Grup TLB) - di sisi luar Utara
    drawSingleLightPost(ctx, 232, 195, 'TL5 [B]', lampColors.TL5);
    // TL3: Timur lurus (Grup TLC) - di garis kuning tengah Timur (y=350)
    drawSingleLightPost(ctx, 480, 350, 'TL3 [C]', lampColors.TL3);
    // TL4: Barat lurus (Grup TLC) - di garis kuning tengah Barat (y=350)
    drawSingleLightPost(ctx, 220, 350, 'TL4 [C]', lampColors.TL4);
  };

  // Gambar satu tiang lampu lalu lintas dengan lensa R, Y, G
  const drawSingleLightPost = (ctx, x, y, label, colorCode) => {
    ctx.save();
    // Kotak fisik lampu
    ctx.fillStyle = '#17191C';
    ctx.strokeStyle = '#45484F';
    ctx.lineWidth = 1;
    ctx.fillRect(x - 9, y - 18, 18, 36);
    ctx.strokeRect(x - 9, y - 18, 18, 36);

    const isRed = colorCode === 'R' || colorCode === 'RY';
    const isYellow = colorCode === 'Y' || colorCode === 'RY';
    const isGreen = colorCode === 'G';

    // Merah (atas)
    drawLens(ctx, x, y - 11, isRed ? '#D52B3A' : '#4A1218', isRed);
    // Kuning (tengah)
    drawLens(ctx, x, y, isYellow ? '#E8A317' : '#3F2A06', isYellow);
    // Hijau (bawah)
    drawLens(ctx, x, y + 11, isGreen ? '#1FA56A' : '#0A2E1E', isGreen);

    // Label teks
    ctx.fillStyle = '#17191C';
    ctx.font = '700 9px Inter, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(label, x, y + 27);
    ctx.restore();
  };

  const drawLens = (ctx, x, y, fill, glow) => {
    ctx.save();
    ctx.beginPath();
    ctx.arc(x, y, 4.5, 0, Math.PI * 2);
    ctx.fillStyle = fill;
    if (glow) {
      ctx.shadowColor = fill;
      ctx.shadowBlur = 8;
    }
    ctx.fill();
    ctx.restore();
  };

  // Gambar Mobil Biasa
  const drawCar = (ctx, car) => {
    ctx.save();
    ctx.translate(car.x, car.y);
    ctx.rotate(car.angle);

    // Body
    ctx.fillStyle = car.color;
    ctx.fillRect(-car.length / 2, -car.width / 2, car.length, car.width);

    // Windshield
    ctx.fillStyle = '#17191C';
    ctx.fillRect(-car.length / 4, -car.width / 2 + 2, 7, car.width - 4);
    ctx.fillRect(car.length / 8, -car.width / 2 + 2, 4, car.width - 4);

    // Headlights
    ctx.fillStyle = '#FEF08A';
    ctx.fillRect(car.length / 2 - 2, -car.width / 2 + 1, 2, 3);
    ctx.fillRect(car.length / 2 - 2, car.width / 2 - 4, 2, 3);

    // Taillights
    ctx.fillStyle = '#EF4444';
    ctx.fillRect(-car.length / 2, -car.width / 2 + 1, 2, 3);
    ctx.fillRect(-car.length / 2, car.width / 2 - 4, 2, 3);

    ctx.restore();
  };

  // Gambar Ambulans (membedakan pasien Darurat vs Non-Darurat)
  const drawAmbulance = (ctx, amb) => {
    const isDarurat = amb.patientType !== 'non-darurat';
    const isPrioritized = amb.requestId === prioritizedAmbulanceId;

    ctx.save();
    if (amb.stale) ctx.globalAlpha = 0.45;
    ctx.translate(amb.x, amb.y);
    ctx.rotate(amb.angle);

    // Lingkaran Peringatan Berdenyut
    const pulseRadius = (isDarurat ? 30 : 24) + (Math.sin(amb.flashTimer * 2) + 1) * 5;
    ctx.beginPath();
    ctx.arc(0, 0, pulseRadius, 0, Math.PI * 2);
    ctx.strokeStyle = isDarurat
      ? isPrioritized
        ? 'rgba(213, 43, 58, 0.7)'
        : 'rgba(213, 43, 58, 0.35)'
      : 'rgba(217, 148, 22, 0.45)';
    ctx.lineWidth = isPrioritized ? 2.5 : 1.5;
    ctx.stroke();

    // Body Putih Ambulans
    ctx.fillStyle = isDarurat ? '#FFFFFF' : '#FFF5DF';
    ctx.strokeStyle = isDarurat ? '#D52B3A' : '#D99416';
    ctx.lineWidth = 1.5;
    ctx.fillRect(-amb.length / 2, -amb.width / 2, amb.length, amb.width);
    ctx.strokeRect(-amb.length / 2, -amb.width / 2, amb.length, amb.width);

    // Palang Medis di Atap
    ctx.fillStyle = isDarurat ? '#D52B3A' : '#8A5A00';
    ctx.fillRect(-3, -6, 6, 12);
    ctx.fillRect(-6, -3, 12, 6);

    // Kaca Depan & Belakang
    ctx.fillStyle = '#17191C';
    ctx.fillRect(amb.length / 2 - 9, -amb.width / 2 + 2, 5, amb.width - 4);
    ctx.fillRect(-amb.length / 2 + 2, -amb.width / 2 + 2, 3, amb.width - 4);

    // Lampu Bar Darurat
    const isRedFlash = Math.floor(amb.flashTimer) % 2 === 0;
    if (isDarurat) {
      ctx.fillStyle = isRedFlash ? '#D52B3A' : '#2C6AA0';
      ctx.shadowColor = ctx.fillStyle;
      ctx.shadowBlur = 10;
      ctx.fillRect(-1, -amb.width / 2 - 2, 4, 3);
      ctx.fillStyle = !isRedFlash ? '#D52B3A' : '#2C6AA0';
      ctx.shadowColor = ctx.fillStyle;
      ctx.fillRect(-1, amb.width / 2 - 1, 4, 3);
    } else {
      ctx.fillStyle = isRedFlash ? '#D99416' : '#9CA3AF';
      ctx.shadowColor = '#D99416';
      ctx.shadowBlur = 6;
      ctx.fillRect(-1, -amb.width / 2 - 2, 4, 3);
      ctx.fillRect(-1, amb.width / 2 - 1, 4, 3);
    }

    ctx.restore();

    // Label Ambulans Floating
    ctx.save();
    ctx.fillStyle = isDarurat ? '#A91F2B' : '#8A5A00';
    ctx.font = '700 10px Inter, sans-serif';
    ctx.textAlign = 'center';
    const distText = amb.passed ? 'LEWAT' : `${Math.round(amb.distanceToStopLine)} m`;
    const staleText = amb.stale ? ` (${amb.staleLabel || 'data lama'})` : '';
    const text = `${amb.label} ${isDarurat ? 'Darurat' : 'Non-Darurat'}, ${distText}${staleText}`;
    if (amb.stale) ctx.globalAlpha = 0.8;
    const tw = ctx.measureText(text).width + 12;
    ctx.fillStyle = 'rgba(255,255,255,0.92)';
    ctx.fillRect(amb.x - tw / 2, amb.y - 40, tw, 16);
    ctx.fillStyle = isDarurat ? '#A91F2B' : '#8A5A00';
    ctx.fillText(text, amb.x, amb.y - 28);
    ctx.restore();
  };

  return (
    <div className="rounded-3xl border border-border-line bg-surface p-4 flex flex-col">
      {/* Header Panel */}
      <div className="flex items-center justify-between mb-3 border-b border-border-line pb-2">
        <div>
          <h3 className="text-[15px] font-bold text-text-main">
            Persimpangan Rawamangun
          </h3>
          <p className="text-[11px] text-text-muted mt-0.5">
            Lalu lintas lajur kiri, 6 kepala lampu (TLA, TLB, TLC)
          </p>
        </div>
        <div className="flex items-center gap-2">
          {mode === 'terhubung' && (
            <span className="text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-success-bg text-success">
              {liveAmbulances.filter((a) => a.sessionStatus === 'active').length} ambulans aktif (Firebase)
            </span>
          )}
          {mode === 'simulasi' && activeAmbulances.length > 0 && (
            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-error text-white animate-pulse">
              {activeAmbulances.length} AMBULANS AKTIF (simulasi)
            </span>
          )}
          <span className="text-[10px] px-2 py-0.5 rounded-full font-semibold bg-surface-2 text-text-muted">
            {AMBULANCE_SPEED_KMH} km/jam
          </span>
        </div>
      </div>

      {/* Canvas Element 1:1 Aspect Ratio */}
      <div className="relative w-full aspect-square max-w-175 mx-auto rounded-2xl bg-surface-2 border border-border-line overflow-hidden flex items-center justify-center">
        <canvas
          ref={canvasRef}
          width={700}
          height={700}
          className="w-full h-full block"
        />
      </div>

      {/* Ringkasan Status & Tombol ke Panel Kontrol */}
      <div className="mt-4 pt-3 border-t border-border-line flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2 text-[11px]">
          <span className="px-2.5 py-1 rounded-full bg-accent/15 text-accent border border-accent/30 font-semibold">
            Kecepatan {simSpeed}×{isPaused ? ' (Jeda)' : ''}
          </span>
          <span className="px-2.5 py-1 rounded-full bg-surface-2 text-text-muted border border-border-line font-medium">
            Beban: {trafficScenario}
          </span>
          {mode === 'simulasi' && (
            <>
              <span
                className={`px-2.5 py-1 rounded-full border font-semibold ${queueDensityInfo.id === 'rendah'
                  ? 'bg-success/10 text-success border-success/40'
                  : queueDensityInfo.id === 'sedang'
                    ? 'bg-warning/10 text-warning border-warning/40'
                    : 'bg-error/10 text-error border-error/40'
                  }`}
              >
                Antrean: {queueDensityInfo.label.toUpperCase()} ({queueCount} kend.)
              </span>
              <span className="px-2.5 py-1 rounded-full bg-info-bg text-info border border-info/30 font-semibold">
                Hijau {queueDensityInfo.triggerDistanceMeters} m
              </span>
            </>
          )}
        </div>

        {onOpenControlPanel && (
          <button
            type="button"
            onClick={onOpenControlPanel}
            className="px-3.5 py-1.5 rounded-full bg-accent text-white text-xs font-bold hover:bg-accent-hover transition-colors cursor-pointer shrink-0"
          >
            Buka Panel Kontrol
          </button>
        )}
      </div>
    </div>
  );
}