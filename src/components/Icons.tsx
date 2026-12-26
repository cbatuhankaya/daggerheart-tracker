import React from "react";

interface IconProps {
  size?: number;
  className?: string;
}

export const HeartIcon: React.FC<IconProps> = ({ size = 15, className }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" className={className} fill="#ef4444">
    <path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z" />
  </svg>
);

export const StressIcon: React.FC<IconProps> = ({ size = 15, className }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" className={className} fill="#facc15">
    <path d="M13 2L4 14h6l-1 8 9-12h-6l1-8z" />
  </svg>
);

export const ArmorIcon: React.FC<IconProps> = ({ size = 15, className }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" className={className} fill="#94a3b8">
    <path d="M12 2L4 5.5v6.2c0 4.9 3.4 9.4 8 10.8 4.6-1.4 8-5.9 8-10.8V5.5L12 2z" />
  </svg>
);

export const HopeIcon: React.FC<IconProps> = ({ size = 15, className }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" className={className}>
    <polygon
      points="12,2 22,12 12,22 2,12"
      fill="#8b5cf6"
      stroke="#facc15"
      strokeWidth="2.4"
    />
  </svg>
);

export const EvasionIcon: React.FC<IconProps> = ({ size = 15, className }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" className={className} fill="#22c55e">
    <circle cx="15" cy="4.5" r="2.2" />
    <path d="M10.5 9.2l2.6-1.4c.7-.4 1.6-.2 2.1.4l1.5 2c.3.4.8.7 1.3.7H20v2h-2.4c-1.1 0-2.1-.5-2.8-1.4l-.6-.8-1.6 2.8 2.8 2.3c.5.4.7 1 .6 1.6l-.8 4.1h-2.1l.7-3.4-3-2.5-1.6 2.8-3.6 1.5-.8-1.9 2.9-1.2 2.5-4.4-1.3-.7-1.6 2.1-1.6-1.2 2.2-2.9c.5-.6 1.3-.9 2-.7l.3.1z" />
  </svg>
);

/* Clean solid crossed swords with clear separation at the crossing */
export const DifficultyIcon: React.FC<IconProps> = ({ size = 15, className }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" className={className}>
    <path d="M2.5 2.5 L6.2 3.3 L16.2 13.3 L13.3 16.2 L3.3 6.2 Z" fill="#16a34a" />
    <path d="M12.2 18.2 L18.2 12.2 L19.6 13.6 L13.6 19.6 Z" fill="#16a34a" />
    <path d="M16.1 17.5 L17.5 16.1 L20.8 19.4 L19.4 20.8 Z" fill="#16a34a" />
    <circle cx="20.4" cy="20.4" r="1.4" fill="#16a34a" />

    <path
      d="M21.5 2.5 L20.7 6.2 L10.7 16.2 L7.8 13.3 L17.8 3.3 Z"
      fill="#4ade80"
      stroke="#0d0f14"
      strokeWidth="1.7"
      strokeLinejoin="round"
      paintOrder="stroke"
    />
    <path d="M5.8 12.2 L11.8 18.2 L10.4 19.6 L4.4 13.6 Z" fill="#4ade80" />
    <path d="M6.5 16.1 L7.9 17.5 L4.6 20.8 L3.2 19.4 Z" fill="#4ade80" />
    <circle cx="3.6" cy="20.4" r="1.4" fill="#4ade80" />
  </svg>
);

/* Single sword icon for automated target attacks */
export const SwordIcon: React.FC<IconProps> = ({ size = 13, className }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    className={className}
    fill="none"
    stroke="currentColor"
    strokeWidth="2.1"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <path d="M14.5 17.5L3 6V3h3l11.5 11.5" />
    <path d="M13 19l6-6" />
    <path d="M16 16l4 4" />
    <path d="M19 21l2-2" />
  </svg>
);

