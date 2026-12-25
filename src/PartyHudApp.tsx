import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import OBR, { isImage, Item } from "@owlbear-rodeo/sdk";
import {
  isDaggerheartStats,
  normalizeStats,
  PARTY_HUD_POPOVER_ID,
  STATS_METADATA_KEY,
  TrackedCharacter,
} from "./types";
import {
  closePartyHudPopover,
  repositionPartyHudPopover,
  writePartyHudState,
} from "./utils/partyHud";
import { readOrderFromMetadata } from "./utils/obrHelpers";
import { watchViewportChanges } from "./utils/viewportWatcher";
import {
  ArmorIcon,
  EvasionIcon,
  HeartIcon,
  HopeIcon,
  StressIcon,
} from "./components/Icons";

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

export const PartyHudApp: React.FC = () => {
  const [pcs, setPcs] = useState<TrackedCharacter[]>([]);
  const [sceneOrder, setSceneOrder] = useState<string[]>([]);
  const [rawItems, setRawItems] = useState<Item[]>([]);
  const [chromaBg, setChromaBg] = useState(false);
  const [showEvasion, setShowEvasion] = useState(false);
  const [obrReady, setObrReady] = useState(false);

  const shellRef = useRef<HTMLDivElement | null>(null);
  const lastHeightRef = useRef<number>(220);
  const viewportHeightRef = useRef<number>(900);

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
      try {
        viewportHeightRef.current = await OBR.viewport.getHeight();
      } catch {
        // Fallback
      }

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
        viewportHeightRef.current = vh;
        void repositionPartyHudPopover(vw, vh, lastHeightRef.current);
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

  // Dynamically size popover height to fit all PCs cleanly with zero scrolling
  useLayoutEffect(() => {
    if (!obrReady || !shellRef.current) return;
    const syncHeight = () => {
      if (!shellRef.current) return;
      const measured = Math.ceil(shellRef.current.scrollHeight) + 6;
      const maxAllowed = Math.max(140, viewportHeightRef.current - 36);
      const next = Math.max(96, Math.min(maxAllowed, measured));
      if (Math.abs(next - lastHeightRef.current) > 2) {
        lastHeightRef.current = next;
        void OBR.popover.setHeight(PARTY_HUD_POPOVER_ID, next).catch(() => {});
      }
    };
    syncHeight();
    const ro =
      typeof ResizeObserver !== "undefined"
        ? new ResizeObserver(syncHeight)
        : null;
    ro?.observe(shellRef.current);
    return () => ro?.disconnect();
  }, [obrReady, pcs.length, chromaBg, showEvasion]);

  return (
    <div
      ref={shellRef}
      className={`party-hud-shell ${chromaBg ? "is-chroma" : ""}`}
    >
      <div className="party-hud-header">
        <span className="party-hud-title">PARTY</span>
        <div className="party-hud-controls">
          <button
            type="button"
            className={`party-hud-btn ${showEvasion ? "active" : ""}`}
            title="Show / Hide Evasion"
            onClick={() => setShowEvasion((v) => !v)}
          >
            EVA
          </button>
          <button
            type="button"
            className={`party-hud-btn ${chromaBg ? "active-chroma" : ""}`}
            title="Toggle Chroma Green background for OBS transparency"
            onClick={() => setChromaBg((v) => !v)}
          >
            OBS
          </button>
          <button
            type="button"
            className="party-hud-btn"
            title="Close Party HUD"
            onClick={() => void closePartyHudPopover()}
          >
            ×
          </button>
        </div>
      </div>

      {pcs.length === 0 ? (
        <div className="party-hud-empty">No PCs tracked in scene yet.</div>
      ) : (
        <div className="party-hud-list">
          {pcs.map((pc) => {
            const { stats } = pc;
            const hpPct =
              stats.hp.max > 0
                ? Math.max(0, Math.min(100, (stats.hp.current / stats.hp.max) * 100))
                : 0;
            return (
              <div key={pc.tokenId} className="party-hud-row">
                <img
                  src={pc.imageUrl}
                  alt={stats.name}
                  className="party-hud-avatar"
                />
                <div className="party-hud-info">
                  <div className="party-hud-name-line">
                    <span className="party-hud-name" title={stats.name}>
                      {stats.name}
                    </span>
                    {showEvasion && (
                      <span className="party-hud-eva" title="Evasion">
                        <EvasionIcon size={10} />
                        {stats.evasionOrDifficulty}
                      </span>
                    )}
                  </div>

                  <div className="party-hud-hp-bar-wrap">
                    <div className="party-hud-hp-track">
                      <div
                        className="party-hud-hp-fill"
                        style={{ width: `${hpPct}%` }}
                      />
                    </div>
                  </div>

                  <div className="party-hud-stats-line">
                    <span className="ph-stat hp" title="Hit Points">
                      <HeartIcon size={11} />
                      <span>
                        {stats.hp.current}/{stats.hp.max}
                      </span>
                    </span>
                    <span className="ph-stat stress" title="Stress">
                      <StressIcon size={11} />
                      <span>
                        {stats.stress.current}/{stats.stress.max}
                      </span>
                    </span>
                    <span className="ph-stat armor" title="Armor">
                      <ArmorIcon size={11} />
                      <span>
                        {stats.armor.current}/{stats.armor.max}
                      </span>
                    </span>
                    <span className="ph-stat hope" title="Hope">
                      <HopeIcon size={11} />
                      <span>
                        {stats.hope.current}/{stats.hope.max}
                      </span>
                    </span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
