import React, { useEffect, useMemo, useState } from "react";
import OBR, { isImage, Item } from "@owlbear-rodeo/sdk";
import {
  AdvantageMode,
  DaggerheartStats,
  FearState,
  GameActionPayload,
  isDaggerheartStats,
  LOCAL_ROLL_LOG_CHANNEL,
  normalizeStats,
  PENDING_ATTACK_STORAGE_KEY,
  PendingAttack,
  ROLL_BROADCAST_CHANNEL,
  RollPayload,
  SELECTED_PC_STORAGE_KEY,
  START_ATTACK_CHANNEL,
  STATS_METADATA_KEY,
  TARGET_MODE_ID,
  TARGET_TOOL_ID,
  TrackedCharacter,
  WeaponEntry,
} from "./types";
import {
  appendStoredRollLog,
  dispatchGameAction,
  focusTokenOnMap,
  loadStoredRollLog,
  readFearFromMetadata,
  readGroupsFromMetadata,
  removeCharacterFromTracker,
  saveFearToScene,
  saveGroupsToScene,
  updateCharacterStats,
} from "./utils/obrHelpers";
import { createDualityRoll, createWeaponRoll, makeId } from "./utils/dice";
import { showRollToastPopover } from "./utils/rollToast";
import { CharacterCard } from "./components/CharacterCard";
import { FearCard } from "./components/FearCard";
import {
  DiceIcon,
  EyeIcon,
  EyeOffIcon,
  FolderPlusIcon,
  TrashIcon,
} from "./components/Icons";

type FilterMode = "all" | "pc" | "npc";

interface DisplayGroup {
  key: string;
  title: string;
  isCustom: boolean;
  items: TrackedCharacter[];
}

function extractCharacters(items: Item[]): TrackedCharacter[] {
  const result: TrackedCharacter[] = [];
  for (const item of items) {
    if (!isImage(item)) continue;
    const raw = item.metadata?.[STATS_METADATA_KEY];
    if (!isDaggerheartStats(raw)) continue;
    result.push({
      tokenId: item.id,
      imageUrl: item.image.url,
      tokenVisible: item.visible,
      stats: normalizeStats(raw),
    });
  }
  result.sort((a, b) => {
    if (a.stats.type !== b.stats.type) {
      return a.stats.type === "pc" ? -1 : 1;
    }
    return a.stats.name.localeCompare(b.stats.name, "en");
  });
  return result;
}

function loadSavedPcId(): string {
  try {
    return localStorage.getItem(SELECTED_PC_STORAGE_KEY) || "";
  } catch {
    return "";
  }
}

