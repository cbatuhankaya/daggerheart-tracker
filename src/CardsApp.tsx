import React, { useEffect, useMemo, useRef, useState } from "react";
import OBR, { isImage, Item } from "@owlbear-rodeo/sdk";
import {
  CardCategory,
  CARDS_METADATA_KEY,
  CARDS_POPOVER_ID,
  CatalogCard,
  CharacterCardDeck,
  createEmptyCardDeck,
  DaggerheartStats,
  DEFAULT_SCENE_SETTINGS,
  isDaggerheartStats,
  normalizeCardDeck,
  normalizeStats,
  OwnedCardInstance,
  PlayedCardPayload,
  SceneSettings,
  SELECTED_PC_STORAGE_KEY,
  STATS_METADATA_KEY,
} from "./types";
import {
  CLASS_NAMES,
  DOMAIN_NAMES,
  OFFICIAL_CARDS,
  OFFICIAL_CARDS_BY_ID,
} from "./data/cardsCatalog";
import {
  readCardDeckFromItem,
  readCustomCardsFromMetadata,
  readSceneSettingsFromMetadata,
  saveCustomCardsToScene,
  updateCharacterCardDeck,
  updateCharacterStats,
} from "./utils/obrHelpers";
import {
  CARDS_BAR_DRAWER_HEIGHT,
  CARDS_BAR_MINIMIZED_HEIGHT,
  CARDS_BAR_NORMAL_HEIGHT,
  closeCardPreviewPopover,
  closeCardsBarPopover,
  playAndBroadcastCard,
  repositionCardsBarPopover,
  showCardPreviewPopover,
  writeCardsBarState,
} from "./utils/cardsPopover";
import { watchViewportChanges } from "./utils/viewportWatcher";
import { makeId } from "./utils/dice";
import { CardVisual } from "./components/CardVisual";

interface TrackedPcWithDeck {
  tokenId: string;
  stats: DaggerheartStats;
  deck: CharacterCardDeck;
}

type DrawerMode = "none" | "vault" | "catalog";
type CatalogTab = "browse" | "custom";
type DragZone = "core" | "loadout";

interface PointerDragState {
  zone: DragZone;
  cardId: string;
  x: number;
  y: number;
  isPlayZone: boolean;
  targetCardId: string | null;
}

const CARDS_BAR_DRAG_HEIGHT = 390;
const DRAG_THRESHOLD_PX = 6;

function extractPcsWithDecks(items: Item[]): TrackedPcWithDeck[] {
  const result: TrackedPcWithDeck[] = [];
  for (const item of items) {
    if (!isImage(item)) continue;
    const raw = item.metadata?.[STATS_METADATA_KEY];
    if (!isDaggerheartStats(raw)) continue;
    const stats = normalizeStats(raw);
    if (stats.type !== "pc") continue;
    result.push({
      tokenId: item.id,
      stats,
      deck: readCardDeckFromItem(item),
    });
  }
  result.sort((a, b) => a.stats.name.localeCompare(b.stats.name, "en"));
  return result;
}

function loadSelectedPcId(): string {
  try {
    return localStorage.getItem(SELECTED_PC_STORAGE_KEY) || "";
  } catch {
    return "";
  }
}

function saveSelectedPcId(id: string): void {
  try {
    localStorage.setItem(SELECTED_PC_STORAGE_KEY, id);
  } catch {
    // Ignore
  }
}

