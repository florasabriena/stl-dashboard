import React, { useMemo } from 'react';
import { MapContainer, TileLayer, Marker, Popup, CircleMarker } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { MAP_CONFIG } from '../config/constants.js';
import Icon, { iconSvgString } from './Icons.jsx';

/**
 * Custom divIcon untuk persimpangan dan ambulans.
 * Menggunakan divIcon untuk menghindari masalah bundling asset default Leaflet di Vite.
 */
function createIntersectionIcon() {
  return L.divIcon({
    className: 'custom-intersection-pin',
    html: `
      <div style="
        background: #D52B3A;
        width: 30px;
        height: 30px;
        border-radius: 50%;
        border: 2.5px solid #FFFFFF;
        box-shadow: 0 2px 8px rgba(23,25,28,0.25);
        display: flex;
        align-items: center;
        justify-content: center;
        cursor: pointer;
      ">
        ${iconSvgString('trafficLight', { size: 16 })}
      </div>
    `,
    iconSize: [30, 30],
    iconAnchor: [15, 15],
    popupAnchor: [0, -16],
  });
}

function createAmbulanceIcon(patientType = 'darurat', stale = false) {
  const isDarurat = patientType === 'darurat';
  const bgColor = stale ? '#9CA3AF' : isDarurat ? '#D52B3A' : '#D99416';
  const ringColor = isDarurat ? 'rgba(213, 43, 58, 0.35)' : 'rgba(217, 148, 22, 0.35)';
  const shadowColor = isDarurat ? 'rgba(213, 43, 58, 0.55)' : 'rgba(217, 148, 22, 0.5)';

  return L.divIcon({
    className: 'custom-ambulance-pin',
    html: `
      <div style="
        position: relative;
        width: 34px;
        height: 34px;
        display: flex;
        align-items: center;
        justify-content: center;
      ">
        <span style="
          position: absolute;
          inset: 0;
          border-radius: 50%;
          background: ${ringColor};
          ${stale ? '' : `animation: ping ${isDarurat ? '1.2s' : '2.2s'} cubic-bezier(0, 0, 0.2, 1) infinite;`}
        "></span>
        <div style="
          position: relative;
          background: ${bgColor};
          width: 32px;
          height: 32px;
          border-radius: 50%;
          border: 2.5px solid #FFFFFF;
          box-shadow: 0 0 12px ${shadowColor};
          display: flex;
          align-items: center;
          justify-content: center;
          cursor: pointer;
        ">
          ${iconSvgString('ambulance', { size: 17 })}
        </div>
      </div>
    `,
    iconSize: [34, 34],
    iconAnchor: [17, 17],
    popupAnchor: [0, -18],
  });
}

/**
 * MapView
 * Menampilkan peta OpenStreetMap (react-leaflet) untuk kawasan persimpangan Rawamangun
 * beserta marker persimpangan dan marker multi-ambulans.
 *
 * Catatan penting:
 * - Mode Terhubung hanya menampilkan koordinat yang benar-benar dikirim Android
 *   (lat/lng pada sesi). Tidak ada posisi GPS buatan; fungsi simulasi hanya untuk Mode Simulasi.
 * - Arah kedatangan tetap dipilih pengguna di UI dan GPS tidak menggantikannya.
 * - Menggunakan divIcon & CircleMarker untuk menghindari masalah resolusi gambar ikon default Leaflet.
 */
