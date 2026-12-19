import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import OBR from "@owlbear-rodeo/sdk";
import {
  AttackRollPayload,
  LAST_TOAST_STORAGE_KEY,
  ROLL_POPOVER_ID,
  ROLL_TOAST_ACK_CHANNEL,
  ROLL_TOAST_CHANNEL,
  RollPayload,
  TOAST_QUEUE_STORAGE_KEY,
} from "./types";
import {
  clearToastQueueStorage,
  MAX_ACTIVE_TOASTS,
  readToastQueue,
  TOAST_POPOVER_WIDTH,
  writeToastPopoverState,
} from "./utils/rollToast";
import { getPopupDurationMs } from "./utils/settings";
import { watchViewportChanges } from "./utils/viewportWatcher";

const FADE_OUT_MS = 280;
const TICK_INTERVAL_MS = 100;

interface ToastEntry {
  id: string;
  payload: RollPayload;
  totalMs: number;
  remainingMs: number;
  phase: "visible" | "exiting";
  hovered: boolean;
}

function loadInitialPayloads(): RollPayload[] {
  const results: RollPayload[] = [];
  const seen = new Set<string>();

  const addIfNew = (p: RollPayload | null | undefined) => {
    if (!p || typeof p.id !== "string" || seen.has(p.id)) return;
    seen.add(p.id);
    results.push(p);
  };

  for (const q of readToastQueue()) {
    addIfNew(q.payload);
  }

  try {
    const params = new URLSearchParams(window.location.search);
    const raw = params.get("r");
    if (raw) {
      addIfNew(JSON.parse(raw) as RollPayload);
    }
    if (results.length === 0) {
      const stored = localStorage.getItem(LAST_TOAST_STORAGE_KEY);
      if (stored) {
        const parsed = JSON.parse(stored) as RollPayload;
        const idParam = params.get("id");
        if (
          parsed &&
          parsed.id &&
          (parsed.id === idParam ||
            (typeof parsed.timestamp === "number" &&
              Date.now() - parsed.timestamp <= 8000))
        ) {
          addIfNew(parsed);
        }
      }
    }
  } catch {
    // Ignore storage/parse errors
  }

  return results.slice(-MAX_ACTIVE_TOASTS);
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

function renderAttackChips(attack: AttackRollPayload) {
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
}

export const RollToastApp: React.FC = () => {
  const seenIdsRef = useRef<Set<string>>(new Set());
  const exitTimersRef = useRef<Map<string, number>>(new Map());
  const stackRef = useRef<HTMLDivElement | null>(null);
  const lastHeightRef = useRef<number>(0);
  const viewportHeightRef = useRef<number>(900);
  const isClosingRef = useRef<boolean>(false);
  const [obrReady, setObrReady] = useState<boolean>(false);

  const [toasts, setToasts] = useState<ToastEntry[]>(() => {
    const initial = loadInitialPayloads();
    const deduped: ToastEntry[] = [];
    for (const payload of initial) {
      if (seenIdsRef.current.has(payload.id)) continue;
      seenIdsRef.current.add(payload.id);
      const dur = getPopupDurationMs("roll");
      deduped.push({
        id: payload.id,
        payload,
        totalMs: dur,
        remainingMs: dur,
        phase: "visible",
        hovered: false,
      });
    }
    return deduped.slice(-MAX_ACTIVE_TOASTS);
  });

  const scheduleRemoval = useCallback((id: string) => {
    if (exitTimersRef.current.has(id)) return;
    const timer = window.setTimeout(() => {
      exitTimersRef.current.delete(id);
      setToasts((prev) => prev.filter((item) => item.id !== id));
    }, FADE_OUT_MS);
    exitTimersRef.current.set(id, timer);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) =>
      prev.map((item) =>
        item.id === id && item.phase !== "exiting"
          ? { ...item, phase: "exiting", remainingMs: 0, hovered: false }
          : item
      )
    );
  }, []);

  const pushPayload = useCallback((payload: RollPayload) => {
    if (!payload || typeof payload.id !== "string") return;
    if (seenIdsRef.current.has(payload.id)) return;

    seenIdsRef.current.add(payload.id);
    if (seenIdsRef.current.size > 120) {
      const oldest = seenIdsRef.current.values().next().value;
      if (oldest) seenIdsRef.current.delete(oldest);
    }

    isClosingRef.current = false;
    writeToastPopoverState("open");

    setToasts((prev) => {
      const dur = getPopupDurationMs("roll");
      const next: ToastEntry[] = [
        ...prev,
        {
          id: payload.id,
          payload,
          totalMs: dur,
          remainingMs: dur,
          phase: "visible",
          hovered: false,
        },
      ];

      // Strictly cap total DOM cards (visible + exiting) at MAX_ACTIVE_TOASTS (4)
      while (next.length > MAX_ACTIVE_TOASTS) {
        const [removed] = next.splice(0, 1);
        const timer = exitTimersRef.current.get(removed.id);
        if (timer !== undefined) {
          window.clearTimeout(timer);
          exitTimersRef.current.delete(removed.id);
        }
      }
      return next;
    });
  }, []);

  const syncPopoverHeight = useCallback(() => {
    if (!obrReady || !stackRef.current) return;
    const el = stackRef.current;
    const children = Array.from(el.children) as HTMLElement[];
    if (children.length === 0) return;

    const gap = 8;
    const sumHeights = children.reduce(
      (sum, child) => sum + Math.ceil(child.getBoundingClientRect().height),
      0
    );
    const measured = sumHeights + Math.max(0, children.length - 1) * gap;
    if (measured <= 0) return;

    const maxAllowed = Math.max(160, viewportHeightRef.current - 36);
    const nextHeight = Math.max(80, Math.min(maxAllowed, measured + 10));
    if (nextHeight !== lastHeightRef.current) {
      lastHeightRef.current = nextHeight;
      OBR.popover.setHeight(ROLL_POPOVER_ID, nextHeight).catch(() => {});
    }
  }, [obrReady]);

  // Lifecycle & OBR subscriptions
  useEffect(() => {
    writeToastPopoverState("open");

    let unsubToast: (() => void) | null = null;
    let unsubViewport: (() => void) | null = null;
    OBR.onReady(async () => {
      try {
        viewportHeightRef.current = await OBR.viewport.getHeight();
      } catch {
        // Fallback stays at default
      }

      unsubViewport = watchViewportChanges((vw, vh) => {
        viewportHeightRef.current = vh;
        const h = Math.max(
          80,
          Math.min(Math.max(160, vh - 36), lastHeightRef.current || 140)
        );
        void OBR.popover
          .open({
            id: ROLL_POPOVER_ID,
            url: `${window.location.pathname}${window.location.search}`,
            width: Math.min(TOAST_POPOVER_WIDTH, Math.max(260, vw - 24)),
            height: h,
            anchorReference: "POSITION",
            anchorPosition: {
              left: Math.max(16, vw - 18),
              top: Math.max(16, vh - 18),
            },
            anchorOrigin: { horizontal: "RIGHT", vertical: "BOTTOM" },
            transformOrigin: { horizontal: "RIGHT", vertical: "BOTTOM" },
            disableClickAway: true,
            hidePaper: true,
          })
          .catch(() => {});
      });

      // Drain any rolls queued while OBR was initializing
      const lateQueued = readToastQueue();
      if (lateQueued.length > 0) {
        for (const entry of lateQueued) {
          pushPayload(entry.payload);
        }
      }

      unsubToast = OBR.broadcast.onMessage(ROLL_TOAST_CHANNEL, (event) => {
        const payload = event.data as RollPayload;
        if (payload && payload.id) {
          pushPayload(payload);
          OBR.broadcast
            .sendMessage(
              ROLL_TOAST_ACK_CHANNEL,
              { id: payload.id },
              { destination: "LOCAL" }
            )
            .catch(() => {});
        }
      });

      setObrReady(true);
    });

    // Cross-iframe localStorage fallback
    const handleStorage = (e: StorageEvent) => {
      if (e.key !== TOAST_QUEUE_STORAGE_KEY || !e.newValue) return;
      const queued = readToastQueue();
      if (queued.length > 0) {
        for (const entry of queued) {
          pushPayload(entry.payload);
        }
      }
    };

    // Clear hover state if cursor leaves the iframe or window blurs so timers never stall
    const clearAllHover = () => {
      setToasts((prev) =>
        prev.some((t) => t.hovered)
          ? prev.map((t) => (t.hovered ? { ...t, hovered: false } : t))
          : prev
      );
    };

    window.addEventListener("storage", handleStorage);
    document.addEventListener("mouseleave", clearAllHover);
    window.addEventListener("blur", clearAllHover);
    return () => {
      window.removeEventListener("storage", handleStorage);
      document.removeEventListener("mouseleave", clearAllHover);
      window.removeEventListener("blur", clearAllHover);
      unsubToast?.();
      unsubViewport?.();
      for (const timer of exitTimersRef.current.values()) {
        window.clearTimeout(timer);
      }
      exitTimersRef.current.clear();
      writeToastPopoverState("closed");
    };
  }, [pushPayload]);

  // Schedule DOM removal for every toast that enters exiting phase (safe under React 18 batching)
  useEffect(() => {
    for (const item of toasts) {
      if (item.phase === "exiting") {
        scheduleRemoval(item.id);
      }
    }
  }, [toasts, scheduleRemoval]);

  // Per-toast 7s countdown with hover pause
  const hasTickingToast = toasts.some(
    (t) => t.phase === "visible" && !t.hovered
  );

  useEffect(() => {
    if (!hasTickingToast) return;
    let lastTick = Date.now();

    const interval = window.setInterval(() => {
      const now = Date.now();
      const elapsed = Math.max(0, now - lastTick);
      lastTick = now;

      setToasts((prev) => {
        let changed = false;
        const next = prev.map((item) => {
          if (item.phase !== "visible" || item.hovered) return item;
          changed = true;
          const remaining = item.remainingMs - elapsed;
          if (remaining <= 0) {
            return { ...item, remainingMs: 0, phase: "exiting" as const };
          }
          return { ...item, remainingMs: remaining };
        });
        return changed ? next : prev;
      });
    }, TICK_INTERVAL_MS);

    return () => window.clearInterval(interval);
  }, [hasTickingToast]);

  // Close popover when stack becomes empty, otherwise resize tightly to content
  useLayoutEffect(() => {
    if (!obrReady) return;

    if (toasts.length === 0) {
      if (!isClosingRef.current) {
        isClosingRef.current = true;
        writeToastPopoverState("closed");
        clearToastQueueStorage();
        OBR.popover.close(ROLL_POPOVER_ID).catch(() => {});
      }
      return;
    }

    syncPopoverHeight();

    const el = stackRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => {
      syncPopoverHeight();
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [obrReady, toasts, syncPopoverHeight]);

  if (toasts.length === 0) return null;

  return (
    <div ref={stackRef} className="toast-stack">
      {toasts.map((entry, idx) => {
        const roll = entry.payload;
        const fromBottom = toasts.length - 1 - idx;
        const progressPct = Math.max(
          0,
          Math.min(100, (entry.remainingMs / Math.max(1, entry.totalMs)) * 100)
        );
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

        const defLabel =
          roll.kind === "attack" && roll.attackSource === "gm" ? "EVA" : "DIF";

        const singleHalfDamage =
          roll.kind === "attack" && singleTarget?.damageMode === "half"
            ? singleTarget.effectiveDamage ??
              Math.ceil((roll.damageTotal ?? 0) / 2)
            : undefined;

        return (
          <div
            key={entry.id}
            data-age={Math.min(3, fromBottom)}
            className={`roll-toast-card ${toneClass} ${
              entry.hovered ? "is-hovered" : ""
            } ${entry.phase === "exiting" ? "is-exiting" : ""}`}
            onMouseEnter={() =>
              setToasts((prev) =>
                prev.map((item) =>
                  item.id === entry.id ? { ...item, hovered: true } : item
                )
              )
            }
            onMouseLeave={() =>
              setToasts((prev) =>
                prev.map((item) =>
                  item.id === entry.id ? { ...item, hovered: false } : item
                )
              )
            }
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
                      : `${roll.attackerName} → ${
                          singleTarget?.targetName ?? "Target"
                        }`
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
                onClick={() => dismissToast(entry.id)}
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
                          {singleTarget?.damageMode === "half" && (
                            <span
                              className="toast-half-badge"
                              title="Half damage (rounded up)"
                            >
                              {singleTarget.isHit &&
                              singleHalfDamage !== undefined
                                ? `1/2 · ${singleHalfDamage}`
                                : "1/2"}
                            </span>
                          )}
                          {singleTarget && (
                            <span className="toast-vs-dif">
                              vs {defLabel} {singleTarget.defense}
                            </span>
                          )}
                        </>
                      )}

                      {roll.hopeAdded && (
                        <span className="toast-auto-badge auto-hope">
                          +1 HOPE
                        </span>
                      )}
                      {roll.fearAdded && (
                        <span className="toast-auto-badge auto-fear">
                          +1 FEAR
                        </span>
                      )}
                    </div>

                    {renderAttackChips(roll)}
                  </div>
                </div>

                {roll.anyHit && (
                  <div className="toast-damage-strip">
                    <div className="toast-dmg-left">
                      <span className="toast-dmg-total">
                        {roll.damageTotal} DMG
                      </span>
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
                    {roll.targets.map((t) => {
                      const halfDmg =
                        t.damageMode === "half"
                          ? t.effectiveDamage ??
                            Math.ceil((roll.damageTotal ?? 0) / 2)
                          : undefined;
                      return (
                        <div key={t.tokenId} className="toast-target-row">
                          <span
                            className="toast-target-name"
                            title={t.targetName}
                          >
                            {t.targetName}
                          </span>
                          {t.damageMode === "half" && (
                            <span
                              className="toast-half-badge"
                              title="Half damage (rounded up)"
                            >
                              {t.isHit && halfDmg !== undefined
                                ? `1/2 · ${halfDmg}`
                                : "1/2"}
                            </span>
                          )}
                          <span className="toast-target-def">
                            {defLabel} {t.defense}
                          </span>
                          {t.isHit ? (
                            <span
                              className={`toast-sev-badge sev-${t.severity}`}
                            >
                              {t.severity?.toUpperCase()} · −{t.hpLost} HP
                            </span>
                          ) : (
                            <span className="toast-hit-badge is-miss">
                              MISS
                            </span>
                          )}
                        </div>
                      );
                    })}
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
                        <div
                          className={`toast-outcome-pill outcome-${roll.outcome}`}
                        >
                          {roll.outcome === "critical"
                            ? "CRITICAL SUCCESS!"
                            : roll.outcome === "hope"
                            ? "WITH HOPE"
                            : "WITH FEAR"}
                        </div>
                        {roll.hopeAdded && (
                          <span className="toast-auto-badge auto-hope">
                            +1 HOPE
                          </span>
                        )}
                        {roll.fearAdded && (
                          <span className="toast-auto-badge auto-fear">
                            +1 FEAR
                          </span>
                        )}
                      </div>
                      <div className="toast-chips">
                        <span className="die-chip chip-hope">
                          H: {roll.hopeDie}
                        </span>
                        <span className="die-chip chip-fear">
                          F: {roll.fearDie}
                        </span>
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
                            {roll.modifier > 0
                              ? `+${roll.modifier}`
                              : roll.modifier}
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

            <div className="toast-timer-track" aria-hidden="true">
              <div
                className="toast-timer-fill"
                style={{ width: `${progressPct}%` }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
};
