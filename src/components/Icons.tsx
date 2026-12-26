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
 * Ornate antique-gold & royal-amethyst faceted Fear crystal sigil
 * crafted to harmonize with the Velutan/gold Party HUD & purple Fear d12.
 */
export const FearGildedIcon: React.FC<{
  active: boolean;
  size?: number;
  uid?: string;
}> = ({ active, size = 34, uid = "g" }) => {
  const goldGradId = `fg-gold-${uid}`;
  const gemGradId = `fg-gem-${uid}`;
  const coreGlowId = `fg-core-${uid}`;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 48 48"
      className={`fear-gilded-svg ${active ? "is-active" : "is-inactive"}`}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={goldGradId} x1="0%" y1="0%" x2="100%" y2="100%">
          {active ? (
            <>
              <stop offset="0%" stopColor="#fff6d6" />
              <stop offset="45%" stopColor="#e5be66" />
              <stop offset="100%" stopColor="#946821" />
            </>
          ) : (
            <>
              <stop offset="0%" stopColor="#6a5430" />
              <stop offset="50%" stopColor="#46371e" />
              <stop offset="100%" stopColor="#261d10" />
            </>
          )}
        </linearGradient>

        <radialGradient id={gemGradId} cx="42%" cy="34%" r="68%">
          {active ? (
            <>
              <stop offset="0%" stopColor="#f5d0fe" />
              <stop offset="32%" stopColor="#c084fc" />
              <stop offset="68%" stopColor="#7e22ce" />
              <stop offset="100%" stopColor="#3b0764" />
            </>
          ) : (
            <>
              <stop offset="0%" stopColor="#1e1930" />
              <stop offset="65%" stopColor="#110e1c" />
              <stop offset="100%" stopColor="#08070d" />
            </>
          )}
        </radialGradient>

        {active && (
          <radialGradient id={coreGlowId} cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#ffffff" stopOpacity="0.95" />
            <stop offset="40%" stopColor="#f0abfc" stopOpacity="0.72" />
            <stop offset="100%" stopColor="#9333ea" stopOpacity="0" />
          </radialGradient>
        )}
      </defs>

      {/* Outer sculpted antique-gold gothic diamond bezel */}
      <polygon
        points="24,2.5 39.5,14 43.5,24 39.5,34 24,45.5 8.5,34 4.5,24 8.5,14"
        fill={active ? "#1a1126" : "#0b0a12"}
        stroke={`url(#${goldGradId})`}
        strokeWidth={active ? "2.1" : "1.5"}
        strokeLinejoin="miter"
      />

      {/* Cardinal gold crown studs */}
      <polygon
        points="24,1.2 26.2,4.6 24,6.4 21.8,4.6"
        fill={`url(#${goldGradId})`}
      />
      <polygon
        points="24,46.8 26.2,43.4 24,41.6 21.8,43.4"
        fill={`url(#${goldGradId})`}
      />
      <polygon
        points="2.8,24 6.2,21.8 7.8,24 6.2,26.2"
        fill={`url(#${goldGradId})`}
      />
      <polygon
        points="45.2,24 41.8,21.8 40.2,24 41.8,26.2"
        fill={`url(#${goldGradId})`}
      />

      {/* Inner faceted Fear crystal */}
      <polygon
        points="24,7.5 36.2,24 24,40.5 11.8,24"
        fill={`url(#${gemGradId})`}
        stroke={active ? "#f6e09e" : "#3f321c"}
        strokeWidth="1.2"
        strokeLinejoin="round"
      />

      {/* Crystal facet geometry lines */}
      <path
        d="M24 7.5 L29.4 24 L24 40.5 L18.6 24 Z M11.8 24 L18.6 24 M29.4 24 L36.2 24 M24 7.5 L24 16 M24 32 L24 40.5"
        fill="none"
        stroke={active ? "rgba(255, 246, 214, 0.45)" : "rgba(180, 148, 86, 0.16)"}
        strokeWidth="0.95"
      />

      {/* Luminous amethyst-gold Fear slit/core when active */}
      {active ? (
        <>
          <circle cx="24" cy="24" r="9" fill={`url(#${coreGlowId})`} />
          <polygon
            points="24,15.5 26.3,24 24,32.5 21.7,24"
            fill="#fff7ed"
            opacity="0.92"
          />
          <polygon
            points="24,18.2 25.1,24 24,29.8 22.9,24"
            fill="#4c1d95"
          />
        </>
      ) : (
        <polygon
          points="24,18.5 25.6,24 24,29.5 22.4,24"
          fill="#06050a"
          stroke="rgba(148, 120, 68, 0.2)"
          strokeWidth="0.7"
        />
      )}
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
