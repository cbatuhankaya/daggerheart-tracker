import React, { useEffect, useState } from "react";
import {
  DaggerheartStats,
  TrackedCharacter,
  WeaponEntry,
} from "../types";
import {
  formatModifierDraft,
  parseModifierInput,
  sanitizeModifierDraft,
} from "../utils/dice";
import {
  ArmorIcon,
  CheckIcon,
  DiceIcon,
  DifficultyIcon,
  EvasionIcon,
  EyeIcon,
  EyeOffIcon,
  HeartIcon,
  HopeIcon,
  PencilIcon,
  StressIcon,
  SwordIcon,
  TrashIcon,
} from "./Icons";
import { NumInput } from "./NumInput";

interface CharacterCardProps {
  character: TrackedCharacter;
  isGM: boolean;
  isDragging?: boolean;
  dropPosition?: "before" | "after" | null;
  onDragStartCard?: (tokenId: string) => void;
  onDragOverCard?: (
    e: React.DragEvent<HTMLDivElement>,
    tokenId: string
  ) => void;
  onDropOnCard?: (
    e: React.DragEvent<HTMLDivElement>,
    tokenId: string
  ) => void;
  onDragEndCard?: () => void;
  onUpdate: (
    tokenId: string,
    updater: (prev: DaggerheartStats) => DaggerheartStats
  ) => void;
  onRemove: (tokenId: string) => void;
  onFocus: (tokenId: string) => void;
  onRollWeapon: (character: TrackedCharacter, weapon: WeaponEntry) => void;
  onStartAttack: (character: TrackedCharacter, weapon: WeaponEntry) => void;
}

type PoolKey = "hp" | "stress" | "armor" | "hope";

interface DraftWeaponEntry {
  id: string;
  name: string;
  formula: string;
  hitModDraft: string;
}

function toDraftWeapon(w: WeaponEntry): DraftWeaponEntry {
  return {
    id: w.id,
    name: w.name,
    formula: w.formula,
    hitModDraft: formatModifierDraft(w.hitMod ?? 0),
  };
}

function formatHitMod(mod: number | undefined): string {
  const n = typeof mod === "number" && Number.isFinite(mod) ? mod : 0;
  return n >= 0 ? `+${n}` : `${n}`;
}

