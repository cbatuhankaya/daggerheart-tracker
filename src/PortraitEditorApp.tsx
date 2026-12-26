import React, { useEffect, useMemo, useRef, useState } from "react";
import OBR, { isImage, Item } from "@owlbear-rodeo/sdk";
import {
  isDaggerheartStats,
  normalizeStats,
  STATS_METADATA_KEY,
  TrackedCharacter,
} from "./types";
import { readOrderFromMetadata } from "./utils/obrHelpers";
import { closePortraitEditorPopover } from "./utils/partyHud";
import {
  computePortraitRect,
  DEFAULT_PORTRAIT_TRANSFORM,
  deletePortraitBlob,
  getCharacterPortraitKey,
  loadAllPortraitTransforms,
  loadPortraitBlob,
  loadPortraitBlobForCharacter,
  normalizePortraitTransform,
  PortraitTransform,
  resetPortraitCompletely,
  resolvePortraitTransform,
  savePortraitBlob,
  savePortraitTransform,
} from "./utils/portraitStore";

type HandleId = "move" | "nw" | "n" | "ne" | "e" | "se" | "s" | "sw" | "w";

interface HistorySnapshot {
  transform: PortraitTransform;
  /** Defined only when an action replaced or cleared the custom image blob */
  blob?: Blob | null;
}

interface HistoryStack {
  past: HistorySnapshot[];
  future: HistorySnapshot[];
}

const MAX_UNDO_HISTORY = 50;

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

function readUrlParams() {
  const params = new URLSearchParams(window.location.search);
  const token = params.get("token") || "";
  const arNum = parseFloat(params.get("ar") || "0.95");
  const aspectRatio =
    Number.isFinite(arNum) && arNum > 0.25 && arNum < 4 ? arNum : 0.95;
  return { token, aspectRatio };
}