export const App: React.FC = () => {
  const [sceneReady, setSceneReady] = useState(false);
  const [isGM, setIsGM] = useState(false);
  const [playerName, setPlayerName] = useState("Player");
  const [playerColor, setPlayerColor] = useState("#60a5fa");

  const [characters, setCharacters] = useState<TrackedCharacter[]>([]);
  const [sceneGroups, setSceneGroups] = useState<string[]>([]);
  const [fear, setFear] = useState<FearState>({ current: 0, hidden: false });
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({});
  const [filter, setFilter] = useState<FilterMode>("all");

  const [addingGroup, setAddingGroup] = useState(false);
  const [newGroupName, setNewGroupName] = useState("");

  const [showDualityBar, setShowDualityBar] = useState(false);
  const [selectedPcId, setSelectedPcId] = useState<string>(loadSavedPcId);
  const [dualityMod, setDualityMod] = useState<number>(0);
  const [advMode, setAdvMode] = useState<AdvantageMode>("none");
  const [secretRoll, setSecretRoll] = useState(false);
  const [rollLog, setRollLog] = useState<RollPayload[]>(loadStoredRollLog);
  const [showFullLog, setShowFullLog] = useState(false);

  useEffect(() => {
    let unsubItems: (() => void) | null = null;
    let unsubSceneReady: (() => void) | null = null;
    let unsubSceneMeta: (() => void) | null = null;
    let unsubPlayer: (() => void) | null = null;
    let unsubBroadcast: (() => void) | null = null;
    let unsubLocalLog: (() => void) | null = null;

    OBR.onReady(async () => {
      const [role, name, color, ready] = await Promise.all([
        OBR.player.getRole(),
        OBR.player.getName(),
        OBR.player.getColor(),
        OBR.scene.isReady(),
      ]);

      setIsGM(role === "GM");
      setPlayerName(name);
      setPlayerColor(color);
      setSceneReady(ready);

      const loadScene = async () => {
        const [items, meta] = await Promise.all([
          OBR.scene.items.getItems(),
          OBR.scene.getMetadata(),
        ]);
        setCharacters(extractCharacters(items));
        setSceneGroups(readGroupsFromMetadata(meta));
        setFear(readFearFromMetadata(meta));
      };

      if (ready) {
        await loadScene();
      }

      unsubSceneReady = OBR.scene.onReadyChange(async (isReady) => {
        setSceneReady(isReady);
        if (isReady) {
          await loadScene();
        } else {
          setCharacters([]);
          setSceneGroups([]);
          setFear({ current: 0, hidden: false });
        }
      });

      unsubItems = OBR.scene.items.onChange((items) => {
        setCharacters(extractCharacters(items));
      });

      unsubSceneMeta = OBR.scene.onMetadataChange((meta) => {
        setSceneGroups(readGroupsFromMetadata(meta));
        setFear(readFearFromMetadata(meta));
      });

      unsubPlayer = OBR.player.onChange((player) => {
        setIsGM(player.role === "GM");
        setPlayerName(player.name);
        setPlayerColor(player.color);
      });

      unsubBroadcast = OBR.broadcast.onMessage(
        ROLL_BROADCAST_CHANNEL,
        (event) => {
          const payload = event.data as RollPayload;
          if (!payload || !payload.id) return;
          setRollLog(appendStoredRollLog(payload));
        }
      );

      unsubLocalLog = OBR.broadcast.onMessage(
        LOCAL_ROLL_LOG_CHANNEL,
        (event) => {
          const payload = event.data as RollPayload;
          if (!payload || !payload.id) return;
          setRollLog(appendStoredRollLog(payload));
        }
      );
    });

    return () => {
      unsubItems?.();
      unsubSceneReady?.();
      unsubSceneMeta?.();
      unsubPlayer?.();
      unsubBroadcast?.();
      unsubLocalLog?.();
    };
  }, []);

  const pcs = useMemo(
    () => characters.filter((c) => c.stats.type === "pc"),
    [characters]
  );

  // Keep selected PC valid if token was removed from scene
  const activePcForDuality = useMemo(
    () => pcs.find((p) => p.tokenId === selectedPcId) ?? null,
    [pcs, selectedPcId]
  );

  const handleSelectPc = (id: string) => {
    setSelectedPcId(id);
    try {
      localStorage.setItem(SELECTED_PC_STORAGE_KEY, id);
    } catch {
      // Ignore storage errors
    }
  };

  const visibleCharacters = useMemo(() => {
    return characters.filter((c) => {
      if (!isGM && c.stats.hiddenInPanel) return false;
      if (filter !== "all" && c.stats.type !== filter) return false;
      return true;
    });
  }, [characters, isGM, filter]);

  const allGroupNames = useMemo(() => {
    const set = new Set<string>(sceneGroups);
    for (const c of characters) {
      if (c.stats.group && c.stats.group.trim()) {
        set.add(c.stats.group.trim());
      }
    }
    return Array.from(set);
  }, [sceneGroups, characters]);

  const displayGroups = useMemo<DisplayGroup[]>(() => {
    const pcsUngrouped: TrackedCharacter[] = [];
    const npcsUngrouped: TrackedCharacter[] = [];
    const customBuckets = new Map<string, TrackedCharacter[]>();

    for (const name of allGroupNames) {
      customBuckets.set(name, []);
    }

    for (const c of visibleCharacters) {
      const g = c.stats.group?.trim();
      if (g) {
        const list = customBuckets.get(g) ?? [];
        list.push(c);
        customBuckets.set(g, list);
      } else if (c.stats.type === "pc") {
        pcsUngrouped.push(c);
      } else {
        npcsUngrouped.push(c);
      }
    }

    const result: DisplayGroup[] = [];
    if (pcsUngrouped.length > 0) {
      result.push({
        key: "__pc__",
        title: "Players (PC)",
        isCustom: false,
        items: pcsUngrouped,
      });
    }

    for (const [name, list] of customBuckets.entries()) {
      if (list.length > 0 || (isGM && filter !== "pc")) {
        result.push({
          key: `custom:${name}`,
          title: name,
          isCustom: true,
          items: list,
        });
      }
    }

    if (npcsUngrouped.length > 0) {
      result.push({
        key: "__npc__",
        title: "Adversaries / NPC",
        isCustom: false,
        items: npcsUngrouped,
      });
    }

    return result;
  }, [visibleCharacters, allGroupNames, isGM, filter]);

  const npcs = useMemo(
    () => characters.filter((c) => c.stats.type === "npc"),
    [characters]
  );
  const allNpcsHidden =
    npcs.length > 0 && npcs.every((c) => c.stats.hiddenInPanel);

  const setGroupVisibility = async (
    groupItems: TrackedCharacter[],
    hidden: boolean
  ) => {
    if (!isGM || groupItems.length === 0) return;
    const ids = groupItems.map((i) => i.tokenId);
    await OBR.scene.items.updateItems(ids, (items) => {
      for (const item of items) {
        const existing = item.metadata?.[STATS_METADATA_KEY] as
          | DaggerheartStats
          | undefined;
        if (existing) {
          item.metadata[STATS_METADATA_KEY] = {
            ...existing,
            hiddenInPanel: hidden,
          };
        }
      }
    });
  };

  const handleEnsureGroup = async (groupName: string) => {
    const clean = groupName.trim();
    if (!clean || sceneGroups.includes(clean)) return;
    await saveGroupsToScene([...sceneGroups, clean]);
  };

  const handleCreateGroup = async () => {
    const clean = newGroupName.trim();
    if (!clean) {
      setAddingGroup(false);
      return;
    }
    await handleEnsureGroup(clean);
    setNewGroupName("");
    setAddingGroup(false);
  };

  const handleDeleteGroup = async (groupName: string) => {
    if (!isGM) return;
    const members = characters
      .filter((c) => c.stats.group?.trim() === groupName)
      .map((c) => c.tokenId);
    if (members.length > 0) {
      await OBR.scene.items.updateItems(members, (items) => {
        for (const item of items) {
          const existing = item.metadata?.[STATS_METADATA_KEY] as
            | DaggerheartStats
            | undefined;
          if (existing) {
            item.metadata[STATS_METADATA_KEY] = { ...existing, group: "" };
          }
        }
      });
    }
    await saveGroupsToScene(sceneGroups.filter((g) => g !== groupName));
  };

  const toggleGroupCollapse = (key: string) => {
    setCollapsedGroups((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const dispatchRoll = async (payload: RollPayload) => {
    setRollLog(appendStoredRollLog(payload));
    await showRollToastPopover(payload);

    if (!payload.isSecret) {
      await OBR.broadcast.sendMessage(ROLL_BROADCAST_CHANNEL, payload, {
        destination: "REMOTE",
      });
    }
  };

  const handleRollWeapon = async (
    character: TrackedCharacter,
    weapon: WeaponEntry
  ) => {
    const isSecret = isGM && (secretRoll || character.stats.hiddenInPanel);
    const payload = createWeaponRoll({
      rollerName: playerName,
      rollerColor: playerColor,
      characterName: character.stats.name,
      weaponName: weapon.name,
      formula: weapon.formula,
      isSecret,
    });

    if (!payload) {
      await OBR.notification.show(
        `Invalid dice formula: "${weapon.formula}" (e.g. 1d8+2)`,
        "WARNING"
      );
      return;
    }

    await dispatchRoll(payload);
  };

  const handleStartAttack = async (
    character: TrackedCharacter,
    weapon: WeaponEntry
  ) => {
    const pending: PendingAttack = {
      attackerTokenId: character.tokenId,
      attackerName: character.stats.name,
      weaponName: weapon.name || "Attack",
      hitMod: weapon.hitMod ?? 0,
      damageFormula: weapon.formula || "1d6",
      advantageMode: advMode,
      isSecret: isGM && secretRoll,
      rollerName: playerName,
      rollerColor: playerColor,
      createdAt: Date.now(),
    };

    try {
      localStorage.setItem(PENDING_ATTACK_STORAGE_KEY, JSON.stringify(pending));
    } catch {
      // Ignore storage errors
    }

    await OBR.broadcast.sendMessage(START_ATTACK_CHANNEL, pending, {
      destination: "LOCAL",
    });

    await OBR.tool.activateTool(TARGET_TOOL_ID);
    await OBR.tool.activateMode(TARGET_TOOL_ID, TARGET_MODE_ID);

    const modLabel =
      pending.hitMod >= 0 ? `+${pending.hitMod}` : `${pending.hitMod}`;
    await OBR.notification.show(
      `Targeting: ${pending.attackerName} (${pending.weaponName} ${modLabel}) — Click an NPC token (Esc to cancel)`,
      "INFO"
    );

    // Close the popover so the map is immediately unobstructed for clicking a target
    await OBR.action.close();
  };

  const handleRollDuality = async () => {
    const isSecret = isGM && secretRoll;
    const basePayload = createDualityRoll({
      rollerName: playerName,
      rollerColor: playerColor,
      characterName: activePcForDuality?.stats.name,
      modifier: dualityMod,
      advantageMode: advMode,
      isSecret,
    });

    const willAddHope =
      Boolean(activePcForDuality) &&
      (basePayload.outcome === "hope" || basePayload.outcome === "critical");
    const willAddFear =
      Boolean(activePcForDuality) && basePayload.outcome === "fear";

    const payload: RollPayload = {
      ...basePayload,
      hopeAdded: willAddHope,
      fearAdded: willAddFear,
    };

    if (willAddHope && activePcForDuality) {
      const action: GameActionPayload = {
        actionId: makeId(),
        pcHope: { tokenId: activePcForDuality.tokenId, delta: 1 },
      };
      await dispatchGameAction(action);
    } else if (willAddFear) {
      const action: GameActionPayload = {
        actionId: makeId(),
        dmFear: { delta: 1 },
      };
      await dispatchGameAction(action);
    }

    await dispatchRoll(payload);
  };

  const latestRoll = rollLog[0];

  return (
    <div className="app-shell">
      <header className="top-bar">
        <div className="filter-group">
          {(["all", "pc", "npc"] as FilterMode[]).map((m) => (
            <button
              key={m}
              type="button"
              className={`filter-btn ${filter === m ? "active" : ""}`}
              onClick={() => setFilter(m)}
            >
              {m === "all" ? "All" : m.toUpperCase()}
            </button>
          ))}
        </div>

        <div className="top-actions">
          <button
            type="button"
            className={`pill-action-btn ${showDualityBar ? "active" : ""}`}
            title="Daggerheart 2d12 Duality Dice"
            onClick={() => setShowDualityBar((v) => !v)}
          >
            <DiceIcon size={13} />
            <span>Duality</span>
          </button>

          {isGM && (
            <button
              type="button"
              className={`icon-btn ${addingGroup ? "active-accent" : ""}`}
              title="Create Character / Encounter Group"
              onClick={() => setAddingGroup((v) => !v)}
            >
              <FolderPlusIcon />
            </button>
          )}

          {isGM && npcs.length > 0 && (
            <button
              type="button"
              className={`icon-btn ${allNpcsHidden ? "active-warn" : ""}`}
              title={
                allNpcsHidden
                  ? "Show All NPCs in Panel"
                  : "Hide All NPCs in Panel"
              }
              onClick={() => setGroupVisibility(npcs, !allNpcsHidden)}
            >
              {allNpcsHidden ? <EyeOffIcon /> : <EyeIcon />}
            </button>
          )}
        </div>
      </header>

      {isGM && addingGroup && (
        <div className="inline-subbar">
          <input
            type="text"
            autoFocus
            className="w-input"
            placeholder="Group name (e.g. Goblins, Boss)..."
            value={newGroupName}
            onChange={(e) => setNewGroupName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") handleCreateGroup();
              if (e.key === "Escape") setAddingGroup(false);
            }}
          />
          <button
            type="button"
            className="save-editor-btn"
            onClick={handleCreateGroup}
          >
            Add
          </button>
        </div>
      )}

      {showDualityBar && (
        <div className="duality-bar">
          {pcs.length > 0 && (
            <div className="duality-pc-row">
              <span className="duality-pc-label">Roller PC</span>
              <select
                className="duality-pc-select"
                value={activePcForDuality?.tokenId ?? ""}
                onChange={(e) => handleSelectPc(e.target.value)}
                title="Select your PC to automatically grant +1 Hope or +1 DM Fear on Duality rolls"
              >
                <option value="">None (Manual Hope/Fear)</option>
                {pcs.map((pc) => (
                  <option key={pc.tokenId} value={pc.tokenId}>
                    {pc.stats.name} (Auto Hope/Fear)
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="duality-controls">
            <label className="duality-mod-wrap">
              <span>Mod</span>
              <input
                type="number"
                className="duality-mod-input"
                value={dualityMod}
                onChange={(e) =>
                  setDualityMod(parseInt(e.target.value || "0", 10) || 0)
                }
              />
            </label>

            <div className="adv-toggle">
              <button
                type="button"
                className={advMode === "dis" ? "active-dis" : ""}
                onClick={() => setAdvMode(advMode === "dis" ? "none" : "dis")}
                title="Disadvantage (-1d6)"
              >
                -d6
              </button>
              <button
                type="button"
                className={advMode === "adv" ? "active-adv" : ""}
                onClick={() => setAdvMode(advMode === "adv" ? "none" : "adv")}
                title="Advantage (+1d6)"
              >
                +d6
              </button>
            </div>

            {isGM && (
              <button
                type="button"
                className={`secret-btn ${secretRoll ? "active" : ""}`}
                title="GM Secret Roll"
                onClick={() => setSecretRoll((v) => !v)}
              >
                GM
              </button>
            )}

            <button
              type="button"
              className="roll-now-btn"
              onClick={handleRollDuality}
            >
              Roll 2d12
            </button>
          </div>
        </div>
      )}

      <main className="cards-container">
        {!sceneReady ? (
          <div className="empty-state">
            Waiting for scene. Open a map to start tracking characters.
          </div>
        ) : (
          <>
            {/* DM Fear Tracker Card */}
            <FearCard
              fear={fear}
              isGM={isGM}
              onChange={(next) => saveFearToScene(next)}
            />

            {displayGroups.length === 0 ? (
              <div className="empty-state">
                No characters tracked yet.
                <br />
                Click any token on the map and select{" "}
                <strong>Add to Tracker</strong>.
              </div>
            ) : (
              displayGroups.map((grp) => {
                const isCollapsed = !!collapsedGroups[grp.key];
                const allHidden =
                  grp.items.length > 0 &&
                  grp.items.every((c) => c.stats.hiddenInPanel);

                return (
                  <section key={grp.key} className="group-section">
                    <div className="group-header">
                      <button
                        type="button"
                        className="group-toggle-btn"
                        onClick={() => toggleGroupCollapse(grp.key)}
                      >
                        <span className="group-arrow">
                          {isCollapsed ? "▸" : "▾"}
                        </span>
                        <span className="group-title">{grp.title}</span>
                        <span className="group-count">{grp.items.length}</span>
                      </button>

                      {isGM && (
                        <div className="group-actions">
                          {grp.items.length > 0 && (
                            <button
                              type="button"
                              className={`icon-btn ${
                                allHidden ? "active-warn" : ""
                              }`}
                              title={
                                allHidden
                                  ? "Show Group to Players"
                                  : "Hide Group from Players"
                              }
                              onClick={() =>
                                setGroupVisibility(grp.items, !allHidden)
                              }
                            >
                              {allHidden ? (
                                <EyeOffIcon size={13} />
                              ) : (
                                <EyeIcon size={13} />
                              )}
                            </button>
                          )}
                          {grp.isCustom && (
                            <button
                              type="button"
                              className="icon-btn danger"
                              title="Delete Group (Tokens are kept)"
                              onClick={() => handleDeleteGroup(grp.title)}
                            >
                              <TrashIcon size={12} />
                            </button>
                          )}
                        </div>
                      )}
                    </div>

                    {!isCollapsed && (
                      <div className="group-cards">
                        {grp.items.length === 0 ? (
                          <div className="group-empty">
                            Empty group · Edit a character to assign it here.
                          </div>
                        ) : (
                          grp.items.map((char) => (
                            <CharacterCard
                              key={char.tokenId}
                              character={char}
                              isGM={isGM}
                              availableGroups={allGroupNames}
                              onUpdate={updateCharacterStats}
                              onRemove={removeCharacterFromTracker}
                              onFocus={focusTokenOnMap}
                              onRollWeapon={handleRollWeapon}
                              onStartAttack={handleStartAttack}
                              onEnsureGroup={handleEnsureGroup}
                            />
                          ))
                        )}
                      </div>
                    )}
                  </section>
                );
              })
            )}
          </>
        )}
      </main>

      {latestRoll && (
        <footer className="roll-footer">
          <button
            type="button"
            className="roll-latest-bar"
            onClick={() => setShowFullLog((v) => !v)}
            title="Toggle Roll History"
          >
            <RollLine roll={latestRoll} />
            <span className="log-count">
              {showFullLog ? "▼" : `▲ ${rollLog.length}`}
            </span>
          </button>

          {showFullLog && rollLog.length > 1 && (
            <div className="roll-history-list">
              {rollLog.slice(1).map((r) => (
                <div key={r.id} className="roll-history-item">
                  <RollLine roll={r} />
                </div>
              ))}
            </div>
          )}
        </footer>
      )}
    </div>
  );
};

const RollLine: React.FC<{ roll: RollPayload }> = ({ roll }) => {
  if (roll.kind === "weapon") {
    const detail = roll.terms
      .map((t, i) => {
        const s = i === 0 ? (t.sign < 0 ? "-" : "") : t.sign < 0 ? "-" : "+";
        return t.rolls ? `${s}[${t.rolls.join(",")}]` : `${s}${t.subtotal}`;
      })
      .join(" ");
    return (
      <div className="roll-line">
        {roll.isSecret && <span className="roll-gm-badge">GM</span>}
        <span className="roll-who">{roll.characterName}</span>
        <span className="roll-label">{roll.weaponName}</span>
        <span className="roll-total">{roll.total}</span>
        <span className="roll-detail">{detail}</span>
      </div>
    );
  }

  if (roll.kind === "attack") {
    return (
      <div className="roll-line">
        {roll.isSecret && <span className="roll-gm-badge">GM</span>}
        <span className="roll-who">
          {roll.attackerName} → {roll.targetName}
        </span>
        <span className={`roll-total outcome-${roll.outcome}`}>
          {roll.attackTotal}
        </span>
        {roll.isHit ? (
          <span className="roll-hit-tag">
            {roll.outcome === "critical" ? "CRIT " : ""}HIT · {roll.damageTotal} dmg (-{roll.hpLost} HP)
          </span>
        ) : (
          <span className="roll-miss-tag">MISS</span>
        )}
      </div>
    );
  }

  return (
    <div className="roll-line">
      {roll.isSecret && <span className="roll-gm-badge">GM</span>}
      <span className="roll-who">{roll.characterName || roll.rollerName}</span>
      <span className={`roll-total outcome-${roll.outcome}`}>{roll.total}</span>
      <span className={`roll-outcome outcome-${roll.outcome}`}>
        {roll.outcome === "critical"
          ? "CRIT"
          : roll.outcome === "hope"
          ? "HOPE"
          : "FEAR"}
      </span>
      <span className="roll-detail">
        H:{roll.hopeDie} F:{roll.fearDie}
        {roll.advantageDie
          ? ` ${roll.advantageDie.mode === "adv" ? "+" : "-"}${
              roll.advantageDie.value
            }`
          : ""}
        {roll.modifier !== 0
          ? ` ${roll.modifier > 0 ? "+" : ""}${roll.modifier}`
          : ""}
      </span>
    </div>
  );
};
