import React, { useEffect, useRef, useState } from "react";
import OBR from "@owlbear-rodeo/sdk";
import {
  AttackRollPayload,
  LAST_TOAST_STORAGE_KEY,
  LOCAL_ROLL_LOG_CHANNEL,
  ROLL_BROADCAST_CHANNEL,
  ROLL_POPOVER_ID,
  RollPayload,
} from "./types";

function parseInitialRoll(): RollPayload | null {
  try {
    const params = new URLSearchParams(window.location.search);
    const raw = params.get("r");
    if (raw) {
      return JSON.parse(raw) as RollPayload;
    }
    const id = params.get("id");
    if (id) {
      const stored = localStorage.getItem(LAST_TOAST_STORAGE_KEY);
      if (stored) {
        const parsed = JSON.parse(stored) as RollPayload;
        if (parsed && parsed.id === id) {
          return parsed;
        }
      }
    }
    return null;
  } catch {
    return null;
  }
}

function renderDamageBreakdown(roll: AttackRollPayload) {
  return (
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
  );
}

export const RollToastApp: React.FC = () => {
  const [roll, setRoll] = useState<RollPayload | null>(parseInitialRoll);
  const [hovered, setHovered] = useState(false);
  const timerRef = useRef<number | null>(null);

  const closeToast = () => {
    OBR.popover.close(ROLL_POPOVER_ID).catch(() => {});
  };

  useEffect(() => {
    let unsubRemote: (() => void) | null = null;
    let unsubLocal: (() => void) | null = null;
    OBR.onReady(() => {
      unsubRemote = OBR.broadcast.onMessage(
        ROLL_BROADCAST_CHANNEL,
        (event) => {
          const payload = event.data as RollPayload;
          if (payload && payload.id) {
            setRoll(payload);
          }
        }
      );
      unsubLocal = OBR.broadcast.onMessage(LOCAL_ROLL_LOG_CHANNEL, (event) => {
        const payload = event.data as RollPayload;
        if (payload && payload.id) {
          setRoll(payload);
        }
      });
    });
    return () => {
      unsubRemote?.();
      unsubLocal?.();
    };
  }, []);

  useEffect(() => {
    if (!roll || hovered) return;
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
    }
    const duration =
      roll.kind === "attack"
        ? roll.targets.length > 1
          ? 11000
          : 9000
        : 7500;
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

  const isMultiAttack =
    roll.kind === "attack" &&
    Array.isArray(roll.targets) &&
    roll.targets.length > 1;
  const singleTarget =
    roll.kind === "attack" && Array.isArray(roll.targets)
      ? roll.targets[0]
      : undefined;

  let toneClass = "toast-weapon";
  if (roll.kind === "duality") {
    toneClass = `toast-${roll.outcome}`;
  } else if (roll.kind === "attack") {
    if (!roll.anyHit) {
      toneClass = "toast-miss";
    } else if (roll.isCritical) {
      toneClass = "toast-critical";
    } else if (roll.attackSource === "gm") {
      toneClass = "toast-weapon";
    } else {
      toneClass = `toast-${roll.outcome ?? "hope"}`;
    }
  }

  const renderAttackChips = (attack: AttackRollPayload) => {
    if (attack.attackSource === "gm") {
      const rolls = attack.d20Rolls ?? [];
      const advMode = attack.gmAdvantageMode ?? "none";
      const d20Label =
        advMode === "adv" && rolls.length === 2
          ? `ADV: ${attack.d20Chosen} (${rolls[0]}, ${rolls[1]})`
          : advMode === "dis" && rolls.length === 2
          ? `DIS: ${attack.d20Chosen} (${rolls[0]}, ${rolls[1]})`
          : `d20: ${attack.d20Chosen ?? rolls[0] ?? 0}`;

      const chipClass =
        advMode === "adv"
          ? "chip-adv"
          : advMode === "dis"
          ? "chip-dis"
          : "chip-d20";

      return (
        <div className="toast-chips">
          <span className={`die-chip ${chipClass}`}>{d20Label}</span>
          {attack.hitMod !== 0 && (
            <span className="die-chip chip-mod">
              {attack.hitMod > 0 ? `+${attack.hitMod}` : attack.hitMod}
            </span>
          )}
        </div>
      );
    }

    return (
      <div className="toast-chips">
        <span className="die-chip chip-hope">H: {attack.hopeDie}</span>
        <span className="die-chip chip-fear">F: {attack.fearDie}</span>
        {attack.advantageDie && (
          <span
            className={`die-chip ${
              attack.advantageDie.mode === "adv" ? "chip-adv" : "chip-dis"
            }`}
          >
            {attack.advantageDie.mode === "adv" ? "+" : "-"}
            {attack.advantageDie.value}
          </span>
        )}
        {attack.hitMod !== 0 && (
          <span className="die-chip chip-mod">
            {attack.hitMod > 0 ? `+${attack.hitMod}` : attack.hitMod}
          </span>
        )}
      </div>
    );
  };

  const defLabel =
    roll.kind === "attack" && roll.attackSource === "gm" ? "EVA" : "DIF";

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
              ? isMultiAttack
                ? `${roll.attackerName} → ${roll.targets.length} Targets`
                : `${roll.attackerName} → ${singleTarget?.targetName ?? "Target"}`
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

      {/* Attack Roll Layout (Single & Multi-Target, PC & GM) */}
      {roll.kind === "attack" ? (
        <div className="toast-attack-wrap">
          <div className="toast-body-row">
            <div className="toast-total-box">{roll.attackTotal}</div>

            <div className="toast-breakdown">
              <div className="toast-status-line">
                {isMultiAttack ? (
                  <span
                    className={`toast-hit-badge ${
                      roll.anyHit ? "is-hit" : "is-miss"
                    }`}
                  >
                    {roll.isCritical
                      ? `CRIT · ${
                          roll.targets.filter((t) => t.isHit).length
                        }/${roll.targets.length} HIT`
                      : roll.anyHit
                      ? `${roll.targets.filter((t) => t.isHit).length}/${
                          roll.targets.length
                        } HIT`
                      : "ALL MISS"}
                  </span>
                ) : (
                  <>
                    <span
                      className={`toast-hit-badge ${
                        roll.anyHit ? "is-hit" : "is-miss"
                      }`}
                    >
                      {roll.isCritical
                        ? "CRIT HIT"
                        : roll.anyHit
                        ? "HIT"
                        : "MISS"}
                    </span>
                    {singleTarget && (
                      <span className="toast-vs-dif">
                        vs {defLabel} {singleTarget.defense}
                      </span>
                    )}
                  </>
                )}

                {roll.hopeAdded && (
                  <span className="toast-auto-badge auto-hope">+1 HOPE</span>
                )}
                {roll.fearAdded && (
                  <span className="toast-auto-badge auto-fear">+1 FEAR</span>
                )}
              </div>

              {renderAttackChips(roll)}
            </div>
          </div>

          {roll.anyHit && (
            <div className="toast-damage-strip">
              <div className="toast-dmg-left">
                <span className="toast-dmg-total">{roll.damageTotal} DMG</span>
                {!isMultiAttack && singleTarget?.isHit && (
                  <span
                    className={`toast-sev-badge sev-${singleTarget.severity}`}
                  >
                    {singleTarget.severity?.toUpperCase()} · −
                    {singleTarget.hpLost} HP
                  </span>
                )}
              </div>
              {renderDamageBreakdown(roll)}
            </div>
          )}

          {isMultiAttack && (
            <div className="toast-targets-list">
              {roll.targets.map((t) => (
                <div key={t.tokenId} className="toast-target-row">
                  <span className="toast-target-name" title={t.targetName}>
                    {t.targetName}
                  </span>
                  <span className="toast-target-def">
                    {defLabel} {t.defense}
                  </span>
                  {t.isHit ? (
                    <span className={`toast-sev-badge sev-${t.severity}`}>
                      {t.severity?.toUpperCase()} · −{t.hpLost} HP
                    </span>
                  ) : (
                    <span className="toast-hit-badge is-miss">MISS</span>
                  )}
                </div>
              ))}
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
