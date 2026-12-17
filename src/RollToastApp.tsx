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
    const duration = roll.kind === "attack" ? 9000 : 7500;
    timerRef.current = window.setTimeout(() => {
      closeToast();
    }, duration);

    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
    };
  }, [roll, hovered]);

  if (!roll) return null;

  const toneClass =
    roll.kind === "weapon"
      ? "toast-weapon"
      : roll.kind === "attack"
      ? roll.isHit
        ? `toast-${roll.outcome}`
        : "toast-miss"
      : `toast-${roll.outcome}`;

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
              : roll.kind === "attack"
              ? `${roll.attackerName} → ${roll.targetName}`
              : roll.characterName || roll.rollerName}
          </span>
          <span className="toast-sub">
            {roll.kind === "weapon"
              ? `· ${roll.weaponName}`
              : roll.kind === "attack"
              ? `· ${roll.weaponName}`
              : "· Duality"}
          </span>
        </div>
        <button
          type="button"
          className="toast-close-btn"
          title="Close"
          onClick={closeToast}
        >
          ×
        </button>
      </div>

      {/* Attack Roll Layout */}
      {roll.kind === "attack" ? (
        <div className="toast-attack-wrap">
          <div className="toast-body-row">
            <div className="toast-total-box">{roll.attackTotal}</div>

            <div className="toast-breakdown">
              <div className="toast-status-line">
                <span
                  className={`toast-hit-badge ${
                    roll.isHit ? "is-hit" : "is-miss"
                  }`}
                >
                  {roll.outcome === "critical"
                    ? "CRIT HIT"
                    : roll.isHit
                    ? "HIT"
                    : "MISS"}
                </span>
                <span className="toast-vs-dif">
                  vs DIF {roll.targetDifficulty}
                </span>
                {roll.hopeAdded && (
                  <span className="toast-auto-badge auto-hope">+1 HOPE</span>
                )}
                {roll.fearAdded && (
                  <span className="toast-auto-badge auto-fear">+1 FEAR</span>
                )}
              </div>

              <div className="toast-chips">
                <span className="die-chip chip-hope">H: {roll.hopeDie}</span>
                <span className="die-chip chip-fear">F: {roll.fearDie}</span>
                {roll.advantageDie && (
                  <span
                    className={`die-chip ${
                      roll.advantageDie.mode === "adv"
                        ? "chip-adv"
                        : "chip-dis"
                    }`}
                  >
                    {roll.advantageDie.mode === "adv" ? "+" : "-"}
                    {roll.advantageDie.value}
                  </span>
                )}
                {roll.hitMod !== 0 && (
                  <span className="die-chip chip-mod">
                    {roll.hitMod > 0 ? `+${roll.hitMod}` : roll.hitMod}
                  </span>
                )}
              </div>
            </div>
          </div>

          {roll.isHit && (
            <div className="toast-damage-strip">
              <div className="toast-dmg-left">
                <span className="toast-dmg-total">{roll.damageTotal} DMG</span>
                <span className={`toast-sev-badge sev-${roll.severity}`}>
                  {roll.severity?.toUpperCase()} · −{roll.hpLost} HP
                </span>
              </div>
              <div className="toast-dmg-detail">
                {(roll.damageTerms ?? []).map((t, idx) => {
                  const signStr =
                    idx === 0
                      ? t.sign < 0
                        ? "-"
                        : ""
                      : t.sign < 0
                      ? " - "
                      : " + ";
                  return (
                    <span key={idx}>
                      {signStr}
                      {t.rolls ? `[${t.rolls.join(",")}]` : t.subtotal}
                    </span>
                  );
                })}
                {(roll.critBonusDamage ?? 0) > 0 && (
                  <span className="toast-crit-bonus">
                    {" "}
                    + Crit {roll.critBonusDamage}
                  </span>
                )}
              </div>
            </div>
          )}
        </div>
      ) : (
        /* Standard Weapon or Standalone Duality Layout */
        <div className="toast-body-row">
          <div className="toast-total-box">{roll.total}</div>

          <div className="toast-breakdown">
            {roll.kind === "duality" ? (
              <>
                <div className="toast-status-line">
                  <div className={`toast-outcome-pill outcome-${roll.outcome}`}>
                    {roll.outcome === "critical"
                      ? "CRITICAL SUCCESS!"
                      : roll.outcome === "hope"
                      ? "WITH HOPE"
                      : "WITH FEAR"}
                  </div>
                  {roll.hopeAdded && (
                    <span className="toast-auto-badge auto-hope">+1 HOPE</span>
                  )}
                  {roll.fearAdded && (
                    <span className="toast-auto-badge auto-fear">+1 FEAR</span>
                  )}
                </div>
                <div className="toast-chips">
                  <span className="die-chip chip-hope">H: {roll.hopeDie}</span>
                  <span className="die-chip chip-fear">F: {roll.fearDie}</span>
                  {roll.advantageDie && (
                    <span
                      className={`die-chip ${
                        roll.advantageDie.mode === "adv"
                          ? "chip-adv"
                          : "chip-dis"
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
                      idx === 0
                        ? t.sign < 0
                          ? "-"
                          : ""
                        : t.sign < 0
                        ? "-"
                        : "+";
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
      )}
    </div>
  );
};