export default function MapView({
  ambulancePosition = null,
  activeDirection = null,
  ambulances = [],
  source = 'simulasi',
}) {
  const center = useMemo(
    () => [MAP_CONFIG.latitude, MAP_CONFIG.longitude],
    []
  );

  const intersectionIcon = useMemo(() => createIntersectionIcon(), []);
  const daruratIcon = useMemo(() => createAmbulanceIcon('darurat'), []);
  const nonDaruratIcon = useMemo(() => createAmbulanceIcon('non-darurat'), []);
  const staleIcon = useMemo(() => createAmbulanceIcon('darurat', true), []);

  // Normalisasi daftar ambulans dari props
  const normalizedAmbulances = useMemo(() => {
    if (Array.isArray(ambulances) && ambulances.length > 0) {
      return ambulances.filter(
        (a) => typeof a.lat === 'number' && typeof a.lng === 'number'
      );
    }
    if (ambulancePosition) {
      if (Array.isArray(ambulancePosition) && ambulancePosition.length === 2) {
        return [
          {
            requestId: 'single',
            label: 'AMB-1',
            lat: ambulancePosition[0],
            lng: ambulancePosition[1],
            direction: activeDirection,
            patientType: 'darurat',
          },
        ];
      }
      if (
        typeof ambulancePosition.lat === 'number' &&
        typeof ambulancePosition.lng === 'number'
      ) {
        return [
          {
            requestId: 'single',
            label: 'AMB-1',
            lat: ambulancePosition.lat,
            lng: ambulancePosition.lng,
            direction: ambulancePosition.direction || activeDirection,
            patientType: ambulancePosition.patientType || 'darurat',
          },
        ];
      }
    }
    return [];
  }, [ambulances, ambulancePosition, activeDirection]);

  return (
    <div className="rounded-3xl border border-border-line bg-surface p-4 flex flex-col">
      {/* Header Panel Peta */}
      <div className="flex items-center justify-between mb-3 border-b border-border-line pb-2">
        <div>
          <h3 className="text-[15px] font-bold text-text-main">
            Peta Geografis Persimpangan & Ambulans
          </h3>
          <p className="text-[11px] text-text-muted mt-0.5">
            {MAP_CONFIG.name}, OpenStreetMap
          </p>
        </div>
        <div className="flex items-center gap-2">
          {normalizedAmbulances.length > 0 ? (
            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-error text-white animate-pulse">
              {normalizedAmbulances.length} ambulans {source === 'terhubung' ? '(Firebase)' : '(simulasi)'}
            </span>
          ) : (
            <span className="text-[10px] tabular-nums px-2 py-0.5 rounded-full bg-surface-2 text-text-muted">
              {source === 'terhubung' ? 'Menunggu koordinat dari Android' : 'Standby'}
            </span>
          )}
        </div>
      </div>

      {/* Kontainer Peta Leaflet */}
      <div className="w-full h-64 sm:h-72 rounded-2xl border border-border-line overflow-hidden relative z-0">
        <MapContainer
          center={center}
          zoom={MAP_CONFIG.zoom || 17}
          scrollWheelZoom={false}
          className="w-full h-full"
        >
          {/* Tile Layer OpenStreetMap dengan atribusi wajib */}
          <TileLayer
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a> contributors'
            url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
            maxZoom={19}
          />

          {/* Lingkaran batas deteksi sekitar persimpangan (CircleMarker) */}
          <CircleMarker
            center={center}
            radius={40}
            pathOptions={{
              color: '#A91F2B',
              fillColor: '#D52B3A',
              fillOpacity: 0.12,
              weight: 1.5,
              dashArray: '4, 4',
            }}
          />

          {/* Marker Persimpangan Smart Traffic Light (divIcon) */}
          <Marker position={center} icon={intersectionIcon}>
            <Popup>
              <div className="text-xs p-1 text-text-main">
                <div className="font-bold text-sm text-accent">
                  {MAP_CONFIG.name}
                </div>
                <div className="text-[11px] text-text-muted mt-0.5">
                  Smart Traffic Light Kelompok 12
                </div>
                <div className="tabular-nums text-[10px] text-text-muted mt-1">
                  Koordinat: {MAP_CONFIG.latitude.toFixed(4)}°, {MAP_CONFIG.longitude.toFixed(4)}°
                </div>
                <div className="text-[10px] text-text-muted mt-1 border-t border-border-line pt-1">
                  6 kepala lampu (TLA, TLB, TLC), 3 fase
                </div>
              </div>
            </Popup>
          </Marker>

          {/* Marker Multi-Ambulans dari Props (divIcon) */}
          {normalizedAmbulances.map((amb) => {
            const isDarurat = amb.patientType !== 'non-darurat';
            return (
              <Marker
                key={amb.requestId || `${amb.direction}-${amb.label}`}
                position={[amb.lat, amb.lng]}
                icon={amb.stale ? staleIcon : isDarurat ? daruratIcon : nonDaruratIcon}
              >
                <Popup>
                  <div className="text-xs p-1 text-text-main">
                    <div className={`font-bold flex items-center gap-1 ${isDarurat ? 'text-error' : 'text-warning'}`}>
                      <Icon name="ambulance" size={14} /> {amb.label || 'Ambulans'} ({isDarurat ? 'Darurat' : 'Non-Darurat'})
                    </div>
                    <div className="text-[11px] text-text-main mt-0.5">
                      Arah kedatangan:{' '}
                      <strong>{amb.direction || 'Dipilih Pengguna'}</strong>
                    </div>
                    {typeof amb.distanceToStopLine === 'number' && (
                      <div className="text-[11px] text-text-main">
                        Jarak ke garis henti: <strong>{amb.distanceToStopLine.toFixed(1)} m</strong> (40 km/jam)
                      </div>
                    )}
                    <div className="tabular-nums text-[10px] text-text-muted mt-1">
                      Lat: {amb.lat.toFixed(5)}°, Lng: {amb.lng.toFixed(5)}°
                    </div>
                    <div className="text-[10px] text-text-muted mt-1 border-t border-border-line pt-1">
                      {amb.stale
                        ? 'Data lama: posisi terakhir yang diterima dari Android.'
                        : source === 'terhubung'
                          ? 'Posisi dari aplikasi Android (Firebase).'
                          : 'Posisi simulasi; arah dipilih pengguna.'}
                    </div>
                  </div>
                </Popup>
              </Marker>
            );
          })}
        </MapContainer>
      </div>

      {/* Catatan Penjelas di bawah Peta */}
      <div className="mt-2.5 pt-2 border-t border-border-line flex flex-wrap items-center justify-between text-[11px] text-text-muted gap-2">
        <span className="flex items-center gap-1.5">
          <span className="w-2 h-2 rounded-full bg-accent" />
          <span>Persimpangan Rawamangun ({MAP_CONFIG.latitude}°, {MAP_CONFIG.longitude}°)</span>
        </span>
        <span className="text-[10px] italic">
          *Posisi GPS ambulans bersifat informasi pendukung; arah prioritas ditentukan oleh pilihan pengguna.
        </span>
      </div>
    </div>
  );
}