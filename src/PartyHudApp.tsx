import React, { Suspense, useEffect, useRef, useState } from "react";
import OBR, { isImage, Item } from "@owlbear-rodeo/sdk";
import {
  isDaggerheartStats,
  normalizeStats,
  PORTRAIT_UPDATE_CHANNEL,
  STATS_METADATA_KEY,
  TrackedCharacter,
} from "./types";
import {
  closePartyHudPopover,
  getSavedPartyHudColSide,
  getSavedPartyHudLayout,
  getSavedPartyHudShowDice,
  getSavedPartyHudShowStats,
  openPortraitEditorPopover,
  PartyHudColSide,
  PartyHudLayout,
  repositionPartyHudPopover,
  savePartyHudColSide,
  savePartyHudLayout,
  savePartyHudShowDice,
  savePartyHudShowStats,
  writePartyHudState,
} from "./utils/partyHud";

const LazyPartyHudDiceSlot = React.lazy(
  () => import("./components/PartyHudDiceSlot")
);
import {
  readOrderFromMetadata,
  updateCharacterStats,
} from "./utils/obrHelpers";
import {
  computePortraitRect,
  getCharacterPortraitKey,
  loadAllPortraitTransforms,
  loadPortraitBlobForCharacter,
  normalizePortraitTransform,
  PORTRAIT_TRANSFORMS_KEY,
  PortraitTransform,
  resolvePortraitTransform,
} from "./utils/portraitStore";
import { watchViewportChanges } from "./utils/viewportWatcher";
import {
  ArmorIcon,
  EvasionIcon,
  HopeIcon,
  StressIcon,
} from "./components/Icons";

type PoolKey = "hp" | "stress" | "armor" | "hope";

function extractPcs(items: Item[], order: string[]): TrackedCharacter[] {
  const orderMap = new Map<string, number>();
  order.forEach((id, idx) => orderMap.set(id, idx));

  const list: TrackedCharacter[] = [];
  for (const item of items) {
    if (!isImage(item)) continue;
    const raw = item.metadata?.[STATS_METADATA_KEY];
    if (!isDaggerheartStats(raw)) continue;
    const stats = normalizeStats(raw);
    if (stats.type !== "pc") continue;
    list.push({
      tokenId: item.id,
      imageUrl: item.image.url,
      tokenVisible: item.visible,
      stats,
    });
  }

  list.sort((a, b) => {
    const aIdx = orderMap.get(a.tokenId);
    const bIdx = orderMap.get(b.tokenId);
    if (aIdx !== undefined && bIdx !== undefined) return aIdx - bIdx;
    if (aIdx !== undefined) return -1;
    if (bIdx !== undefined) return 1;
    return a.stats.name.localeCompare(b.stats.name, "en");
  });

  return list;
}

const CornerFiligree: React.FC = () => (
  <svg viewBox="0 0 28 28" width="22" height="22" aria-hidden="true">
    <path
      d="M 1 24 L 1 1 L 24 1"
      fill="none"
      stroke="#f6e09e"
      strokeWidth="2.1"
      strokeLinecap="square"
    />
    <path d="M 1 13 L 13 1" fill="none" stroke="#c99b42" strokeWidth="1.4" />
    <path
      d="M 6.5 18.5 L 6.5 6.5 L 18.5 6.5"
      fill="none"
      stroke="#ebd086"
      strokeWidth="1.2"
    />
    <polygon points="5,5 9.5,5 5,9.5" fill="#fff5d1" />
  </svg>
);

interface FullFramePortraitProps {
  src: string;
  alt: string;
  transform: PortraitTransform;
}

/**
 * Renders the full-resolution character artwork across 100% of the ornate frame
 * using the exact same normalized OBS transform math as PortraitEditorApp.
 */
