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
export const PORTRAIT_TOKEN_MAP_KEY =
  "com.daggerheart.tracker/hud-portrait-token-map-v1";

const IDB_NAME = "daggerheart-tracker-portraits";
const IDB_STORE = "images";

function loadPortraitTokenMap(): Record<string, string> {
  try {
    const raw = localStorage.getItem(PORTRAIT_TOKEN_MAP_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || typeof parsed !== "object") return {};
    const out: Record<string, string> = {};
    for (const [k, v] of Object.entries(parsed)) {
      if (typeof v === "string" && v) out[k] = v;
    }
    return out;
  } catch {
    return {};
  }
}

function savePortraitTokenMap(map: Record<string, string>): void {
  try {
    localStorage.setItem(PORTRAIT_TOKEN_MAP_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage errors
  }
}

export function rememberTokenPortraitKey(
  tokenId: string,
  storageKey: string
): void {
  if (!tokenId || !storageKey) return;
  const map = loadPortraitTokenMap();
  if (map[tokenId] === storageKey) return;
  map[tokenId] = storageKey;
  savePortraitTokenMap(map);
}

export function getRememberedPortraitKeyForToken(
  tokenId: string
): string | null {
  if (!tokenId) return null;
  return loadPortraitTokenMap()[tokenId] ?? null;
}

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
  const rememberedKey = getRememberedPortraitKeyForToken(tokenId);
  if (rememberedKey && all[rememberedKey]) {
    return { key: rememberedKey, transform: all[rememberedKey] };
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

  const rememberedKey = getRememberedPortraitKeyForToken(tokenId);
  if (rememberedKey && rememberedKey !== nameKey) {
    const byOld = await loadPortraitBlob(rememberedKey);
    if (byOld) {
      await savePortraitBlob(nameKey, byOld).catch(() => {});
      return byOld;
    }
  }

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

/**
 * Migrates a character's custom OBS portrait blob + transform seamlessly
 * when their name is edited, so renaming never resets their artwork back to the map token.
 */
export async function migratePortraitOnRename(
  oldNameOrKey: string,
  newName: string,
  tokenId: string
): Promise<Record<string, PortraitTransform> | null> {
  const oldKey = oldNameOrKey.startsWith("name:")
    ? oldNameOrKey
    : getCharacterPortraitKey(oldNameOrKey, tokenId);
  const newKey = getCharacterPortraitKey(newName, tokenId);

  if (!newKey || oldKey === newKey) {
    if (tokenId && newKey) rememberTokenPortraitKey(tokenId, newKey);
    return null;
  }

  const all = loadAllPortraitTransforms();
  // Do not overwrite if a custom portrait already exists under the new name
  if (all[newKey]) {
    rememberTokenPortraitKey(tokenId, newKey);
    return null;
  }

  const sourceKey = all[oldKey] ? oldKey : all[tokenId] ? tokenId : null;
  if (!sourceKey) {
    // Still check if an orphan IndexedDB blob exists under oldKey
    const orphanBlob = await loadPortraitBlob(oldKey);
    if (!orphanBlob) return null;
    await savePortraitBlob(newKey, orphanBlob).catch(() => {});
    await deletePortraitBlob(oldKey).catch(() => {});
    const nextTransform = normalizePortraitTransform({
      ...DEFAULT_PORTRAIT_TRANSFORM,
      hasCustomImage: true,
      updatedAt: Date.now(),
    });
    all[newKey] = nextTransform;
    try {
      localStorage.setItem(PORTRAIT_TRANSFORMS_KEY, JSON.stringify(all));
    } catch {
      // Ignore
    }
    rememberTokenPortraitKey(tokenId, newKey);
    void OBR.broadcast
      .sendMessage(
        PORTRAIT_UPDATE_CHANNEL,
        {
          storageKey: newKey,
          legacyTokenId: oldKey,
          transform: nextTransform,
          imageChanged: true,
        },
        { destination: "LOCAL" }
      )
      .catch(() => {});
    return all;
  }

  const sourceTransform = all[sourceKey];
  const migratedTransform = normalizePortraitTransform({
    ...sourceTransform,
    updatedAt: Date.now(),
  });

  if (migratedTransform.hasCustomImage) {
    const blob =
      (await loadPortraitBlob(sourceKey)) ??
      (sourceKey !== tokenId ? await loadPortraitBlob(tokenId) : null);
    if (blob) {
      await savePortraitBlob(newKey, blob).catch(() => {});
      if (sourceKey !== newKey) {
        await deletePortraitBlob(sourceKey).catch(() => {});
      }
    }
  }

  all[newKey] = migratedTransform;
  if (sourceKey !== newKey) {
    delete all[sourceKey];
  }
  try {
    localStorage.setItem(PORTRAIT_TRANSFORMS_KEY, JSON.stringify(all));
  } catch {
    // Ignore
  }
  rememberTokenPortraitKey(tokenId, newKey);

  void OBR.broadcast
    .sendMessage(
      PORTRAIT_UPDATE_CHANNEL,
      {
        storageKey: newKey,
        legacyTokenId: sourceKey,
        transform: migratedTransform,
        imageChanged: migratedTransform.hasCustomImage,
      },
      { destination: "LOCAL" }
    )
    .catch(() => {});

  return all;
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
  imageChanged = false,
  tokenId?: string
): Record<string, PortraitTransform> {
  const all = loadAllPortraitTransforms();
  const nextTransform = normalizePortraitTransform({
    ...transform,
    updatedAt: Date.now(),
  });
  all[storageKey] = nextTransform;
  if (tokenId) {
    rememberTokenPortraitKey(tokenId, storageKey);
  }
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
  const rememberedKey = getRememberedPortraitKeyForToken(tokenId);
  await deletePortraitBlob(nameKey);
  if (rememberedKey && rememberedKey !== nameKey) {
    await deletePortraitBlob(rememberedKey);
  }
  if (nameKey !== tokenId) {
    await deletePortraitBlob(tokenId);
  }
  const all = loadAllPortraitTransforms();
  delete all[nameKey];
  if (rememberedKey) delete all[rememberedKey];
  delete all[tokenId];
  const tokenMap = loadPortraitTokenMap();
  delete tokenMap[tokenId];
  savePortraitTokenMap(tokenMap);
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
