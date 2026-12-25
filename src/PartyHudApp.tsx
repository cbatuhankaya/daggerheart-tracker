import React, { useEffect, useRef, useState } from "react";
import OBR, { isImage, Item } from "@owlbear-rodeo/sdk";
import {
  isDaggerheartStats,
  normalizeStats,
  STATS_METADATA_KEY,
  TrackedCharacter,
} from "./types";
import {
  closePartyHudPopover,
  getSavedPartyHudColSide,
  getSavedPartyHudLayout,
  PartyHudColSide,
  PartyHudLayout,
  repositionPartyHudPopover,
  savePartyHudColSide,
  savePartyHudLayout,
  writePartyHudState,
} from "./utils/partyHud";
import {
  readOrderFromMetadata,
  updateCharacterStats,
} from "./utils/obrHelpers";
import { watchViewportChanges } from "./utils/viewportWatcher";
import {
  ArmorIcon,
  EvasionIcon,
  HopeIcon,
  StressIcon,
} from "./components/Icons";

type PoolKey = "hp" | "stress" | "armor" | "hope";

interface PortraitCropConfig {
  dataUrl?: string;
  x: number; // pixel offset from center (-400..400)
  y: number; // pixel offset from center (-400..400)
  zoom: number; // scale multiplier (0.35..4.0)
}

const PORTRAIT_CONFIGS_KEY = "com.daggerheart.tracker/hud-portraits-v2";

function loadPortraitConfigs(): Record<string, PortraitCropConfig> {
  try {
    const raw = localStorage.getItem(PORTRAIT_CONFIGS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

function savePortraitConfigs(
  configs: Record<string, PortraitCropConfig>
): void {
  try {
    localStorage.setItem(PORTRAIT_CONFIGS_KEY, JSON.stringify(configs));
  } catch {
    // Ignore storage quota errors
  }
}

/**
 * Compresses an uploaded image file to a crisp WebP data URL (max 560px)
 * so 5+ custom portraits fit comfortably inside localStorage.
 */
async function compressPortraitFile(file: File): Promise<string | null> {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onerror = () => resolve(null);
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => resolve(null);
      img.onload = () => {
        const maxDim = 560;
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          resolve(null);
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        try {
          const webp = canvas.toDataURL("image/webp", 0.84);
          resolve(webp);
        } catch {
          resolve(canvas.toDataURL("image/jpeg", 0.84));
        }
      };
      img.src = String(reader.result || "");
    };
    reader.readAsDataURL(file);
  });
}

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