const FullFramePortrait: React.FC<FullFramePortraitProps> = ({
  src,
  alt,
  transform,
}) => {
  const boxRef = useRef<HTMLDivElement | null>(null);
  const [frameSize, setFrameSize] = useState<{ w: number; h: number }>({
    w: 220,
    h: 220,
  });
  const [natSize, setNatSize] = useState<{ w: number; h: number }>({
    w: 512,
    h: 512,
  });

  useEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    const sync = () => {
      const r = el.getBoundingClientRect();
      if (r.width > 10 && r.height > 10) {
        setFrameSize({ w: r.width, h: r.height });
      }
    };
    sync();
    const ro =
      typeof ResizeObserver !== "undefined" ? new ResizeObserver(sync) : null;
    ro?.observe(el);
    return () => ro?.disconnect();
  }, []);

  const rect = computePortraitRect(
    frameSize.w,
    frameSize.h,
    natSize.w,
    natSize.h,
    transform
  );

  const clipCss = `inset(${transform.cropTop * 100}% ${
    transform.cropRight * 100
  }% ${transform.cropBottom * 100}% ${transform.cropLeft * 100}%)`;

  return (
    <div ref={boxRef} className="stream-portrait-canvas">
      <img
        src={src}
        alt={alt}
        draggable={false}
        onLoad={(e) => {
          const im = e.currentTarget;
          if (im.naturalWidth > 0 && im.naturalHeight > 0) {
            setNatSize({ w: im.naturalWidth, h: im.naturalHeight });
          }
        }}
        style={{
          position: "absolute",
          left: `${rect.left}px`,
          top: `${rect.top}px`,
          width: `${rect.drawW}px`,
          height: `${rect.drawH}px`,
          clipPath: clipCss,
          pointerEvents: "none",
          userSelect: "none",
        }}
      />
    </div>
  );
};