/* Detailed Fear Skull icon: warm bone + glowing red eyes when active, desaturated grey when inactive */
export const FearSkullIcon: React.FC<{
  active: boolean;
  size?: number;
  uid: string;
}> = ({ active, size = 34, uid }) => {
  const gradId = `skull-grad-${uid}`;
  const eyeId = `skull-eye-${uid}`;

  return (
    <svg width={size} height={size} viewBox="0 0 48 48" className="fear-skull-svg">
      <defs>
        <radialGradient id={gradId} cx="45%" cy="32%" r="65%">
          {active ? (
            <>
              <stop offset="0%" stopColor="#fff4d6" />
              <stop offset="58%" stopColor="#e5caa0" />
              <stop offset="100%" stopColor="#a78968" />
            </>
          ) : (
            <>
              <stop offset="0%" stopColor="#e5e7eb" />
              <stop offset="58%" stopColor="#b8bec9" />
              <stop offset="100%" stopColor="#6b7280" />
            </>
          )}
        </radialGradient>
        {active && (
          <radialGradient id={eyeId} cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#ffffff" />
            <stop offset="35%" stopColor="#ff6b6b" />
            <stop offset="72%" stopColor="#ef4444" stopOpacity="0.88" />
            <stop offset="100%" stopColor="#dc2626" stopOpacity="0" />
          </radialGradient>
        )}
      </defs>

      {/* Cranium & cheekbones */}
      <path
        d="M24 5 C13.5 5 7 12.2 7 21.8 C7 27.1 9.6 31.1 13.5 33.4 L14.5 39.2 C14.8 40.9 16.2 42 17.9 42 L30.1 42 C31.8 42 33.2 40.9 33.5 39.2 L34.5 33.4 C38.4 31.1 41 27.1 41 21.8 C41 12.2 34.5 5 24 5 Z"
        fill={`url(#${gradId})`}
        stroke={active ? "#5c4230" : "#374151"}
        strokeWidth="1.6"
        strokeLinejoin="round"
      />

      {/* Subtle forehead fracture lines */}
      <path
        d="M17.2 7.2 L19.4 13.2 L17.6 16.8 M28.5 6.4 L27.2 10.6"
        fill="none"
        stroke={active ? "rgba(92,66,48,0.45)" : "rgba(55,65,81,0.45)"}
        strokeWidth="1.1"
        strokeLinecap="round"
      />

      {/* Eye sockets */}
      <ellipse cx="17.2" cy="24.5" rx="4.2" ry="4.4" fill={active ? "#451313" : "#111827"} />
      <ellipse cx="30.8" cy="24.5" rx="4.2" ry="4.4" fill={active ? "#451313" : "#111827"} />

      {/* Glowing red eyes when active */}
      {active && (
        <>
          <circle cx="17.2" cy="24.5" r="7.2" fill={`url(#${eyeId})`} />
          <circle cx="30.8" cy="24.5" r="7.2" fill={`url(#${eyeId})`} />
          <circle cx="17.2" cy="24.5" r="1.6" fill="#fff5f5" />
          <circle cx="30.8" cy="24.5" r="1.6" fill="#fff5f5" />
        </>
      )}

      {/* Nasal cavity */}
      <path
        d="M24 27.2 L21.8 32.5 L24 31.6 L26.2 32.5 Z"
        fill={active ? "#3d2218" : "#1f2937"}
      />

      {/* Teeth lines */}
      <path
        d="M17.2 36.6 L17.2 41.6 M20.6 36.2 L20.6 41.8 M24 36.0 L24 41.8 M27.4 36.2 L27.4 41.8 M30.8 36.6 L30.8 41.6"
        stroke={active ? "#5c4230" : "#374151"}
        strokeWidth="1.3"
        strokeLinecap="round"
      />
    </svg>
  );
};

/**
 * Gothic sculpted antique-gold & obsidian Fear skull crafted to harmonize
 * with the Velutan gold Party HUD frames & purple Fear d12 in OBS.
 */