export const PartyHudApp: React.FC = () => {
  const [pcs, setPcs] = useState<TrackedCharacter[]>([]);
  const [sceneOrder, setSceneOrder] = useState<string[]>([]);
  const [rawItems, setRawItems] = useState<Item[]>([]);
  const [obrReady, setObrReady] = useState(false);

  const [layout, setLayout] = useState<PartyHudLayout>(getSavedPartyHudLayout);
  const [colSide, setColSide] = useState<PartyHudColSide>(
    getSavedPartyHudColSide
  );
  const [editMode, setEditMode] = useState(false);
  const [chromaBg, setChromaBg] = useState(false);
  const [showEvasion, setShowEvasion] = useState(false);

  const [portraits, setPortraits] =
    useState<Record<string, PortraitCropConfig>>(loadPortraitConfigs);
  const [imgOrient, setImgOrient] = useState<
    Record<string, "tall" | "wide">
  >({});
  const [dragFileTokenId, setDragFileTokenId] = useState<string | null>(null);

  const layoutRef = useRef(layout);
  layoutRef.current = layout;
  const colSideRef = useRef(colSide);
  colSideRef.current = colSide;
  const pcCountRef = useRef(5);
  pcCountRef.current = Math.max(1, pcs.length);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const uploadTargetTokenRef = useRef<string | null>(null);

  // Active pointer pan state while editing portrait crop
  const panStateRef = useRef<{
    tokenId: string;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
    pointerId: number;
    el: HTMLElement;
  } | null>(null);

  useEffect(() => {
    setPcs(extractPcs(rawItems, sceneOrder));
  }, [rawItems, sceneOrder]);

  useEffect(() => {
    let unsubItems: (() => void) | null = null;
    let unsubMeta: (() => void) | null = null;
    let unsubReady: (() => void) | null = null;
    let unsubViewport: (() => void) | null = null;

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

      unsubItems = OBR.scene.items.onChange((items) => {
        setRawItems(items);
      });

      unsubMeta = OBR.scene.onMetadataChange((meta) => {
        setSceneOrder(readOrderFromMetadata(meta));
      });

      unsubViewport = watchViewportChanges((vw, vh) => {
        void repositionPartyHudPopover(
          vw,
          vh,
          layoutRef.current,
          colSideRef.current,
          pcCountRef.current
        );
      });

      setObrReady(true);
    });

    const handleUnload = () => {
      writePartyHudState("closed");
    };
    window.addEventListener("beforeunload", handleUnload);

    return () => {
      unsubItems?.();
      unsubMeta?.();
      unsubReady?.();
      unsubViewport?.();
      window.removeEventListener("beforeunload", handleUnload);
      writePartyHudState("closed");
    };
  }, []);

  // Re-anchor & resize cleanly whenever layout, side, or PC count changes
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
          Math.max(1, pcs.length)
        );
      } catch {
        // Ignore
      }
    })();
  }, [obrReady, layout, colSide, pcs.length]);

  // Global pointer pan handlers for Edit Portraits mode (1:1 pixel dragging)
  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      const pan = panStateRef.current;
      if (!pan || e.pointerId !== pan.pointerId) return;
      const nextX = Math.max(
        -500,
        Math.min(500, Math.round(pan.origX + (e.clientX - pan.startX)))
      );
      const nextY = Math.max(
        -500,
        Math.min(500, Math.round(pan.origY + (e.clientY - pan.startY)))
      );

      setPortraits((prev) => {
        const cur = prev[pan.tokenId] ?? { x: 0, y: 0, zoom: 1 };
        const updated = {
          ...prev,
          [pan.tokenId]: { ...cur, x: nextX, y: nextY },
        };
        savePortraitConfigs(updated);
        return updated;
      });
    };

    const onUp = (e: PointerEvent) => {
      const pan = panStateRef.current;
      if (!pan || e.pointerId !== pan.pointerId) return;
      try {
        if (pan.el.hasPointerCapture(pan.pointerId)) {
          pan.el.releasePointerCapture(pan.pointerId);
        }
      } catch {
        // Ignore
      }
      panStateRef.current = null;
    };

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
    };
  }, []);

  const updatePortrait = (
    tokenId: string,
    patch: Partial<PortraitCropConfig>
  ) => {
    setPortraits((prev) => {
      const cur = prev[tokenId] ?? { x: 0, y: 0, zoom: 1 };
      const next = { ...prev, [tokenId]: { ...cur, ...patch } };
      savePortraitConfigs(next);
      return next;
    });
  };

  const resetPortrait = (tokenId: string) => {
    setPortraits((prev) => {
      const next = { ...prev };
      delete next[tokenId];
      savePortraitConfigs(next);
      return next;
    });
  };

  const handleUploadFile = async (tokenId: string, file: File) => {
    if (!file.type.startsWith("image/")) return;
    const dataUrl = await compressPortraitFile(file);
    if (!dataUrl) return;
    updatePortrait(tokenId, { dataUrl, x: 0, y: 0, zoom: 1 });
  };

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

  const pcCount = Math.max(1, pcs.length);

  return (
    <div
      className={`stream-hud-root is-${layout} ${chromaBg ? "is-chroma" : ""} ${
        editMode ? "is-editing" : ""
      }`}
    >
      {/* Hidden file input for clicking "Image" on any PC frame */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        style={{ display: "none" }}
        onChange={(e) => {
          const file = e.target.files?.[0];
          const tid = uploadTargetTokenRef.current;
          e.target.value = "";
          if (file && tid) {
            void handleUploadFile(tid, file);
          }
        }}
      />

      {/* Subtle hover-only control pill (fades completely out when not hovering so OBS stays spotless!) */}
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
          {layout === "row" ? "Row ⇄ Col" : "Col ⇄ Row"}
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
          className={`sh-btn ${editMode ? "is-edit-active" : ""}`}
          title="Drag & Scroll-Zoom portraits, or drop custom images"
          onClick={() => setEditMode((v) => !v)}
        >
          {editMode ? "Done" : "Edit Portraits"}
        </button>

        <button
          type="button"
          className={`sh-btn ${showEvasion ? "is-active" : ""}`}
          title="Show / Hide Evasion badge"
          onClick={() => setShowEvasion((v) => !v)}
        >
          EVA
        </button>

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

        {pcs.length === 0 ? (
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
                    gridTemplateColumns: `repeat(${pcCount}, minmax(0, 1fr))`,
                  }
                : {
                    gridTemplateRows: `repeat(${pcCount}, minmax(0, 1fr))`,
                  }
            }
          >
            {pcs.map((pc, idx) => {
              const { stats } = pc;
              const crop = portraits[pc.tokenId] ?? { x: 0, y: 0, zoom: 1 };
              const imgSrc = crop.dataUrl || pc.imageUrl;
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
                  className={`stream-pc-frame ${
                    dragFileTokenId === pc.tokenId ? "is-file-over" : ""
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

                  {/* TOP DEDICATED PORTRAIT VIEWPORT (100% unobstructed; full uncropped image pans smoothly inside!) */}
                  <div
                    className="stream-portrait-viewport"
                    onDragOver={(e) => {
                      if (!editMode) return;
                      e.preventDefault();
                      setDragFileTokenId(pc.tokenId);
                    }}
                    onDragLeave={() => {
                      if (dragFileTokenId === pc.tokenId) {
                        setDragFileTokenId(null);
                      }
                    }}
                    onDrop={(e) => {
                      if (!editMode) return;
                      e.preventDefault();
                      setDragFileTokenId(null);
                      const file = e.dataTransfer.files?.[0];
                      if (file) {
                        void handleUploadFile(pc.tokenId, file);
                      }
                    }}
                    onWheel={(e) => {
                      if (!editMode) return;
                      e.preventDefault();
                      const step = e.deltaY < 0 ? 0.08 : -0.08;
                      const nextZoom = Math.max(
                        0.35,
                        Math.min(4.0, Number((crop.zoom + step).toFixed(2)))
                      );
                      updatePortrait(pc.tokenId, { zoom: nextZoom });
                    }}
                    onPointerDown={(e) => {
                      if (!editMode || e.button !== 0) return;
                      try {
                        e.currentTarget.setPointerCapture(e.pointerId);
                      } catch {
                        // Ignore
                      }
                      panStateRef.current = {
                        tokenId: pc.tokenId,
                        startX: e.clientX,
                        startY: e.clientY,
                        origX: crop.x,
                        origY: crop.y,
                        pointerId: e.pointerId,
                        el: e.currentTarget,
                      };
                    }}
                  >
                    <img
                      src={imgSrc}
                      alt={stats.name}
                      draggable={false}
                      className={`stream-pc-portrait is-${
                        imgOrient[pc.tokenId] || "tall"
                      }`}
                      onLoad={(e) => {
                        const im = e.currentTarget;
                        const mode =
                          im.naturalWidth > im.naturalHeight ? "wide" : "tall";
                        setImgOrient((prev) =>
                          prev[pc.tokenId] === mode
                            ? prev
                            : { ...prev, [pc.tokenId]: mode }
                        );
                      }}
                      style={{
                        transform: `translate(calc(-50% + ${crop.x}px), calc(-50% + ${crop.y}px)) scale(${crop.zoom})`,
                      }}
                    />

                    {/* Inner ornate gold filigree & 4 corner flourishes */}
                    <div className="stream-pc-filigree">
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
                    </div>

                    {/* Optional Evasion badge top-right */}
                    {showEvasion && !editMode && (
                      <div className="stream-eva-badge" title="Evasion">
                        <EvasionIcon size={10} />
                        <span>{stats.evasionOrDifficulty}</span>
                      </div>
                    )}
                  </div>

                  {/* DEDICATED BOTTOM PLAQUE (never covers the portrait!) */}
                  <div className="stream-pc-footer">
                    {editMode ? (
                      <div className="stream-footer-edit-row">
                        <span className="stream-pc-name is-compact" title={stats.name}>
                          {stats.name}
                        </span>
                        <div className="stream-edit-btns">
                          <button
                            type="button"
                            className="sh-edit-btn primary"
                            onClick={() => {
                              uploadTargetTokenRef.current = pc.tokenId;
                              fileInputRef.current?.click();
                            }}
                          >
                            Image
                          </button>
                          <button
                            type="button"
                            className="sh-edit-btn"
                            title="Zoom Out"
                            onClick={() =>
                              updatePortrait(pc.tokenId, {
                                zoom: Math.max(
                                  0.35,
                                  Number((crop.zoom - 0.12).toFixed(2))
                                ),
                              })
                            }
                          >
                            −
                          </button>
                          <button
                            type="button"
                            className="sh-edit-btn"
                            title="Zoom In"
                            onClick={() =>
                              updatePortrait(pc.tokenId, {
                                zoom: Math.min(
                                  4.0,
                                  Number((crop.zoom + 0.12).toFixed(2))
                                ),
                              })
                            }
                          >
                            +
                          </button>
                          {(crop.dataUrl ||
                            crop.x !== 0 ||
                            crop.y !== 0 ||
                            crop.zoom !== 1) && (
                            <button
                              type="button"
                              className="sh-edit-btn"
                              onClick={() => resetPortrait(pc.tokenId)}
                            >
                              Reset
                            </button>
                          )}
                        </div>
                        <div className="stream-edit-subhint">
                          Drag portrait · Scroll to zoom · Drop file
                        </div>
                      </div>
                    ) : (
                      <>
                        <div className="stream-pc-name" title={stats.name}>
                          {stats.name}
                        </div>

                        {/* HP Bar (Left click -1, Right click +1) */}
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

                        {/* Resources: Stress, Armor, Hope (Left click -1, Right click +1) */}
                        <div className="stream-res-row">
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
                            <StressIcon size={11} />
                            <span>
                              {stats.stress.current}/{stats.stress.max}
                            </span>
                          </button>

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
                            <ArmorIcon size={11} />
                            <span>
                              {stats.armor.current}/{stats.armor.max}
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
                            <HopeIcon size={11} />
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
          </div>
        )}
      </div>
    </div>
  );
};