export const PortraitEditorApp: React.FC = () => {
  const initialParams = useMemo(readUrlParams, []);
  const [pcs, setPcs] = useState<TrackedCharacter[]>([]);
  const [rawItems, setRawItems] = useState<Item[]>([]);
  const [sceneOrder, setSceneOrder] = useState<string[]>([]);
  const [selectedTokenId, setSelectedTokenId] = useState<string>(
    initialParams.token
  );
  const [transforms, setTransforms] = useState<
    Record<string, PortraitTransform>
  >(loadAllPortraitTransforms);

  const [customImgUrl, setCustomImgUrl] = useState<string | null>(null);
  const [imageVersion, setImageVersion] = useState(0);
  const [natSize, setNatSize] = useState<{ w: number; h: number }>({
    w: 512,
    h: 512,
  });
  const [fileDragOver, setFileDragOver] = useState(false);
  const [modKeys, setModKeys] = useState<{ shift: boolean; alt: boolean }>({
    shift: false,
    alt: false,
  });

  const shellRef = useRef<HTMLDivElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [stageBox, setStageBox] = useState<{ w: number; h: number }>({
    w: 680,
    h: 430,
  });

  const historyRef = useRef<Record<string, HistoryStack>>({});
  const [, setHistoryVersion] = useState(0);
  const wheelBurstRef = useRef<{ storageKey: string; timer: number } | null>(
    null
  );

  const dragOpRef = useRef<{
    storageKey: string;
    tokenId: string;
    handle: HandleId;
    startX: number;
    startY: number;
    orig: PortraitTransform;
    origRect: ReturnType<typeof computePortraitRect>;
    frameW: number;
    frameH: number;
    pointerId: number;
    el: HTMLElement;
    didMutate: boolean;
  } | null>(null);

  const handleUndoRef = useRef<() => Promise<void>>(async () => {});
  const handleRedoRef = useRef<() => Promise<void>>(async () => {});

  useEffect(() => {
    setPcs(extractPcs(rawItems, sceneOrder));
  }, [rawItems, sceneOrder]);

  useEffect(() => {
    let unsubItems: (() => void) | null = null;
    let unsubMeta: (() => void) | null = null;

    OBR.onReady(async () => {
      if (await OBR.scene.isReady()) {
        const [items, meta] = await Promise.all([
          OBR.scene.items.getItems(),
          OBR.scene.getMetadata(),
        ]);
        setRawItems(items);
        setSceneOrder(readOrderFromMetadata(meta));
      }

      unsubItems = OBR.scene.items.onChange((items) => setRawItems(items));
      unsubMeta = OBR.scene.onMetadataChange((meta) =>
        setSceneOrder(readOrderFromMetadata(meta))
      );
    });

    shellRef.current?.focus();

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        void closePortraitEditorPopover();
        return;
      }

      if ((e.ctrlKey || e.metaKey) && !e.altKey) {
        const lower = e.key.toLowerCase();
        if (e.code === "KeyZ" || lower === "z") {
          e.preventDefault();
          if (e.shiftKey) {
            void handleRedoRef.current();
          } else {
            void handleUndoRef.current();
          }
          return;
        }
        if (e.code === "KeyY" || lower === "y") {
          e.preventDefault();
          void handleRedoRef.current();
          return;
        }
      }

      setModKeys({ shift: e.shiftKey, alt: e.altKey });
    };
    const onKeyUp = (e: KeyboardEvent) => {
      setModKeys({ shift: e.shiftKey, alt: e.altKey });
    };
    const onBlur = () => setModKeys({ shift: false, alt: false });

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", onBlur);

    return () => {
      unsubItems?.();
      unsubMeta?.();
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", onBlur);
      if (wheelBurstRef.current) {
        window.clearTimeout(wheelBurstRef.current.timer);
        wheelBurstRef.current = null;
      }
    };
  }, []);

  // Measure workspace stage dimensions
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const update = () => {
      const r = el.getBoundingClientRect();
      if (r.width > 40 && r.height > 40) {
        setStageBox({ w: r.width, h: r.height });
      }
    };
    update();
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(update) : null;
    ro?.observe(el);
    return () => ro?.disconnect();
  }, []);

  const activePc = useMemo(() => {
    if (pcs.length === 0) return null;
    return pcs.find((p) => p.tokenId === selectedTokenId) ?? pcs[0];
  }, [pcs, selectedTokenId]);

  const activeStorageKey = useMemo(() => {
    if (!activePc) return "";
    return getCharacterPortraitKey(activePc.stats.name, activePc.tokenId);
  }, [activePc]);

  const activeTransform: PortraitTransform = useMemo(() => {
    if (!activePc) return DEFAULT_PORTRAIT_TRANSFORM;
    return resolvePortraitTransform(
      transforms,
      activePc.stats.name,
      activePc.tokenId
    ).transform;
  }, [activePc, transforms]);

  // Load full-resolution lossless custom portrait from IndexedDB ONLY when active PC or uploaded image changes (never during drag/zoom!)
  useEffect(() => {
    let revoked = false;
    let createdUrl: string | null = null;

    if (!activePc || !activeTransform.hasCustomImage) {
      setCustomImgUrl(null);
      return;
    }

    void (async () => {
      const blob = await loadPortraitBlobForCharacter(
        activePc.stats.name,
        activePc.tokenId
      );
      if (revoked) return;
      if (!blob) {
        setCustomImgUrl(null);
        return;
      }
      createdUrl = URL.createObjectURL(blob);
      setCustomImgUrl(createdUrl);
    })();

    return () => {
      revoked = true;
      if (createdUrl) URL.revokeObjectURL(createdUrl);
    };
  }, [
    activePc?.tokenId,
    activePc?.stats.name,
    activeTransform.hasCustomImage,
    imageVersion,
  ]);

  // Compute exact target frame box inside the center workspace (leaving generous margin around it so overflowing image is visible like OBS!)
  const { frameW, frameH, frameLeft, frameTop } = useMemo(() => {
    const ar = initialParams.aspectRatio;
    const maxW = Math.max(160, stageBox.w * 0.62);
    const maxH = Math.max(160, stageBox.h * 0.76);
    let w = maxW;
    let h = w / ar;
    if (h > maxH) {
      h = maxH;
      w = h * ar;
    }
    return {
      frameW: Math.round(w),
      frameH: Math.round(h),
      frameLeft: Math.round((stageBox.w - w) / 2),
      frameTop: Math.round((stageBox.h - h) / 2),
    };
  }, [stageBox, initialParams.aspectRatio]);

  const imgSrc =
    activeTransform.hasCustomImage && customImgUrl
      ? customImgUrl
      : activePc?.imageUrl || "";

  const rect = useMemo(
    () =>
      computePortraitRect(frameW, frameH, natSize.w, natSize.h, activeTransform),
    [frameW, frameH, natSize.w, natSize.h, activeTransform]
  );

  const commitTransform = (
    storageKey: string,
    next: PortraitTransform,
    imageChanged = false,
    tokenId?: string
  ) => {
    const updatedAll = savePortraitTransform(
      storageKey,
      next,
      imageChanged,
      tokenId
    );
    setTransforms(updatedAll);
  };

  const getHistoryStack = (storageKey: string): HistoryStack => {
    let stack = historyRef.current[storageKey];
    if (!stack) {
      stack = { past: [], future: [] };
      historyRef.current[storageKey] = stack;
    }
    return stack;
  };

  const pushHistory = (storageKey: string, snapshot: HistorySnapshot) => {
    if (!storageKey) return;
    const stack = getHistoryStack(storageKey);
    stack.past.push({
      transform: { ...snapshot.transform },
      blob: snapshot.blob,
    });
    if (stack.past.length > MAX_UNDO_HISTORY) {
      stack.past.shift();
    }
    stack.future = [];
    setHistoryVersion((v) => v + 1);
  };

  const handleUndo = async () => {
    if (!activePc || !activeStorageKey || dragOpRef.current) return;
    const stack = getHistoryStack(activeStorageKey);
    if (stack.past.length === 0) return;

    if (wheelBurstRef.current) {
      window.clearTimeout(wheelBurstRef.current.timer);
      wheelBurstRef.current = null;
    }

    const prevSnap = stack.past.pop()!;
    const imageChanged = prevSnap.blob !== undefined;

    if (imageChanged) {
      const currentBlob = activeTransform.hasCustomImage
        ? await loadPortraitBlob(activeStorageKey)
        : null;
      stack.future.push({
        transform: { ...activeTransform },
        blob: currentBlob,
      });

      if (prevSnap.blob instanceof Blob) {
        await savePortraitBlob(activeStorageKey, prevSnap.blob).catch(() => {});
      } else {
        await deletePortraitBlob(activeStorageKey).catch(() => {});
      }
    } else {
      stack.future.push({ transform: { ...activeTransform } });
    }

    commitTransform(
      activeStorageKey,
      prevSnap.transform,
      imageChanged,
      activePc.tokenId
    );
    if (imageChanged) {
      setImageVersion((v) => v + 1);
    }
    setHistoryVersion((v) => v + 1);
  };

  const handleRedo = async () => {
    if (!activePc || !activeStorageKey || dragOpRef.current) return;
    const stack = getHistoryStack(activeStorageKey);
    if (stack.future.length === 0) return;

    if (wheelBurstRef.current) {
      window.clearTimeout(wheelBurstRef.current.timer);
      wheelBurstRef.current = null;
    }

    const nextSnap = stack.future.pop()!;
    const imageChanged = nextSnap.blob !== undefined;

    if (imageChanged) {
      const currentBlob = activeTransform.hasCustomImage
        ? await loadPortraitBlob(activeStorageKey)
        : null;
      stack.past.push({
        transform: { ...activeTransform },
        blob: currentBlob,
      });

      if (nextSnap.blob instanceof Blob) {
        await savePortraitBlob(activeStorageKey, nextSnap.blob).catch(() => {});
      } else {
        await deletePortraitBlob(activeStorageKey).catch(() => {});
      }
    } else {
      stack.past.push({ transform: { ...activeTransform } });
    }

    commitTransform(
      activeStorageKey,
      nextSnap.transform,
      imageChanged,
      activePc.tokenId
    );
    if (imageChanged) {
      setImageVersion((v) => v + 1);
    }
    setHistoryVersion((v) => v + 1);
  };

  handleUndoRef.current = handleUndo;
  handleRedoRef.current = handleRedo;

  const activeHistory = activeStorageKey
    ? historyRef.current[activeStorageKey]
    : undefined;
  const canUndo = Boolean(activeHistory && activeHistory.past.length > 0);
  const canRedo = Boolean(activeHistory && activeHistory.future.length > 0);

  // Global OBS-style pointer drag/scale/Shift-stretch/Alt-crop loop
  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      const op = dragOpRef.current;
      if (!op || e.pointerId !== op.pointerId) return;

      setModKeys({ shift: e.shiftKey, alt: e.altKey });

      const dx = e.clientX - op.startX;
      const dy = e.clientY - op.startY;
      const { orig, origRect, frameW: fW, frameH: fH, handle } = op;

      let next: PortraitTransform = { ...orig };

      if (handle === "move") {
        next.x = orig.x + dx / fW;
        next.y = orig.y + dy / fH;
      } else if (e.altKey) {
        // OBS Alt + Drag: Crop edge while keeping image stationary on screen
        if (handle.includes("w")) {
          const maxL = Math.max(0, 0.92 - orig.cropRight);
          next.cropLeft = Math.max(
            0,
            Math.min(maxL, orig.cropLeft + dx / Math.max(1, origRect.drawW))
          );
        }
        if (handle.includes("e")) {
          const maxR = Math.max(0, 0.92 - orig.cropLeft);
          next.cropRight = Math.max(
            0,
            Math.min(maxR, orig.cropRight - dx / Math.max(1, origRect.drawW))
          );
        }
        if (handle.includes("n")) {
          const maxT = Math.max(0, 0.92 - orig.cropBottom);
          next.cropTop = Math.max(
            0,
            Math.min(maxT, orig.cropTop + dy / Math.max(1, origRect.drawH))
          );
        }
        if (handle.includes("s")) {
          const maxB = Math.max(0, 0.92 - orig.cropTop);
          next.cropBottom = Math.max(
            0,
            Math.min(maxB, orig.cropBottom - dy / Math.max(1, origRect.drawH))
          );
        }
      } else if (e.shiftKey) {
        // OBS Shift + Drag: Independent non-proportional Stretch (Wide / Tall)
        const visFracX = Math.max(0.08, 1 - orig.cropLeft - orig.cropRight);
        const visFracY = Math.max(0.08, 1 - orig.cropTop - orig.cropBottom);

        if (handle.includes("e")) {
          const newVisW = Math.max(24, origRect.visW + dx);
          const newDrawW = newVisW / visFracX;
          next.scaleX = newDrawW / Math.max(1, origRect.baseW);
          const newLeft = origRect.visLeft - newDrawW * orig.cropLeft;
          next.x = (newLeft + newDrawW / 2 - fW / 2) / fW;
        } else if (handle.includes("w")) {
          const newVisW = Math.max(24, origRect.visW - dx);
          const newDrawW = newVisW / visFracX;
          next.scaleX = newDrawW / Math.max(1, origRect.baseW);
          const newVisLeft = origRect.visRight - newVisW;
          const newLeft = newVisLeft - newDrawW * orig.cropLeft;
          next.x = (newLeft + newDrawW / 2 - fW / 2) / fW;
        }

        if (handle.includes("s")) {
          const newVisH = Math.max(24, origRect.visH + dy);
          const newDrawH = newVisH / visFracY;
          next.scaleY = newDrawH / Math.max(1, origRect.baseH);
          const newTop = origRect.visTop - newDrawH * orig.cropTop;
          next.y = (newTop + newDrawH / 2 - fH / 2) / fH;
        } else if (handle.includes("n")) {
          const newVisH = Math.max(24, origRect.visH - dy);
          const newDrawH = newVisH / visFracY;
          next.scaleY = newDrawH / Math.max(1, origRect.baseH);
          const newVisTop = origRect.visBottom - newVisH;
          const newTop = newVisTop - newDrawH * orig.cropTop;
          next.y = (newTop + newDrawH / 2 - fH / 2) / fH;
        }
      } else {
        // OBS Normal Handle Drag: Proportional scale anchored at opposite edge/corner
        const hasW = handle.includes("w");
        const hasE = handle.includes("e");
        const hasN = handle.includes("n");
        const hasS = handle.includes("s");

        const kx = hasE
          ? (origRect.visW + dx) / Math.max(1, origRect.visW)
          : hasW
          ? (origRect.visW - dx) / Math.max(1, origRect.visW)
          : null;
        const ky = hasS
          ? (origRect.visH + dy) / Math.max(1, origRect.visH)
          : hasN
          ? (origRect.visH - dy) / Math.max(1, origRect.visH)
          : null;

        let k = 1;
        if (kx !== null && ky !== null) {
          k = Math.abs(kx - 1) >= Math.abs(ky - 1) ? kx : ky;
        } else if (kx !== null) {
          k = kx;
        } else if (ky !== null) {
          k = ky;
        }

        k = Math.max(0.18, Math.min(5, k));
        next.scaleX = orig.scaleX * k;
        next.scaleY = orig.scaleY * k;

        const newDrawW = origRect.baseW * next.scaleX;
        const newDrawH = origRect.baseH * next.scaleY;
        const visFracX = Math.max(0.08, 1 - orig.cropLeft - orig.cropRight);
        const visFracY = Math.max(0.08, 1 - orig.cropTop - orig.cropBottom);
        const newVisW = newDrawW * visFracX;
        const newVisH = newDrawH * visFracY;

        // Keep opposite edge/corner anchored smoothly
        let newVisLeft = origRect.visLeft + (origRect.visW - newVisW) / 2;
        if (hasE) newVisLeft = origRect.visLeft;
        else if (hasW) newVisLeft = origRect.visRight - newVisW;

        let newVisTop = origRect.visTop + (origRect.visH - newVisH) / 2;
        if (hasS) newVisTop = origRect.visTop;
        else if (hasN) newVisTop = origRect.visBottom - newVisH;

        const newLeft = newVisLeft - newDrawW * orig.cropLeft;
        const newTop = newVisTop - newDrawH * orig.cropTop;
        next.x = (newLeft + newDrawW / 2 - fW / 2) / fW;
        next.y = (newTop + newDrawH / 2 - fH / 2) / fH;
      }

      op.didMutate = true;
      commitTransform(
        op.storageKey,
        normalizePortraitTransform(next),
        false,
        op.tokenId
      );
    };

    const onUp = (e: PointerEvent) => {
      const op = dragOpRef.current;
      if (!op || e.pointerId !== op.pointerId) return;
      try {
        if (op.el.hasPointerCapture(op.pointerId)) {
          op.el.releasePointerCapture(op.pointerId);
        }
      } catch {
        // Ignore
      }
      if (op.didMutate) {
        pushHistory(op.storageKey, { transform: op.orig });
      }
      dragOpRef.current = null;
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

  const startHandleDrag = (
    e: React.PointerEvent<HTMLElement>,
    handle: HandleId
  ) => {
    if (!activePc || e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore
    }
    shellRef.current?.focus();
    dragOpRef.current = {
      storageKey: activeStorageKey,
      tokenId: activePc.tokenId,
      handle,
      startX: e.clientX,
      startY: e.clientY,
      orig: { ...activeTransform },
      origRect: rect,
      frameW,
      frameH,
      pointerId: e.pointerId,
      el: e.currentTarget,
      didMutate: false,
    };
  };

  const handleUploadFile = async (file: File) => {
    if (!activePc || !activeStorageKey || !file.type.startsWith("image/")) {
      return;
    }
    const prevBlob = activeTransform.hasCustomImage
      ? await loadPortraitBlobForCharacter(activePc.stats.name, activePc.tokenId)
      : null;
    pushHistory(activeStorageKey, {
      transform: { ...activeTransform },
      blob: prevBlob,
    });
    await savePortraitBlob(activeStorageKey, file);
    commitTransform(
      activeStorageKey,
      {
        ...DEFAULT_PORTRAIT_TRANSFORM,
        hasCustomImage: true,
        updatedAt: Date.now(),
      },
      true,
      activePc.tokenId
    );
    setImageVersion((v) => v + 1);
  };

  const handleFillFrame = () => {
    if (!activePc || !activeStorageKey) return;
    pushHistory(activeStorageKey, { transform: { ...activeTransform } });
    commitTransform(
      activeStorageKey,
      {
        ...activeTransform,
        x: 0,
        y: 0,
        scaleX: 1,
        scaleY: 1,
        cropLeft: 0,
        cropRight: 0,
        cropTop: 0,
        cropBottom: 0,
      },
      false,
      activePc.tokenId
    );
  };

  const handleStretchToExactFrame = () => {
    if (!activePc || !activeStorageKey) return;
    pushHistory(activeStorageKey, { transform: { ...activeTransform } });
    const sx = frameW / Math.max(1, rect.baseW);
    const sy = frameH / Math.max(1, rect.baseH);
    commitTransform(
      activeStorageKey,
      {
        ...activeTransform,
        x: 0,
        y: 0,
        scaleX: sx,
        scaleY: sy,
        cropLeft: 0,
        cropRight: 0,
        cropTop: 0,
        cropBottom: 0,
      },
      false,
      activePc.tokenId
    );
  };

  const handleResetAll = async () => {
    if (!activePc || !activeStorageKey) return;
    const prevBlob = activeTransform.hasCustomImage
      ? await loadPortraitBlobForCharacter(activePc.stats.name, activePc.tokenId)
      : null;
    pushHistory(activeStorageKey, {
      transform: { ...activeTransform },
      blob: prevBlob,
    });
    const updated = await resetPortraitCompletely(
      activePc.stats.name,
      activePc.tokenId
    );
    setTransforms(updated);
    setCustomImgUrl(null);
    setImageVersion((v) => v + 1);
  };

  const clipCss = `inset(${activeTransform.cropTop * 100}% ${
    activeTransform.cropRight * 100
  }% ${activeTransform.cropBottom * 100}% ${activeTransform.cropLeft * 100}%)`;

  const imgStyle: React.CSSProperties = {
    position: "absolute",
    left: `${rect.left}px`,
    top: `${rect.top}px`,
    width: `${rect.drawW}px`,
    height: `${rect.drawH}px`,
    clipPath: clipCss,
    pointerEvents: "none",
    userSelect: "none",
  };

  return (
    <div
      ref={shellRef}
      tabIndex={-1}
      className={`pe-shell ${fileDragOver ? "is-file-over" : ""}`}
      onDragOver={(e) => {
        e.preventDefault();
        setFileDragOver(true);
      }}
      onDragLeave={() => setFileDragOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setFileDragOver(false);
        const file = e.dataTransfer.files?.[0];
        if (file) void handleUploadFile(file);
      }}
    >
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        style={{ display: "none" }}
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) void handleUploadFile(file);
        }}
      />

      {/* Top Header with PC Switcher Tabs */}
      <header className="pe-header">
        <div className="pe-tabs">
          {pcs.map((pc) => (
            <button
              key={pc.tokenId}
              type="button"
              className={`pe-tab ${
                activePc?.tokenId === pc.tokenId ? "active" : ""
              }`}
              onClick={() => setSelectedTokenId(pc.tokenId)}
            >
              {pc.stats.name}
            </button>
          ))}
        </div>
        <button
          type="button"
          className="pe-close-btn"
          title="Close Editor (Esc)"
          onClick={() => void closePortraitEditorPopover()}
        >
          ×
        </button>
      </header>

      {/* Main OBS-Style Interactive Canvas */}
      <div
        ref={stageRef}
        className="pe-stage"
        onWheel={(e) => {
          if (!activePc || !activeStorageKey) return;
          e.preventDefault();
          if (
            !wheelBurstRef.current ||
            wheelBurstRef.current.storageKey !== activeStorageKey
          ) {
            pushHistory(activeStorageKey, {
              transform: { ...activeTransform },
            });
          } else {
            window.clearTimeout(wheelBurstRef.current.timer);
          }
          wheelBurstRef.current = {
            storageKey: activeStorageKey,
            timer: window.setTimeout(() => {
              wheelBurstRef.current = null;
            }, 450),
          };
          const factor = e.deltaY < 0 ? 1.07 : 0.93;
          commitTransform(
            activeStorageKey,
            normalizePortraitTransform({
              ...activeTransform,
              scaleX: activeTransform.scaleX * factor,
              scaleY: activeTransform.scaleY * factor,
            }),
            false,
            activePc.tokenId
          );
        }}
      >
        {/* Active Modifier Pill */}
        {(modKeys.shift || modKeys.alt) && (
          <div
            className={`pe-mod-badge ${modKeys.alt ? "is-crop" : "is-stretch"}`}
          >
            {modKeys.alt ? "ALT: Crop Edge" : "SHIFT: Free Stretch (Wide/Tall)"}
          </div>
        )}

        {activePc && imgSrc && (
          <div
            className="pe-frame-origin"
            style={{
              left: `${frameLeft}px`,
              top: `${frameTop}px`,
              width: `${frameW}px`,
              height: `${frameH}px`,
            }}
          >
            {/* Layer 1: Dimmed overflowing image outside the target frame (exact OBS feel) */}
            <img
              src={imgSrc}
              alt=""
              draggable={false}
              className="pe-img-ghost"
              style={imgStyle}
              onLoad={(e) => {
                const im = e.currentTarget;
                if (im.naturalWidth > 0 && im.naturalHeight > 0) {
                  setNatSize({ w: im.naturalWidth, h: im.naturalHeight });
                }
              }}
            />

            {/* Layer 2: Crisp clipped live target frame preview */}
            <div className="pe-target-window">
              <img
                src={imgSrc}
                alt={activePc.stats.name}
                draggable={false}
                style={imgStyle}
              />

              {/* Subtle ghost preview of where the bottom translucent Name/HP/Resources sit */}
              <div className="pe-hud-ghost-footer">
                <div className="pe-ghost-name">{activePc.stats.name}</div>
                <div className="pe-ghost-hp">
                  {activePc.stats.hp.current} / {activePc.stats.hp.max}
                </div>
                <div className="pe-ghost-res">
                  <span>ARM {activePc.stats.armor.current}/{activePc.stats.armor.max}</span>
                  <span>STR {activePc.stats.stress.current}/{activePc.stats.stress.max}</span>
                  <span>HOP {activePc.stats.hope.current}/{activePc.stats.hope.max}</span>
                </div>
              </div>
            </div>

            {/* Layer 3: Interactive OBS Red/Green Bounding Box + 8 Handles */}
            <div
              className="pe-bbox"
              style={{
                left: `${rect.visLeft}px`,
                top: `${rect.visTop}px`,
                width: `${rect.visW}px`,
                height: `${rect.visH}px`,
              }}
              onPointerDown={(e) => startHandleDrag(e, "move")}
            >
              {/* Per-edge borders: Green when cropped (Alt+drag), Red otherwise (OBS convention!) */}
              <div
                className={`pe-edge top ${
                  activeTransform.cropTop > 0.002 ? "is-cropped" : ""
                }`}
              />
              <div
                className={`pe-edge bottom ${
                  activeTransform.cropBottom > 0.002 ? "is-cropped" : ""
                }`}
              />
              <div
                className={`pe-edge left ${
                  activeTransform.cropLeft > 0.002 ? "is-cropped" : ""
                }`}
              />
              <div
                className={`pe-edge right ${
                  activeTransform.cropRight > 0.002 ? "is-cropped" : ""
                }`}
              />

              {(
                ["nw", "n", "ne", "e", "se", "s", "sw", "w"] as HandleId[]
              ).map((h) => (
                <div
                  key={h}
                  className={`pe-handle h-${h}`}
                  onPointerDown={(e) => startHandleDrag(e, h)}
                />
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Bottom Action & Hotkey Bar */}
      <footer className="pe-footer">
        <div className="pe-actions">
          <button
            type="button"
            className="pe-btn primary"
            onClick={() => fileInputRef.current?.click()}
          >
            Upload Image
          </button>
          <button
            type="button"
            className="pe-btn"
            title="Reset stretch and fill frame proportionally"
            onClick={handleFillFrame}
          >
            Fill Frame
          </button>
          <button
            type="button"
            className="pe-btn"
            title="Stretch image to exact frame edges"
            onClick={handleStretchToExactFrame}
          >
            Stretch Fit
          </button>
          <button
            type="button"
            className="pe-btn"
            disabled={!canUndo}
            title="Undo (Ctrl+Z)"
            onClick={() => void handleUndo()}
          >
            ↶ Undo
          </button>
          <button
            type="button"
            className="pe-btn"
            disabled={!canRedo}
            title="Redo (Ctrl+Y / Ctrl+Shift+Z)"
            onClick={() => void handleRedo()}
          >
            ↷
          </button>
          <button
            type="button"
            className="pe-btn danger"
            title="Remove custom image and reset position/crop"
            onClick={() => void handleResetAll()}
          >
            Reset
          </button>
        </div>

        <div className="pe-hotkeys">
          <span>
            <b>Drag</b> Move
          </span>
          <span>
            <b>Handles</b> Scale
          </span>
          <span>
            <b>Shift+Handle</b> Stretch
          </span>
          <span>
            <b>Alt+Edge</b> Crop
          </span>
          <span>
            <b>Scroll</b> Zoom
          </span>
          <span>
            <b>Ctrl+Z</b> Undo
          </span>
        </div>

        <button
          type="button"
          className="pe-btn done"
          onClick={() => void closePortraitEditorPopover()}
        >
          Done
        </button>
      </footer>
    </div>
  );
};