export const PartyHudApp: React.FC = () => {
  const [pcs, setPcs] = useState<TrackedCharacter[]>([]);
  const [sceneOrder, setSceneOrder] = useState<string[]>([]);
  const [rawItems, setRawItems] = useState<Item[]>([]);
  const [obrReady, setObrReady] = useState(false);

  const [layout, setLayout] = useState<PartyHudLayout>(getSavedPartyHudLayout);
  const [colSide, setColSide] = useState<PartyHudColSide>(
    getSavedPartyHudColSide
  );
  const [showStats, setShowStats] = useState<boolean>(
    getSavedPartyHudShowStats
  );
  const [showDice, setShowDice] = useState<boolean>(getSavedPartyHudShowDice);
  const [chromaBg, setChromaBg] = useState(false);
  const [showEvasion, setShowEvasion] = useState(false);

  const [transforms, setTransforms] = useState<
    Record<string, PortraitTransform>
  >(loadAllPortraitTransforms);
  const [blobUrls, setBlobUrls] = useState<Record<string, string>>({});
  const blobUrlsRef = useRef<Record<string, string>>({});

  const firstFrameRef = useRef<HTMLDivElement | null>(null);
  const layoutRef = useRef(layout);
  layoutRef.current = layout;
  const colSideRef = useRef(colSide);
  colSideRef.current = colSide;
  const slotCountRef = useRef(5);
  slotCountRef.current = Math.max(1, pcs.length + (showDice ? 1 : 0));

  useEffect(() => {
    setPcs(extractPcs(rawItems, sceneOrder));
  }, [rawItems, sceneOrder]);

  // Helper to reload a single PC's full-resolution custom image from IndexedDB (cross-scene by name!)
  const reloadBlobForPc = async (
    storageKey: string,
    characterName: string,
    tokenId: string,
    hasCustom: boolean
  ): Promise<void> => {
    const prevUrl = blobUrlsRef.current[storageKey];
    if (!hasCustom) {
      if (prevUrl) {
        URL.revokeObjectURL(prevUrl);
        delete blobUrlsRef.current[storageKey];
        setBlobUrls({ ...blobUrlsRef.current });
      }
      return;
    }

    const blob = await loadPortraitBlobForCharacter(characterName, tokenId);
    if (!blob) {
      if (prevUrl) {
        URL.revokeObjectURL(prevUrl);
        delete blobUrlsRef.current[storageKey];
        setBlobUrls({ ...blobUrlsRef.current });
      }
      return;
    }

    const nextUrl = URL.createObjectURL(blob);
    if (prevUrl) URL.revokeObjectURL(prevUrl);
    blobUrlsRef.current[storageKey] = nextUrl;
    setBlobUrls({ ...blobUrlsRef.current });
  };

  // Initial load of custom blobs for all tracked PCs (automatically matches across scenes by character name)
  useEffect(() => {
    for (const pc of pcs) {
      const nameKey = getCharacterPortraitKey(pc.stats.name, pc.tokenId);
      const { transform } = resolvePortraitTransform(
        transforms,
        pc.stats.name,
        pc.tokenId
      );
      if (transform.hasCustomImage && !blobUrlsRef.current[nameKey]) {
        void reloadBlobForPc(nameKey, pc.stats.name, pc.tokenId, true);
      }
    }
  }, [pcs, transforms]);

  useEffect(() => {
    let unsubItems: (() => void) | null = null;
    let unsubMeta: (() => void) | null = null;
    let unsubReady: (() => void) | null = null;
    let unsubViewport: (() => void) | null = null;
    let unsubPortrait: (() => void) | null = null;

    writePartyHudState("open");

    OBR.onReady(async () => {
      writePartyHudState("open");

      const loadAll = async () => {
        const [items, meta] = await Promise.all([
          OBR.scene.items.getItems(),
          OBR.scene.getMetadata(),
        ]);
        setRawItems(items);
        setSceneOrder(readOrderFromMetadata(meta));
      };

      if (await OBR.scene.isReady()) {
        await loadAll();
      }

      unsubReady = OBR.scene.onReadyChange(async (ready) => {
        if (ready) {
          await loadAll();
        } else {
          setRawItems([]);
          setSceneOrder([]);
        }
      });

      unsubItems = OBR.scene.items.onChange((items) => setRawItems(items));
      unsubMeta = OBR.scene.onMetadataChange((meta) =>
        setSceneOrder(readOrderFromMetadata(meta))
      );

      unsubViewport = watchViewportChanges((vw, vh) => {
        void repositionPartyHudPopover(
          vw,
          vh,
          layoutRef.current,
          colSideRef.current,
          slotCountRef.current
        );
      });

      // Live real-time updates from the big center OBS Portrait Editor
      unsubPortrait = OBR.broadcast.onMessage(
        PORTRAIT_UPDATE_CHANNEL,
        (event) => {
          const data = event.data as
            | {
                storageKey?: string;
                legacyTokenId?: string;
                transform?: Partial<PortraitTransform>;
                imageChanged?: boolean;
              }
            | undefined;
          if (!data || typeof data.storageKey !== "string") return;
          const key = data.storageKey;
          const clean = normalizePortraitTransform(data.transform);
          setTransforms((prev) => {
            const next = { ...prev, [key]: clean };
            if (data.legacyTokenId && data.legacyTokenId !== key) {
              delete next[data.legacyTokenId];
            }
            return next;
          });
          if (data.imageChanged) {
            const nameGuess = key.startsWith("name:") ? key.slice(5) : "";
            void reloadBlobForPc(
              key,
              nameGuess,
              data.legacyTokenId || key,
              clean.hasCustomImage
            );
          }
        }
      );

      setObrReady(true);
    });

    const onStorage = (e: StorageEvent) => {
      if (e.key === PORTRAIT_TRANSFORMS_KEY) {
        setTransforms(loadAllPortraitTransforms());
      }
    };
    const handleUnload = () => {
      writePartyHudState("closed");
    };

    window.addEventListener("storage", onStorage);
    window.addEventListener("beforeunload", handleUnload);

    return () => {
      unsubItems?.();
      unsubMeta?.();
      unsubReady?.();
      unsubViewport?.();
      unsubPortrait?.();
      window.removeEventListener("storage", onStorage);
      window.removeEventListener("beforeunload", handleUnload);
      for (const u of Object.values(blobUrlsRef.current)) {
        URL.revokeObjectURL(u);
      }
      blobUrlsRef.current = {};
      writePartyHudState("closed");
    };
  }, []);

  // Re-anchor & resize cleanly whenever layout, side, PC count, or Dice slot changes
  useEffect(() => {
    if (!obrReady) return;
    void (async () => {
      try {
        const [vw, vh] = await Promise.all([
          OBR.viewport.getWidth(),
          OBR.viewport.getHeight(),
        ]);
        await repositionPartyHudPopover(
          vw,
          vh,
          layout,
          colSide,
          Math.max(1, pcs.length + (showDice ? 1 : 0))
        );
      } catch {
        // Ignore
      }
    })();
  }, [obrReady, layout, colSide, pcs.length, showDice]);

  const adjustPool = (tokenId: string, poolKey: PoolKey, delta: number) => {
    void updateCharacterStats(tokenId, (prev) => {
      const pool = prev[poolKey];
      const nextCurrent = Math.max(0, Math.min(pool.max, pool.current + delta));
      if (nextCurrent === pool.current) return prev;
      return {
        ...prev,
        [poolKey]: { ...pool, current: nextCurrent },
      };
    });
  };

  const handleOpenEditor = (tokenId?: string) => {
    const targetId = tokenId || pcs[0]?.tokenId;
    if (!targetId) return;
    let ar = layout === "row" ? 0.96 : 1.32;
    if (firstFrameRef.current) {
      const r = firstFrameRef.current.getBoundingClientRect();
      if (r.width > 20 && r.height > 20) {
        ar = r.width / r.height;
      }
    }
    void openPortraitEditorPopover(targetId, ar);
  };

  const handleToggleLayout = () => {
    const next: PartyHudLayout = layout === "row" ? "col" : "row";
    setLayout(next);
    savePartyHudLayout(next);
  };

  const handleToggleColSide = () => {
    const next: PartyHudColSide = colSide === "right" ? "left" : "right";
    setColSide(next);
    savePartyHudColSide(next);
  };

  const handleToggleStats = () => {
    setShowStats((prev) => {
      const next = !prev;
      savePartyHudShowStats(next);
      return next;
    });
  };

  const handleToggleDice = () => {
    setShowDice((prev) => {
      const next = !prev;
      savePartyHudShowDice(next);
      return next;
    });
  };

  const totalSlots = pcs.length + (showDice ? 1 : 0);
  const cornerFiligreeSet = (
    <>
      <span className="sh-corner tl">
        <CornerFiligree />
      </span>
      <span className="sh-corner tr">
        <CornerFiligree />
      </span>
      <span className="sh-corner bl">
        <CornerFiligree />
      </span>
      <span className="sh-corner br">
        <CornerFiligree />
      </span>
    </>
  );

  return (
    <div
      className={`stream-hud-root is-${layout} ${chromaBg ? "is-chroma" : ""}`}
    >
      {/* Top hover-only control toolbar (sits outside frames; fits cleanly in both Row and Col!) */}
      <div className="stream-hud-toolbar">
        <button
          type="button"
          className="sh-btn"
          title={
            layout === "row"
              ? "Switch to Vertical Column"
              : "Switch to Horizontal Row"
          }
          onClick={handleToggleLayout}
        >
          {layout === "row" ? "⇄ Col" : "⇄ Row"}
        </button>

        {layout === "col" && (
          <button
            type="button"
            className="sh-btn"
            title="Pin Vertical HUD to Left or Right edge"
            onClick={handleToggleColSide}
          >
            {colSide === "right" ? "Right" : "Left"}
          </button>
        )}

        <button
          type="button"
          className={`sh-btn ${showStats ? "is-active" : ""}`}
          title="Show / Hide HP, Armor, Stress & Hope bars (keeps character names)"
          onClick={handleToggleStats}
        >
          Stats
        </button>

        <button
          type="button"
          className={`sh-btn ${showDice ? "is-active" : ""}`}
          title="Show / Hide compact live 3D Dice Mirror slot"
          onClick={handleToggleDice}
        >
          Dice
        </button>

        {showStats && (
          <button
            type="button"
            className={`sh-btn ${showEvasion ? "is-active" : ""}`}
            title="Show / Hide Evasion badge"
            onClick={() => setShowEvasion((v) => !v)}
          >
            EVA
          </button>
        )}

        <button
          type="button"
          className={`sh-btn ${chromaBg ? "is-chroma-active" : ""}`}
          title="Toggle Chroma Green outer background for OBS"
          onClick={() => setChromaBg((v) => !v)}
        >
          OBS
        </button>

        <button
          type="button"
          className="sh-btn sh-close"
          title="Close Party HUD"
          onClick={() => void closePartyHudPopover()}
        >
          ×
        </button>
      </div>

      {/* Ornate Velutan-style seamlessly joined outer housing */}
      <div className="stream-hud-housing">
        <div className="stream-hud-top-rail" />

        {totalSlots === 0 ? (
          <div className="stream-hud-empty">
            No tracked PCs in scene yet. Add PC tokens to Tracker to display
            them here.
          </div>
        ) : (
          <div
            className="stream-hud-grid"
            style={
              layout === "row"
                ? {
                    gridTemplateColumns: `repeat(${totalSlots}, minmax(0, 1fr))`,
                  }
                : {
                    gridTemplateRows: `repeat(${totalSlots}, minmax(0, 1fr))`,
                  }
            }
          >
            {pcs.map((pc, idx) => {
              const { stats } = pc;
              const nameKey = getCharacterPortraitKey(stats.name, pc.tokenId);
              const { transform } = resolvePortraitTransform(
                transforms,
                stats.name,
                pc.tokenId
              );
              const imgSrc =
                transform.hasCustomImage && blobUrls[nameKey]
                  ? blobUrls[nameKey]
                  : pc.imageUrl;
              const hpPct =
                stats.hp.max > 0
                  ? Math.max(
                      0,
                      Math.min(100, (stats.hp.current / stats.hp.max) * 100)
                    )
                  : 0;

              return (
                <div
                  key={pc.tokenId}
                  ref={idx === 0 ? firstFrameRef : undefined}
                  className={`stream-pc-frame ${
                    showStats ? "" : "is-stats-hidden"
                  }`}
                >
                  {/* Seamless metallic divider pillar between adjacent frames */}
                  {idx > 0 && (
                    <>
                      <div className="stream-divider-bar" />
                      <div className="stream-divider-gem a" />
                      <div className="stream-divider-gem b" />
                    </>
                  )}

                  {/* Full-frame lossless character portrait (spans 100% behind translucent bottom stats!) */}
                  <FullFramePortrait
                    src={imgSrc}
                    alt={stats.name}
                    transform={transform}
                  />

                  {/* Soft translucent dark vignette fading smoothly into portrait */}
                  <div className="stream-pc-scrim" />

                  {/* Inner ornate gold filigree & 4 corner flourishes */}
                  <div className="stream-pc-filigree">{cornerFiligreeSet}</div>

                  {/* Quick hover edit shortcut per PC */}
                  <button
                    type="button"
                    className="stream-pc-edit-pill"
                    title={`Edit ${stats.name}'s Portrait`}
                    onClick={() => handleOpenEditor(pc.tokenId)}
                  >
                    ✎
                  </button>

                  {/* Optional Evasion badge top-right (only when Stats are visible) */}
                  {showStats && showEvasion && (
                    <div className="stream-eva-badge" title="Evasion">
                      <EvasionIcon size={10} />
                      <span>{stats.evasionOrDifficulty}</span>
                    </div>
                  )}

                  {/* Sleek Translucent Bottom Overlay: Name (-> HP Bar -> Armor / Stress / Hope when Stats ON) */}
                  <div className="stream-pc-overlay-footer">
                    <div className="stream-pc-name" title={stats.name}>
                      {stats.name}
                    </div>

                    {showStats && (
                      <>
                        {/* Sleek HP Bar (Left click -1, Right click +1) */}
                        <button
                          type="button"
                          className="stream-hp-bar-btn"
                          title="HP — Left click: -1 · Right click: +1"
                          onClick={(e) => {
                            e.preventDefault();
                            adjustPool(pc.tokenId, "hp", -1);
                          }}
                          onContextMenu={(e) => {
                            e.preventDefault();
                            adjustPool(pc.tokenId, "hp", +1);
                          }}
                        >
                          <span
                            className="stream-hp-fill"
                            style={{ width: `${hpPct}%` }}
                          />
                          <span className="stream-hp-text">
                            {stats.hp.current} / {stats.hp.max}
                          </span>
                        </button>

                        {/* Single translucent row: Armor · Stress · Hope */}
                        <div className="stream-res-row">
                          <button
                            type="button"
                            className="stream-res-pill armor"
                            title="Armor — Left click: -1 · Right click: +1"
                            onClick={(e) => {
                              e.preventDefault();
                              adjustPool(pc.tokenId, "armor", -1);
                            }}
                            onContextMenu={(e) => {
                              e.preventDefault();
                              adjustPool(pc.tokenId, "armor", +1);
                            }}
                          >
                            <ArmorIcon size={10} />
                            <span>
                              {stats.armor.current}/{stats.armor.max}
                            </span>
                          </button>

                          <button
                            type="button"
                            className="stream-res-pill stress"
                            title="Stress — Left click: -1 · Right click: +1"
                            onClick={(e) => {
                              e.preventDefault();
                              adjustPool(pc.tokenId, "stress", -1);
                            }}
                            onContextMenu={(e) => {
                              e.preventDefault();
                              adjustPool(pc.tokenId, "stress", +1);
                            }}
                          >
                            <StressIcon size={10} />
                            <span>
                              {stats.stress.current}/{stats.stress.max}
                            </span>
                          </button>

                          <button
                            type="button"
                            className="stream-res-pill hope"
                            title="Hope — Left click: -1 · Right click: +1"
                            onClick={(e) => {
                              e.preventDefault();
                              adjustPool(pc.tokenId, "hope", -1);
                            }}
                            onContextMenu={(e) => {
                              e.preventDefault();
                              adjustPool(pc.tokenId, "hope", +1);
                            }}
                          >
                            <HopeIcon size={10} />
                            <span>
                              {stats.hope.current}/{stats.hope.max}
                            </span>
                          </button>
                        </div>
                      </>
                    )}
                  </div>
                </div>
              );
            })}

            {showDice && (
              <Suspense
                fallback={
                  <div className="stream-pc-frame stream-dice-frame">
                    {pcs.length > 0 && (
                      <>
                        <div className="stream-divider-bar" />
                        <div className="stream-divider-gem a" />
                        <div className="stream-divider-gem b" />
                      </>
                    )}
                    <div className="stream-dice-felt" />
                    <div className="stream-pc-filigree">
                      {cornerFiligreeSet}
                    </div>
                  </div>
                }
              >
                <LazyPartyHudDiceSlot
                  showDivider={pcs.length > 0}
                  cornerFiligree={cornerFiligreeSet}
                />
              </Suspense>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
