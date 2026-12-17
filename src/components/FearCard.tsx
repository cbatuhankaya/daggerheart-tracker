import React, { useState } from "react";
import { FearState, MAX_FEAR } from "../types";
import { EyeIcon, EyeOffIcon, FearSkullIcon, ResetIcon } from "./Icons";

interface FearCardProps {
  fear: FearState;
  isGM: boolean;
  onChange: (next: FearState) => void;
}

const SKULL_SLOTS = Array.from({ length: MAX_FEAR }, (_, i) => i + 1);

export const FearCard: React.FC<FearCardProps> = ({ fear, isGM, onChange }) => {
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

  return (
    <section
      className={`fear-card ${fear.hidden && isGM ? "is-hidden-gm" : ""}`}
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
        <div className="fear-skulls-grid">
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
                <FearSkullIcon active={active} size={34} uid={`f-${slot}`} />
              </button>
            );
          })}
        </div>
      )}
    </section>
  );
};