export const FearGildedIcon: React.FC<{
  active: boolean;
  size?: number;
  uid?: string;
}> = ({ active, size = 34, uid = "g" }) => {
  const skullGradId = `fg-skull-${uid}`;
  const jawGradId = `fg-jaw-${uid}`;
  const eyeGlowId = `fg-eye-${uid}`;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 48 48"
      className={`fear-gilded-svg ${active ? "is-active" : "is-inactive"}`}
      aria-hidden="true"
    >
      <defs>
        <radialGradient id={skullGradId} cx="46%" cy="28%" r="72%">
          {active ? (
            <>
              <stop offset="0%" stopColor="#fff3c4" />
              <stop offset="38%" stopColor="#dfb35c" />
              <stop offset="76%" stopColor="#946624" />
              <stop offset="100%" stopColor="#4c310e" />
            </>
          ) : (
            <>
              <stop offset="0%" stopColor="#453f4f" />
              <stop offset="48%" stopColor="#262230" />
              <stop offset="100%" stopColor="#110f18" />
            </>
          )}
        </radialGradient>

        <linearGradient id={jawGradId} x1="0%" y1="0%" x2="0%" y2="100%">
          {active ? (
            <>
              <stop offset="0%" stopColor="#c59440" />
              <stop offset="100%" stopColor="#5c3c12" />
            </>
          ) : (
            <>
              <stop offset="0%" stopColor="#262230" />
              <stop offset="100%" stopColor="#0f0d15" />
            </>
          )}
        </linearGradient>

        {active && (
          <radialGradient id={eyeGlowId} cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#ffffff" />
            <stop offset="28%" stopColor="#f0abfc" />
            <stop offset="65%" stopColor="#a855f7" stopOpacity="0.9" />
            <stop offset="100%" stopColor="#7e22ce" stopOpacity="0" />
          </radialGradient>
        )}
      </defs>

      {/* Sculpted gothic cranium with sharp cheekbones */}
      <path
        d="M24 3.5 C13.2 3.5 6.8 10.8 6.8 20.5 C6.8 25.2 8.8 28.6 11.4 30.8 L12.4 35.8 C12.7 37.1 13.7 38 15 38.2 L16.2 43.2 C16.5 44.1 17.3 44.6 18.2 44.6 L29.8 44.6 C30.7 44.6 31.5 44.1 31.8 43.2 L33 38.2 C34.3 38 35.3 37.1 35.6 35.8 L36.6 30.8 C39.2 28.6 41.2 25.2 41.2 20.5 C41.2 10.8 34.8 3.5 24 3.5 Z"
        fill={`url(#${skullGradId})`}
        stroke={active ? "#f6e09e" : "#4a3c24"}
        strokeWidth={active ? "1.35" : "1.1"}
        strokeLinejoin="round"
      />

      {/* Lower maxilla / jaw shadow */}
      <path
        d="M15.4 36.2 L32.6 36.2 L31.6 43.6 C31.4 44.1 30.8 44.4 30.2 44.4 L17.8 44.4 C17.2 44.4 16.6 44.1 16.4 43.6 Z"
        fill={`url(#${jawGradId})`}
        opacity="0.72"
      />

      {/* Carved brow ridge & gothic forehead rune crack */}
      <path
        d="M11.6 19.2 Q17.4 17.2 24 20.4 Q30.6 17.2 36.4 19.2"
        fill="none"
        stroke={active ? "#4a2c0c" : "#0b0910"}
        strokeWidth="1.5"
        strokeLinecap="round"
      />
      <path
        d="M24 5.8 L22.8 11.2 L24.6 14.4 L24 18.2 M16.4 7.8 L18.2 12.6"
        fill="none"
        stroke={active ? "rgba(74, 44, 12, 0.55)" : "rgba(9, 8, 14, 0.7)"}
        strokeWidth="1.05"
        strokeLinecap="round"
      />

      {/* Hollow cheekbone shadows */}
      <path
        d="M9.6 26.8 L14.2 31.2 L13.4 34.4 M38.4 26.8 L33.8 31.2 L34.6 34.4"
        fill="none"
        stroke={active ? "rgba(62, 36, 9, 0.65)" : "rgba(7, 6, 11, 0.8)"}
        strokeWidth="1.25"
        strokeLinecap="round"
      />

      {/* Angular menacing gothic eye sockets */}
      <path
        d="M11.8 21.8 L21.4 23.6 L19.8 28.4 L13.2 27.6 Z"
        fill={active ? "#190726" : "#07060b"}
        stroke={active ? "#3d1e0a" : "#15121c"}
        strokeWidth="0.9"
        strokeLinejoin="round"
      />
      <path
        d="M36.2 21.8 L26.6 23.6 L28.2 28.4 L34.8 27.6 Z"
        fill={active ? "#190726" : "#07060b"}
        stroke={active ? "#3d1e0a" : "#15121c"}
        strokeWidth="0.9"
        strokeLinejoin="round"
      />

      {/* Glowing arcane violet-flame Fear eyes when active */}
      {active && (
        <>
          <circle cx="16.8" cy="25.1" r="7.4" fill={`url(#${eyeGlowId})`} />
          <circle cx="31.2" cy="25.1" r="7.4" fill={`url(#${eyeGlowId})`} />
          <polygon
            points="14.2,24.4 17.2,23.6 19.2,25.6 16.4,26.6"
            fill="#fdf4ff"
          />
          <polygon
            points="33.8,24.4 30.8,23.6 28.8,25.6 31.6,26.6"
            fill="#fdf4ff"
          />
        </>
      )}

      {/* Sharp gothic nasal cavity */}
      <path
        d="M24 27.6 L21.5 33.4 L24 32.1 L26.5 33.4 Z"
        fill={active ? "#241206" : "#07060b"}
      />

      {/* Carved skull teeth */}
      <path
        d="M17.8 38.2 L17.8 44.1 M20.9 37.8 L20.9 44.3 M24 37.6 L24 44.3 M27.1 37.8 L27.1 44.3 M30.2 38.2 L30.2 44.1"
        stroke={active ? "#3b230a" : "#09080f"}
        strokeWidth="1.45"
        strokeLinecap="round"
      />
      <path
        d="M16.5 40.9 L31.5 40.9"
        stroke={active ? "rgba(59, 35, 10, 0.55)" : "rgba(9, 8, 15, 0.7)"}
        strokeWidth="0.9"
      />
    </svg>
  );
};

