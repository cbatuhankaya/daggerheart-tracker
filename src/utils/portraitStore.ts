import OBR from "@owlbear-rodeo/sdk";
import { PORTRAIT_UPDATE_CHANNEL } from "../types";

export interface PortraitTransform {
  /** Center X offset as fraction of frame width (0 = centered) */
  x: number;
  /** Center Y offset as fraction of frame height (0 = centered) */
  y: number;
  /** Horizontal scale multiplier relative to cover base (Shift+drag stretches independently) */
  scaleX: number;
  /** Vertical scale multiplier relative to cover base (Shift+drag stretches independently) */
  scaleY: number;
  /** Edge crops as fraction of image dimensions (0..0.48, Alt+drag) */
  cropLeft: number;
  cropRight: number;
  cropTop: number;
  cropBottom: number;
  /** True when a full-resolution custom image is saved in IndexedDB for this token */
  hasCustomImage: boolean;
  updatedAt: number;
}

export const DEFAULT_PORTRAIT_TRANSFORM: PortraitTransform = {
  x: 0,
  y: 0,
  scaleX: 1,
  scaleY: 1,
  cropLeft: 0,
  cropRight: 0,
  cropTop: 0,
  cropBottom: 0,
  hasCustomImage: false,
  updatedAt: 0,
};

export const PORTRAIT_TRANSFORMS_KEY =
  "com.daggerheart.tracker/hud-portrait-transforms-v3";

const IDB_NAME = "daggerheart-tracker-portraits";
const IDB_STORE = "images";

/**
 * Stable cross-scene key based on normalized character name so portraits and
 * OBS framing automatically persist whenever the GM switches to a new Scene/map.
 */
export function getCharacterPortraitKey(
  characterName: string,
  fallbackTokenId: string
): string {
  const clean = characterName.trim().toLowerCase();
  return clean ? `name:${clean}` : fallbackTokenId;
}

export function resolvePortraitTransform(
  all: Record<string, PortraitTransform>,
  characterName: string,
  tokenId: string
): { key: string; transform: PortraitTransform } {
  const nameKey = getCharacterPortraitKey(characterName, tokenId);
  if (all[nameKey]) {
    return { key: nameKey, transform: all[nameKey] };
  }
  if (all[tokenId]) {
    return { key: tokenId, transform: all[tokenId] };
  }
  return { key: nameKey, transform: { ...DEFAULT_PORTRAIT_TRANSFORM } };
}

function openPortraitDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(IDB_STORE)) {
        db.createObjectStore(IDB_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

/**
 * Stores the exact original image Blob/File in IndexedDB with ZERO downscaling
 * or quality loss. Replaces any previous image for the same tokenId cleanly.
 */
export async function savePortraitBlob(
  tokenId: string,
  blob: Blob
): Promise<void> {
  const db = await openPortraitDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(IDB_STORE, "readwrite");
    tx.objectStore(IDB_STORE).put(blob, tokenId);
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error);
    };
  });
}

export async function loadPortraitBlob(tokenId: string): Promise<Blob | null> {
  try {
    const db = await openPortraitDb();
    return await new Promise((resolve) => {
      const tx = db.transaction(IDB_STORE, "readonly");
      const req = tx.objectStore(IDB_STORE).get(tokenId);
      req.onsuccess = () => {
        db.close();
        resolve(req.result instanceof Blob ? req.result : null);
      };
      req.onerror = () => {
        db.close();
        resolve(null);
      };
    });
  } catch {
    return null;
  }
}

export async function loadPortraitBlobForCharacter(
  characterName: string,
  tokenId: string
): Promise<Blob | null> {
  const nameKey = getCharacterPortraitKey(characterName, tokenId);
  const byName = await loadPortraitBlob(nameKey);
  if (byName) return byName;
  if (nameKey !== tokenId) {
    const legacy = await loadPortraitBlob(tokenId);
    if (legacy) {
      // Auto-migrate legacy tokenId portrait to nameKey so it works in all scenes
      await savePortraitBlob(nameKey, legacy).catch(() => {});
      return legacy;
    }
  }
  return null;
}

export async function deletePortraitBlob(tokenId: string): Promise<void> {
  try {
    const db = await openPortraitDb();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(IDB_STORE, "readwrite");
      tx.objectStore(IDB_STORE).delete(tokenId);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    });
  } catch {
    // Ignore
  }
}

