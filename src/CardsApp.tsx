import React, { useEffect, useMemo, useRef, useState } from "react";
import OBR, { isImage, Item } from "@owlbear-rodeo/sdk";
import {
  CardCategory,
  CARDS_POPOVER_ID,
  CatalogCard,
  CharacterCardDeck,
  createEmptyCardDeck,
  DaggerheartStats,
  isDaggerheartStats,
  normalizeStats,
  OwnedCardInstance,
  PlayedCardPayload,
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
  saveCustomCardsToScene,
  updateCharacterCardDeck,
  updateCharacterStats,
} from "./utils/obrHelpers";
import {
  CARDS_BAR_DRAWER_HEIGHT,
  CARDS_BAR_HOVER_HEIGHT,
  CARDS_BAR_MINIMIZED_HEIGHT,
  CARDS_BAR_NORMAL_HEIGHT,
  closeCardsBarPopover,
  playAndBroadcastCard,
  writeCardsBarState,
} from "./utils/cardsPopover";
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

interface DragState {
  zone: DragZone;
  cardId: string;
}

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
  const [activePcId, setActivePcId] = useState<string>(loadSelectedPcId);

  const [minimized, setMinimized] = useState(false);
  const [drawer, setDrawer] = useState<DrawerMode>("none");
  const [catalogTab, setCatalogTab] = useState<CatalogTab>("browse");

  // Hover preview (full-size crisp card above the bar) + click-to-inspect inside drawers
  const [hoveredCard, setHoveredCard] = useState<CatalogCard | null>(null);
  const [inspectedCard, setInspectedCard] = useState<CatalogCard | null>(null);
  const [hoverHeadroom, setHoverHeadroom] = useState(false);
  const hoverShrinkTimerRef = useRef<number | null>(null);

  // Drag & drop (reorder + drag-up to play)
  const [dragState, setDragState] = useState<DragState | null>(null);
  const [dragOverCardId, setDragOverCardId] = useState<string | null>(null);
  const [playZoneHover, setPlayZoneHover] = useState(false);

  // Vault swap state (when loadout is full at 5/5)
  const [swapVaultCardId, setSwapVaultCardId] = useState<string | null>(null);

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

  useEffect(() => {
    let unsubItems: (() => void) | null = null;
    let unsubMeta: (() => void) | null = null;
    let unsubReady: (() => void) | null = null;
    let unsubPlayer: (() => void) | null = null;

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
        }
      });

      unsubItems = OBR.scene.items.onChange((items) => {
        setPcs(extractPcsWithDecks(items));
      });

      unsubMeta = OBR.scene.onMetadataChange((meta) => {
        setCustomCards(readCustomCardsFromMetadata(meta));
      });

      unsubPlayer = OBR.player.onChange((player) => {
        setIsGM(player.role === "GM");
        setPlayerName(player.name);
      });
    });

    const handleStorage = (e: StorageEvent) => {
      if (e.key === SELECTED_PC_STORAGE_KEY && e.newValue !== null) {
        setActivePcId(e.newValue);
      }
    };
    const handleUnload = () => {
      writeCardsBarState("closed");
    };

    window.addEventListener("storage", handleStorage);
    window.addEventListener("beforeunload", handleUnload);

    return () => {
      unsubItems?.();
      unsubMeta?.();
      unsubReady?.();
      unsubPlayer?.();
      window.removeEventListener("storage", handleStorage);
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

  // Manage smooth hover headroom so popover doesn't flicker when moving between cards
  useEffect(() => {
    if (hoverShrinkTimerRef.current !== null) {
      window.clearTimeout(hoverShrinkTimerRef.current);
      hoverShrinkTimerRef.current = null;
    }
    if (hoveredCard || dragState) {
      setHoverHeadroom(true);
    } else {
      hoverShrinkTimerRef.current = window.setTimeout(() => {
        setHoverHeadroom(false);
      }, 180);
    }
    return () => {
      if (hoverShrinkTimerRef.current !== null) {
        window.clearTimeout(hoverShrinkTimerRef.current);
      }
    };
  }, [hoveredCard, dragState]);

  // Dynamic OBR popover height so map clicks are never blocked
  useEffect(() => {
    const targetHeight = minimized
      ? CARDS_BAR_MINIMIZED_HEIGHT
      : drawer !== "none"
      ? CARDS_BAR_DRAWER_HEIGHT
      : hoverHeadroom
      ? CARDS_BAR_HOVER_HEIGHT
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
  }, [minimized, drawer, hoverHeadroom]);

  const deck = activePc?.deck ?? createEmptyCardDeck();

  const handleSelectActivePc = (tokenId: string) => {
    setActivePcId(tokenId);
    setSwapVaultCardId(null);
    saveSelectedPcId(tokenId);
  };

  const handleCyclePc = (dir: -1 | 1) => {
    if (pcs.length <= 1 || activePcIndex < 0) return;
    const nextIdx = (activePcIndex + dir + pcs.length) % pcs.length;
    handleSelectActivePc(pcs[nextIdx].tokenId);
  };

  const toggleDrawer = (target: DrawerMode) => {
    setMinimized(false);
    setSwapVaultCardId(null);
    setHoveredCard(null);
    setInspectedCard(null);
    setDrawer((prev) => (prev === target ? "none" : target));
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
      // Remove from other piles first to avoid duplicates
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
    await mutateDeck((cur) => ({
      core: cur.core.filter((c) => c.cardId !== cardId),
      loadout: cur.loadout.filter((c) => c.cardId !== cardId),
      vault: cur.vault.filter((c) => c.cardId !== cardId),
    }));
    if (hoveredCard?.id === cardId) setHoveredCard(null);
    if (swapVaultCardId === cardId) setSwapVaultCardId(null);
  };

  const handleMoveLoadoutToVault = async (cardId: string) => {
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

  const handleRecallFromVault = async (
    vaultCardId: string,
    payStress: boolean,
    replaceLoadoutCardId?: string
  ) => {
    if (!activePc) return;
    const card = cardsById[vaultCardId];
    if (!card) return;

    const cost = payStress ? Math.max(0, card.recallCost) : 0;

    await mutateDeck((cur) => {
      const vaultInst = cur.vault.find((c) => c.cardId === vaultCardId);
      if (!vaultInst) return cur;

      let nextLoadout = [...cur.loadout];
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
        : customGroup.trim() || "Custom",
    cardType:
      customCategory === "ancestry"
        ? "Ancestry"
        : customCategory === "community"
        ? "Community"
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
    <div className="cards-shell">
      {/* Upper transparent stage: either Drag-to-Play zone, Hover full-size preview, or Expanded Drawer */}
      <div className="cards-upper-stage">
        {/* Drag upward to Play Drop Zone */}
        {dragState && drawer === "none" && (
          <div
            className={`cards-play-dropzone ${playZoneHover ? "is-over" : ""}`}
            onDragOver={(e) => {
              e.preventDefault();
              e.dataTransfer.dropEffect = "copy";
              setPlayZoneHover(true);
            }}
            onDragLeave={() => setPlayZoneHover(false)}
            onDrop={(e) => {
              e.preventDefault();
              setPlayZoneHover(false);
              const card = cardsById[dragState.cardId];
              const inst = deck[dragState.zone].find(
                (i) => i.cardId === dragState.cardId
              );
              setDragState(null);
              setDragOverCardId(null);
              if (card) {
                void handlePlayCard(card, inst);
              }
            }}
          >
            <span>Drop here to Play Card for everyone</span>
          </div>
        )}

        {/* Full-size crisp hover zoom preview (when no drawer is open and not dragging) */}
        {hoveredCard && drawer === "none" && !dragState && (
          <div className="cards-hover-preview">
            <CardVisual card={hoveredCard} lazy={false} />
          </div>
        )}

        {/* Click-to-inspect full-size card lightbox inside Vault / Catalog */}
        {inspectedCard && drawer !== "none" && (
          <div
            className="drawer-lightbox-backdrop"
            onClick={() => setInspectedCard(null)}
          >
            <div
              className="drawer-lightbox-card"
              onClick={(e) => e.stopPropagation()}
            >
              <CardVisual card={inspectedCard} lazy={false} />
              <button
                type="button"
                className="drawer-lightbox-close"
                onClick={() => setInspectedCard(null)}
                title="Close preview"
              >
                ×
              </button>
            </div>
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
                    {activePc.stats.name} · Stress {activePc.stats.stress.current}/
                    {activePc.stats.stress.max}
                  </span>
                )}
              </div>
              <div className="cards-drawer-header-right">
                <button
                  type="button"
                  className="cards-drawer-action-btn"
                  onClick={() => {
                    setDrawer("catalog");
                    setCategoryFilter("domain");
                  }}
                >
                  + Add Cards
                </button>
                <button
                  type="button"
                  className="cards-hdr-btn"
                  onClick={() => setDrawer("none")}
                  title="Close Vault"
                >
                  ×
                </button>
              </div>
            </div>

            {swapVaultCard && (
              <div className="vault-swap-banner">
                <div className="vault-swap-info">
                  <strong>Loadout Full (5/5)</strong> — Pick a Loadout card below
                  to swap with <strong>{swapVaultCard.name}</strong> (Recall{" "}
                  {swapVaultCard.recallCost}⚡):
                </div>
                <div className="vault-swap-targets">
                  {deck.loadout.map((lInst) => {
                    const lCard = cardsById[lInst.cardId];
                    if (!lCard) return null;
                    return (
                      <div key={lInst.cardId} className="vault-swap-chip">
                        <span className="vault-swap-chip-name">{lCard.name}</span>
                        <button
                          type="button"
                          className="vault-swap-do"
                          onClick={() =>
                            void handleRecallFromVault(
                              swapVaultCard.id,
                              true,
                              lInst.cardId
                            )
                          }
                          title={`Swap and mark ${swapVaultCard.recallCost} Stress`}
                        >
                          Swap ({swapVaultCard.recallCost}⚡)
                        </button>
                        <button
                          type="button"
                          className="vault-swap-free"
                          onClick={() =>
                            void handleRecallFromVault(
                              swapVaultCard.id,
                              false,
                              lInst.cardId
                            )
                          }
                          title="Free swap during a Rest (0 Stress)"
                        >
                          Free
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
                  No cards in {activePc?.stats.name || "this PC"}&apos;s Vault yet.
                  <br />
                  Click <strong>+</strong> to add Domain cards or move a card from
                  Loadout.
                </div>
              ) : (
                <div className="cards-grid">
                  {deck.vault.map((inst) => {
                    const card = cardsById[inst.cardId];
                    if (!card) return null;
                    const showTok = isTokenCounterVisible(card, inst);
                    const isFull = deck.loadout.length >= 5;
                    return (
                      <div key={inst.cardId} className="drawer-card-item">
                        <div
                          className="drawer-card-art-wrap is-clickable"
                          title="Click to inspect full card"
                          onClick={() => setInspectedCard(card)}
                        >
                          <CardVisual card={card} />
                          {showTok && (
                            <div className="card-token-pill">
                              <button
                                type="button"
                                onClick={() =>
                                  void handleAdjustTokens("vault", inst.cardId, -1)
                                }
                              >
                                −
                              </button>
                              <span>{inst.tokens ?? 0}</span>
                              <button
                                type="button"
                                onClick={() =>
                                  void handleAdjustTokens("vault", inst.cardId, 1)
                                }
                              >
                                +
                              </button>
                            </div>
                          )}
                        </div>
                        <div className="drawer-card-controls">
                          {isFull ? (
                            <button
                              type="button"
                              className="drawer-btn primary"
                              onClick={() => setSwapVaultCardId(card.id)}
                            >
                              Swap ({card.recallCost}⚡)
                            </button>
                          ) : (
                            <>
                              <button
                                type="button"
                                className="drawer-btn primary"
                                onClick={() =>
                                  void handleRecallFromVault(card.id, true)
                                }
                                title={`Move to Loadout and mark ${card.recallCost} Stress`}
                              >
                                Recall {card.recallCost}⚡
                              </button>
                              <button
                                type="button"
                                className="drawer-btn"
                                onClick={() =>
                                  void handleRecallFromVault(card.id, false)
                                }
                                title="Free move (during Rest)"
                              >
                                Free
                              </button>
                            </>
                          )}
                          <button
                            type="button"
                            className="drawer-btn"
                            onClick={() => void handlePlayCard(card, inst)}
                            title="Play & show card to everyone"
                          >
                            Play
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
                  className={`cards-tab-btn ${catalogTab === "browse" ? "active" : ""}`}
                  onClick={() => setCatalogTab("browse")}
                >
                  Card Catalog ({allCards.length})
                </button>
                <button
                  type="button"
                  className={`cards-tab-btn ${catalogTab === "custom" ? "active" : ""}`}
                  onClick={() => setCatalogTab("custom")}
                >
                  + Custom Card
                </button>
              </div>
              <button
                type="button"
                className="cards-hdr-btn"
                onClick={() => setDrawer("none")}
                title="Close Catalog"
              >
                ×
              </button>
            </div>

            {catalogTab === "browse" ? (
              <>
                <div className="catalog-filters">
                  <input
                    type="text"
                    className="catalog-search"
                    placeholder="Search 270 cards by name, domain, class..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                  />
                  <div className="catalog-cat-pills">
                    {(
                      ["all", "domain", "subclass", "ancestry", "community"] as const
                    ).map((cat) => (
                      <button
                        key={cat}
                        type="button"
                        className={`catalog-pill ${categoryFilter === cat ? "active" : ""}`}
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
                          <option value="Specialization">Specialization</option>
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
                            <div className="drawer-card-art-wrap">
                              <CardVisual card={card} />
                              {ownedIn && (
                                <span className={`owned-badge is-${ownedIn}`}>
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
                                <span className="drawer-hint">Add a PC first</span>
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
                                    className={`drawer-btn ${ownedIn === "loadout" ? "active" : "primary"}`}
                                    disabled={
                                      ownedIn !== "loadout" &&
                                      deck.loadout.length >= 5
                                    }
                                    onClick={() =>
                                      ownedIn === "loadout"
                                        ? void handleRemoveCardFromDeck(card.id)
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
                                    className={`drawer-btn ${ownedIn === "vault" ? "active" : ""}`}
                                    onClick={() =>
                                      ownedIn === "vault"
                                        ? void handleRemoveCardFromDeck(card.id)
                                        : void handleAddCardToDeck(card, "vault")
                                    }
                                  >
                                    {ownedIn === "vault" ? "In Vault" : "+ Vault"}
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
                              Math.max(1, Math.min(10, Number(e.target.value) || 1))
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
                              Math.max(0, Math.min(12, Number(e.target.value) || 0))
                            )
                          }
                        />
                      </label>
                    </div>
                  )}

                  <label className="cf-field">
                    <span>Image URL (optional — leave blank for card template)</span>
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

      {/* ==================== BOTTOM HAND BAR ==================== */}
      <div className="cards-bar-dock">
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
          </div>

          <div className="cards-bar-header-right">
            <span className="cards-bar-hint">
              Hover to read · Drag to reorder or pull up to play
            </span>
            <button
              type="button"
              className="cards-hdr-btn"
              onClick={() => {
                setDrawer("none");
                setHoveredCard(null);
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

        {/* 3-Column Hand Layout: [Core Cards] | [Loadout (5)] | [Vault / +] */}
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
                    setDrawer("catalog");
                    setCatalogTab("browse");
                    setCategoryFilter("subclass");
                  }}
                >
                  <span>+ Ancestry / Community / Subclass</span>
                </button>
              ) : (
                <div
                  className="core-stack-pile"
                  style={
                    {
                      "--stack-count": deck.core.length,
                    } as React.CSSProperties
                  }
                >
                  {deck.core.map((inst, idx) => {
                    const card = cardsById[inst.cardId];
                    if (!card) return null;
                    const showTok = isTokenCounterVisible(card, inst);
                    const total = deck.core.length;
                    const maxShift = Math.min(26, total > 1 ? 56 / (total - 1) : 0);
                    const leftOffset = idx * maxShift;

                    return (
                      <div
                        key={inst.cardId}
                        className={`core-stack-card ${
                          dragOverCardId === inst.cardId ? "is-drag-over" : ""
                        }`}
                        style={{ left: `${leftOffset}px`, zIndex: idx + 1 }}
                        draggable
                        onMouseEnter={() => setHoveredCard(card)}
                        onMouseLeave={() =>
                          setHoveredCard((cur) =>
                            cur?.id === card.id ? null : cur
                          )
                        }
                        onDragStart={(e) => {
                          e.dataTransfer.effectAllowed = "move";
                          e.dataTransfer.setData("text/plain", inst.cardId);
                          setDragState({ zone: "core", cardId: inst.cardId });
                          setHoveredCard(null);
                        }}
                        onDragOver={(e) => {
                          if (dragState?.zone === "core") {
                            e.preventDefault();
                            setDragOverCardId(inst.cardId);
                          }
                        }}
                        onDrop={(e) => {
                          e.preventDefault();
                          if (dragState?.zone === "core") {
                            void handleReorderWithinZone(
                              "core",
                              dragState.cardId,
                              inst.cardId
                            );
                          }
                          setDragState(null);
                          setDragOverCardId(null);
                        }}
                        onDragEnd={() => {
                          setDragState(null);
                          setDragOverCardId(null);
                          setPlayZoneHover(false);
                        }}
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
                        setDrawer("catalog");
                        setCatalogTab("browse");
                        setCategoryFilter("domain");
                      }}
                      title="Add Domain card to Loadout"
                    >
                      <span>+</span>
                    </button>
                  );
                }

                const showTok = isTokenCounterVisible(card, inst);

                return (
                  <div
                    key={inst.cardId}
                    className={`loadout-card-slot ${
                      dragOverCardId === inst.cardId ? "is-drag-over" : ""
                    }`}
                    draggable
                    onMouseEnter={() => setHoveredCard(card)}
                    onMouseLeave={() =>
                      setHoveredCard((cur) =>
                        cur?.id === card.id ? null : cur
                      )
                    }
                    onDragStart={(e) => {
                      e.dataTransfer.effectAllowed = "move";
                      e.dataTransfer.setData("text/plain", inst.cardId);
                      setDragState({ zone: "loadout", cardId: inst.cardId });
                      setHoveredCard(null);
                    }}
                    onDragOver={(e) => {
                      if (dragState?.zone === "loadout") {
                        e.preventDefault();
                        setDragOverCardId(inst.cardId);
                      }
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      if (dragState?.zone === "loadout") {
                        void handleReorderWithinZone(
                          "loadout",
                          dragState.cardId,
                          inst.cardId
                        );
                      }
                      setDragState(null);
                      setDragOverCardId(null);
                    }}
                    onDragEnd={() => {
                      setDragState(null);
                      setDragOverCardId(null);
                      setPlayZoneHover(false);
                    }}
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

          {/* RIGHT: VAULT & + STRIP */}
          <aside className="cards-section-side">
            <button
              type="button"
              className={`cards-side-btn vault ${drawer === "vault" ? "active" : ""}`}
              onClick={() => toggleDrawer("vault")}
              title="Open Vault & Swap Cards"
            >
              <span className="cards-side-label">Vault</span>
              <span className="cards-side-badge">{deck.vault.length}</span>
            </button>

            <button
              type="button"
              className={`cards-side-btn add ${drawer === "catalog" ? "active" : ""}`}
              onClick={() => toggleDrawer("catalog")}
              title="Browse Catalog & Add Cards"
            >
              <span className="cards-side-plus">+</span>
            </button>
          </aside>
        </div>
      </div>
    </div>
  );
};