export const DiceIcon: React.FC<IconProps> = ({ size = 13, className }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    className={className}
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinejoin="round"
  >
    <polygon points="12,2 21,7 21,17 12,22 3,17 3,7" />
    <polygon points="12,6 18,16 6,16" />
    <line x1="12" y1="2" x2="12" y2="6" />
    <line x1="21" y1="7" x2="18" y2="16" />
    <line x1="3" y1="7" x2="6" y2="16" />
  </svg>
);

export const EyeIcon: React.FC<IconProps> = ({ size = 14, className }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    className={className}
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <path d="M1 12s4-7 11-7 11 7 11 7-4 7-11 7S1 12 1 12z" />
    <circle cx="12" cy="12" r="3" />
  </svg>
);

export const EyeOffIcon: React.FC<IconProps> = ({ size = 14, className }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    className={className}
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <path d="M17.94 17.94A10.94 10.94 0 0 1 12 19c-7 0-11-7-11-7a21.8 21.8 0 0 1 5.06-5.94" />
    <path d="M9.9 4.24A10.8 10.8 0 0 1 12 4c7 0 11 7 11 7a21.8 21.8 0 0 1-2.16 3.19" />
    <line x1="1" y1="1" x2="23" y2="23" />
  </svg>
);

export const PencilIcon: React.FC<IconProps> = ({ size = 13, className }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    className={className}
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <path d="M12 20h9" />
    <path d="M16.5 3.5a2.12 2.12 0 1 1 3 3L7 19l-4 1 1-4 12.5-12.5z" />
  </svg>
);

export const CheckIcon: React.FC<IconProps> = ({ size = 13, className }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    className={className}
    fill="none"
    stroke="currentColor"
    strokeWidth="2.5"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <polyline points="20 6 9 17 4 12" />
  </svg>
);

export const TrashIcon: React.FC<IconProps> = ({ size = 13, className }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    className={className}
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <polyline points="3 6 5 6 21 6" />
    <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
    <path d="M10 11v6M14 11v6" />
  </svg>
);

export const FolderPlusIcon: React.FC<IconProps> = ({ size = 14, className }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    className={className}
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z" />
    <line x1="12" y1="11" x2="12" y2="17" />
    <line x1="9" y1="14" x2="15" y2="14" />
  </svg>
);

export const ResetIcon: React.FC<IconProps> = ({ size = 13, className }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    className={className}
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
    <path d="M3 3v5h5" />
  </svg>
);
