import React from 'react';

interface Props {
  styleKey: string;
  photoUrls?: string[];
  alt: string;
}

const PALETTES: Record<string, { body: string; wash: string; accent: string; shape: 'suv' | 'pickup' | 'sedan' | 'hatch' | 'bus' }> = {
  suv_gold: { body: '#DDA13B', wash: '#F4DFB4', accent: '#0F1E3D', shape: 'suv' },
  suv_olive: { body: '#6D855E', wash: '#DCE6D3', accent: '#1F2F1D', shape: 'suv' },
  pickup_silver: { body: '#9AA8B6', wash: '#DDE5EC', accent: '#0F1E3D', shape: 'pickup' },
  sedan_pearl: { body: '#EFECE6', wash: '#D9E8EA', accent: '#1F6E7A', shape: 'sedan' },
  sedan_navy: { body: '#36557D', wash: '#D4E0EE', accent: '#D99B26', shape: 'sedan' },
  hatch_blue: { body: '#2D7B91', wash: '#D1EAEE', accent: '#0F1E3D', shape: 'hatch' },
  ev_teal: { body: '#236F75', wash: '#CBE6E5', accent: '#D99B26', shape: 'sedan' },
  bus_white: { body: '#EAE6DD', wash: '#E9DEC8', accent: '#0F1E3D', shape: 'bus' },
};

export const WatercolorVehicleArt: React.FC<Props> = ({ styleKey, photoUrls, alt }) => {
  if (photoUrls && photoUrls.length > 0) {
    return <img src={photoUrls[0]} alt={alt} loading="lazy" />;
  }

  const p = PALETTES[styleKey] || PALETTES.suv_gold;

  return (
    <svg
      viewBox="0 0 400 240"
      role="img"
      aria-label={alt}
      style={{ width: '100%', height: '100%', background: '#FAF6EE', display: 'block' }}
    >
      <defs>
        <radialGradient id={`wash-${styleKey}`} cx="50%" cy="48%" r="55%">
          <stop offset="0%" stopColor={p.wash} stopOpacity="0.95" />
          <stop offset="100%" stopColor="#FAF6EE" stopOpacity="0" />
        </radialGradient>
      </defs>

      {/* Soft watercolor sky & hill wash */}
      <ellipse cx="205" cy="126" rx="175" ry="84" fill={`url(#wash-${styleKey})`} />
      <path
        d="M 24 166 Q 110 132 195 148 T 378 142 L 378 188 L 24 188 Z"
        fill="#1F6E7A"
        opacity="0.11"
      />
      {/* Hand-inked Kingston road line */}
      <line x1="36" y1="186" x2="364" y2="186" stroke="#0F1E3D" strokeWidth="1.6" strokeOpacity="0.32" strokeDasharray="8 6" />
      <ellipse cx="202" cy="187" rx="112" ry="8" fill="#0F1E3D" opacity="0.1" />

      {p.shape === 'pickup' && (
        <g stroke="#162238" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
          <path d="M 68 158 L 68 124 L 172 124 L 188 92 L 266 92 L 302 120 L 336 128 L 338 158 Z" fill={p.body} />
          <path d="M 193 98 L 260 98 L 288 120 L 184 120 Z" fill="#FFFDF8" fillOpacity="0.78" />
          <line x1="230" y1="98" x2="230" y2="156" strokeOpacity="0.45" />
          <circle cx="122" cy="162" r="24" fill="#2A3444" />
          <circle cx="122" cy="162" r="12" fill="#E9E3D5" />
          <circle cx="288" cy="162" r="24" fill="#2A3444" />
          <circle cx="288" cy="162" r="12" fill="#E9E3D5" />
        </g>
      )}

      {p.shape === 'bus' && (
        <g stroke="#162238" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
          <rect x="74" y="84" width="248" height="78" rx="16" fill={p.body} />
          <path d="M 92 98 H 302 V 126 H 92 Z" fill="#FFFDF8" fillOpacity="0.82" />
          <line x1="146" y1="98" x2="146" y2="126" />
          <line x1="202" y1="98" x2="202" y2="126" />
          <line x1="258" y1="98" x2="258" y2="126" />
          <line x1="78" y1="142" x2="320" y2="142" stroke={p.accent} strokeWidth="3" strokeOpacity="0.5" />
          <circle cx="126" cy="164" r="21" fill="#2A3444" />
          <circle cx="126" cy="164" r="10" fill="#E9E3D5" />
          <circle cx="276" cy="164" r="21" fill="#2A3444" />
          <circle cx="276" cy="164" r="10" fill="#E9E3D5" />
        </g>
      )}

      {(p.shape === 'suv' || p.shape === 'hatch') && (
        <g stroke="#162238" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
          <path d="M 80 158 L 84 124 L 116 92 L 246 92 L 292 122 L 326 130 L 328 158 Z" fill={p.body} />
          <path d="M 124 99 L 240 99 L 278 122 L 106 122 Z" fill="#FFFDF8" fillOpacity="0.8" />
          <line x1="192" y1="99" x2="192" y2="156" strokeOpacity="0.45" />
          <circle cx="132" cy="162" r="23" fill="#2A3444" />
          <circle cx="132" cy="162" r="11" fill="#E9E3D5" />
          <circle cx="274" cy="162" r="23" fill="#2A3444" />
          <circle cx="274" cy="162" r="11" fill="#E9E3D5" />
        </g>
      )}

      {p.shape === 'sedan' && (
        <g stroke="#162238" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
          <path d="M 74 158 L 78 128 L 128 122 L 164 94 L 246 94 L 288 122 L 330 130 L 332 158 Z" fill={p.body} />
          <path d="M 168 100 L 242 100 L 276 122 L 142 122 Z" fill="#FFFDF8" fillOpacity="0.8" />
          <line x1="205" y1="100" x2="205" y2="156" strokeOpacity="0.45" />
          <circle cx="128" cy="162" r="22" fill="#2A3444" />
          <circle cx="128" cy="162" r="10.5" fill="#E9E3D5" />
          <circle cx="280" cy="162" r="22" fill="#2A3444" />
          <circle cx="280" cy="162" r="10.5" fill="#E9E3D5" />
        </g>
      )}
    </svg>
  );
};