export const CharacterCard: React.FC<CharacterCardProps> = ({
  character,
  isGM,
  isDragging = false,
  dropPosition = null,
  onDragStartCard,
  onDragOverCard,
  onDropOnCard,
  onDragEndCard,
  onUpdate,
  onRemove,
  onFocus,
  onRollWeapon,
  onStartAttack,
}) => {
  const { tokenId, imageUrl, stats } = character;
  const [editing, setEditing] = useState(false);
  const [collapsed, setCollapsed] = useState(false);

  const [draftName, setDraftName] = useState(stats.name);
  const [draftWeapons, setDraftWeapons] = useState<DraftWeaponEntry[]>(() =>
    stats.weapons.map(toDraftWeapon)
  );

  useEffect(() => {
    if (!editing) {
      setDraftName(stats.name);
      setDraftWeapons(stats.weapons.map(toDraftWeapon));
    }
  }, [editing, stats.name, stats.weapons]);

  const canEdit = isGM || stats.type === "pc";
  const canDrag = isGM && !editing;

  const patch = (fn: (prev: DaggerheartStats) => DaggerheartStats) => {
    if (!canEdit) return;
    onUpdate(tokenId, fn);
  };

  const openEditor = () => {
    setDraftName(stats.name);
    setDraftWeapons(
      stats.weapons.length > 0 ? stats.weapons.map(toDraftWeapon) : []
    );
    setCollapsed(false);
    setEditing(true);
  };

  const commitEditor = () => {
    const cleanedName = draftName.trim() || stats.name;
    const cleanedWeapons = draftWeapons
      .map((w) => ({
        id: w.id,
        name: w.name.trim(),
        formula: w.formula.trim(),
        hitMod: parseModifierInput(w.hitModDraft),
      }))
      .filter((w) => w.name.length > 0 || w.formula.length > 0)
      .map((w) => ({
        ...w,
        name: w.name || "Attack",
        formula: w.formula || "1d6",
      }));

    patch((prev) => ({
      ...prev,
      name: cleanedName,
      weapons: cleanedWeapons,
    }));

    setEditing(false);
  };

  const handleEditorKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") {
      e.preventDefault();
      commitEditor();
    } else if (e.key === "Escape") {
      e.preventDefault();
      setEditing(false);
    }
  };

  // Left click = -1, Right click = +1 on stat icons (clamped 0..max)
  const adjustPool = (poolKey: PoolKey, delta: number) => {
    if (!canEdit) return;
    patch((prev) => {
      const pool = prev[poolKey];
      const nextCurrent = Math.max(0, Math.min(pool.max, pool.current + delta));
      if (nextCurrent === pool.current) return prev;
      return {
        ...prev,
        [poolKey]: { ...pool, current: nextCurrent },
      };
    });
  };

  const handlePoolIconClick = (poolKey: PoolKey) => (e: React.MouseEvent) => {
    e.preventDefault();
    adjustPool(poolKey, -1);
  };

  const handlePoolIconContextMenu =
    (poolKey: PoolKey) => (e: React.MouseEvent) => {
      e.preventDefault();
      adjustPool(poolKey, +1);
    };

  const applyDamage = (amount: number) => {
    if (!canEdit) return;
    adjustPool("hp", -amount);
  };

  const addDraftWeapon = () => {
    const id = `w-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setDraftWeapons((prev) => [
      ...prev,
      { id, name: "", formula: "", hitModDraft: "0" },
    ]);
  };

  const updateDraftWeaponText = (
    weaponId: string,
    field: "name" | "formula",
    val: string
  ) => {
    setDraftWeapons((prev) =>
      prev.map((w) => (w.id === weaponId ? { ...w, [field]: val } : w))
    );
  };

  const updateDraftWeaponHitMod = (weaponId: string, val: string) => {
    const sanitized = sanitizeModifierDraft(val);
    if (sanitized === null) return;
    setDraftWeapons((prev) =>
      prev.map((w) =>
        w.id === weaponId ? { ...w, hitModDraft: sanitized } : w
      )
    );
  };

  const normalizeDraftWeaponHitMod = (weaponId: string) => {
    setDraftWeapons((prev) =>
      prev.map((w) =>
        w.id === weaponId
          ? {
              ...w,
              hitModDraft: formatModifierDraft(
                parseModifierInput(w.hitModDraft)
              ),
            }
          : w
      )
    );
  };

  const removeDraftWeapon = (weaponId: string) => {
    setDraftWeapons((prev) => prev.filter((w) => w.id !== weaponId));
  };

  const handleDragStart = (e: React.DragEvent<HTMLDivElement>) => {
    if (!canDrag) {
      e.preventDefault();
      return;
    }
    const target = e.target as HTMLElement | null;
    if (target && target.closest("input, button, select, textarea")) {
      e.preventDefault();
      return;
    }
    e.dataTransfer.effectAllowed = "move";
    e.dataTransfer.setData("text/plain", tokenId);
    onDragStartCard?.(tokenId);
  };

  const renderThresholdsCell = () => (
    <div
      className="stat-cell thresholds-cell"
      title="Damage Thresholds — Click 1, 2, or 3 to subtract HP immediately"
    >
      <button
        type="button"
        className="th-btn"
        disabled={!canEdit}
        title="-1 HP (Minor)"
        onClick={() => applyDamage(1)}
      >
        1
      </button>
      <div className="th-chevron">
        <NumInput
          ariaLabel="Major Threshold"
          className="th-input"
          value={stats.thresholds.major}
          disabled={!canEdit}
          onCommit={(v) =>
            patch((prev) => ({
              ...prev,
              thresholds: { ...prev.thresholds, major: v },
            }))
          }
        />
        <span className="th-diamond">◆</span>
      </div>
      <button
        type="button"
        className="th-btn"
        disabled={!canEdit}
        title="-2 HP (Major)"
        onClick={() => applyDamage(2)}
      >
        2
      </button>
      <div className="th-chevron">
        <NumInput
          ariaLabel="Severe Threshold"
          className="th-input"
          value={stats.thresholds.severe}
          disabled={!canEdit}
          onCommit={(v) =>
            patch((prev) => ({
              ...prev,
              thresholds: { ...prev.thresholds, severe: v },
            }))
          }
        />
        <span className="th-diamond">◆</span>
      </div>
      <button
        type="button"
        className="th-btn"
        disabled={!canEdit}
        title="-3 HP (Severe)"
        onClick={() => applyDamage(3)}
      >
        3
      </button>
    </div>
  );

  return (
    <div
      className={`char-card ${stats.type} ${
        stats.hiddenInPanel ? "is-hidden-gm" : ""
      } ${collapsed ? "is-collapsed" : ""} ${
        isDragging ? "is-dragging" : ""
      } ${dropPosition === "before" ? "drop-before" : ""} ${
        dropPosition === "after" ? "drop-after" : ""
      }`}
      draggable={canDrag}
      onDragStart={handleDragStart}
      onDragOver={isGM ? (e) => onDragOverCard?.(e, tokenId) : undefined}
      onDrop={isGM ? (e) => onDropOnCard?.(e, tokenId) : undefined}
      onDragEnd={isGM ? onDragEndCard : undefined}
    >
      {/* Compact Header */}
      <div className="card-header">
        {canDrag && (
          <span
            className="drag-handle"
            title="Drag to reorder or move between groups"
            aria-hidden="true"
          >
            ⋮⋮
          </span>
        )}

        <button
          type="button"
          className="collapse-btn"
          title={collapsed ? "Expand Card" : "Collapse Card"}
          onClick={() => setCollapsed((v) => !v)}
        >
          {collapsed ? "▸" : "▾"}
        </button>

        <button
          type="button"
          className="portrait-btn"
          title="Focus Token on Map"
          onClick={() => onFocus(tokenId)}
        >
          <img src={imageUrl} alt={stats.name} className="portrait-img" />
        </button>

        <div className="card-title-block">
          <div className="card-title-row">
            {editing && canEdit ? (
              <input
                type="text"
                className="name-edit-input"
                value={draftName}
                onChange={(e) => setDraftName(e.target.value)}
                onKeyDown={handleEditorKeyDown}
                placeholder="Character Name"
              />
            ) : (
              <span
                className="char-name"
                title={stats.name}
                onClick={() => setCollapsed((v) => !v)}
              >
                {stats.name}
              </span>
            )}

            <button
              type="button"
              className={`type-pill ${stats.type}`}
              disabled={!isGM}
              title={isGM ? "Toggle PC / NPC" : stats.type.toUpperCase()}
              onClick={() => {
                if (!isGM) return;
                patch((prev) => ({
                  ...prev,
                  type: prev.type === "pc" ? "npc" : "pc",
                }));
              }}
            >
              {stats.type.toUpperCase()}
            </button>

            {stats.hiddenInPanel && isGM && (
              <span className="gm-tag" title="Visible to GM only in panel">
                GM
              </span>
            )}
          </div>
        </div>

        {collapsed && (
          <div className="collapsed-summary">
            <span className="mini-stat hp" title="Hit Points">
              <HeartIcon size={11} />
              {stats.hp.current}/{stats.hp.max}
            </span>
            <span className="mini-stat stress" title="Stress">
              <StressIcon size={11} />
              {stats.stress.current}/{stats.stress.max}
            </span>
            {stats.type === "pc" && stats.armor.max > 0 && (
              <span className="mini-stat armor" title="Armor">
                <ArmorIcon size={11} />
                {stats.armor.current}/{stats.armor.max}
              </span>
            )}
            {stats.type === "pc" && stats.hope.max > 0 && (
              <span className="mini-stat hope" title="Hope">
                <HopeIcon size={11} />
                {stats.hope.current}/{stats.hope.max}
              </span>
            )}
            <span className="mini-stat def" title={stats.type === "pc" ? "Evasion" : "Difficulty"}>
              {stats.type === "pc" ? (
                <EvasionIcon size={11} />
              ) : (
                <DifficultyIcon size={11} />
              )}
              {stats.evasionOrDifficulty}
            </span>
          </div>
        )}

        <div className="card-actions">
          {isGM && (
            <button
              type="button"
              className={`icon-btn ${stats.hiddenInPanel ? "active-warn" : ""}`}
              title={
                stats.hiddenInPanel
                  ? "Show to Players in Panel"
                  : "Hide from Players in Panel (Map bars remain visible)"
              }
              onClick={() =>
                onUpdate(tokenId, (prev) => ({
                  ...prev,
                  hiddenInPanel: !prev.hiddenInPanel,
                }))
              }
            >
              {stats.hiddenInPanel ? <EyeOffIcon /> : <EyeIcon />}
            </button>
          )}

          {canEdit && (
            <button
              type="button"
              className={`icon-btn ${editing ? "active-confirm" : ""}`}
              title={editing ? "Save (Enter)" : "Edit Name & Weapons"}
              onClick={() => (editing ? commitEditor() : openEditor())}
            >
              {editing ? <CheckIcon /> : <PencilIcon />}
            </button>
          )}

          {isGM && (
            <button
              type="button"
              className="icon-btn danger"
              title="Remove from Tracker"
              onClick={() => onRemove(tokenId)}
            >
              <TrashIcon />
            </button>
          )}
        </div>
      </div>

      {/* Body */}
      {!collapsed && (
        <>
          <div className="stat-grid">
            {/* Row 1 Left: HP */}
            <div className="stat-cell">
              <button
                type="button"
                className="stat-icon-btn"
                disabled={!canEdit}
                title="HP · Left click: -1 | Right click: +1"
                onClick={handlePoolIconClick("hp")}
                onContextMenu={handlePoolIconContextMenu("hp")}
              >
                <HeartIcon size={15} />
              </button>
              <div className="pair-box">
                <NumInput
                  ariaLabel="Current HP"
                  value={stats.hp.current}
                  max={stats.hp.max}
                  disabled={!canEdit}
                  onCommit={(v) =>
                    patch((prev) => ({
                      ...prev,
                      hp: { ...prev.hp, current: Math.min(v, prev.hp.max) },
                    }))
                  }
                />
                <span className="slash">/</span>
                <NumInput
                  ariaLabel="Max HP"
                  value={stats.hp.max}
                  disabled={!canEdit}
                  onCommit={(v) =>
                    patch((prev) => ({
                      ...prev,
                      hp: { current: Math.min(prev.hp.current, v), max: v },
                    }))
                  }
                />
              </div>
            </div>

            {/* Row 1 Right: Stress */}
            <div className="stat-cell">
              <button
                type="button"
                className="stat-icon-btn"
                disabled={!canEdit}
                title="Stress · Left click: -1 | Right click: +1"
                onClick={handlePoolIconClick("stress")}
                onContextMenu={handlePoolIconContextMenu("stress")}
              >
                <StressIcon size={15} />
              </button>
              <div className="pair-box">
                <NumInput
                  ariaLabel="Current Stress"
                  value={stats.stress.current}
                  max={stats.stress.max}
                  disabled={!canEdit}
                  onCommit={(v) =>
                    patch((prev) => ({
                      ...prev,
                      stress: {
                        ...prev.stress,
                        current: Math.min(v, prev.stress.max),
                      },
                    }))
                  }
                />
                <span className="slash">/</span>
                <NumInput
                  ariaLabel="Max Stress"
                  value={stats.stress.max}
                  disabled={!canEdit}
                  onCommit={(v) =>
                    patch((prev) => ({
                      ...prev,
                      stress: {
                        current: Math.min(prev.stress.current, v),
                        max: v,
                      },
                    }))
                  }
                />
              </div>
            </div>

            {/* Row 2 (PC Only): Armor | Hope */}
            {stats.type === "pc" && (
              <>
                <div className="stat-cell">
                  <button
                    type="button"
                    className="stat-icon-btn"
                    disabled={!canEdit}
                    title="Armor · Left click: -1 | Right click: +1"
                    onClick={handlePoolIconClick("armor")}
                    onContextMenu={handlePoolIconContextMenu("armor")}
                  >
                    <ArmorIcon size={15} />
                  </button>
                  <div className="pair-box">
                    <NumInput
                      ariaLabel="Current Armor"
                      value={stats.armor.current}
                      max={stats.armor.max}
                      disabled={!canEdit}
                      onCommit={(v) =>
                        patch((prev) => ({
                          ...prev,
                          armor: {
                            ...prev.armor,
                            current: Math.min(v, prev.armor.max),
                          },
                        }))
                      }
                    />
                    <span className="slash">/</span>
                    <NumInput
                      ariaLabel="Max Armor"
                      value={stats.armor.max}
                      disabled={!canEdit}
                      onCommit={(v) =>
                        patch((prev) => ({
                          ...prev,
                          armor: {
                            current: Math.min(prev.armor.current, v),
                            max: v,
                          },
                        }))
                      }
                    />
                  </div>
                </div>

                <div className="stat-cell">
                  <button
                    type="button"
                    className="stat-icon-btn"
                    disabled={!canEdit}
                    title="Hope · Left click: -1 | Right click: +1"
                    onClick={handlePoolIconClick("hope")}
                    onContextMenu={handlePoolIconContextMenu("hope")}
                  >
                    <HopeIcon size={15} />
                  </button>
                  <div className="pair-box">
                    <NumInput
                      ariaLabel="Current Hope"
                      value={stats.hope.current}
                      max={stats.hope.max}
                      disabled={!canEdit}
                      onCommit={(v) =>
                        patch((prev) => ({
                          ...prev,
                          hope: {
                            ...prev.hope,
                            current: Math.min(v, prev.hope.max),
                          },
                        }))
                      }
                    />
                    <span className="slash">/</span>
                    <NumInput
                      ariaLabel="Max Hope"
                      value={stats.hope.max}
                      disabled={!canEdit}
                      onCommit={(v) =>
                        patch((prev) => ({
                          ...prev,
                          hope: {
                            current: Math.min(prev.hope.current, v),
                            max: v,
                          },
                        }))
                      }
                    />
                  </div>
                </div>
              </>
            )}

            {/* Bottom Row (PC & NPC): Evasion/Difficulty | Damage Thresholds */}
            <div
              className="stat-cell"
              title={stats.type === "pc" ? "Evasion" : "Difficulty"}
            >
              {stats.type === "pc" ? (
                <EvasionIcon size={15} />
              ) : (
                <DifficultyIcon size={15} />
              )}
              <div className="single-box">
                <NumInput
                  ariaLabel={stats.type === "pc" ? "Evasion" : "Difficulty"}
                  value={stats.evasionOrDifficulty}
                  disabled={!canEdit}
                  onCommit={(v) =>
                    patch((prev) => ({ ...prev, evasionOrDifficulty: v }))
                  }
                />
                <span className="stat-mini-label">
                  {stats.type === "pc" ? "EVA" : "DIF"}
                </span>
              </div>
            </div>

            {renderThresholdsCell()}
          </div>

          {/* Compact Weapons List */}
          {!editing && stats.weapons.length > 0 && (
            <div className="weapons-list">
              {stats.weapons.map((w) => (
                <div key={w.id} className="weapon-row">
                  <span className="weapon-name" title={w.name}>
                    {w.name || "Attack"}
                  </span>

                  {/* PC Automated Attack Targeting Button (Sword) */}
                  {stats.type === "pc" && (
                    <button
                      type="button"
                      className="weapon-attack-btn"
                      title={`Target NPC(s) on map (2d12 ${formatHitMod(
                        w.hitMod
                      )} -> ${w.formula}) · Shift+Click: Full → 1/2 → Remove`}
                      onClick={() => onStartAttack(character, w)}
                    >
                      <SwordIcon size={12} />
                      <span>{formatHitMod(w.hitMod)}</span>
                    </button>
                  )}

                  {/* Quick Damage Roll Button */}
                  <button
                    type="button"
                    className="weapon-roll-btn"
                    title={`Roll damage only (${w.formula})`}
                    onClick={() => onRollWeapon(character, w)}
                  >
                    <DiceIcon size={12} />
                    <span>{w.formula}</span>
                  </button>
                </div>
              ))}
            </div>
          )}

          {/* Edit Mode */}
          {editing && canEdit && (
            <div className="weapons-editor">
              {draftWeapons.length > 0 && (
                <div
                  className={`weapon-edit-headers ${
                    stats.type === "pc" ? "is-pc" : "is-npc"
                  }`}
                >
                  <span>Weapon</span>
                  {stats.type === "pc" && <span>Hit</span>}
                  <span>Damage</span>
                  <span />
                </div>
              )}

              {draftWeapons.map((w) => (
                <div
                  key={w.id}
                  className={`weapon-edit-row ${
                    stats.type === "pc" ? "is-pc" : "is-npc"
                  }`}
                >
                  <input
                    type="text"
                    className="w-input"
                    placeholder="Weapon / Attack"
                    value={w.name}
                    onChange={(e) =>
                      updateDraftWeaponText(w.id, "name", e.target.value)
                    }
                    onKeyDown={handleEditorKeyDown}
                  />

                  {stats.type === "pc" && (
                    <input
                      type="text"
                      inputMode="numeric"
                      className="w-input w-mod-input"
                      title="Attack Roll Bonus (+Hit Mod)"
                      placeholder="+0"
                      value={w.hitModDraft}
                      onFocus={(e) => e.currentTarget.select()}
                      onChange={(e) =>
                        updateDraftWeaponHitMod(w.id, e.target.value)
                      }
                      onBlur={() => normalizeDraftWeaponHitMod(w.id)}
                      onKeyDown={handleEditorKeyDown}
                    />
                  )}

                  <input
                    type="text"
                    className="w-input"
                    placeholder="1d8+2"
                    value={w.formula}
                    onChange={(e) =>
                      updateDraftWeaponText(w.id, "formula", e.target.value)
                    }
                    onKeyDown={handleEditorKeyDown}
                  />

                  <button
                    type="button"
                    className="icon-btn danger"
                    title="Delete Weapon"
                    onClick={() => removeDraftWeapon(w.id)}
                  >
                    <TrashIcon size={13} />
                  </button>
                </div>
              ))}

              <div className="editor-footer-row">
                <button
                  type="button"
                  className="add-weapon-btn"
                  onClick={addDraftWeapon}
                >
                  + Add Weapon
                </button>
                <button
                  type="button"
                  className="save-editor-btn"
                  onClick={commitEditor}
                >
                  Done (Enter)
                </button>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
};
