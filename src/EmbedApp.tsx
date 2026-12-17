import React, { useEffect, useState } from "react";
import OBR, { isImage, Item } from "@owlbear-rodeo/sdk";
import {
  DaggerheartStats,
  isDaggerheartStats,
  normalizeStats,
  STATS_METADATA_KEY,
} from "./types";
import { updateCharacterStats } from "./utils/obrHelpers";
import { NumInput } from "./components/NumInput";

export const EmbedApp: React.FC = () => {
  const [tokenId, setTokenId] = useState<string | null>(null);
  const [stats, setStats] = useState<DaggerheartStats | null>(null);
  const [isGM, setIsGM] = useState(false);

  useEffect(() => {
    let unsubItems: (() => void) | null = null;
    let unsubPlayer: (() => void) | null = null;
    let currentSelectedId: string | null = null;

    const syncFromItems = (items: Item[], selectedId: string | null) => {
      if (!selectedId) {
        setTokenId(null);
        setStats(null);
        return;
      }
      const found = items.find((i) => i.id === selectedId);
      if (!found || !isImage(found)) {
        setTokenId(null);
        setStats(null);
        return;
      }
      const raw = found.metadata?.[STATS_METADATA_KEY];
      if (!isDaggerheartStats(raw)) {
        setTokenId(null);
        setStats(null);
        return;
      }
      setTokenId(found.id);
      setStats(normalizeStats(raw));
    };

    OBR.onReady(async () => {
      const [role, selection, items] = await Promise.all([
        OBR.player.getRole(),
        OBR.player.getSelection(),
        OBR.scene.items.getItems(),
      ]);

      setIsGM(role === "GM");
      currentSelectedId = selection?.[0] ?? null;
      syncFromItems(items, currentSelectedId);

      unsubPlayer = OBR.player.onChange(async (player) => {
        setIsGM(player.role === "GM");
        const nextId = player.selection?.[0] ?? null;
        if (nextId !== currentSelectedId) {
          currentSelectedId = nextId;
          const freshItems = await OBR.scene.items.getItems();
          syncFromItems(freshItems, currentSelectedId);
        }
      });

      unsubItems = OBR.scene.items.onChange((updatedItems) => {
        syncFromItems(updatedItems, currentSelectedId);
      });
    });

    return () => {
      unsubItems?.();
      unsubPlayer?.();
    };
  }, []);

  if (!tokenId || !stats) {
    return <div className="embed-empty">Token seçilmedi</div>;
  }

  const canEdit = isGM || stats.type === "pc";

  const commit = (fn: (prev: DaggerheartStats) => DaggerheartStats) => {
    if (!canEdit) return;
    updateCharacterStats(tokenId, fn);
  };

  const applyDamage = (amount: number) => {
    if (!canEdit) return;
    commit((prev) => ({
      ...prev,
      hp: { ...prev.hp, current: Math.max(0, prev.hp.current - amount) },
    }));
  };

  return (
    <div className="embed-root">
      {/* Top Row: HP, Stress, Evasion/Difficulty */}
      <div className="embed-top-row">
        {/* HP Block */}
        <div className="embed-block">
          <div className="embed-caption">HIT POINTS</div>
          <div className="embed-pill embed-hp">
            <NumInput
              ariaLabel="HP"
              className="embed-num"
              value={stats.hp.current}
              max={stats.hp.max}
              disabled={!canEdit}
              onCommit={(v) =>
                commit((prev) => ({
                  ...prev,
                  hp: { ...prev.hp, current: Math.min(v, prev.hp.max) },
                }))
              }
            />
            <span className="embed-slash">/</span>
            <NumInput
              ariaLabel="Max HP"
              className="embed-num"
              value={stats.hp.max}
              disabled={!canEdit}
              onCommit={(v) =>
                commit((prev) => ({
                  ...prev,
                  hp: { current: Math.min(prev.hp.current, v), max: v },
                }))
              }
            />
          </div>
          <div className="embed-steppers">
            <button
              type="button"
              className="step-btn"
              disabled={!canEdit || stats.hp.current <= 0}
              title="HP -1"
              onClick={() =>
                commit((prev) => ({
                  ...prev,
                  hp: { ...prev.hp, current: Math.max(0, prev.hp.current - 1) },
                }))
              }
            >
              −
            </button>
            <button
              type="button"
              className="step-btn"
              disabled={!canEdit || stats.hp.current >= stats.hp.max}
              title="HP +1"
              onClick={() =>
                commit((prev) => ({
                  ...prev,
                  hp: {
                    ...prev.hp,
                    current: Math.min(prev.hp.max, prev.hp.current + 1),
                  },
                }))
              }
            >
              +
            </button>
          </div>
        </div>

        {/* Stress Block */}
        <div className="embed-block">
          <div className="embed-caption">STRESS</div>
          <div className="embed-pill embed-stress">
            <NumInput
              ariaLabel="Stress"
              className="embed-num"
              value={stats.stress.current}
              max={stats.stress.max}
              disabled={!canEdit}
              onCommit={(v) =>
                commit((prev) => ({
                  ...prev,
                  stress: {
                    ...prev.stress,
                    current: Math.min(v, prev.stress.max),
                  },
                }))
              }
            />
            <span className="embed-slash">/</span>
            <NumInput
              ariaLabel="Max Stress"
              className="embed-num"
              value={stats.stress.max}
              disabled={!canEdit}
              onCommit={(v) =>
                commit((prev) => ({
                  ...prev,
                  stress: { current: Math.min(prev.stress.current, v), max: v },
                }))
              }
            />
          </div>
          <div className="embed-steppers">
            <button
              type="button"
              className="step-btn"
              disabled={!canEdit || stats.stress.current <= 0}
              title="Stress -1"
              onClick={() =>
                commit((prev) => ({
                  ...prev,
                  stress: {
                    ...prev.stress,
                    current: Math.max(0, prev.stress.current - 1),
                  },
                }))
              }
            >
              −
            </button>
            <button
              type="button"
              className="step-btn"
              disabled={!canEdit || stats.stress.current >= stats.stress.max}
              title="Stress +1"
              onClick={() =>
                commit((prev) => ({
                  ...prev,
                  stress: {
                    ...prev.stress,
                    current: Math.min(prev.stress.max, prev.stress.current + 1),
                  },
                }))
              }
            >
              +
            </button>
          </div>
        </div>

        {/* Evasion / Difficulty Block (no +/- buttons) */}
        <div className="embed-block embed-block-def">
          <div className="embed-caption">
            {stats.type === "pc" ? "EVASION" : "DIFFICULTY"}
          </div>
          <div className="embed-circle embed-def">
            <NumInput
              ariaLabel={stats.type === "pc" ? "Evasion" : "Difficulty"}
              className="embed-num embed-num-single"
              value={stats.evasionOrDifficulty}
              disabled={!canEdit}
              onCommit={(v) =>
                commit((prev) => ({ ...prev, evasionOrDifficulty: v }))
              }
            />
          </div>
          <div className="embed-subcaption">
            {stats.type === "pc" ? "PC" : "NPC"}
          </div>
        </div>
      </div>

      {/* Bottom Thin Bar: Interactive Damage Thresholds (1 [Major ◆] 2 [Severe ◆] 3) */}
      <div
        className="embed-thresholds-bar"
        title="Hasar Eşikleri — 1, 2 veya 3'e tıkla, anında HP düş"
      >
        <button
          type="button"
          className="th-btn embed-th-btn"
          disabled={!canEdit || stats.hp.current <= 0}
          title="-1 HP (Minor)"
          onClick={() => applyDamage(1)}
        >
          1
        </button>
        <div className="th-chevron embed-th-chevron">
          <NumInput
            ariaLabel="Major Eşiği"
            className="th-input"
            value={stats.thresholds.major}
            disabled={!canEdit}
            onCommit={(v) =>
              commit((prev) => ({
                ...prev,
                thresholds: { ...prev.thresholds, major: v },
              }))
            }
          />
          <span className="th-diamond">◆</span>
        </div>
        <button
          type="button"
          className="th-btn embed-th-btn"
          disabled={!canEdit || stats.hp.current <= 0}
          title="-2 HP (Major)"
          onClick={() => applyDamage(2)}
        >
          2
        </button>
        <div className="th-chevron embed-th-chevron">
          <NumInput
            ariaLabel="Severe Eşiği"
            className="th-input"
            value={stats.thresholds.severe}
            disabled={!canEdit}
            onCommit={(v) =>
              commit((prev) => ({
                ...prev,
                thresholds: { ...prev.thresholds, severe: v },
              }))
            }
          />
          <span className="th-diamond">◆</span>
        </div>
        <button
          type="button"
          className="th-btn embed-th-btn"
          disabled={!canEdit || stats.hp.current <= 0}
          title="-3 HP (Severe)"
          onClick={() => applyDamage(3)}
        >
          3
        </button>
      </div>
    </div>
  );
};
