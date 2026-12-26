import React, { useState } from "react";
import { FearState, FearTheme, MAX_FEAR } from "../types";
import {
  EyeIcon,
  EyeOffIcon,
  FearGildedIcon,
  FearSkullIcon,
  ResetIcon,
} from "./Icons";

interface FearCardProps {
  fear: FearState;
  isGM: boolean;
  theme?: FearTheme;
  onChange: (next: FearState) => void;
}

const FearCornerFiligree: React.FC = () => (
  <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
    <path
      d="M 1 20 L 1 1 L 20 1"
      fill="none"
      stroke="#f6e09e"
      strokeWidth="2"
      strokeLinecap="square"
    />
    <path d="M 1 11 L 11 1" fill="none" stroke="#c99b42" strokeWidth="1.3" />
    <path
      d="M 5.5 15.5 L 5.5 5.5 L 15.5 5.5"
      fill="none"
      stroke="#ebd086"
      strokeWidth="1.1"
    />
    <polygon points="4.5,4.5 8.5,4.5 4.5,8.5" fill="#fff5d1" />
  </svg>
);

const SKULL_SLOTS = Array.from({ length: MAX_FEAR }, (_, i) => i + 1);

export const FearCard: React.FC<FearCardProps> = ({
  fear,
  isGM,
  theme = "classic",
  onChange,
}) => {
  const [collapsed, setCollapsed] = useState(false);

  if (!isGM && fear.hidden) {
    return null;
  }

  const handleSkullClick = (slot: number) => {
    if (!isGM) return;
    // Clicking the currently active highest skull toggles it off; otherwise sets Fear to slot
    const nextCurrent = slot === fear.current ? slot - 1 : slot;
    onChange({ ...fear, current: nextCurrent });
  };

  const isGilded = theme === "gilded";

  return (
    <section
      className={`fear-card ${isGilded ? "theme-gilded" : ""} ${
        fear.hidden && isGM ? "is-hidden-gm" : ""
      }`}
      aria-label="DM Fear Tracker"
    >
      <div className="fear-header">
        <button
          type="button"
          className="collapse-btn"
          title={collapsed ? "Expand Fear Tracker" : "Collapse Fear Tracker"}
          onClick={() => setCollapsed((v) => !v)}
        >
          {collapsed ? "▸" : "▾"}
        </button>

        <span
          className="fear-title"
          onClick={() => setCollapsed((v) => !v)}
        >
          Fear
        </span>

        <span className="fear-count-pill">
          {fear.current} / {MAX_FEAR}
        </span>

        {fear.hidden && isGM && (
          <span className="gm-tag" title="Hidden from players">
            GM
          </span>
        )}

        <div className="fear-actions">
          {isGM && fear.current > 0 && (
            <button
              type="button"
              className="icon-btn"
              title="Reset Fear to 0"
              onClick={() => onChange({ ...fear, current: 0 })}
            >
              <ResetIcon size={13} />
            </button>
          )}
          {isGM && (
            <button
              type="button"
              className={`icon-btn ${fear.hidden ? "active-warn" : ""}`}
              title={
                fear.hidden
                  ? "Show Fear to Players"
                  : "Hide Fear from Players"
              }
              onClick={() => onChange({ ...fear, hidden: !fear.hidden })}
            >
              {fear.hidden ? <EyeOffIcon size={13} /> : <EyeIcon size={13} />}
            </button>
          )}
        </div>
      </div>

      {!collapsed && (
        <div className={`fear-skulls-grid ${isGilded ? "is-gilded" : ""}`}>
          {isGilded && (
            <div className="fear-gilded-filigree" aria-hidden="true">
              <span className="fg-corner tl">
                <FearCornerFiligree />
              </span>
              <span className="fg-corner tr">
                <FearCornerFiligree />
              </span>
              <span className="fg-corner bl">
                <FearCornerFiligree />
              </span>
              <span className="fg-corner br">
                <FearCornerFiligree />
              </span>
            </div>
          )}
          {SKULL_SLOTS.map((slot) => {
            const active = slot <= fear.current;
            return (
              <button
                key={slot}
                type="button"
                className={`fear-skull-btn ${active ? "is-active" : ""}`}
                disabled={!isGM}
                title={
                  isGM
                    ? active && slot === fear.current
                      ? `Set Fear to ${slot - 1}`
                      : `Set Fear to ${slot}`
                    : `Fear: ${fear.current}/${MAX_FEAR}`
                }
                onClick={() => handleSkullClick(slot)}
              >
                {isGilded ? (
                  <FearGildedIcon active={active} size={34} uid={`fg-${slot}`} />
                ) : (
                  <FearSkullIcon active={active} size={34} uid={`f-${slot}`} />
                )}
              </button>
            );
          })}
        </div>
      )}
    </section>
  );
};
