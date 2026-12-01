import React from 'react';

/**
 * Ikon SVG garis (stroke) bergaya sama dengan desain aplikasi Android.
 * Dasbor tidak memakai emoji; semua ikon memakai currentColor agar mengikuti warna teks.
 */
const PATHS = {
  user: (
    <>
      <circle cx="12" cy="8" r="4" />
      <path d="M4 20c0-3.5 3.6-6 8-6s8 2.5 8 6" />
    </>
  ),
  lock: (
    <>
      <rect x="4.5" y="10.5" width="15" height="10" rx="3" />
      <path d="M8 10.5V8a4 4 0 0 1 8 0v2.5" />
    </>
  ),
  logout: (
    <>
      <path d="M10 4H7a3 3 0 0 0-3 3v10a3 3 0 0 0 3 3h3" />
      <path d="M15 8l4 4-4 4M19 12H9" />
    </>
  ),
  shield: (
    <>
      <path d="M12 3l7 3v5.5c0 4.5-3 8-7 9.5-4-1.5-7-5-7-9.5V6l7-3z" />
      <path d="M9 12l2 2 4-4" />
    </>
  ),
  ambulance: (
    <>
      <path d="M3 16V7.5A1.5 1.5 0 0 1 4.5 6H14v10" />
      <path d="M14 9h3.5L21 12.5V16h-7" />
      <circle cx="7.5" cy="17" r="1.8" />
      <circle cx="17" cy="17" r="1.8" />
      <path d="M8.5 8.5v4M6.5 10.5h4" />
    </>
  ),
  trafficLight: (
    <>
      <rect x="8" y="3" width="8" height="18" rx="4" />
      <circle cx="12" cy="8" r="1.2" />
      <circle cx="12" cy="12" r="1.2" />
      <circle cx="12" cy="16" r="1.2" />
    </>
  ),
  plus: <path d="M12 5v14M5 12h14" />,
  check: <path d="M5 12.5l4.5 4.5L19 7.5" />,
  x: <path d="M6 6l12 12M18 6L6 18" />,
  alert: (
    <>
      <path d="M12 4l9 16H3L12 4z" />
      <path d="M12 10v4M12 17.2v.1" />
    </>
  ),
  clock: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 7.5V12l3 2" />
    </>
  ),
  wifi: (
    <>
      <path d="M3.5 9.5a12 12 0 0 1 17 0M6.5 12.8a7.7 7.7 0 0 1 11 0M9.4 16a3.5 3.5 0 0 1 5.2 0" />
      <path d="M12 19.2v.1" />
    </>
  ),
  wifiOff: (
    <>
      <path d="M3.5 9.5a12 12 0 0 1 4-2.6M20.5 9.5a12 12 0 0 0-6-3.1M6.5 12.8a7.7 7.7 0 0 1 2.4-1.6M17.5 12.8a7.7 7.7 0 0 0-2.4-1.6M12 19.2v.1" />
      <path d="M4 4l16 16" />
    </>
  ),
  refresh: (
    <>
      <path d="M19.5 8A8 8 0 0 0 5 7.5M4.5 4v4h4" />
      <path d="M4.5 16a8 8 0 0 0 14.5.5M19.5 20v-4h-4" />
    </>
  ),
  key: (
    <>
      <circle cx="8" cy="15" r="4" />
      <path d="M11 12l8-8M16 7l2.5 2.5M14 9l2 2" />
    </>
  ),
  eye: (
    <>
      <path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z" />
      <circle cx="12" cy="12" r="2.8" />
    </>
  ),
  eyeOff: (
    <>
      <path d="M9.9 6a9.6 9.6 0 0 1 2.1-.5c6 0 9.5 6.5 9.5 6.5a16 16 0 0 1-2.6 3.4M6.5 7.6A16 16 0 0 0 2.5 12S6 18.5 12 18.5c1.4 0 2.6-.3 3.7-.8" />
      <path d="M4 4l16 16" />
    </>
  ),
  mapPin: (
    <>
      <path d="M12 21s6.5-5.7 6.5-11a6.5 6.5 0 0 0-13 0c0 5.3 6.5 11 6.5 11z" />
      <circle cx="12" cy="10" r="2.3" />
    </>
  ),
  gauge: (
    <>
      <path d="M4.5 17a8.5 8.5 0 1 1 15 0" />
      <path d="M12 13l4-4" />
    </>
  ),
  route: (
    <>
      <circle cx="6" cy="18" r="2" />
      <circle cx="18" cy="6" r="2" />
      <path d="M8 18h7a3 3 0 0 0 0-6H9a3 3 0 0 1 0-6h7" />
    </>
  ),
  info: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 11v5M12 8v.1" />
    </>
  ),
  database: (
    <>
      <ellipse cx="12" cy="6" rx="7" ry="2.8" />
      <path d="M5 6v6c0 1.5 3.1 2.8 7 2.8s7-1.3 7-2.8V6M5 12v6c0 1.5 3.1 2.8 7 2.8s7-1.3 7-2.8v-6" />
    </>
  ),
  copy: (
    <>
      <rect x="8.5" y="8.5" width="11" height="11" rx="2.5" />
      <path d="M15.5 8.5V6.5A2.5 2.5 0 0 0 13 4H6.5A2.5 2.5 0 0 0 4 6.5V13a2.5 2.5 0 0 0 2.5 2.5h2" />
    </>
  ),
  power: (
    <>
      <path d="M12 3.5v8" />
      <path d="M7 6.5a7.5 7.5 0 1 0 10 0" />
    </>
  ),
};

export default function Icon({ name, size = 18, className = '', strokeWidth = 1.9, title }) {
  const body = PATHS[name];
  if (!body) return null;
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={`shrink-0 ${className}`}
      role={title ? 'img' : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
    >
      {body}
    </svg>
  );
}

/** String SVG untuk ikon pada marker Leaflet (divIcon memakai HTML mentah). */
export function iconSvgString(name, { size = 16, color = '#FFFFFF', strokeWidth = 2 } = {}) {
  const map = {
    ambulance:
      '<path d="M3 16V7.5A1.5 1.5 0 0 1 4.5 6H14v10"/><path d="M14 9h3.5L21 12.5V16h-7"/><circle cx="7.5" cy="17" r="1.8"/><circle cx="17" cy="17" r="1.8"/><path d="M8.5 8.5v4M6.5 10.5h4"/>',
    trafficLight:
      '<rect x="8" y="3" width="8" height="18" rx="4"/><circle cx="12" cy="8" r="1.2"/><circle cx="12" cy="12" r="1.2"/><circle cx="12" cy="16" r="1.2"/>',
  };
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="${strokeWidth}" stroke-linecap="round" stroke-linejoin="round">${map[name] || ''}</svg>`;
}
