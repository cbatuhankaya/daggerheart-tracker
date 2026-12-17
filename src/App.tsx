import React, { useEffect, useMemo, useState } from "react";
import OBR, { isImage, Item } from "@owlbear-rodeo/sdk";
import {
  DaggerheartStats,
  isDaggerheartStats,
  normalizeStats,
  ROLL_BROADCAST_CHANNEL,
  RollPayload,
  STATS_METADATA_KEY,
  TrackedCharacter,
  WeaponEntry,
} from "./types";
import {
  focusTokenOnMap,
  readGroupsFromMetadata,
  removeCharacterFromTracker,
  saveGroupsToScene,
  updateCharacterStats,
} from "./utils/obrHelpers";
import { createDualityRoll, createWeaponRoll } from "./utils/dice";
import { showRollToastPopover } from "./utils/rollToast";
import { CharacterCard } from "./components/CharacterCard";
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
    return a.stats.name.localeCompare(b.stats.name, "tr");
  });
  return result;
}

export const App: React.FC = () => {
  const [sceneReady, setSceneReady] = useState(false);
  const [isGM, setIsGM] = useState(false);
  const [playerName, setPlayerName] = useState("Oyuncu");
  const [playerColor, setPlayerColor] = useState("#60a5fa");

  const [characters, setCharacters] = useState<TrackedCharacter[]>([]);
  const [sceneGroups, setSceneGroups] = useState<string[]>([]);
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({});
  const [filter, setFilter] = useState<FilterMode>("all");

  const [addingGroup, setAddingGroup] = useState(false);
  const [newGroupName, setNewGroupName] = useState("");

  const [showDualityBar, setShowDualityBar] = useState(false);
  const [dualityMod, setDualityMod] = useState<number>(0);
  const [advMode, setAdvMode] = useState<"none" | "adv" | "dis">("none");
  const [secretRoll, setSecretRoll] = useState(false);
  const [rollLog, setRollLog] = useState<RollPayload[]>([]);
  const [showFullLog, setShowFullLog] = useState(false);

  useEffect(() => {
    let unsubItems: (() => void) | null = null;
    let unsubSceneReady: (() => void) | null = null;
    let unsubSceneMeta: (() => void) | null = null;
    let unsubPlayer: (() => void) | null = null;
    let unsubBroadcast: (() => void) | null = null;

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
        }
      });

      unsubItems = OBR.scene.items.onChange((items) => {
        setCharacters(extractCharacters(items));
      });

      unsubSceneMeta = OBR.scene.onMetadataChange((meta) => {
        setSceneGroups(readGroupsFromMetadata(meta));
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
          setRollLog((prev) => [payload, ...prev].slice(0, 20));
        }
      );
    });

    return () => {
      unsubItems?.();
      unsubSceneReady?.();
      unsubSceneMeta?.();
      unsubPlayer?.();
      unsubBroadcast?.();
    };
  }, []);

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
        title: "Oyuncular (PC)",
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
        title: "Düşmanlar / NPC",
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
    setRollLog((prev) => [payload, ...prev].slice(0, 20));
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
        `Geçersiz zar formülü: "${weapon.formula}" (Örn: 1d8+1d6)`,
        "WARNING"
      );
      return;
    }

    await dispatchRoll(payload);
  };

  const handleRollDuality = async () => {
    const payload = createDualityRoll({
      rollerName: playerName,
      rollerColor: playerColor,
      modifier: dualityMod,
      advantageMode: advMode,
      isSecret: isGM && secretRoll,
    });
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
              {m === "all" ? "Tümü" : m.toUpperCase()}
            </button>
          ))}
        </div>

        <div className="top-actions">
          <button
            type="button"
            className={`pill-action-btn ${showDualityBar ? "active" : ""}`}
            title="Daggerheart 2d12 Duality Zarı"
            onClick={() => setShowDualityBar((v) => !v)}
          >
            <DiceIcon size={13} />
            <span>Duality</span>
          </button>

          {isGM && (
            <button
              type="button"
              className={`icon-btn ${addingGroup ? "active-accent" : ""}`}
              title="Yeni Düşman / Karakter Grubu Oluştur"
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
                  ? "Tüm NPC'leri Panelde Göster"
                  : "Tüm NPC'leri Panelde Gizle"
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
            placeholder="Grup adı (örn: Goblinler, Boss)..."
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
            Ekle
          </button>
        </div>
      )}

      {showDualityBar && (
        <div className="duality-bar">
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
                title="Sadece GM görsün"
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
              2d12 At
            </button>
          </div>
        </div>
      )}

      <main className="cards-container">
        {!sceneReady ? (
          <div className="empty-state">
            Sahne bekleniyor. Bir harita açtığında karakterler burada görünür.
          </div>
        ) : displayGroups.length === 0 ? (
          <div className="empty-state">
            Henüz karakter eklenmedi.
            <br />
            Haritadaki bir token&apos;a tıklayıp{" "}
            <strong>Tracker&apos;a Ekle</strong> seçeneğini kullan.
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
                              ? "Gruptakileri Oyunculara Göster"
                              : "Gruptakileri Panelde Gizle"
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
                          title="Grubu Sil (Token'lar silinmez)"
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
                        Boş grup · Bir karakteri kalemle düzenleyip bu gruba ata.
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
      </main>

      {latestRoll && (
        <footer className="roll-footer">
          <button
            type="button"
            className="roll-latest-bar"
            onClick={() => setShowFullLog((v) => !v)}
            title="Zar geçmişini aç / kapat"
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

  return (
    <div className="roll-line">
      {roll.isSecret && <span className="roll-gm-badge">GM</span>}
      <span className="roll-who">{roll.characterName || roll.rollerName}</span>
      <span className={`roll-total outcome-${roll.outcome}`}>{roll.total}</span>
      <span className={`roll-outcome outcome-${roll.outcome}`}>
        {roll.outcome === "critical"
          ? "KRİTİK"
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
