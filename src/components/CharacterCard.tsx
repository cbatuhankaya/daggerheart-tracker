import React, { useEffect, useState } from "react";
import {
  DaggerheartStats,
  TrackedCharacter,
  WeaponEntry,
} from "../types";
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
  TrashIcon,
} from "./Icons";
import { NumInput } from "./NumInput";

interface CharacterCardProps {
  character: TrackedCharacter;
  isGM: boolean;
  availableGroups: string[];
  onUpdate: (
    tokenId: string,
    updater: (prev: DaggerheartStats) => DaggerheartStats
  ) => void;
  onRemove: (tokenId: string) => void;
  onFocus: (tokenId: string) => void;
  onRollWeapon: (character: TrackedCharacter, weapon: WeaponEntry) => void;
  onEnsureGroup: (groupName: string) => void;
}

type PoolKey = "hp" | "stress" | "armor" | "hope";

export const CharacterCard: React.FC<CharacterCardProps> = ({
  character,
  isGM,
  availableGroups,
  onUpdate,
  onRemove,
  onFocus,
  onRollWeapon,
  onEnsureGroup,
}) => {
  const { tokenId, imageUrl, stats } = character;
  const [editing, setEditing] = useState(false);
  const [collapsed, setCollapsed] = useState(false);

  const [draftName, setDraftName] = useState(stats.name);
  const [draftGroup, setDraftGroup] = useState(stats.group || "");
  const [draftWeapons, setDraftWeapons] = useState<WeaponEntry[]>(stats.weapons);

  useEffect(() => {
    if (!editing) {
      setDraftName(stats.name);
      setDraftGroup(stats.group || "");
      setDraftWeapons(stats.weapons);
    }
  }, [editing, stats.name, stats.group, stats.weapons]);

  const canEdit = isGM || stats.type === "pc";

  const patch = (fn: (prev: DaggerheartStats) => DaggerheartStats) => {
    if (!canEdit) return;
    onUpdate(tokenId, fn);
  };

  const openEditor = () => {
    setDraftName(stats.name);
    setDraftGroup(stats.group || "");
    setDraftWeapons(
      stats.weapons.length > 0 ? stats.weapons.map((w) => ({ ...w })) : []
    );
    setCollapsed(false);
    setEditing(true);
  };

  const commitEditor = () => {
    const cleanedName = draftName.trim() || stats.name;
    const cleanedGroup = draftGroup.trim();
    const cleanedWeapons = draftWeapons
      .map((w) => ({
        id: w.id,
        name: w.name.trim(),
        formula: w.formula.trim(),
      }))
      .filter((w) => w.name.length > 0 || w.formula.length > 0)
      .map((w) => ({
        ...w,
        name: w.name || "Saldırı",
        formula: w.formula || "1d6",
      }));

    if (isGM && cleanedGroup) {
      onEnsureGroup(cleanedGroup);
    }

    patch((prev) => ({
      ...prev,
      name: cleanedName,
      group: isGM ? cleanedGroup : prev.group,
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
    setDraftWeapons((prev) => [...prev, { id, name: "", formula: "" }]);
  };

  const updateDraftWeapon = (
    weaponId: string,
    field: "name" | "formula",
    val: string
  ) => {
    setDraftWeapons((prev) =>
      prev.map((w) => (w.id === weaponId ? { ...w, [field]: val } : w))
    );
  };

  const removeDraftWeapon = (weaponId: string) => {
    setDraftWeapons((prev) => prev.filter((w) => w.id !== weaponId));
  };

  const renderThresholdsCell = () => (
    <div
      className="stat-cell thresholds-cell"
      title="Hasar Eşikleri — 1, 2 veya 3'e tıkla, anında HP düş"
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
          ariaLabel="Major Eşiği"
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
          ariaLabel="Severe Eşiği"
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
      } ${collapsed ? "is-collapsed" : ""}`}
    >
      {/* Compact Header */}
      <div className="card-header">
        <button
          type="button"
          className="collapse-btn"
          title={collapsed ? "Kartı Aç" : "Kartı Küçült"}
          onClick={() => setCollapsed((v) => !v)}
        >
          {collapsed ? "▸" : "▾"}
        </button>

        <button
          type="button"
          className="portrait-btn"
          title="Haritada Token'a Odaklan"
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
                placeholder="Karakter Adı"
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
              title={isGM ? "PC / NPC değiştir" : stats.type.toUpperCase()}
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
              <span className="gm-tag" title="Panelde sadece GM görür">
                GM
              </span>
            )}
          </div>
        </div>

        {collapsed && (
          <div className="collapsed-summary">
            <span className="mini-stat hp">
              <HeartIcon size={11} />
              {stats.hp.current}/{stats.hp.max}
            </span>
            <span className="mini-stat stress">
              <StressIcon size={11} />
              {stats.stress.current}/{stats.stress.max}
            </span>
            <span className="mini-stat def">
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
                  ? "Panelde Oyunculara Göster"
                  : "Panelde Oyunculara Gizle (Token barları görünmeye devam eder)"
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
              title={
                editing
                  ? "Kaydet (Enter)"
                  : "İsim, Grup ve Silahları Düzenle"
              }
              onClick={() => (editing ? commitEditor() : openEditor())}
            >
              {editing ? <CheckIcon /> : <PencilIcon />}
            </button>
          )}

          {isGM && (
            <button
              type="button"
              className="icon-btn danger"
              title="Tracker'dan Kaldır"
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
                title="HP · Sol tık: -1 | Sağ tık: +1"
                onClick={handlePoolIconClick("hp")}
                onContextMenu={handlePoolIconContextMenu("hp")}
              >
                <HeartIcon size={15} />
              </button>
              <div className="pair-box">
                <NumInput
                  ariaLabel="HP Mevcut"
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
                  ariaLabel="HP Maksimum"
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
                title="Stress · Sol tık: -1 | Sağ tık: +1"
                onClick={handlePoolIconClick("stress")}
                onContextMenu={handlePoolIconContextMenu("stress")}
              >
                <StressIcon size={15} />
              </button>
              <div className="pair-box">
                <NumInput
                  ariaLabel="Stress Mevcut"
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
                  ariaLabel="Stress Maksimum"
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
                    title="Armor · Sol tık: -1 | Sağ tık: +1"
                    onClick={handlePoolIconClick("armor")}
                    onContextMenu={handlePoolIconContextMenu("armor")}
                  >
                    <ArmorIcon size={15} />
                  </button>
                  <div className="pair-box">
                    <NumInput
                      ariaLabel="Armor Mevcut"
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
                      ariaLabel="Armor Maksimum"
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
                    title="Hope · Sol tık: -1 | Sağ tık: +1"
                    onClick={handlePoolIconClick("hope")}
                    onContextMenu={handlePoolIconContextMenu("hope")}
                  >
                    <HopeIcon size={15} />
                  </button>
                  <div className="pair-box">
                    <NumInput
                      ariaLabel="Hope Mevcut"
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
                      ariaLabel="Hope Maksimum"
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
                    {w.name || "Saldırı"}
                  </span>
                  <button
                    type="button"
                    className="weapon-roll-btn"
                    title={`${w.formula} zar at`}
                    onClick={() => onRollWeapon(character, w)}
                  >
                    <DiceIcon size={13} />
                    <span>{w.formula}</span>
                  </button>
                </div>
              ))}
            </div>
          )}

          {/* Edit Mode */}
          {editing && canEdit && (
            <div className="weapons-editor">
              {isGM && (
                <div className="group-assign-row">
                  <span className="editor-mini-label">Grup</span>
                  <input
                    type="text"
                    list={`dh-groups-${tokenId}`}
                    className="w-input"
                    placeholder="Grupsuz (veya grup adı yaz)"
                    value={draftGroup}
                    onChange={(e) => setDraftGroup(e.target.value)}
                    onKeyDown={handleEditorKeyDown}
                  />
                  <datalist id={`dh-groups-${tokenId}`}>
                    {availableGroups.map((g) => (
                      <option key={g} value={g} />
                    ))}
                  </datalist>
                </div>
              )}

              {draftWeapons.map((w) => (
                <div key={w.id} className="weapon-edit-row">
                  <input
                    type="text"
                    className="w-input"
                    placeholder="Silah / Saldırı adı"
                    value={w.name}
                    onChange={(e) =>
                      updateDraftWeapon(w.id, "name", e.target.value)
                    }
                    onKeyDown={handleEditorKeyDown}
                  />
                  <input
                    type="text"
                    className="w-input"
                    placeholder="1d8+1d6"
                    value={w.formula}
                    onChange={(e) =>
                      updateDraftWeapon(w.id, "formula", e.target.value)
                    }
                    onKeyDown={handleEditorKeyDown}
                  />
                  <button
                    type="button"
                    className="icon-btn danger"
                    title="Silahı Sil"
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
                  + Silah Ekle
                </button>
                <button
                  type="button"
                  className="save-editor-btn"
                  onClick={commitEditor}
                >
                  Tamam (Enter)
                </button>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
};