export const CardsApp: React.FC = () => {
  const [sceneReady, setSceneReady] = useState(false);
  const [isGM, setIsGM] = useState(false);
  const [playerName, setPlayerName] = useState("Player");
  const [pcs, setPcs] = useState<TrackedPcWithDeck[]>([]);
  const [customCards, setCustomCards] = useState<CatalogCard[]>([]);
  const [metaLoaded, setMetaLoaded] = useState(false);
  const [sceneSettings, setSceneSettings] = useState<SceneSettings>(
    DEFAULT_SCENE_SETTINGS
  );
  const [activePcId, setActivePcId] = useState<string>(loadSelectedPcId);

  const [minimized, setMinimized] = useState(false);
  const [drawer, setDrawer] = useState<DrawerMode>("none");
  const [catalogTab, setCatalogTab] = useState<CatalogTab>("browse");

  // Vault swap state (when loadout is full at 5/5)
  const [swapVaultCardId, setSwapVaultCardId] = useState<string | null>(null);
  const [vaultNotice, setVaultNotice] = useState<string | null>(null);

  // Catalog filter state
  const [searchQuery, setSearchQuery] = useState("");
  const [categoryFilter, setCategoryFilter] = useState<"all" | CardCategory>("all");
  const [groupFilter, setGroupFilter] = useState<string>("all");
  const [levelFilter, setLevelFilter] = useState<string>("all");
  const [tierFilter, setTierFilter] = useState<string>("all");

  // Custom homebrew card form state
  const [customName, setCustomName] = useState("");
  const [customCategory, setCustomCategory] = useState<CardCategory>("domain");
  const [customGroup, setCustomGroup] = useState("Arcana");
  const [customCardType, setCustomCardType] = useState("Ability");
  const [customLevel, setCustomLevel] = useState(1);
  const [customRecall, setCustomRecall] = useState(1);
  const [customUsesTokens, setCustomUsesTokens] = useState(false);
  const [customImage, setCustomImage] = useState("");
  const [customText, setCustomText] = useState("");

  const lastSetHeightRef = useRef<number>(CARDS_BAR_NORMAL_HEIGHT);
  const previewOpenTimerRef = useRef<number | null>(null);
  const previewCloseTimerRef = useRef<number | null>(null);
  const activePreviewCardIdRef = useRef<string | null>(null);
  const isPointerDownRef = useRef<boolean>(false);
  const dockRef = useRef<HTMLDivElement | null>(null);

  // Pointer-based drag state (never triggers HTML5 drag so never conflicts with OBR map drop)
  const [pointerDrag, setPointerDrag] = useState<PointerDragState | null>(null);
  const pointerDragRef = useRef<PointerDragState | null>(null);
  const pendingDragRef = useRef<{
    zone: DragZone;
    cardId: string;
    startX: number;
    startY: number;
    pointerId: number;
    captureEl: HTMLElement;
  } | null>(null);

  const cancelPreviewOpen = () => {
    if (previewOpenTimerRef.current !== null) {
      window.clearTimeout(previewOpenTimerRef.current);
      previewOpenTimerRef.current = null;
    }
  };

  const cancelPreviewClose = () => {
    if (previewCloseTimerRef.current !== null) {
      window.clearTimeout(previewCloseTimerRef.current);
      previewCloseTimerRef.current = null;
    }
  };

  const openHoverPreview = (card: CatalogCard) => {
    if (drawer !== "none" || pointerDragRef.current || isPointerDownRef.current) {
      return;
    }
    cancelPreviewClose();
    cancelPreviewOpen();
    if (activePreviewCardIdRef.current === card.id) return;

    const triggerOpen = () => {
      previewOpenTimerRef.current = null;
      if (drawer !== "none" || pointerDragRef.current || isPointerDownRef.current) {
        return;
      }
      activePreviewCardIdRef.current = card.id;
      void showCardPreviewPopover({
        id: `${card.id}-${Date.now()}`,
        card,
        interactive: false,
      });
    };

    // If a preview is already visible, swap cards instantly; otherwise wait 180ms so grab-to-drag never triggers hover
    if (activePreviewCardIdRef.current !== null) {
      triggerOpen();
    } else {
      previewOpenTimerRef.current = window.setTimeout(triggerOpen, 180);
    }
  };

  const scheduleHoverPreviewClose = (cardId?: string) => {
    cancelPreviewOpen();
    if (cardId && activePreviewCardIdRef.current !== cardId) return;
    cancelPreviewClose();
    previewCloseTimerRef.current = window.setTimeout(() => {
      previewCloseTimerRef.current = null;
      activePreviewCardIdRef.current = null;
      void closeCardPreviewPopover();
    }, 140);
  };

  const closeHoverPreviewNow = () => {
    cancelPreviewOpen();
    cancelPreviewClose();
    activePreviewCardIdRef.current = null;
    void closeCardPreviewPopover();
  };

  const openClickPreview = (card: CatalogCard) => {
    cancelPreviewClose();
    activePreviewCardIdRef.current = null;
    void showCardPreviewPopover({
      id: `${card.id}-${Date.now()}`,
      card,
      interactive: true,
    });
  };

  useEffect(() => {
    let unsubItems: (() => void) | null = null;
    let unsubMeta: (() => void) | null = null;
    let unsubReady: (() => void) | null = null;
    let unsubPlayer: (() => void) | null = null;
    let unsubViewport: (() => void) | null = null;

    writeCardsBarState("open");

    OBR.onReady(async () => {
      writeCardsBarState("open");
      const [role, name, ready] = await Promise.all([
        OBR.player.getRole(),
        OBR.player.getName(),
        OBR.scene.isReady(),
      ]);
      setIsGM(role === "GM");
      setPlayerName(name);
      setSceneReady(ready);

      const loadAll = async () => {
        const [items, meta] = await Promise.all([
          OBR.scene.items.getItems(),
          OBR.scene.getMetadata(),
        ]);
        setPcs(extractPcsWithDecks(items));
        setCustomCards(readCustomCardsFromMetadata(meta));
        setSceneSettings(readSceneSettingsFromMetadata(meta));
        setMetaLoaded(true);
      };

      if (ready) {
        await loadAll();
      }

      unsubReady = OBR.scene.onReadyChange(async (isReady) => {
        setSceneReady(isReady);
        if (isReady) {
          await loadAll();
        } else {
          setPcs([]);
          setCustomCards([]);
          setSceneSettings(DEFAULT_SCENE_SETTINGS);
          setMetaLoaded(false);
        }
      });

      unsubItems = OBR.scene.items.onChange((items) => {
        setPcs(extractPcsWithDecks(items));
      });

      unsubMeta = OBR.scene.onMetadataChange((meta) => {
        setCustomCards(readCustomCardsFromMetadata(meta));
        setSceneSettings(readSceneSettingsFromMetadata(meta));
      });

      unsubPlayer = OBR.player.onChange((player) => {
        setIsGM(player.role === "GM");
        setPlayerName(player.name);
      });

      unsubViewport = watchViewportChanges((vw, vh) => {
        void repositionCardsBarPopover(vw, vh, lastSetHeightRef.current);
      });
    });

    const handleStorage = (e: StorageEvent) => {
      if (e.key === SELECTED_PC_STORAGE_KEY && e.newValue !== null) {
        setActivePcId(e.newValue);
      }
    };
    const handleBlur = () => {
      scheduleHoverPreviewClose();
    };
    const handleUnload = () => {
      writeCardsBarState("closed");
      void closeCardPreviewPopover();
    };

    window.addEventListener("storage", handleStorage);
    window.addEventListener("blur", handleBlur);
    window.addEventListener("beforeunload", handleUnload);

    return () => {
      cancelPreviewOpen();
      cancelPreviewClose();
      unsubItems?.();
      unsubMeta?.();
      unsubReady?.();
      unsubPlayer?.();
      unsubViewport?.();
      window.removeEventListener("storage", handleStorage);
      window.removeEventListener("blur", handleBlur);
      window.removeEventListener("beforeunload", handleUnload);
      writeCardsBarState("closed");
    };
  }, []);

  // Auto-select first PC if none selected or selected PC was removed
  const activePc = useMemo(() => {
    if (pcs.length === 0) return null;
    const found = pcs.find((p) => p.tokenId === activePcId);
    return found ?? pcs[0];
  }, [pcs, activePcId]);

  const activePcIndex = useMemo(() => {
    if (!activePc) return -1;
    return pcs.findIndex((p) => p.tokenId === activePc.tokenId);
  }, [pcs, activePc]);

  const freeStressSlots = activePc
    ? Math.max(0, activePc.stats.stress.max - activePc.stats.stress.current)
    : 0;

  // Combined card lookup map (official 270 + scene custom cards)
  const allCards = useMemo<CatalogCard[]>(
    () => [...customCards, ...OFFICIAL_CARDS],
    [customCards]
  );

  const cardsById = useMemo<Record<string, CatalogCard>>(() => {
    const map: Record<string, CatalogCard> = { ...OFFICIAL_CARDS_BY_ID };
    for (const c of customCards) {
      map[c.id] = c;
    }
    return map;
  }, [customCards]);

  // Dynamic OBR popover height (rock-steady on hover; expands for drag-to-play or drawers)
  useEffect(() => {
    const targetHeight = minimized
      ? CARDS_BAR_MINIMIZED_HEIGHT
      : drawer !== "none"
      ? CARDS_BAR_DRAWER_HEIGHT
      : pointerDrag
      ? CARDS_BAR_DRAG_HEIGHT
      : CARDS_BAR_NORMAL_HEIGHT;

    if (lastSetHeightRef.current === targetHeight) return;
    lastSetHeightRef.current = targetHeight;

    void (async () => {
      try {
        const vh = await OBR.viewport.getHeight();
        const clamped = Math.min(targetHeight, Math.max(44, vh - 20));
        await OBR.popover.setHeight(CARDS_POPOVER_ID, clamped);
      } catch {
        // Ignore if popover not mounted yet
      }
    })();
  }, [minimized, drawer, pointerDrag !== null]);

  // Auto-clear vault notice after 3.5s
  useEffect(() => {
    if (!vaultNotice) return;
    const t = window.setTimeout(() => setVaultNotice(null), 3500);
    return () => window.clearTimeout(t);
  }, [vaultNotice]);

  // Filter out any orphaned / deleted custom card IDs so they never occupy a ghost slot
  const deck = useMemo<CharacterCardDeck>(() => {
    const raw = activePc?.deck ?? createEmptyCardDeck();
    if (!metaLoaded) return raw;
    return {
      core: raw.core.filter((c) => Boolean(cardsById[c.cardId])),
      loadout: raw.loadout.filter((c) => Boolean(cardsById[c.cardId])),
      vault: raw.vault.filter((c) => Boolean(cardsById[c.cardId])),
    };
  }, [activePc, cardsById, metaLoaded]);

  // Auto-heal any previously corrupted PC deck containing deleted custom card IDs
  const healedTokenIdsRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    if (!metaLoaded || !activePc) return;
    const raw = activePc.deck;
    const hasOrphan =
      raw.core.some((c) => !cardsById[c.cardId]) ||
      raw.loadout.some((c) => !cardsById[c.cardId]) ||
      raw.vault.some((c) => !cardsById[c.cardId]);

    if (!hasOrphan) return;
    const healKey = `${activePc.tokenId}:${raw.core.length}:${raw.loadout.length}:${raw.vault.length}`;
    if (healedTokenIdsRef.current.has(healKey)) return;
    healedTokenIdsRef.current.add(healKey);

    void updateCharacterCardDeck(activePc.tokenId, (cur) => ({
      core: cur.core.filter((c) => Boolean(cardsById[c.cardId])),
      loadout: cur.loadout.filter((c) => Boolean(cardsById[c.cardId])),
      vault: cur.vault.filter((c) => Boolean(cardsById[c.cardId])),
    }));
  }, [metaLoaded, activePc, cardsById]);

  const handleSelectActivePc = (tokenId: string) => {
    setActivePcId(tokenId);
    setSwapVaultCardId(null);
    setVaultNotice(null);
    saveSelectedPcId(tokenId);
  };

  const handleCyclePc = (dir: -1 | 1) => {
    if (pcs.length <= 1 || activePcIndex < 0) return;
    const nextIdx = (activePcIndex + dir + pcs.length) % pcs.length;
    handleSelectActivePc(pcs[nextIdx].tokenId);
  };

  const openDrawer = (target: DrawerMode) => {
    closeHoverPreviewNow();
    setMinimized(false);
    setSwapVaultCardId(null);
    setVaultNotice(null);
    setDrawer(target);
  };

  const toggleVaultDrawer = () => {
    if (drawer === "vault") {
      openDrawer("none");
    } else {
      openDrawer("vault");
    }
  };

  // ==================== DECK MUTATIONS ====================

  const mutateDeck = async (
    updater: (cur: CharacterCardDeck) => CharacterCardDeck
  ) => {
    if (!activePc) return;
    await updateCharacterCardDeck(activePc.tokenId, updater);
  };

  const handleAddCardToDeck = async (
    card: CatalogCard,
    destination: "core" | "loadout" | "vault"
  ) => {
    if (!activePc) return;
    const inst: OwnedCardInstance = {
      cardId: card.id,
      tokens: 0,
      showTokens: card.usesTokens ? true : undefined,
    };

    await mutateDeck((cur) => {
      const core = cur.core.filter((c) => c.cardId !== card.id);
      const loadout = cur.loadout.filter((c) => c.cardId !== card.id);
      const vault = cur.vault.filter((c) => c.cardId !== card.id);

      if (destination === "core") {
        return { core: [...core, inst], loadout, vault };
      }
      if (destination === "loadout") {
        if (loadout.length >= 5) {
          return { core, loadout, vault: [...vault, inst] };
        }
        return { core, loadout: [...loadout, inst], vault };
      }
      return { core, loadout, vault: [...vault, inst] };
    });
  };

  const handleRemoveCardFromDeck = async (cardId: string) => {
    closeHoverPreviewNow();
    await mutateDeck((cur) => ({
      core: cur.core.filter((c) => c.cardId !== cardId),
      loadout: cur.loadout.filter((c) => c.cardId !== cardId),
      vault: cur.vault.filter((c) => c.cardId !== cardId),
    }));
    if (swapVaultCardId === cardId) setSwapVaultCardId(null);
  };

  const handleMoveLoadoutToVault = async (cardId: string) => {
    closeHoverPreviewNow();
    await mutateDeck((cur) => {
      const target = cur.loadout.find((c) => c.cardId === cardId);
      if (!target) return cur;
      return {
        ...cur,
        loadout: cur.loadout.filter((c) => c.cardId !== cardId),
        vault: [...cur.vault.filter((c) => c.cardId !== cardId), target],
      };
    });
  };

  const canAffordRecall = (card: CatalogCard): boolean => {
    if (sceneSettings.restMode) return true;
    const cost = Math.max(0, card.recallCost);
    return freeStressSlots >= cost;
  };

  const handleRecallFromVault = async (
    vaultCardId: string,
    replaceLoadoutCardId?: string
  ) => {
    if (!activePc) return;
    const card = cardsById[vaultCardId];
    if (!card) return;

    const cost = sceneSettings.restMode ? 0 : Math.max(0, card.recallCost);

    // Block recall/swap if PC does not have enough free Stress slots
    if (cost > freeStressSlots) {
      setVaultNotice(
        `Not enough free Stress slots for ${card.name} (needs ${cost}, available ${freeStressSlots}).`
      );
      setSwapVaultCardId(null);
      return;
    }

    await mutateDeck((cur) => {
      const vaultInst = cur.vault.find((c) => c.cardId === vaultCardId);
      if (!vaultInst) return cur;

      const nextLoadout = [...cur.loadout];
      let nextVault = cur.vault.filter((c) => c.cardId !== vaultCardId);

      if (replaceLoadoutCardId) {
        const idx = nextLoadout.findIndex(
          (c) => c.cardId === replaceLoadoutCardId
        );
        if (idx >= 0) {
          const swappedOut = nextLoadout[idx];
          nextLoadout[idx] = vaultInst;
          nextVault = [...nextVault, swappedOut];
        } else if (nextLoadout.length < 5) {
          nextLoadout.push(vaultInst);
        } else {
          return cur;
        }
      } else {
        if (nextLoadout.length >= 5) return cur;
        nextLoadout.push(vaultInst);
      }

      return {
        ...cur,
        loadout: nextLoadout,
        vault: nextVault,
      };
    });

    if (cost > 0) {
      await updateCharacterStats(activePc.tokenId, (prev) => ({
        ...prev,
        stress: {
          ...prev.stress,
          current: Math.min(prev.stress.max, prev.stress.current + cost),
        },
      }));
    }

    setSwapVaultCardId(null);
    setVaultNotice(null);
  };

  const handleAdjustTokens = async (
    zone: "core" | "loadout" | "vault",
    cardId: string,
    delta: number
  ) => {
    await mutateDeck((cur) => ({
      ...cur,
      [zone]: cur[zone].map((inst) =>
        inst.cardId === cardId
          ? {
              ...inst,
              tokens: Math.max(0, Math.min(99, (inst.tokens ?? 0) + delta)),
            }
          : inst
      ),
    }));
  };

  const handleToggleTokenCounter = async (
    zone: "core" | "loadout" | "vault",
    cardId: string,
    currentlyVisible: boolean
  ) => {
    await mutateDeck((cur) => ({
      ...cur,
      [zone]: cur[zone].map((inst) =>
        inst.cardId === cardId
          ? { ...inst, showTokens: !currentlyVisible }
          : inst
      ),
    }));
  };

  const handleReorderWithinZone = async (
    zone: DragZone,
    sourceId: string,
    targetId: string
  ) => {
    if (sourceId === targetId) return;
    await mutateDeck((cur) => {
      const list = [...cur[zone]];
      const fromIdx = list.findIndex((c) => c.cardId === sourceId);
      const toIdx = list.findIndex((c) => c.cardId === targetId);
      if (fromIdx < 0 || toIdx < 0) return cur;
      const [moved] = list.splice(fromIdx, 1);
      list.splice(toIdx, 0, moved);
      return { ...cur, [zone]: list };
    });
  };

  const handlePlayCard = async (
    card: CatalogCard,
    inst?: OwnedCardInstance
  ) => {
    closeHoverPreviewNow();
    const payload: PlayedCardPayload = {
      id: makeId(),
      timestamp: Date.now(),
      playerName,
      characterName: activePc?.stats.name || playerName,
      card,
      tokens: inst?.tokens,
    };
    await playAndBroadcastCard(payload);
  };

  // Refs for latest deck/cards/actions inside global pointer handlers
  const dragActionsRef = useRef({
    deck,
    cardsById,
    handlePlayCard,
    handleReorderWithinZone,
  });
  dragActionsRef.current = {
    deck,
    cardsById,
    handlePlayCard,
    handleReorderWithinZone,
  };

  const handleCardPointerDown = (
    e: React.PointerEvent<HTMLDivElement>,
    zone: DragZone,
    cardId: string
  ) => {
    if (e.button !== 0 || drawer !== "none") return;
    const targetEl = e.target as HTMLElement | null;
    if (targetEl?.closest("button")) return;

    // Immediately suppress and close any center hover preview the instant a card is grabbed
    isPointerDownRef.current = true;
    closeHoverPreviewNow();

    pendingDragRef.current = {
      zone,
      cardId,
      startX: e.clientX,
      startY: e.clientY,
      pointerId: e.pointerId,
      captureEl: e.currentTarget,
    };
  };

  useEffect(() => {
    const clearPointerDrag = () => {
      const pending = pendingDragRef.current;
      if (pending) {
        try {
          if (pending.captureEl.hasPointerCapture(pending.pointerId)) {
            pending.captureEl.releasePointerCapture(pending.pointerId);
          }
        } catch {
          // Ignore
        }
      }
      isPointerDownRef.current = false;
      pendingDragRef.current = null;
      pointerDragRef.current = null;
      setPointerDrag(null);
    };

    const findTargetCardInZone = (
      zone: DragZone,
      clientX: number,
      draggedId: string
    ): string | null => {
      const nodes = document.querySelectorAll<HTMLElement>(
        `[data-card-zone="${zone}"][data-card-id]`
      );
      let bestId: string | null = null;
      let bestDist = Infinity;

      nodes.forEach((node) => {
        const id = node.dataset.cardId;
        if (!id) return;
        const rect = node.getBoundingClientRect();
        if (clientX >= rect.left && clientX <= rect.right) {
          const dist = Math.abs(clientX - (rect.left + rect.width / 2));
          if (dist < bestDist) {
            bestDist = dist;
            bestId = id;
          }
        }
      });

      if (!bestId) {
        // Fallback: closest slot center horizontally if pointer is over a gap
        nodes.forEach((node) => {
          const id = node.dataset.cardId;
          if (!id) return;
          const rect = node.getBoundingClientRect();
          const dist = Math.abs(clientX - (rect.left + rect.width / 2));
          if (dist < bestDist && dist < rect.width * 0.9) {
            bestDist = dist;
            bestId = id;
          }
        });
      }

      return bestId && bestId !== draggedId ? bestId : null;
    };

    const handleMove = (e: PointerEvent) => {
      const pending = pendingDragRef.current;
      if (!pending || e.pointerId !== pending.pointerId) return;

      if (!pointerDragRef.current) {
        const dist = Math.hypot(
          e.clientX - pending.startX,
          e.clientY - pending.startY
        );
        if (dist < DRAG_THRESHOLD_PX) return;

        try {
          pending.captureEl.setPointerCapture(pending.pointerId);
        } catch {
          // Ignore if capture unavailable
        }
        closeHoverPreviewNow();
      }

      const dockTop = dockRef.current
        ? dockRef.current.getBoundingClientRect().top
        : 0;
      const isPlayZone = e.clientY < dockTop - 16;
      const targetCardId = isPlayZone
        ? null
        : findTargetCardInZone(pending.zone, e.clientX, pending.cardId);

      const nextState: PointerDragState = {
        zone: pending.zone,
        cardId: pending.cardId,
        x: e.clientX,
        y: e.clientY,
        isPlayZone,
        targetCardId,
      };
      pointerDragRef.current = nextState;
      setPointerDrag(nextState);
    };

    const handleUp = (e: PointerEvent) => {
      const pending = pendingDragRef.current;
      if (!pending || e.pointerId !== pending.pointerId) return;

      const active = pointerDragRef.current;
      clearPointerDrag();

      if (!active) return;

      const {
        deck: curDeck,
        cardsById: curCards,
        handlePlayCard: playFn,
        handleReorderWithinZone: reorderFn,
      } = dragActionsRef.current;

      if (active.isPlayZone) {
        const card = curCards[active.cardId];
        const inst = curDeck[active.zone].find(
          (i) => i.cardId === active.cardId
        );
        if (card) {
          void playFn(card, inst);
        }
      } else if (active.targetCardId && active.targetCardId !== active.cardId) {
        void reorderFn(active.zone, active.cardId, active.targetCardId);
      }
    };

    window.addEventListener("pointermove", handleMove);
    window.addEventListener("pointerup", handleUp);
    window.addEventListener("pointercancel", clearPointerDrag);
    window.addEventListener("blur", clearPointerDrag);
    return () => {
      window.removeEventListener("pointermove", handleMove);
      window.removeEventListener("pointerup", handleUp);
      window.removeEventListener("pointercancel", clearPointerDrag);
      window.removeEventListener("blur", clearPointerDrag);
    };
  }, []);

  // ==================== HOMEBREW CUSTOM CARD ====================

  const previewCustomCard: CatalogCard = {
    id: "preview",
    name: customName.trim() || "New Custom Card",
    category: customCategory,
    group:
      customCategory === "ancestry"
        ? "Ancestry"
        : customCategory === "community"
        ? "Community"
        : customCategory === "transformation"
        ? "Transformation"
        : customGroup.trim() || "Custom",
    cardType:
      customCategory === "ancestry"
        ? "Ancestry"
        : customCategory === "community"
        ? "Community"
        : customCategory === "transformation"
        ? "Transformation"
        : customCardType.trim() || "Ability",
    level: customCategory === "domain" ? customLevel : 0,
    recallCost: customCategory === "domain" ? customRecall : 0,
    usesTokens: customUsesTokens,
    image: customImage.trim() || undefined,
    text: customText.trim() || undefined,
    isCustom: true,
  };

  const handleCreateCustomCard = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!customName.trim()) return;

    const newCard: CatalogCard = {
      ...previewCustomCard,
      id: `custom-${makeId()}`,
    };

    await saveCustomCardsToScene([newCard, ...customCards]);

    if (activePc) {
      const dest =
        newCard.category === "domain"
          ? deck.loadout.length < 5
            ? "loadout"
            : "vault"
          : "core";
      await handleAddCardToDeck(newCard, dest);
    }

    setCustomName("");
    setCustomImage("");
    setCustomText("");
    setCustomUsesTokens(false);
    setCatalogTab("browse");
  };

  const handleDeleteCustomCard = async (cardId: string) => {
    await saveCustomCardsToScene(customCards.filter((c) => c.id !== cardId));
    // Also strip the deleted card from every tracked PC's core/loadout/vault so no ghost slot remains
    const affectedTokenIds = pcs
      .filter(
        (p) =>
          p.deck.core.some((c) => c.cardId === cardId) ||
          p.deck.loadout.some((c) => c.cardId === cardId) ||
          p.deck.vault.some((c) => c.cardId === cardId)
      )
      .map((p) => p.tokenId);

    if (affectedTokenIds.length > 0) {
      await OBR.scene.items.updateItems(affectedTokenIds, (items) => {
        for (const item of items) {
          const existing = normalizeCardDeck(
            item.metadata?.[CARDS_METADATA_KEY]
          );
          item.metadata[CARDS_METADATA_KEY] = normalizeCardDeck({
            core: existing.core.filter((c) => c.cardId !== cardId),
            loadout: existing.loadout.filter((c) => c.cardId !== cardId),
            vault: existing.vault.filter((c) => c.cardId !== cardId),
          });
        }
      });
    }
  };

  // ==================== CATALOG FILTERING ====================

  const ownedLocationMap = useMemo(() => {
    const map = new Map<string, "core" | "loadout" | "vault">();
    for (const c of deck.core) map.set(c.cardId, "core");
    for (const c of deck.loadout) map.set(c.cardId, "loadout");
    for (const c of deck.vault) map.set(c.cardId, "vault");
    return map;
  }, [deck]);

  const filteredCatalog = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return allCards.filter((card) => {
      if (categoryFilter !== "all" && card.category !== categoryFilter) {
        return false;
      }
      if (
        (categoryFilter === "domain" || categoryFilter === "subclass") &&
        groupFilter !== "all" &&
        card.group !== groupFilter
      ) {
        return false;
      }
      if (
        categoryFilter === "domain" &&
        levelFilter !== "all" &&
        String(card.level) !== levelFilter
      ) {
        return false;
      }
      if (
        categoryFilter === "subclass" &&
        tierFilter !== "all" &&
        card.cardType !== tierFilter
      ) {
        return false;
      }
      if (q) {
        const hay =
          `${card.name} ${card.group} ${card.cardType} ${card.category} ${card.text || ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [allCards, searchQuery, categoryFilter, groupFilter, levelFilter, tierFilter]);

  const isTokenCounterVisible = (
    card: CatalogCard,
    inst: OwnedCardInstance
  ): boolean => {
    if (typeof inst.showTokens === "boolean") return inst.showTokens;
    return card.usesTokens;
  };

  // ==================== MINIMIZED VIEW ====================

  if (minimized) {
    return (
      <div className="cards-shell is-minimized">
        <div className="cards-minimized-bar">
          <button
            type="button"
            className="cards-restore-btn"
            onClick={() => setMinimized(false)}
            title="Expand Cards Bar"
          >
            <span className="cards-chevron">▲</span>
            <span className="cards-min-title">Cards</span>
            {activePc && (
              <>
                <span className="cards-min-sep">·</span>
                <span className="cards-min-pc">{activePc.stats.name}</span>
                <span className="cards-min-counts">
                  {deck.loadout.length}/5 Loadout · {deck.vault.length} Vault
                </span>
              </>
            )}
            {sceneSettings.restMode && (
              <span className="cards-rest-badge">REST MODE</span>
            )}
          </button>

          <div className="cards-min-actions">
            {isGM && pcs.length > 1 && (
              <div className="cards-dm-switcher">
                <button
                  type="button"
                  className="cards-dm-arrow"
                  onClick={() => handleCyclePc(-1)}
                  title="Previous PC"
                >
                  ‹
                </button>
                <span className="cards-dm-idx">
                  {activePcIndex + 1}/{pcs.length}
                </span>
                <button
                  type="button"
                  className="cards-dm-arrow"
                  onClick={() => handleCyclePc(1)}
                  title="Next PC"
                >
                  ›
                </button>
              </div>
            )}
            <button
              type="button"
              className="cards-hdr-btn"
              onClick={() => void closeCardsBarPopover()}
              title="Close Cards Bar"
            >
              ×
            </button>
          </div>
        </div>
      </div>
    );
  }

  // ==================== FULL VIEW ====================

  const swapVaultCard = swapVaultCardId ? cardsById[swapVaultCardId] : null;

  return (
    <div
      className="cards-shell"
      onMouseLeave={() => scheduleHoverPreviewClose()}
    >
      {/* Upper stage: Drag-to-Play zone (during pointer drag) or Vault / Catalog Drawer */}
      {(drawer !== "none" || pointerDrag !== null) && (
        <div className="cards-upper-stage">
          {pointerDrag && drawer === "none" && (
            <div
              className={`cards-play-dropzone ${
                pointerDrag.isPlayZone ? "is-over" : ""
              }`}
            >
              <span>
                {pointerDrag.isPlayZone
                  ? "Release to Play Card for everyone"
                  : "Drag upward to center to Play Card"}
              </span>
            </div>
          )}
          {/* ==================== VAULT DRAWER ==================== */}
          {drawer === "vault" && (
            <div className="cards-drawer">
              <div className="cards-drawer-header">
                <div className="cards-drawer-title-group">
                  <span className="cards-drawer-title">
                    Vault ({deck.vault.length})
                  </span>
                  {activePc && (
                    <span className="cards-drawer-sub">
                      {activePc.stats.name} · Stress{" "}
                      {activePc.stats.stress.current}/
                      {activePc.stats.stress.max}
                    </span>
                  )}
                  {sceneSettings.restMode && (
                    <span className="cards-rest-badge">
                      REST MODE · Free Swaps
                    </span>
                  )}
                </div>
                <div className="cards-drawer-header-right">
                  <button
                    type="button"
                    className="cards-drawer-action-btn"
                    onClick={() => {
                      setCatalogTab("browse");
                      setCategoryFilter("all");
                      openDrawer("catalog");
                    }}
                  >
                    + Add Cards
                  </button>
                  <button
                    type="button"
                    className="cards-hdr-btn"
                    onClick={() => openDrawer("none")}
                    title="Close Vault"
                  >
                    ×
                  </button>
                </div>
              </div>

              {vaultNotice && (
                <div className="vault-warn-banner">{vaultNotice}</div>
              )}

              {swapVaultCard && (
                <div className="vault-swap-banner">
                  <div className="vault-swap-info">
                    <strong>Loadout Full (5/5)</strong> — Pick a Loadout card to
                    swap with <strong>{swapVaultCard.name}</strong> (
                    {sceneSettings.restMode
                      ? "Free during Rest Mode"
                      : `${swapVaultCard.recallCost}⚡ Stress`}
                    ):
                  </div>
                  <div className="vault-swap-targets">
                    {deck.loadout.map((lInst) => {
                      const lCard = cardsById[lInst.cardId];
                      if (!lCard) return null;
                      return (
                        <div key={lInst.cardId} className="vault-swap-chip">
                          <span className="vault-swap-chip-name">
                            {lCard.name}
                          </span>
                          <button
                            type="button"
                            className={`vault-swap-do ${
                              sceneSettings.restMode ? "is-free" : ""
                            }`}
                            onClick={() =>
                              void handleRecallFromVault(
                                swapVaultCard.id,
                                lInst.cardId
                              )
                            }
                            title={
                              sceneSettings.restMode
                                ? "Swap for free (Rest Mode)"
                                : `Swap and mark ${swapVaultCard.recallCost} Stress`
                            }
                          >
                            {sceneSettings.restMode
                              ? "Swap (Free)"
                              : `Swap (${swapVaultCard.recallCost}⚡)`}
                          </button>
                        </div>
                      );
                    })}
                    <button
                      type="button"
                      className="vault-swap-cancel"
                      onClick={() => setSwapVaultCardId(null)}
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              )}

              <div className="cards-drawer-body">
                {deck.vault.length === 0 ? (
                  <div className="cards-empty-drawer">
                    No cards in {activePc?.stats.name || "this PC"}&apos;s Vault
                    yet.
                    <br />
                    Click <strong>+ Add Cards</strong> above to browse the
                    catalog or move a card from Loadout.
                  </div>
                ) : (
                  <div className="cards-grid">
                    {deck.vault.map((inst) => {
                      const card = cardsById[inst.cardId];
                      if (!card) return null;
                      const showTok = isTokenCounterVisible(card, inst);
                      const isFull = deck.loadout.length >= 5;
                      const affordable = canAffordRecall(card);
                      const costLabel = sceneSettings.restMode
                        ? "Free"
                        : `${card.recallCost}⚡`;

                      return (
                        <div key={inst.cardId} className="drawer-card-item">
                          <div
                            className="drawer-card-art-wrap is-clickable"
                            title="Click to inspect full card"
                            onClick={() => openClickPreview(card)}
                          >
                            <CardVisual card={card} />
                            {showTok && (
                              <div
                                className="card-token-pill"
                                onClick={(e) => e.stopPropagation()}
                              >
                                <button
                                  type="button"
                                  onClick={() =>
                                    void handleAdjustTokens(
                                      "vault",
                                      inst.cardId,
                                      -1
                                    )
                                  }
                                >
                                  −
                                </button>
                                <span>{inst.tokens ?? 0}</span>
                                <button
                                  type="button"
                                  onClick={() =>
                                    void handleAdjustTokens(
                                      "vault",
                                      inst.cardId,
                                      1
                                    )
                                  }
                                >
                                  +
                                </button>
                              </div>
                            )}
                          </div>
                          <div className="drawer-card-controls">
                            <button
                              type="button"
                              className={`drawer-btn ${
                                sceneSettings.restMode ? "active" : "primary"
                              }`}
                              disabled={!affordable}
                              onClick={() => {
                                if (!affordable) {
                                  setVaultNotice(
                                    `Not enough free Stress slots for ${card.name} (needs ${card.recallCost}, available ${freeStressSlots}).`
                                  );
                                  return;
                                }
                                if (isFull) {
                                  setSwapVaultCardId(card.id);
                                } else {
                                  void handleRecallFromVault(card.id);
                                }
                              }}
                              title={
                                !affordable
                                  ? `Not enough free Stress slots (needs ${card.recallCost}, have ${freeStressSlots})`
                                  : isFull
                                  ? `Swap into Loadout (${costLabel})`
                                  : `Recall to Loadout (${costLabel})`
                              }
                            >
                              {!affordable
                                ? `Need ${card.recallCost}⚡`
                                : isFull
                                ? `Swap (${costLabel})`
                                : `Recall (${costLabel})`}
                            </button>
                            <button
                              type="button"
                              className="drawer-btn danger"
                              onClick={() =>
                                void handleRemoveCardFromDeck(inst.cardId)
                              }
                              title="Remove card from PC"
                            >
                              ×
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ==================== CATALOG & CUSTOM DRAWER ==================== */}
          {drawer === "catalog" && (
            <div className="cards-drawer">
              <div className="cards-drawer-header">
                <div className="cards-drawer-tabs">
                  <button
                    type="button"
                    className={`cards-tab-btn ${
                      catalogTab === "browse" ? "active" : ""
                    }`}
                    onClick={() => setCatalogTab("browse")}
                  >
                    Card Catalog ({allCards.length})
                  </button>
                  <button
                    type="button"
                    className={`cards-tab-btn ${
                      catalogTab === "custom" ? "active" : ""
                    }`}
                    onClick={() => setCatalogTab("custom")}
                  >
                    + Custom Card
                  </button>
                </div>
                <div className="cards-drawer-header-right">
                  <button
                    type="button"
                    className="cards-tab-btn"
                    onClick={() => openDrawer("vault")}
                  >
                    ← Back to Vault
                  </button>
                  <button
                    type="button"
                    className="cards-hdr-btn"
                    onClick={() => openDrawer("none")}
                    title="Close Catalog"
                  >
                    ×
                  </button>
                </div>
              </div>

              {catalogTab === "browse" ? (
                <>
                  <div className="catalog-filters">
                    <input
                      type="text"
                      className="catalog-search"
                      placeholder="Search cards by name, domain, class..."
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                    />
                    <div className="catalog-cat-pills">
                      {(
                        [
                          "all",
                          "domain",
                          "subclass",
                          "ancestry",
                          "community",
                          "transformation",
                        ] as const
                      ).map((cat) => (
                        <button
                          key={cat}
                          type="button"
                          className={`catalog-pill ${
                            categoryFilter === cat ? "active" : ""
                          }`}
                          onClick={() => {
                            setCategoryFilter(cat);
                            setGroupFilter("all");
                            setLevelFilter("all");
                            setTierFilter("all");
                          }}
                        >
                          {cat === "all"
                            ? "All"
                            : cat.charAt(0).toUpperCase() + cat.slice(1)}
                        </button>
                      ))}

                      {categoryFilter === "domain" && (
                        <>
                          <select
                            className="catalog-select"
                            value={groupFilter}
                            onChange={(e) => setGroupFilter(e.target.value)}
                          >
                            <option value="all">All Domains</option>
                            {DOMAIN_NAMES.map((d) => (
                              <option key={d} value={d}>
                                {d}
                              </option>
                            ))}
                          </select>
                          <select
                            className="catalog-select"
                            value={levelFilter}
                            onChange={(e) => setLevelFilter(e.target.value)}
                          >
                            <option value="all">All Levels</option>
                            {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((lv) => (
                              <option key={lv} value={String(lv)}>
                                Lv {lv}
                              </option>
                            ))}
                          </select>
                        </>
                      )}

                      {categoryFilter === "subclass" && (
                        <>
                          <select
                            className="catalog-select"
                            value={groupFilter}
                            onChange={(e) => setGroupFilter(e.target.value)}
                          >
                            <option value="all">All Classes</option>
                            {CLASS_NAMES.map((cls) => (
                              <option key={cls} value={cls}>
                                {cls}
                              </option>
                            ))}
                          </select>
                          <select
                            className="catalog-select"
                            value={tierFilter}
                            onChange={(e) => setTierFilter(e.target.value)}
                          >
                            <option value="all">All Tiers</option>
                            <option value="Foundation">Foundation</option>
                            <option value="Specialization">
                              Specialization
                            </option>
                            <option value="Mastery">Mastery</option>
                          </select>
                        </>
                      )}
                    </div>
                  </div>

                  <div className="cards-drawer-body">
                    {filteredCatalog.length === 0 ? (
                      <div className="cards-empty-drawer">
                        No cards match your filter.
                      </div>
                    ) : (
                      <div className="cards-grid">
                        {filteredCatalog.map((card) => {
                          const ownedIn = ownedLocationMap.get(card.id);
                          const isCore = card.category !== "domain";
                          return (
                            <div key={card.id} className="drawer-card-item">
                              <div
                                className="drawer-card-art-wrap is-clickable"
                                title="Click to inspect full card"
                                onClick={() => openClickPreview(card)}
                              >
                                <CardVisual card={card} />
                                {ownedIn && (
                                  <span
                                    className={`owned-badge is-${ownedIn}`}
                                  >
                                    {ownedIn === "core"
                                      ? "Core"
                                      : ownedIn === "loadout"
                                      ? "Loadout"
                                      : "Vault"}
                                  </span>
                                )}
                              </div>

                              <div className="drawer-card-controls">
                                {!activePc ? (
                                  <span className="drawer-hint">
                                    Add a PC first
                                  </span>
                                ) : isCore ? (
                                  ownedIn === "core" ? (
                                    <button
                                      type="button"
                                      className="drawer-btn danger"
                                      onClick={() =>
                                        void handleRemoveCardFromDeck(card.id)
                                      }
                                    >
                                      Remove
                                    </button>
                                  ) : (
                                    <button
                                      type="button"
                                      className="drawer-btn primary"
                                      onClick={() =>
                                        void handleAddCardToDeck(card, "core")
                                      }
                                    >
                                      + Core
                                    </button>
                                  )
                                ) : (
                                  <>
                                    <button
                                      type="button"
                                      className={`drawer-btn ${
                                        ownedIn === "loadout"
                                          ? "active"
                                          : "primary"
                                      }`}
                                      disabled={
                                        ownedIn !== "loadout" &&
                                        deck.loadout.length >= 5
                                      }
                                      onClick={() =>
                                        ownedIn === "loadout"
                                          ? void handleRemoveCardFromDeck(
                                              card.id
                                            )
                                          : void handleAddCardToDeck(
                                              card,
                                              "loadout"
                                            )
                                      }
                                      title={
                                        deck.loadout.length >= 5 &&
                                        ownedIn !== "loadout"
                                          ? "Loadout is full (5/5)"
                                          : undefined
                                      }
                                    >
                                      {ownedIn === "loadout"
                                        ? "In Loadout"
                                        : "+ Loadout"}
                                    </button>
                                    <button
                                      type="button"
                                      className={`drawer-btn ${
                                        ownedIn === "vault" ? "active" : ""
                                      }`}
                                      onClick={() =>
                                        ownedIn === "vault"
                                          ? void handleRemoveCardFromDeck(
                                              card.id
                                            )
                                          : void handleAddCardToDeck(
                                              card,
                                              "vault"
                                            )
                                      }
                                    >
                                      {ownedIn === "vault"
                                        ? "In Vault"
                                        : "+ Vault"}
                                    </button>
                                  </>
                                )}

                                {card.isCustom && (
                                  <button
                                    type="button"
                                    className="drawer-btn danger"
                                    onClick={() =>
                                      void handleDeleteCustomCard(card.id)
                                    }
                                    title="Delete custom card from scene"
                                  >
                                    Del
                                  </button>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </>
              ) : (
                /* ==================== CUSTOM HOMEBREW FORM ==================== */
                <div className="cards-drawer-body custom-form-layout">
                  <form
                    className="custom-card-form"
                    onSubmit={(e) => void handleCreateCustomCard(e)}
                  >
                    <label className="cf-field">
                      <span>Card Name</span>
                      <input
                        type="text"
                        required
                        placeholder="e.g. Shadow Strike"
                        value={customName}
                        onChange={(e) => setCustomName(e.target.value)}
                      />
                    </label>

                    <div className="cf-row">
                      <label className="cf-field">
                        <span>Category</span>
                        <select
                          value={customCategory}
                          onChange={(e) => {
                            const next = e.target.value as CardCategory;
                            setCustomCategory(next);
                            if (next === "domain") {
                              setCustomGroup("Arcana");
                              setCustomCardType("Ability");
                            } else if (next === "subclass") {
                              setCustomGroup("Warrior");
                              setCustomCardType("Foundation");
                            }
                          }}
                        >
                          <option value="domain">Domain Card</option>
                          <option value="subclass">Subclass (Core)</option>
                          <option value="ancestry">Ancestry (Core)</option>
                          <option value="community">Community (Core)</option>
                          <option value="transformation">
                            Transformation (Core)
                          </option>
                        </select>
                      </label>

                      {(customCategory === "domain" ||
                        customCategory === "subclass") && (
                        <label className="cf-field">
                          <span>
                            {customCategory === "domain" ? "Domain" : "Class"}
                          </span>
                          <input
                            type="text"
                            value={customGroup}
                            onChange={(e) => setCustomGroup(e.target.value)}
                            placeholder="e.g. Dread"
                          />
                        </label>
                      )}

                      {(customCategory === "domain" ||
                        customCategory === "subclass") && (
                        <label className="cf-field">
                          <span>Type</span>
                          <input
                            type="text"
                            value={customCardType}
                            onChange={(e) => setCustomCardType(e.target.value)}
                            placeholder="Ability / Spell"
                          />
                        </label>
                      )}
                    </div>

                    {customCategory === "domain" && (
                      <div className="cf-row">
                        <label className="cf-field">
                          <span>Level</span>
                          <input
                            type="number"
                            min={1}
                            max={10}
                            value={customLevel}
                            onChange={(e) =>
                              setCustomLevel(
                                Math.max(
                                  1,
                                  Math.min(10, Number(e.target.value) || 1)
                                )
                              )
                            }
                          />
                        </label>
                        <label className="cf-field">
                          <span>Recall Cost (Stress)</span>
                          <input
                            type="number"
                            min={0}
                            max={12}
                            value={customRecall}
                            onChange={(e) =>
                              setCustomRecall(
                                Math.max(
                                  0,
                                  Math.min(12, Number(e.target.value) || 0)
                                )
                              )
                            }
                          />
                        </label>
                      </div>
                    )}

                    <label className="cf-field">
                      <span>
                        Image URL (optional — leave blank for card template)
                      </span>
                      <input
                        type="url"
                        placeholder="https://..."
                        value={customImage}
                        onChange={(e) => setCustomImage(e.target.value)}
                      />
                    </label>

                    <label className="cf-field">
                      <span>Card Text</span>
                      <textarea
                        rows={3}
                        placeholder="Describe the card feature or effect..."
                        value={customText}
                        onChange={(e) => setCustomText(e.target.value)}
                      />
                    </label>

                    <label className="cf-checkbox">
                      <input
                        type="checkbox"
                        checked={customUsesTokens}
                        onChange={(e) => setCustomUsesTokens(e.target.checked)}
                      />
                      <span>Show Token Counter on this card</span>
                    </label>

                    <button type="submit" className="cf-submit-btn">
                      Create &amp; Add to {activePc?.stats.name || "Scene"}
                    </button>
                  </form>

                  <div className="custom-card-preview-col">
                    <span className="cf-preview-label">Preview</span>
                    <div className="custom-card-preview-box">
                      <CardVisual card={previewCustomCard} lazy={false} />
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* ==================== BOTTOM HAND BAR ==================== */}
      <div ref={dockRef} className="cards-bar-dock">
        {/* Slim top header strip inside dock */}
        <div className="cards-bar-header">
          <div className="cards-bar-header-left">
            {!sceneReady ? (
              <span className="cards-bar-status">Waiting for scene…</span>
            ) : pcs.length === 0 ? (
              <span className="cards-bar-status">
                No tracked PCs in scene yet
              </span>
            ) : isGM ? (
              <div className="cards-dm-switcher">
                <button
                  type="button"
                  className="cards-dm-arrow"
                  disabled={pcs.length <= 1}
                  onClick={() => handleCyclePc(-1)}
                  title="Previous PC's Cards"
                >
                  ‹
                </button>
                <span className="cards-active-pc-name">
                  {activePc?.stats.name}
                </span>
                {pcs.length > 1 && (
                  <span className="cards-dm-idx">
                    ({activePcIndex + 1}/{pcs.length})
                  </span>
                )}
                <button
                  type="button"
                  className="cards-dm-arrow"
                  disabled={pcs.length <= 1}
                  onClick={() => handleCyclePc(1)}
                  title="Next PC's Cards"
                >
                  ›
                </button>
              </div>
            ) : pcs.length > 1 ? (
              <select
                className="cards-pc-inline-select"
                value={activePc?.tokenId ?? ""}
                onChange={(e) => handleSelectActivePc(e.target.value)}
              >
                {pcs.map((p) => (
                  <option key={p.tokenId} value={p.tokenId}>
                    {p.stats.name}
                  </option>
                ))}
              </select>
            ) : (
              <span className="cards-active-pc-name">
                {activePc?.stats.name}
              </span>
            )}

            {activePc && (
              <span className="cards-pc-quick-stats">
                Stress {activePc.stats.stress.current}/{activePc.stats.stress.max}
                {" · "}Hope {activePc.stats.hope.current}/{activePc.stats.hope.max}
              </span>
            )}

            {sceneSettings.restMode && (
              <span className="cards-rest-badge">REST MODE</span>
            )}
          </div>

          <div className="cards-bar-header-right">
            <span className="cards-bar-hint">
              Hover to read · Drag to reorder or pull up to play
            </span>
            <button
              type="button"
              className="cards-hdr-btn"
              onClick={() => {
                closeHoverPreviewNow();
                setDrawer("none");
                setMinimized(true);
              }}
              title="Minimize Cards Bar"
            >
              ▾
            </button>
            <button
              type="button"
              className="cards-hdr-btn"
              onClick={() => void closeCardsBarPopover()}
              title="Close Cards Bar"
            >
              ×
            </button>
          </div>
        </div>

        {/* 3-Column Hand Layout: [Core Cards] | [Loadout (5)] | [Vault] */}
        <div className="cards-bar-body">
          {/* LEFT: CORE CARDS STACK */}
          <section className="cards-section-core">
            <div className="cards-section-label">
              <span>Core Cards</span>
              <span className="cards-section-count">{deck.core.length}</span>
            </div>

            <div className="core-stack-area">
              {deck.core.length === 0 ? (
                <button
                  type="button"
                  className="core-empty-slot"
                  onClick={() => {
                    setCatalogTab("browse");
                    setCategoryFilter("subclass");
                    openDrawer("catalog");
                  }}
                >
                  <span>+ Ancestry / Community / Subclass</span>
                </button>
              ) : (
                <div className="core-stack-pile">
                  {deck.core.map((inst, idx) => {
                    const card = cardsById[inst.cardId];
                    if (!card) return null;
                    const showTok = isTokenCounterVisible(card, inst);
                    const total = deck.core.length;
                    const maxShift = Math.min(
                      26,
                      total > 1 ? 56 / (total - 1) : 0
                    );
                    const leftOffset = idx * maxShift;

                    const isBeingDragged =
                      pointerDrag?.zone === "core" &&
                      pointerDrag.cardId === inst.cardId;
                    const isDropTarget =
                      pointerDrag?.zone === "core" &&
                      pointerDrag.targetCardId === inst.cardId;

                    return (
                      <div
                        key={inst.cardId}
                        data-card-zone="core"
                        data-card-id={inst.cardId}
                        className={`core-stack-card ${
                          isBeingDragged ? "is-dragging" : ""
                        } ${isDropTarget ? "is-drag-over" : ""}`}
                        style={{ left: `${leftOffset}px`, zIndex: idx + 1 }}
                        onDragStart={(e) => e.preventDefault()}
                        onPointerDown={(e) =>
                          handleCardPointerDown(e, "core", inst.cardId)
                        }
                        onMouseEnter={() => openHoverPreview(card)}
                        onMouseLeave={() => scheduleHoverPreviewClose(card.id)}
                      >
                        <CardVisual card={card} />

                        {showTok && (
                          <div
                            className="card-token-pill"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <button
                              type="button"
                              onClick={() =>
                                void handleAdjustTokens("core", inst.cardId, -1)
                              }
                            >
                              −
                            </button>
                            <span>{inst.tokens ?? 0}</span>
                            <button
                              type="button"
                              onClick={() =>
                                void handleAdjustTokens("core", inst.cardId, 1)
                              }
                            >
                              +
                            </button>
                          </div>
                        )}

                        <div className="card-hover-toolbar">
                          <button
                            type="button"
                            className="card-mini-btn play"
                            title="Play card for everyone"
                            onClick={() => void handlePlayCard(card, inst)}
                          >
                            Play
                          </button>
                          <button
                            type="button"
                            className={`card-mini-btn ${showTok ? "is-on" : ""}`}
                            title={
                              showTok
                                ? "Hide token counter"
                                : "Show token counter"
                            }
                            onClick={() =>
                              void handleToggleTokenCounter(
                                "core",
                                inst.cardId,
                                showTok
                              )
                            }
                          >
                            ●
                          </button>
                          <button
                            type="button"
                            className="card-mini-btn del"
                            title="Remove card"
                            onClick={() =>
                              void handleRemoveCardFromDeck(inst.cardId)
                            }
                          >
                            ×
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </section>

          {/* CENTER: LOADOUT (MAX 5 CARDS) */}
          <section className="cards-section-loadout">
            <div className="cards-section-label">
              <span>Loadout</span>
              <span className="cards-section-count">
                {deck.loadout.length}/5
              </span>
            </div>

            <div className="loadout-slots-row">
              {[0, 1, 2, 3, 4].map((slotIdx) => {
                const inst = deck.loadout[slotIdx];
                const card = inst ? cardsById[inst.cardId] : null;

                if (!inst || !card) {
                  return (
                    <button
                      key={`empty-${slotIdx}`}
                      type="button"
                      className="loadout-empty-slot"
                      onClick={() => {
                        setCatalogTab("browse");
                        setCategoryFilter("domain");
                        openDrawer("catalog");
                      }}
                      title="Add Domain card to Loadout"
                    >
                      <span>+</span>
                    </button>
                  );
                }

                const showTok = isTokenCounterVisible(card, inst);
                const isBeingDragged =
                  pointerDrag?.zone === "loadout" &&
                  pointerDrag.cardId === inst.cardId;
                const isDropTarget =
                  pointerDrag?.zone === "loadout" &&
                  pointerDrag.targetCardId === inst.cardId;

                return (
                  <div
                    key={inst.cardId}
                    data-card-zone="loadout"
                    data-card-id={inst.cardId}
                    className={`loadout-card-slot ${
                      isBeingDragged ? "is-dragging" : ""
                    } ${isDropTarget ? "is-drag-over" : ""}`}
                    onDragStart={(e) => e.preventDefault()}
                    onPointerDown={(e) =>
                      handleCardPointerDown(e, "loadout", inst.cardId)
                    }
                    onMouseEnter={() => openHoverPreview(card)}
                    onMouseLeave={() => scheduleHoverPreviewClose(card.id)}
                  >
                    <CardVisual card={card} />

                    {showTok && (
                      <div
                        className="card-token-pill"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          onClick={() =>
                            void handleAdjustTokens("loadout", inst.cardId, -1)
                          }
                        >
                          −
                        </button>
                        <span>{inst.tokens ?? 0}</span>
                        <button
                          type="button"
                          onClick={() =>
                            void handleAdjustTokens("loadout", inst.cardId, 1)
                          }
                        >
                          +
                        </button>
                      </div>
                    )}

                    <div className="card-hover-toolbar">
                      <button
                        type="button"
                        className="card-mini-btn play"
                        title="Play card for everyone"
                        onClick={() => void handlePlayCard(card, inst)}
                      >
                        Play
                      </button>
                      <button
                        type="button"
                        className="card-mini-btn"
                        title="Move to Vault"
                        onClick={() => void handleMoveLoadoutToVault(inst.cardId)}
                      >
                        Vault
                      </button>
                      <button
                        type="button"
                        className={`card-mini-btn ${showTok ? "is-on" : ""}`}
                        title={
                          showTok ? "Hide token counter" : "Show token counter"
                        }
                        onClick={() =>
                          void handleToggleTokenCounter(
                            "loadout",
                            inst.cardId,
                            showTok
                          )
                        }
                      >
                        ●
                      </button>
                      <button
                        type="button"
                        className="card-mini-btn del"
                        title="Remove card"
                        onClick={() =>
                          void handleRemoveCardFromDeck(inst.cardId)
                        }
                      >
                        ×
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* RIGHT: VAULT STRIP (single clean button) */}
          <aside className="cards-section-side">
            <button
              type="button"
              className={`cards-side-btn vault ${
                drawer === "vault" || drawer === "catalog" ? "active" : ""
              }`}
              onClick={toggleVaultDrawer}
              title="Open Vault & Add Cards"
            >
              <span className="cards-side-label">Vault</span>
              <span className="cards-side-badge">{deck.vault.length}</span>
            </button>
          </aside>
        </div>
      </div>

      {/* Floating custom pointer-drag ghost card */}
      {pointerDrag && cardsById[pointerDrag.cardId] && (
        <div
          className={`cards-drag-ghost ${
            pointerDrag.isPlayZone ? "is-play-ready" : ""
          }`}
          style={{
            left: `${Math.max(54, Math.min(window.innerWidth - 54, pointerDrag.x))}px`,
            top: `${Math.max(76, Math.min(window.innerHeight - 60, pointerDrag.y))}px`,
          }}
        >
          <CardVisual card={cardsById[pointerDrag.cardId]} lazy={false} />
          {pointerDrag.isPlayZone && (
            <span className="cards-drag-ghost-pill">PLAY</span>
          )}
        </div>
      )}
    </div>
  );
};
