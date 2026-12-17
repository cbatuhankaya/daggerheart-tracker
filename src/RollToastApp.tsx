import React, { useEffect, useRef, useState } from "react";
import OBR from "@owlbear-rodeo/sdk";
import {
  ROLL_BROADCAST_CHANNEL,
  ROLL_POPOVER_ID,
  RollPayload,
} from "./types";

function parseInitialRoll(): RollPayload | null {
  try {
    const params = new URLSearchParams(window.location.search);
    const raw = params.get("r");
    if (!raw) return null;
    return JSON.parse(raw) as RollPayload;
  } catch {
    return null;
  }
}

export const RollToastApp: React.FC = () => {
  const [roll, setRoll] = useState<RollPayload | null>(parseInitialRoll);
  const [hovered, setHovered] = useState(false);
  const timerRef = useRef<number | null>(null);

  const closeToast = () => {
    OBR.popover.close(ROLL_POPOVER_ID).catch(() => {});
  };

  useEffect(() => {
    let unsub: (() => void) | null = null;
    OBR.onReady(() => {
      unsub = OBR.broadcast.onMessage(ROLL_BROADCAST_CHANNEL, (event) => {
        const payload = event.data as RollPayload;
        if (payload && payload.id) {
          setRoll(payload);
        }
      });
    });
    return () => {
      unsub?.();
    };
  }, []);

  useEffect(() => {
    if (!roll || hovered) return;
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
    }
    timerRef.current = window.setTimeout(() => {
      closeToast();
    }, 7500);

    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
    };
  }, [roll, hovered]);

  if (!roll) return null;

  const toneClass =
    roll.kind === "duality" ? `toast-${roll.outcome}` : "toast-weapon";

  return (
    <div
      className={`roll-toast-card ${toneClass}`}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
    >
      <div className="toast-header">
        <div className="toast-title-wrap">
          {roll.isSecret && <span className="roll-gm-badge">GM</span>}
          <span className="toast-who">
            {roll.kind === "weapon"
              ? roll.characterName
              : roll.characterName || roll.rollerName}
          </span>
          <span className="toast-sub">
            {roll.kind === "weapon" ? `· ${roll.weaponName}` : "· Duality"}
          </span>
        </div>
        <button
          type="button"
          className="toast-close-btn"
          title="Kapat"
          onClick={closeToast}
        >
          ×
        </button>
      </div>

      <div className="toast-body-row">
        <div className="toast-total-box">{roll.total}</div>

        <div className="toast-breakdown">
          {roll.kind === "duality" ? (
            <>
              <div className={`toast-outcome-pill outcome-${roll.outcome}`}>
                {roll.outcome === "critical"
                  ? "KRİTİK BAŞARI!"
                  : roll.outcome === "hope"
                  ? "HOPE İLE"
                  : "FEAR İLE"}
              </div>
              <div className="toast-chips">
                <span className="die-chip chip-hope">H: {roll.hopeDie}</span>
                <span className="die-chip chip-fear">F: {roll.fearDie}</span>
                {roll.advantageDie && (
                  <span
                    className={`die-chip ${
                      roll.advantageDie.mode === "adv" ? "chip-adv" : "chip-dis"
                    }`}
                  >
                    {roll.advantageDie.mode === "adv" ? "+" : "-"}
                    {roll.advantageDie.value}
                  </span>
                )}
                {roll.modifier !== 0 && (
                  <span className="die-chip chip-mod">
                    {roll.modifier > 0 ? `+${roll.modifier}` : roll.modifier}
                  </span>
                )}
              </div>
            </>
          ) : (
            <>
              <div className="toast-formula">{roll.formula}</div>
              <div className="toast-chips">
                {roll.terms.map((t, idx) => {
                  const signStr =
                    idx === 0 ? (t.sign < 0 ? "-" : "") : t.sign < 0 ? "-" : "+";
                  return (
                    <span key={idx} className="die-chip chip-weapon">
                      {signStr}
                      {t.rolls ? `[${t.rolls.join(", ")}]` : t.subtotal}
                    </span>
                  );
                })}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