export function normalizePortraitTransform(
  raw?: Partial<PortraitTransform> | null
): PortraitTransform {
  if (!raw || typeof raw !== "object") {
    return { ...DEFAULT_PORTRAIT_TRANSFORM };
  }
  const num = (v: unknown, def: number, min: number, max: number) =>
    typeof v === "number" && Number.isFinite(v)
      ? Math.max(min, Math.min(max, v))
      : def;

  const cropLeft = num(raw.cropLeft, 0, 0, 0.48);
  const cropRight = num(raw.cropRight, 0, 0, Math.max(0, 0.92 - cropLeft));
  const cropTop = num(raw.cropTop, 0, 0, 0.48);
  const cropBottom = num(raw.cropBottom, 0, 0, Math.max(0, 0.92 - cropTop));

  return {
    x: num(raw.x, 0, -4, 4),
    y: num(raw.y, 0, -4, 4),
    scaleX: num(raw.scaleX, 1, 0.15, 6),
    scaleY: num(raw.scaleY, 1, 0.15, 6),
    cropLeft,
    cropRight,
    cropTop,
    cropBottom,
    hasCustomImage: Boolean(raw.hasCustomImage),
    updatedAt: typeof raw.updatedAt === "number" ? raw.updatedAt : Date.now(),
  };
}

export function loadAllPortraitTransforms(): Record<string, PortraitTransform> {
  try {
    const raw = localStorage.getItem(PORTRAIT_TRANSFORMS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, Partial<PortraitTransform>>;
    if (!parsed || typeof parsed !== "object") return {};
    const out: Record<string, PortraitTransform> = {};
    for (const [k, v] of Object.entries(parsed)) {
      out[k] = normalizePortraitTransform(v);
    }
    return out;
  } catch {
    return {};
  }
}

export function savePortraitTransform(
  storageKey: string,
  transform: PortraitTransform,
  imageChanged = false
): Record<string, PortraitTransform> {
  const all = loadAllPortraitTransforms();
  const nextTransform = normalizePortraitTransform({
    ...transform,
    updatedAt: Date.now(),
  });
  all[storageKey] = nextTransform;
  try {
    localStorage.setItem(PORTRAIT_TRANSFORMS_KEY, JSON.stringify(all));
  } catch {
    // Ignore storage errors
  }
  void OBR.broadcast
    .sendMessage(
      PORTRAIT_UPDATE_CHANNEL,
      { storageKey, transform: nextTransform, imageChanged },
      { destination: "LOCAL" }
    )
    .catch(() => {});
  return all;
}

export async function resetPortraitCompletely(
  characterName: string,
  tokenId: string
): Promise<Record<string, PortraitTransform>> {
  const nameKey = getCharacterPortraitKey(characterName, tokenId);
  await deletePortraitBlob(nameKey);
  if (nameKey !== tokenId) {
    await deletePortraitBlob(tokenId);
  }
  const all = loadAllPortraitTransforms();
  delete all[nameKey];
  delete all[tokenId];
  try {
    localStorage.setItem(PORTRAIT_TRANSFORMS_KEY, JSON.stringify(all));
  } catch {
    // Ignore
  }
  void OBR.broadcast
    .sendMessage(
      PORTRAIT_UPDATE_CHANNEL,
      {
        storageKey: nameKey,
        legacyTokenId: tokenId,
        transform: { ...DEFAULT_PORTRAIT_TRANSFORM, updatedAt: Date.now() },
        imageChanged: true,
      },
      { destination: "LOCAL" }
    )
    .catch(() => {});
  return all;
}

/**
 * Shared exact pixel geometry calculation used by BOTH the live Party HUD
 * and the large center-screen OBS Portrait Editor so framing matches 1:1.
 */
export function computePortraitRect(
  frameW: number,
  frameH: number,
  natW: number,
  natH: number,
  t: PortraitTransform
) {
  const safeW = Math.max(1, frameW);
  const safeH = Math.max(1, frameH);
  const safeNatW = Math.max(1, natW);
  const safeNatH = Math.max(1, natH);

  // Base cover scale fills the frame cleanly at scaleX=1, scaleY=1
  const baseScale = Math.max(safeW / safeNatW, safeH / safeNatH);
  const baseW = safeNatW * baseScale;
  const baseH = safeNatH * baseScale;

  const drawW = baseW * t.scaleX;
  const drawH = baseH * t.scaleY;

  const cx = safeW / 2 + t.x * safeW;
  const cy = safeH / 2 + t.y * safeH;

  const left = cx - drawW / 2;
  const top = cy - drawH / 2;

  // Visible cropped box (in frame coordinates)
  const visLeft = left + drawW * t.cropLeft;
  const visRight = left + drawW * (1 - t.cropRight);
  const visTop = top + drawH * t.cropTop;
  const visBottom = top + drawH * (1 - t.cropBottom);

  return {
    baseW,
    baseH,
    drawW,
    drawH,
    left,
    top,
    visLeft,
    visRight,
    visTop,
    visBottom,
    visW: Math.max(1, visRight - visLeft),
    visH: Math.max(1, visBottom - visTop),
  };
}
