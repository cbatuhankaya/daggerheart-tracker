import React, { useEffect, useMemo, useRef, useState } from "react";
import OBR, { isImage, Item } from "@owlbear-rodeo/sdk";
import {
  AdvantageMode,
  CARD_PLAY_POSITION_KEY,
  CARD_PREVIEW_SIZE_KEY,
  CardPlayPosition,
  CardPreviewSize,
  CARDS_BAR_STATE_KEY,
  DaggerheartStats,
  DEFAULT_SCENE_SETTINGS,
  DICE_3D_ENABLED_KEY,
  DICE_3D_SOUND_KEY,
  DiceTrayRollRequest,
  FEAR_THEME_KEY,
  FearState,
  FearTheme,
  GameActionPayload,
  GmAttackEntry,
  isDaggerheartStats,
  LAST_GM_ATTACK_ID_KEY,
  LAST_PC_ATTACK_ID_KEY,
  LOCAL_ROLL_LOG_CHANNEL,
  normalizeStats,
  PARTY_HUD_STATE_KEY,
  PENDING_ATTACK_STORAGE_KEY,
  PendingAttack,
  POPUP_DURATION_KEY,
  PopupDurationPreset,
  ROLL_BROADCAST_CHANNEL,
  RollPayload,
  SceneSettings,
  SELECTED_PC_STORAGE_KEY,
  StagedDieSpec,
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
  readGmAttacksFromMetadata,
  readGroupsFromMetadata,
  readOrderFromMetadata,
  readSceneSettingsFromMetadata,
  removeCharacterFromTracker,
  saveFearToScene,
  saveGmAttacksToScene,
  saveGroupsToScene,
  saveOrderToScene,
  saveSceneSettingsToScene,
  updateCharacterStats,
} from "./utils/obrHelpers";
import {
  buildStagedDiceForTerms,
  createDualityRoll,
  createWeaponRoll,
  formatModifierDraft,
  makeId,
  parseFormulaToStagedTerms,
  parseModifierInput,
  rollFormula,
  sanitizeModifierDraft,
} from "./utils/dice";
import {
  closeDiceTrayPopover,
  is3dDiceEnabled,
  openDiceTrayPopover,
  set3dDiceEnabled,
  stageRollInDiceTray,
} from "./utils/diceTray";
import { showRollToastPopover } from "./utils/rollToast";
import {
  isCardsBarReportedOpen,
  toggleCardsBarPopover,
} from "./utils/cardsPopover";
import {
  isPartyHudReportedOpen,
  togglePartyHudPopover,
} from "./utils/partyHud";
import {
  getCardPlayPosition,
  getCardPreviewSize,
  getFearTheme,
  getPopupDurationPreset,
  is3dDiceSoundEnabled,
  set3dDiceSoundEnabled,
  setCardPlayPosition,
  setCardPreviewSize,
  setFearTheme,
  setPopupDurationPreset,
} from "./utils/settings";
import { syncAllOverlays } from "./utils/overlays";
import { CharacterCard } from "./components/CharacterCard";
import { FearCard } from "./components/FearCard";
import { GmAttacksCard } from "./components/GmAttacksCard";
import {
  DiceIcon,
  EyeIcon,
  EyeOffIcon,
  FolderPlusIcon,
  TrashIcon,
} from "./components/Icons";

type FilterMode = "all" | "pc" | "npc";

type DropTargetState =
  | { kind: "card"; tokenId: string; position: "before" | "after" }
  | { kind: "group"; groupName: string }
  | { kind: "ungrouped" }
  | null;

interface CustomGroupBucket {
  name: string;
  items: TrackedCharacter[];
}

function defaultCompare(a: TrackedCharacter, b: TrackedCharacter): number {
  if (a.stats.type !== b.stats.type) {
    return a.stats.type === "pc" ? -1 : 1;
  }
  return a.stats.name.localeCompare(b.stats.name, "en");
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
  result.sort(defaultCompare);
  return result;
}

/**
 * Sorts a character list so 0 HP characters automatically sink to the bottom
 * of their list/group, while preserving custom GM order for both alive and 0 HP rows.
 */
function sortCharactersForDisplay(
  list: TrackedCharacter[],
  orderIndexMap: Map<string, number>
): TrackedCharacter[] {
  return [...list].sort((a, b) => {
    const aZero = a.stats.hp.current <= 0 ? 1 : 0;
    const bZero = b.stats.hp.current <= 0 ? 1 : 0;
    if (aZero !== bZero) return aZero - bZero;

    const aIdx = orderIndexMap.get(a.tokenId);
    const bIdx = orderIndexMap.get(b.tokenId);
    if (aIdx !== undefined && bIdx !== undefined) {
      return aIdx - bIdx;
    }
    if (aIdx !== undefined) return -1;
    if (bIdx !== undefined) return 1;

    return defaultCompare(a, b);
  });
}

function loadSavedPcId(): string {
  try {
    return localStorage.getItem(SELECTED_PC_STORAGE_KEY) || "";
  } catch {
    return "";
  }
}

function readStorageSafe(key: string): string {
  try {
    return localStorage.getItem(key) || "";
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
  const [sceneOrder, setSceneOrder] = useState<string[]>([]);
  const [gmAttacks, setGmAttacks] = useState<GmAttackEntry[]>([]);
  const [fear, setFear] = useState<FearState>({ current: 0, hidden: false });
  const [collapsedGroups, setCollapsedGroups] = useState<
    Record<string, boolean>
  >({});
  const [filter, setFilter] = useState<FilterMode>("all");

  const [addingGroup, setAddingGroup] = useState(false);
  const [newGroupName, setNewGroupName] = useState("");

  const [showDualityBar, setShowDualityBar] = useState(false);
  const [selectedPcId, setSelectedPcId] = useState<string>(loadSavedPcId);
  const [dualityModDraft, setDualityModDraft] = useState<string>("0");
  const [advMode, setAdvMode] = useState<AdvantageMode>("none");
  const [gmAdvMode, setGmAdvMode] = useState<AdvantageMode>("none");
  const [secretRoll, setSecretRoll] = useState(false);
  const [dice3dEnabled, setDice3dEnabledState] =
    useState<boolean>(is3dDiceEnabled);
  const [cardsBarOpen, setCardsBarOpen] = useState<boolean>(
    isCardsBarReportedOpen
  );
  const [partyHudOpen, setPartyHudOpen] = useState<boolean>(
    isPartyHudReportedOpen
  );
  const [showSettings, setShowSettings] = useState(false);
  const [sceneSettings, setSceneSettings] = useState<SceneSettings>(
    DEFAULT_SCENE_SETTINGS
  );
  const [diceSoundEnabled, setDiceSoundEnabledState] = useState<boolean>(
    is3dDiceSoundEnabled
  );
  const [cardPreviewSize, setCardPreviewSizeState] = useState<CardPreviewSize>(
    getCardPreviewSize
  );
  const [cardPlayPos, setCardPlayPosState] = useState<CardPlayPosition>(
    getCardPlayPosition
  );
  const [popupDuration, setPopupDurationState] = useState<PopupDurationPreset>(
    getPopupDurationPreset
  );
  const [fearTheme, setFearThemeState] = useState<FearTheme>(getFearTheme);
  const [rollLog, setRollLog] = useState<RollPayload[]>(loadStoredRollLog);
  const [showFullLog, setShowFullLog] = useState(false);

  // GM-only drag & drop state
  const [draggedTokenId, setDraggedTokenId] = useState<string | null>(null);
  const [dropTarget, setDropTarget] = useState<DropTargetState>(null);

  // Track last executed attack IDs so one-shot toggles reset reliably even if panel was closed
  const lastPcAttackIdRef = useRef<string>(
    readStorageSafe(LAST_PC_ATTACK_ID_KEY)
  );
  const lastGmAttackIdRef = useRef<string>(
    readStorageSafe(LAST_GM_ATTACK_ID_KEY)
  );

  useEffect(() => {
    const syncExecutedAttacks = () => {
      const latestPcId = readStorageSafe(LAST_PC_ATTACK_ID_KEY);
      if (latestPcId && latestPcId !== lastPcAttackIdRef.current) {
        lastPcAttackIdRef.current = latestPcId;
        setAdvMode("none");
      }
      const latestGmId = readStorageSafe(LAST_GM_ATTACK_ID_KEY);
      if (latestGmId && latestGmId !== lastGmAttackIdRef.current) {
        lastGmAttackIdRef.current = latestGmId;
        setGmAdvMode("none");
      }
    };

    const handleVisibility = () => {
      if (document.visibilityState === "visible") {
        syncExecutedAttacks();
      }
    };

    const handleStorage = (e: StorageEvent) => {
      if (e.key === DICE_3D_ENABLED_KEY) {
        setDice3dEnabledState(is3dDiceEnabled());
      } else if (e.key === CARDS_BAR_STATE_KEY) {
        setCardsBarOpen(isCardsBarReportedOpen());
      } else if (e.key === PARTY_HUD_STATE_KEY) {
        setPartyHudOpen(isPartyHudReportedOpen());
      } else if (e.key === SELECTED_PC_STORAGE_KEY && e.newValue !== null) {
        setSelectedPcId(e.newValue);
      } else if (e.key === DICE_3D_SOUND_KEY) {
        setDiceSoundEnabledState(is3dDiceSoundEnabled());
      } else if (e.key === CARD_PREVIEW_SIZE_KEY) {
        setCardPreviewSizeState(getCardPreviewSize());
      } else if (e.key === CARD_PLAY_POSITION_KEY) {
        setCardPlayPosState(getCardPlayPosition());
      } else if (e.key === POPUP_DURATION_KEY) {
        setPopupDurationState(getPopupDurationPreset());
      } else if (e.key === FEAR_THEME_KEY) {
        setFearThemeState(getFearTheme());
      }
    };

    window.addEventListener("focus", syncExecutedAttacks);
    window.addEventListener("storage", handleStorage);
    document.addEventListener("visibilitychange", handleVisibility);
    return () => {
      window.removeEventListener("focus", syncExecutedAttacks);
      window.removeEventListener("storage", handleStorage);
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, []);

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
        setSceneOrder(readOrderFromMetadata(meta));
        setGmAttacks(readGmAttacksFromMetadata(meta));
        setFear(readFearFromMetadata(meta));
        setSceneSettings(readSceneSettingsFromMetadata(meta));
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
          setSceneOrder([]);
          setGmAttacks([]);
          setFear({ current: 0, hidden: false });
          setSceneSettings(DEFAULT_SCENE_SETTINGS);
        }
      });

      unsubItems = OBR.scene.items.onChange((items) => {
        setCharacters(extractCharacters(items));
      });

      unsubSceneMeta = OBR.scene.onMetadataChange((meta) => {
        setSceneGroups(readGroupsFromMetadata(meta));
        setSceneOrder(readOrderFromMetadata(meta));
        setGmAttacks(readGmAttacksFromMetadata(meta));
        setFear(readFearFromMetadata(meta));
        setSceneSettings(readSceneSettingsFromMetadata(meta));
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
          if (payload.kind === "attack") {
            if (payload.attackSource === "pc") {
              lastPcAttackIdRef.current = payload.id;
              setAdvMode("none");
            } else if (payload.attackSource === "gm") {
              lastGmAttackIdRef.current = payload.id;
              setGmAdvMode("none");
            }
          } else if (payload.kind === "duality") {
            setAdvMode("none");
          }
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

  const orderIndexMap = useMemo(() => {
    const map = new Map<string, number>();
    sceneOrder.forEach((id, idx) => {
      map.set(id, idx);
    });
    return map;
  }, [sceneOrder]);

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

  const { ungroupedItems, customGroups } = useMemo<{
    ungroupedItems: TrackedCharacter[];
    customGroups: CustomGroupBucket[];
  }>(() => {
    const ungrouped: TrackedCharacter[] = [];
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
      } else {
        ungrouped.push(c);
      }
    }

    const groups: CustomGroupBucket[] = [];
    for (const [name, list] of customBuckets.entries()) {
      if (list.length > 0 || isGM) {
        groups.push({
          name,
          items: sortCharactersForDisplay(list, orderIndexMap),
        });
      }
    }

    return {
      ungroupedItems: sortCharactersForDisplay(ungrouped, orderIndexMap),
      customGroups: groups,
    };
  }, [visibleCharacters, allGroupNames, isGM, orderIndexMap]);

  const npcs = useMemo(
    () => characters.filter((c) => c.stats.type === "npc"),
    [characters]
  );
  const allNpcsHidden =
    npcs.length > 0 && npcs.every((c) => c.stats.hiddenInPanel);

  const draggedChar = useMemo(
    () => characters.find((c) => c.tokenId === draggedTokenId) ?? null,
    [characters, draggedTokenId]
  );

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

  // ==================== GM-ONLY DRAG & DROP ====================
  const buildCanonicalOrder = (): string[] => {
    const trackedIds = new Set(characters.map((c) => c.tokenId));
    const ordered: string[] = [];
    for (const id of sceneOrder) {
      if (trackedIds.has(id) && !ordered.includes(id)) {
        ordered.push(id);
      }
    }
    const orderedSet = new Set(ordered);
    for (const c of characters) {
      if (!orderedSet.has(c.tokenId)) {
        ordered.push(c.tokenId);
      }
    }
    return ordered;
  };

  const clearDragState = () => {
    setDraggedTokenId(null);
    setDropTarget(null);
  };

  const commitDrop = async (
    sourceTokenId: string,
    target: Exclude<DropTargetState, null>
  ) => {
    if (!isGM) return;
    const sourceChar = characters.find((c) => c.tokenId === sourceTokenId);
    if (!sourceChar) {
      clearDragState();
      return;
    }

    const baseOrder = buildCanonicalOrder().filter((id) => id !== sourceTokenId);
    let nextGroup = sourceChar.stats.group?.trim() || "";

    if (target.kind === "card") {
      if (target.tokenId === sourceTokenId) {
        clearDragState();
        return;
      }
      const targetChar = characters.find((c) => c.tokenId === target.tokenId);
      nextGroup = targetChar?.stats.group?.trim() || "";

      const targetIdx = baseOrder.indexOf(target.tokenId);
      if (targetIdx >= 0) {
        const insertIdx =
          target.position === "before" ? targetIdx : targetIdx + 1;
        baseOrder.splice(insertIdx, 0, sourceTokenId);
      } else {
        baseOrder.push(sourceTokenId);
      }
    } else if (target.kind === "group") {
      nextGroup = target.groupName;
      let lastMemberIdx = -1;
      for (let i = 0; i < baseOrder.length; i++) {
        const member = characters.find((c) => c.tokenId === baseOrder[i]);
        if (member && (member.stats.group?.trim() || "") === nextGroup) {
          lastMemberIdx = i;
        }
      }
      if (lastMemberIdx >= 0) {
        baseOrder.splice(lastMemberIdx + 1, 0, sourceTokenId);
      } else {
        baseOrder.push(sourceTokenId);
      }
    } else {
      nextGroup = "";
      let lastUngroupedIdx = -1;
      for (let i = 0; i < baseOrder.length; i++) {
        const member = characters.find((c) => c.tokenId === baseOrder[i]);
        if (member && !(member.stats.group?.trim() || "")) {
          lastUngroupedIdx = i;
        }
      }
      if (lastUngroupedIdx >= 0) {
        baseOrder.splice(lastUngroupedIdx + 1, 0, sourceTokenId);
      } else {
        baseOrder.push(sourceTokenId);
      }
    }

    clearDragState();

    const prevGroup = sourceChar.stats.group?.trim() || "";
    const tasks: Promise<void>[] = [saveOrderToScene(baseOrder)];

    if (prevGroup !== nextGroup) {
      tasks.push(
        OBR.scene.items.updateItems([sourceTokenId], (items) => {
          for (const item of items) {
            const existing = item.metadata?.[STATS_METADATA_KEY] as
              | DaggerheartStats
              | undefined;
            if (existing) {
              item.metadata[STATS_METADATA_KEY] = {
                ...existing,
                group: nextGroup,
              };
            }
          }
        })
      );
    }

    await Promise.all(tasks);
  };

  const handleDragStartCard = (tokenId: string) => {
    if (!isGM) return;
    setDraggedTokenId(tokenId);
  };

  const handleDragOverCard = (
    e: React.DragEvent<HTMLDivElement>,
    targetTokenId: string
  ) => {
    if (!isGM || !draggedTokenId || draggedTokenId === targetTokenId) return;
    e.preventDefault();
    e.stopPropagation();
    e.dataTransfer.dropEffect = "move";

    const rect = e.currentTarget.getBoundingClientRect();
    const position: "before" | "after" =
      e.clientY < rect.top + rect.height / 2 ? "before" : "after";

    setDropTarget((prev) =>
      prev &&
      prev.kind === "card" &&
      prev.tokenId === targetTokenId &&
      prev.position === position
        ? prev
        : { kind: "card", tokenId: targetTokenId, position }
    );
  };

  const handleDropOnCard = (
    e: React.DragEvent<HTMLDivElement>,
    targetTokenId: string
  ) => {
    if (!isGM) return;
    e.preventDefault();
    e.stopPropagation();
    const sourceId = draggedTokenId || e.dataTransfer.getData("text/plain");
    if (!sourceId || sourceId === targetTokenId) {
      clearDragState();
      return;
    }
    const rect = e.currentTarget.getBoundingClientRect();
    const position: "before" | "after" =
      e.clientY < rect.top + rect.height / 2 ? "before" : "after";
    void commitDrop(sourceId, {
      kind: "card",
      tokenId: targetTokenId,
      position,
    });
  };

  const handleDragOverGroup = (
    e: React.DragEvent<HTMLElement>,
    groupName: string
  ) => {
    if (!isGM || !draggedTokenId) return;
    e.preventDefault();
    e.stopPropagation();
    e.dataTransfer.dropEffect = "move";
    setDropTarget((prev) =>
      prev && prev.kind === "group" && prev.groupName === groupName
        ? prev
        : { kind: "group", groupName }
    );
  };

  const handleDropOnGroup = (
    e: React.DragEvent<HTMLElement>,
    groupName: string
  ) => {
    if (!isGM) return;
    e.preventDefault();
    e.stopPropagation();
    const sourceId = draggedTokenId || e.dataTransfer.getData("text/plain");
    if (!sourceId) {
      clearDragState();
      return;
    }
    void commitDrop(sourceId, { kind: "group", groupName });
  };

  const handleDragOverUngrouped = (e: React.DragEvent<HTMLElement>) => {
    if (!isGM || !draggedTokenId) return;
    e.preventDefault();
    e.stopPropagation();
    e.dataTransfer.dropEffect = "move";
    setDropTarget((prev) =>
      prev && prev.kind === "ungrouped" ? prev : { kind: "ungrouped" }
    );
  };

  const handleDropOnUngrouped = (e: React.DragEvent<HTMLElement>) => {
    if (!isGM) return;
    e.preventDefault();
    e.stopPropagation();
    const sourceId = draggedTokenId || e.dataTransfer.getData("text/plain");
    if (!sourceId) {
      clearDragState();
      return;
    }
    void commitDrop(sourceId, { kind: "ungrouped" });
  };

  // ==================== ROLLS & TARGETING ====================
  const dispatchRoll = async (payload: RollPayload) => {
    setRollLog(appendStoredRollLog(payload));
    await showRollToastPopover(payload);

    if (!payload.isSecret) {
      await OBR.broadcast.sendMessage(ROLL_BROADCAST_CHANNEL, payload, {
        destination: "REMOTE",
      });
    }
  };

  const handleToggleCards = async () => {
    const nextOpen = await toggleCardsBarPopover();
    setCardsBarOpen(nextOpen);
  };

  const handleTogglePartyHud = async () => {
    const nextOpen = await togglePartyHudPopover();
    setPartyHudOpen(nextOpen);
  };

  const handleUpdateSceneSettings = async (patch: Partial<SceneSettings>) => {
    if (!isGM) return;
    const next: SceneSettings = { ...sceneSettings, ...patch };
    setSceneSettings(next);
    await saveSceneSettingsToScene(next);
    if ("showMapOverlays" in patch) {
      await syncAllOverlays();
    }
  };

  const handleToggle3dDice = async () => {
    const next = !dice3dEnabled;
    setDice3dEnabledState(next);
    set3dDiceEnabled(next);
    if (next) {
      await openDiceTrayPopover();
    } else {
      await closeDiceTrayPopover();
    }
  };

  const handleRollWeapon = async (
    character: TrackedCharacter,
    weapon: WeaponEntry
  ) => {
    const isSecret = isGM && (secretRoll || character.stats.hiddenInPanel);

    if (dice3dEnabled) {
      const terms = parseFormulaToStagedTerms(weapon.formula);
      if (!terms) {
        await OBR.notification.show(
          `Invalid dice formula: "${weapon.formula}" (e.g. 1d8+2)`,
          "WARNING"
        );
        return;
      }
      const stagedDice = buildStagedDiceForTerms(terms, "damage", "SUNSET");
      if (stagedDice.length > 0) {
        const req: DiceTrayRollRequest = {
          requestId: makeId(),
          kind: "weapon",
          title: `${character.stats.name} · ${weapon.name || "Attack"} (${weapon.formula})`,
          rollerName: playerName,
          rollerColor: playerColor,
          characterName: character.stats.name,
          weaponName: weapon.name || "Attack",
          formula: weapon.formula.trim(),
          terms,
          isSecret,
          dice: stagedDice,
          createdAt: Date.now(),
        };
        await stageRollInDiceTray(req);
        return;
      }
    }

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

  const handleRollGmDamage = async (attack: GmAttackEntry) => {
    if (!isGM) return;

    if (dice3dEnabled) {
      const terms = parseFormulaToStagedTerms(attack.formula);
      if (!terms) {
        await OBR.notification.show(
          `Invalid dice formula: "${attack.formula}" (e.g. 1d8+1)`,
          "WARNING"
        );
        return;
      }
      const stagedDice = buildStagedDiceForTerms(terms, "damage", "SUNSET");
      if (stagedDice.length > 0) {
        const req: DiceTrayRollRequest = {
          requestId: makeId(),
          kind: "weapon",
          title: `${attack.name} · ${attack.formula}`,
          rollerName: playerName,
          rollerColor: playerColor,
          characterName: attack.name,
          weaponName: "GM Attack",
          formula: attack.formula.trim(),
          terms,
          isSecret: secretRoll,
          dice: stagedDice,
          createdAt: Date.now(),
        };
        await stageRollInDiceTray(req);
        return;
      }
    }

    const payload = createWeaponRoll({
      rollerName: playerName,
      rollerColor: playerColor,
      characterName: attack.name,
      weaponName: "GM Attack",
      formula: attack.formula,
      isSecret: secretRoll,
    });

    if (!payload) {
      await OBR.notification.show(
        `Invalid dice formula: "${attack.formula}" (e.g. 1d8+1)`,
        "WARNING"
      );
      return;
    }

    await dispatchRoll(payload);
  };

  const activatePendingAttack = async (pending: PendingAttack) => {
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
  };

  const handleStartAttack = async (
    character: TrackedCharacter,
    weapon: WeaponEntry
  ) => {
    const formula = weapon.formula || "1d6";
    if (!rollFormula(formula)) {
      await OBR.notification.show(
        `Invalid damage formula: "${formula}" (e.g. 1d8+2)`,
        "WARNING"
      );
      return;
    }

    const pending: PendingAttack = {
      attackSource: "pc",
      attackerTokenId: character.tokenId,
      attackerName: character.stats.name,
      weaponName: weapon.name || "Attack",
      hitMod: weapon.hitMod ?? 0,
      damageFormula: formula,
      advantageMode: advMode,
      isSecret: isGM && secretRoll,
      rollerName: playerName,
      rollerColor: playerColor,
      createdAt: Date.now(),
    };

    await activatePendingAttack(pending);
  };

  const handleStartGmAttack = async (attack: GmAttackEntry) => {
    if (!isGM) return;
    const formula = attack.formula || "1d6";
    if (!rollFormula(formula)) {
      await OBR.notification.show(
        `Invalid damage formula: "${formula}" (e.g. 1d8+1)`,
        "WARNING"
      );
      return;
    }

    const pending: PendingAttack = {
      attackSource: "gm",
      attackerName: attack.name || "Adversary",
      weaponName: "GM Attack",
      hitMod: attack.hitMod,
      damageFormula: formula,
      advantageMode: gmAdvMode,
      isSecret: secretRoll,
      rollerName: playerName,
      rollerColor: playerColor,
      createdAt: Date.now(),
    };

    await activatePendingAttack(pending);
  };

  const handleRollDuality = async () => {
    const isSecret = isGM && secretRoll;
    const currentAdv = advMode;
    const parsedMod = parseModifierInput(dualityModDraft);
    setDualityModDraft(formatModifierDraft(parsedMod));

    if (dice3dEnabled) {
      const dice: StagedDieSpec[] = [
        { id: makeId(), type: "D12", style: "GALAXY", role: "hope" },
        { id: makeId(), type: "D12", style: "GEMSTONE", role: "fear" },
      ];
      if (currentAdv === "adv") {
        dice.push({ id: makeId(), type: "D6", style: "SUNRISE", role: "adv" });
      } else if (currentAdv === "dis") {
        dice.push({ id: makeId(), type: "D6", style: "SUNSET", role: "dis" });
      }

      const modStr =
        parsedMod !== 0
          ? ` ${parsedMod > 0 ? `+${parsedMod}` : parsedMod}`
          : "";
      const advStr =
        currentAdv === "adv" ? " +d6" : currentAdv === "dis" ? " -d6" : "";
      const who = activePcForDuality?.stats.name || playerName;

      const req: DiceTrayRollRequest = {
        requestId: makeId(),
        kind: "duality",
        title: `${who} · Duality${advStr}${modStr}`,
        rollerName: playerName,
        rollerColor: playerColor,
        characterTokenId: activePcForDuality?.tokenId,
        characterName: activePcForDuality?.stats.name,
        modifier: parsedMod,
        advantageMode: currentAdv,
        isSecret,
        dice,
        createdAt: Date.now(),
      };
      await stageRollInDiceTray(req);
      return;
    }

    // One-shot Advantage/Disadvantage automatically resets on any PC Duality roll
    if (currentAdv !== "none") {
      setAdvMode("none");
    }

    const basePayload = createDualityRoll({
      rollerName: playerName,
      rollerColor: playerColor,
      characterName: activePcForDuality?.stats.name,
      modifier: parsedMod,
      advantageMode: currentAdv,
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
  const hasAnyCharactersOrGroups =
    ungroupedItems.length > 0 || customGroups.length > 0;
  const showUngroupDropZone =
    isGM &&
    draggedTokenId !== null &&
    (Boolean(draggedChar?.stats.group?.trim()) || ungroupedItems.length === 0);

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
          {/* One-shot PC Advantage / Disadvantage toggle */}
          <div
            className="adv-toggle top-adv-toggle"
            title="One-shot Advantage / Disadvantage (resets after next Duality or PC attack roll)"
          >
            <button
              type="button"
              className={advMode === "dis" ? "active-dis" : ""}
              onClick={() => setAdvMode(advMode === "dis" ? "none" : "dis")}
              title="Disadvantage (-1d6 · one-shot)"
            >
              DIS
            </button>
            <button
              type="button"
              className={advMode === "adv" ? "active-adv" : ""}
              onClick={() => setAdvMode(advMode === "adv" ? "none" : "adv")}
              title="Advantage (+1d6 · one-shot)"
            >
              ADV
            </button>
          </div>

          <button
            type="button"
            className={`pill-action-btn ${showDualityBar ? "active" : ""}`}
            title="Daggerheart 2d12 Duality Dice"
            onClick={() => setShowDualityBar((v) => !v)}
          >
            <DiceIcon size={13} />
            <span>Duality</span>
          </button>

          <button
            type="button"
            className={`pill-action-btn ${dice3dEnabled ? "active-3d" : ""}`}
            title="3D Dice Tray (Click: ON/OFF · Right-click: Open Tray)"
            onClick={() => void handleToggle3dDice()}
            onContextMenu={(e) => {
              e.preventDefault();
              if (!dice3dEnabled) {
                setDice3dEnabledState(true);
                set3dDiceEnabled(true);
              }
              void openDiceTrayPopover();
            }}
          >
            <span>3D</span>
          </button>

          <button
            type="button"
            className={`pill-action-btn ${cardsBarOpen ? "active-cards" : ""}`}
            title="Open / Close Daggerheart Cards Bar"
            onClick={() => void handleToggleCards()}
          >
            <span>Cards</span>
          </button>

          {isGM && (
            <button
              type="button"
              className={`icon-btn ${addingGroup ? "active-accent" : ""}`}
              title="Create Custom Group"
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

          <button
            type="button"
            className={`icon-btn ${showSettings ? "active-accent" : ""}`}
            title="Settings"
            onClick={() => setShowSettings((v) => !v)}
          >
            <svg
              width="14"
              height="14"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <circle cx="12" cy="12" r="3" />
              <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.85 1 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
            </svg>
          </button>
        </div>
      </header>

      {showSettings && (
        <div className="settings-panel">
          {isGM && (
            <div className="settings-section">
              <div className="settings-section-title">GM Scene Settings</div>
              <div className="settings-row">
                <div className="settings-info">
                  <span className="settings-label">Rest Mode</span>
                  <span className="settings-desc">
                    Free Vault ↔ Loadout swaps for all PCs (0 Stress)
                  </span>
                </div>
                <button
                  type="button"
                  className={`settings-toggle ${sceneSettings.restMode ? "is-on" : ""}`}
                  onClick={() =>
                    void handleUpdateSceneSettings({
                      restMode: !sceneSettings.restMode,
                    })
                  }
                >
                  {sceneSettings.restMode ? "ON" : "OFF"}
                </button>
              </div>

              <div className="settings-row">
                <div className="settings-info">
                  <span className="settings-label">Map Stat Overlays</span>
                  <span className="settings-desc">
                    Show HP, Stress &amp; Defense bars on map tokens
                  </span>
                </div>
                <button
                  type="button"
                  className={`settings-toggle ${
                    sceneSettings.showMapOverlays ? "is-on" : ""
                  }`}
                  onClick={() =>
                    void handleUpdateSceneSettings({
                      showMapOverlays: !sceneSettings.showMapOverlays,
                    })
                  }
                >
                  {sceneSettings.showMapOverlays ? "ON" : "OFF"}
                </button>
              </div>
            </div>
          )}

          <div className="settings-section">
            <div className="settings-section-title">Personal Settings</div>

            <div className="settings-row">
              <div className="settings-info">
                <span className="settings-label">Party HUD (OBS)</span>
                <span className="settings-desc">
                  Ornate Row/Col PC portrait bar with live HP, Stress, Armor &amp; Hope
                </span>
              </div>
              <button
                type="button"
                className={`settings-toggle ${partyHudOpen ? "is-on" : ""}`}
                onClick={() => void handleTogglePartyHud()}
              >
                {partyHudOpen ? "OPEN" : "OFF"}
              </button>
            </div>

            <div className="settings-row">
              <div className="settings-info">
                <span className="settings-label">Fear Tracker Theme</span>
                <span className="settings-desc">
                  Classic Skulls or Gilded Obsidian-Gold (matches OBS HUD)
                </span>
              </div>
              <div className="settings-seg">
                {(["classic", "gilded"] as FearTheme[]).map((th) => (
                  <button
                    key={th}
                    type="button"
                    className={fearTheme === th ? "active" : ""}
                    onClick={() => {
                      setFearThemeState(th);
                      setFearTheme(th);
                    }}
                  >
                    {th === "classic" ? "Classic" : "Gilded"}
                  </button>
                ))}
              </div>
            </div>

            <div className="settings-row">
              <div className="settings-info">
                <span className="settings-label">3D Dice Sounds</span>
                <span className="settings-desc">
                  Audio effects inside the 3D dice tray
                </span>
              </div>
              <button
                type="button"
                className={`settings-toggle ${diceSoundEnabled ? "is-on" : ""}`}
                onClick={() => {
                  const next = !diceSoundEnabled;
                  setDiceSoundEnabledState(next);
                  set3dDiceSoundEnabled(next);
                }}
              >
                {diceSoundEnabled ? "ON" : "OFF"}
              </button>
            </div>

            <div className="settings-row">
              <div className="settings-info">
                <span className="settings-label">Card Preview Size</span>
                <span className="settings-desc">
                  Center card hover &amp; inspect zoom size
                </span>
              </div>
              <div className="settings-seg">
                {(["small", "normal"] as CardPreviewSize[]).map((sz) => (
                  <button
                    key={sz}
                    type="button"
                    className={cardPreviewSize === sz ? "active" : ""}
                    onClick={() => {
                      setCardPreviewSizeState(sz);
                      setCardPreviewSize(sz);
                    }}
                  >
                    {sz === "small" ? "Small" : "Normal"}
                  </button>
                ))}
              </div>
            </div>

            <div className="settings-row">
              <div className="settings-info">
                <span className="settings-label">Played Card Position</span>
                <span className="settings-desc">
                  Where played card popups appear on screen
                </span>
              </div>
              <div className="settings-seg">
                {(["bottom-right", "center"] as CardPlayPosition[]).map(
                  (pos) => (
                    <button
                      key={pos}
                      type="button"
                      className={cardPlayPos === pos ? "active" : ""}
                      onClick={() => {
                        setCardPlayPosState(pos);
                        setCardPlayPosition(pos);
                      }}
                    >
                      {pos === "bottom-right" ? "Corner" : "Center"}
                    </button>
                  )
                )}
              </div>
            </div>

            <div className="settings-row">
              <div className="settings-info">
                <span className="settings-label">Popup Duration</span>
                <span className="settings-desc">
                  How long roll &amp; played card popups stay visible
                </span>
              </div>
              <div className="settings-seg">
                {(["short", "normal", "long"] as PopupDurationPreset[]).map(
                  (dur) => (
                    <button
                      key={dur}
                      type="button"
                      className={popupDuration === dur ? "active" : ""}
                      onClick={() => {
                        setPopupDurationState(dur);
                        setPopupDurationPreset(dur);
                      }}
                    >
                      {dur === "short"
                        ? "Short"
                        : dur === "normal"
                        ? "Normal"
                        : "Long"}
                    </button>
                  )
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {pcs.length > 0 && (
        <div className="active-pc-strip">
          <span className="duality-pc-label">Active PC</span>
          <select
            className="duality-pc-select"
            value={activePcForDuality?.tokenId ?? ""}
            onChange={(e) => handleSelectPc(e.target.value)}
            title="Active PC for Cards, Duality auto Hope/Fear, and 3D Dice presets"
          >
            <option value="">None (Manual Hope/Fear)</option>
            {pcs.map((pc) => (
              <option key={pc.tokenId} value={pc.tokenId}>
                {pc.stats.name}
              </option>
            ))}
          </select>
        </div>
      )}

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
          <div className="duality-controls">
            <label className="duality-mod-wrap">
              <span>Mod</span>
              <input
                type="text"
                inputMode="numeric"
                className="duality-mod-input"
                value={dualityModDraft}
                onFocus={(e) => e.currentTarget.select()}
                onChange={(e) => {
                  const sanitized = sanitizeModifierDraft(e.target.value);
                  if (sanitized !== null) {
                    setDualityModDraft(sanitized);
                  }
                }}
                onBlur={() =>
                  setDualityModDraft(
                    formatModifierDraft(parseModifierInput(dualityModDraft))
                  )
                }
              />
            </label>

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
              theme={fearTheme}
              onChange={(next) => saveFearToScene(next)}
            />

            {/* GM-only Adversary Attacks Section */}
            {isGM && (
              <GmAttacksCard
                attacks={gmAttacks}
                gmAdvMode={gmAdvMode}
                onChangeGmAdvMode={setGmAdvMode}
                onSaveAttacks={(next) => saveGmAttacksToScene(next)}
                onStartGmAttack={handleStartGmAttack}
                onRollGmDamage={handleRollGmDamage}
              />
            )}

            {!hasAnyCharactersOrGroups ? (
              <div className="empty-state">
                No characters tracked yet.
                <br />
                Click any token on the map and select{" "}
                <strong>Add to Tracker</strong>.
              </div>
            ) : (
              <>
                {/* Flat ungrouped character list */}
                {ungroupedItems.length > 0 && (
                  <div
                    className={`flat-cards-list ${
                      dropTarget?.kind === "ungrouped" ? "is-drop-active" : ""
                    }`}
                    onDragOver={isGM ? handleDragOverUngrouped : undefined}
                    onDrop={isGM ? handleDropOnUngrouped : undefined}
                  >
                    {ungroupedItems.map((char) => (
                      <CharacterCard
                        key={char.tokenId}
                        character={char}
                        isGM={isGM}
                        isDragging={draggedTokenId === char.tokenId}
                        dropPosition={
                          dropTarget?.kind === "card" &&
                          dropTarget.tokenId === char.tokenId
                            ? dropTarget.position
                            : null
                        }
                        onDragStartCard={handleDragStartCard}
                        onDragOverCard={handleDragOverCard}
                        onDropOnCard={handleDropOnCard}
                        onDragEndCard={clearDragState}
                        onUpdate={updateCharacterStats}
                        onRemove={removeCharacterFromTracker}
                        onFocus={focusTokenOnMap}
                        onRollWeapon={handleRollWeapon}
                        onStartAttack={handleStartAttack}
                      />
                    ))}
                  </div>
                )}

                {/* Dedicated ungrouped drop target when GM drags a card out of a custom group */}
                {showUngroupDropZone && (
                  <div
                    className={`ungrouped-drop-zone ${
                      dropTarget?.kind === "ungrouped" ? "is-active" : ""
                    }`}
                    onDragOver={handleDragOverUngrouped}
                    onDrop={handleDropOnUngrouped}
                  >
                    Drop here to remove from group
                  </div>
                )}

                {/* Custom GM-created groups */}
                {customGroups.map((grp) => {
                  const groupKey = `custom:${grp.name}`;
                  const isCollapsed = !!collapsedGroups[groupKey];
                  const allHidden =
                    grp.items.length > 0 &&
                    grp.items.every((c) => c.stats.hiddenInPanel);
                  const isGroupDropActive =
                    dropTarget?.kind === "group" &&
                    dropTarget.groupName === grp.name;

                  return (
                    <section
                      key={groupKey}
                      className={`group-section ${
                        isGroupDropActive ? "drop-into" : ""
                      }`}
                      onDragOver={
                        isGM
                          ? (e) => handleDragOverGroup(e, grp.name)
                          : undefined
                      }
                      onDrop={
                        isGM
                          ? (e) => handleDropOnGroup(e, grp.name)
                          : undefined
                      }
                    >
                      <div className="group-header">
                        <button
                          type="button"
                          className="group-toggle-btn"
                          onClick={() => toggleGroupCollapse(groupKey)}
                        >
                          <span className="group-arrow">
                            {isCollapsed ? "▸" : "▾"}
                          </span>
                          <span className="group-title">{grp.name}</span>
                          <span className="group-count">
                            {grp.items.length}
                          </span>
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
                            <button
                              type="button"
                              className="icon-btn danger"
                              title="Delete Group (Tokens are kept)"
                              onClick={() => handleDeleteGroup(grp.name)}
                            >
                              <TrashIcon size={12} />
                            </button>
                          </div>
                        )}
                      </div>

                      {!isCollapsed && (
                        <div className="group-cards">
                          {grp.items.length === 0 ? (
                            <div className="group-empty">
                              Empty group · Drag a character card here.
                            </div>
                          ) : (
                            grp.items.map((char) => (
                              <CharacterCard
                                key={char.tokenId}
                                character={char}
                                isGM={isGM}
                                isDragging={draggedTokenId === char.tokenId}
                                dropPosition={
                                  dropTarget?.kind === "card" &&
                                  dropTarget.tokenId === char.tokenId
                                    ? dropTarget.position
                                    : null
                                }
                                onDragStartCard={handleDragStartCard}
                                onDragOverCard={handleDragOverCard}
                                onDropOnCard={handleDropOnCard}
                                onDragEndCard={clearDragState}
                                onUpdate={updateCharacterStats}
                                onRemove={removeCharacterFromTracker}
                                onFocus={focusTokenOnMap}
                                onRollWeapon={handleRollWeapon}
                                onStartAttack={handleStartAttack}
                              />
                            ))
                          )}
                        </div>
                      )}
                    </section>
                  );
                })}
              </>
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
            title="Toggle Detailed Roll History"
          >
            <RollLine roll={latestRoll} />
            <span className="log-count">
              {showFullLog ? "▼" : `▲ ${rollLog.length}`}
            </span>
          </button>

          {showFullLog && (
            <div className="roll-history-list">
              {rollLog.map((r) => (
                <div key={r.id} className="roll-history-item">
                  <RollDetailCard roll={r} />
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
    const isMulti = roll.targets.length > 1;
    const hitCount = roll.targets.filter((t) => t.isHit).length;
    const single = roll.targets[0];
    const totalOutcomeClass =
      roll.attackSource === "gm"
        ? roll.isCritical
          ? "outcome-critical"
          : ""
        : `outcome-${roll.outcome ?? "hope"}`;

    return (
      <div className="roll-line">
        {roll.isSecret && <span className="roll-gm-badge">GM</span>}
        <span className="roll-who">
          {isMulti
            ? `${roll.attackerName} → ${roll.targets.length} Targets`
            : `${roll.attackerName} → ${single?.targetName ?? "Target"}`}
        </span>
        <span className={`roll-total ${totalOutcomeClass}`}>
          {roll.attackTotal}
        </span>
        {roll.attackSource === "pc" &&
          typeof roll.hopeDie === "number" &&
          typeof roll.fearDie === "number" && (
            <span className="roll-detail">
              H:{roll.hopeDie} F:{roll.fearDie}
            </span>
          )}
        {roll.attackSource === "gm" && typeof roll.d20Chosen === "number" && (
          <span className="roll-detail">d20:{roll.d20Chosen}</span>
        )}
        {isMulti ? (
          roll.anyHit ? (
            <span className="roll-hit-tag">
              {roll.isCritical ? "CRIT " : ""}
              {hitCount}/{roll.targets.length} HIT · {roll.damageTotal} dmg
            </span>
          ) : (
            <span className="roll-miss-tag">ALL MISS</span>
          )
        ) : roll.anyHit && single ? (
          <span className="roll-hit-tag">
            {roll.isCritical ? "CRIT " : ""}HIT
            {single.damageMode === "half" ? " (1/2)" : ""} ·{" "}
            {single.effectiveDamage ?? roll.damageTotal} dmg (-{single.hpLost}{" "}
            HP)
          </span>
        ) : (
          <span className="roll-miss-tag">
            MISS{single?.damageMode === "half" ? " (1/2)" : ""}
          </span>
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

const RollDetailCard: React.FC<{ roll: RollPayload }> = ({ roll }) => {
  if (roll.kind === "weapon") {
    const detail = roll.terms
      .map((t, i) => {
        const s = i === 0 ? (t.sign < 0 ? "-" : "") : t.sign < 0 ? " - " : " + ";
        return t.rolls ? `${s}[${t.rolls.join(",")}]` : `${s}${t.subtotal}`;
      })
      .join("");
    return (
      <div className="roll-detail-card">
        <div className="roll-detail-top">
          {roll.isSecret && <span className="roll-gm-badge">GM</span>}
          <span className="roll-who">{roll.characterName}</span>
          <span className="roll-label">· {roll.weaponName}</span>
          <span className="roll-total">{roll.total}</span>
        </div>
        <div className="roll-detail-chips">
          <span className="log-chip">{roll.formula}</span>
          <span className="roll-detail">{detail}</span>
        </div>
      </div>
    );
  }

  if (roll.kind === "duality") {
    return (
      <div className="roll-detail-card">
        <div className="roll-detail-top">
          {roll.isSecret && <span className="roll-gm-badge">GM</span>}
          <span className="roll-who">
            {roll.characterName || roll.rollerName}
          </span>
          <span className="roll-label">· Duality</span>
          <span className={`roll-total outcome-${roll.outcome}`}>
            {roll.total}
          </span>
          <span className={`roll-outcome outcome-${roll.outcome}`}>
            {roll.outcome === "critical"
              ? "CRIT!"
              : roll.outcome === "hope"
              ? "WITH HOPE"
              : "WITH FEAR"}
          </span>
          {roll.hopeAdded && (
            <span className="log-auto-badge auto-hope">+1 HOPE</span>
          )}
          {roll.fearAdded && (
            <span className="log-auto-badge auto-fear">+1 FEAR</span>
          )}
        </div>
        <div className="roll-detail-chips">
          <span className="log-chip log-chip-hope">H: {roll.hopeDie}</span>
          <span className="log-chip log-chip-fear">F: {roll.fearDie}</span>
          {roll.advantageDie && (
            <span
              className={`log-chip ${
                roll.advantageDie.mode === "adv"
                  ? "log-chip-adv"
                  : "log-chip-dis"
              }`}
            >
              {roll.advantageDie.mode === "adv" ? "+" : "-"}
              {roll.advantageDie.value} (d6)
            </span>
          )}
          {roll.modifier !== 0 && (
            <span className="log-chip">
              {roll.modifier > 0 ? `+${roll.modifier}` : roll.modifier}
            </span>
          )}
        </div>
      </div>
    );
  }

  const isMulti = roll.targets.length > 1;
  const hitCount = roll.targets.filter((t) => t.isHit).length;
  const single = roll.targets[0];
  const defLabel = roll.attackSource === "gm" ? "EVA" : "DIF";
  const totalOutcomeClass =
    roll.attackSource === "gm"
      ? roll.isCritical
        ? "outcome-critical"
        : ""
      : `outcome-${roll.outcome ?? "hope"}`;

  const dmgBreakdown = (roll.damageTerms ?? [])
    .map((t, idx) => {
      const s = idx === 0 ? (t.sign < 0 ? "-" : "") : t.sign < 0 ? " - " : " + ";
      return t.rolls ? `${s}[${t.rolls.join(",")}]` : `${s}${t.subtotal}`;
    })
    .join("");

  return (
    <div className="roll-detail-card">
      <div className="roll-detail-top">
        {roll.isSecret && <span className="roll-gm-badge">GM</span>}
        <span className="roll-who">
          {isMulti
            ? `${roll.attackerName} → ${roll.targets.length} Targets`
            : `${roll.attackerName} → ${single?.targetName ?? "Target"}`}
        </span>
        <span className="roll-label">· {roll.weaponName}</span>
        <span className={`roll-total ${totalOutcomeClass}`}>
          {roll.attackTotal}
        </span>
        {isMulti ? (
          roll.anyHit ? (
            <span className="roll-hit-tag">
              {roll.isCritical ? "CRIT " : ""}
              {hitCount}/{roll.targets.length} HIT
            </span>
          ) : (
            <span className="roll-miss-tag">ALL MISS</span>
          )
        ) : roll.anyHit ? (
          <span className="roll-hit-tag">
            {roll.isCritical ? "CRIT HIT" : "HIT"}
          </span>
        ) : (
          <span className="roll-miss-tag">MISS</span>
        )}
        {roll.hopeAdded && (
          <span className="log-auto-badge auto-hope">+1 HOPE</span>
        )}
        {roll.fearAdded && (
          <span className="log-auto-badge auto-fear">+1 FEAR</span>
        )}
      </div>

      <div className="roll-detail-chips">
        {roll.attackSource === "pc" ? (
          <>
            {typeof roll.hopeDie === "number" && (
              <span className="log-chip log-chip-hope">H: {roll.hopeDie}</span>
            )}
            {typeof roll.fearDie === "number" && (
              <span className="log-chip log-chip-fear">F: {roll.fearDie}</span>
            )}
            {roll.advantageDie && (
              <span
                className={`log-chip ${
                  roll.advantageDie.mode === "adv"
                    ? "log-chip-adv"
                    : "log-chip-dis"
                }`}
              >
                {roll.advantageDie.mode === "adv" ? "+" : "-"}
                {roll.advantageDie.value} (d6)
              </span>
            )}
          </>
        ) : (
          <span className="log-chip log-chip-d20">
            {roll.gmAdvantageMode &&
            roll.gmAdvantageMode !== "none" &&
            (roll.d20Rolls?.length ?? 0) === 2
              ? `${roll.gmAdvantageMode.toUpperCase()}: ${roll.d20Chosen} (${roll.d20Rolls![0]}, ${roll.d20Rolls![1]})`
              : `d20: ${roll.d20Chosen ?? roll.d20Rolls?.[0] ?? 0}`}
          </span>
        )}
        {roll.hitMod !== 0 && (
          <span className="log-chip">
            {roll.hitMod > 0 ? `+${roll.hitMod}` : roll.hitMod}
          </span>
        )}
        {!isMulti && single && (
          <span className="roll-detail">
            vs {defLabel} {single.defense}
          </span>
        )}
      </div>

      {roll.anyHit && (
        <div className="roll-detail-dmg">
          <span className="log-dmg-total">{roll.damageTotal} DMG</span>
          {dmgBreakdown && <span className="roll-detail">{dmgBreakdown}</span>}
          {(roll.critBonusDamage ?? 0) > 0 && (
            <span className="toast-crit-bonus">
              + Crit {roll.critBonusDamage}
            </span>
          )}
          {!isMulti && single?.isHit && (
            <>
              {single.damageMode === "half" && (
                <span className="toast-half-badge">
                  1/2 ·{" "}
                  {single.effectiveDamage ??
                    Math.ceil((roll.damageTotal ?? 0) / 2)}
                </span>
              )}
              <span className={`toast-sev-badge sev-${single.severity}`}>
                {single.severity?.toUpperCase()} · −{single.hpLost} HP
              </span>
            </>
          )}
        </div>
      )}

      {isMulti && (
        <div className="roll-detail-targets">
          {roll.targets.map((t) => (
            <div key={t.tokenId} className="roll-detail-target-row">
              <span className="roll-detail-target-name">{t.targetName}</span>
              {t.damageMode === "half" && (
                <span className="toast-half-badge">
                  {t.isHit
                    ? `1/2 · ${
                        t.effectiveDamage ??
                        Math.ceil((roll.damageTotal ?? 0) / 2)
                      }`
                    : "1/2"}
                </span>
              )}
              <span className="roll-detail">
                {defLabel} {t.defense}
              </span>
              {t.isHit ? (
                <span className={`toast-sev-badge sev-${t.severity}`}>
                  {t.severity?.toUpperCase()} · −{t.hpLost} HP
                </span>
              ) : (
                <span className="roll-miss-tag">MISS</span>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
