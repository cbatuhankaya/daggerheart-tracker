import OBR from "@owlbear-rodeo/sdk";
import {
  DaggerheartStats,
  FEAR_METADATA_KEY,
  FearState,
  GameActionPayload,
  GM_ACTION_CHANNEL,
  GROUPS_METADATA_KEY,
  MAX_FEAR,
  normalizeStats,
  ROLL_LOG_STORAGE_KEY,
  RollPayload,
  STATS_METADATA_KEY,
} from "../types";
import { syncSingleTokenOverlay } from "./overlays";

export async function updateCharacterStats(
  tokenId: string,
  updater: (current: DaggerheartStats) => DaggerheartStats
): Promise<void> {
  await OBR.scene.items.updateItems([tokenId], (items) => {
    for (const item of items) {
      const existing = item.metadata?.[STATS_METADATA_KEY] as
        | DaggerheartStats
        | undefined;
      if (!existing) continue;
      item.metadata[STATS_METADATA_KEY] = normalizeStats(updater(existing));
    }
  });
  await syncSingleTokenOverlay(tokenId);
}

export async function removeCharacterFromTracker(
  tokenId: string
): Promise<void> {
  await OBR.scene.items.updateItems([tokenId], (items) => {
    for (const item of items) {
      if (item.metadata && STATS_METADATA_KEY in item.metadata) {
        delete item.metadata[STATS_METADATA_KEY];
      }
    }
  });
  await syncSingleTokenOverlay(tokenId);
}

export async function focusTokenOnMap(tokenId: string): Promise<void> {
  try {
    const bounds = await OBR.scene.items.getItemBounds([tokenId]);
    const padX = Math.max(bounds.width * 2.5, 350);
    const padY = Math.max(bounds.height * 2.5, 350);
    await OBR.viewport.animateToBounds({
      min: { x: bounds.min.x - padX, y: bounds.min.y - padY },
      max: { x: bounds.max.x + padX, y: bounds.max.y + padY },
      width: bounds.width + padX * 2,
      height: bounds.height + padY * 2,
      center: bounds.center,
    });
  } catch {
    // Ignore if token was removed
  }
}

export function readGroupsFromMetadata(
  metadata: Record<string, unknown>
): string[] {
  const raw = metadata?.[GROUPS_METADATA_KEY];
  if (!Array.isArray(raw)) return [];
  return raw.filter(
    (x): x is string => typeof x === "string" && x.trim().length > 0
  );
}

export async function saveGroupsToScene(groups: string[]): Promise<void> {
  const unique = Array.from(
    new Set(groups.map((g) => g.trim()).filter(Boolean))
  );
  await OBR.scene.setMetadata({
    [GROUPS_METADATA_KEY]: unique,
  });
}

export function readFearFromMetadata(
  metadata: Record<string, unknown>
): FearState {
  const raw = metadata?.[FEAR_METADATA_KEY];
  if (typeof raw === "number" && Number.isFinite(raw)) {
    return {
      current: Math.max(0, Math.min(MAX_FEAR, Math.round(raw))),
      hidden: false,
    };
  }
  if (raw && typeof raw === "object") {
    const obj = raw as Record<string, unknown>;
    const current =
      typeof obj.current === "number" && Number.isFinite(obj.current)
        ? Math.max(0, Math.min(MAX_FEAR, Math.round(obj.current)))
        : 0;
    const hidden = Boolean(obj.hidden);
    return { current, hidden };
  }
  return { current: 0, hidden: false };
}

export async function saveFearToScene(next: FearState): Promise<void> {
  const safe: FearState = {
    current: Math.max(0, Math.min(MAX_FEAR, Math.round(next.current))),
    hidden: Boolean(next.hidden),
  };
  await OBR.scene.setMetadata({
    [FEAR_METADATA_KEY]: safe,
  });
}

/**
 * Applies automated combat & resource updates directly as GM,
 * or forwards them to the GM's background worker if triggered by a Player.
 */
export async function applyGameActionAsGM(
  action: GameActionPayload
): Promise<void> {
  if (action.npcDamage && action.npcDamage.hpLost > 0) {
    const { tokenId, hpLost } = action.npcDamage;
    await updateCharacterStats(tokenId, (prev) => ({
      ...prev,
      hp: {
        ...prev.hp,
        current: Math.max(0, prev.hp.current - hpLost),
      },
    }));
  }

  if (action.pcHope && action.pcHope.delta !== 0) {
    const { tokenId, delta } = action.pcHope;
    await updateCharacterStats(tokenId, (prev) => ({
      ...prev,
      hope: {
        ...prev.hope,
        current: Math.max(0, Math.min(prev.hope.max, prev.hope.current + delta)),
      },
    }));
  }

  if (action.dmFear && action.dmFear.delta !== 0) {
    const meta = await OBR.scene.getMetadata();
    const currentFear = readFearFromMetadata(meta);
    const nextValue = Math.max(
      0,
      Math.min(MAX_FEAR, currentFear.current + action.dmFear.delta)
    );
    if (nextValue !== currentFear.current) {
      await saveFearToScene({ ...currentFear, current: nextValue });
    }
  }
}

export async function dispatchGameAction(
  action: GameActionPayload
): Promise<void> {
  const role = await OBR.player.getRole();
  if (role === "GM") {
    await applyGameActionAsGM(action);
  } else {
    // Players forward automated HP/Hope/Fear updates so GM applies them cleanly
    await OBR.broadcast.sendMessage(GM_ACTION_CHANNEL, action, {
      destination: "REMOTE",
    });
  }
}

export function loadStoredRollLog(): RollPayload[] {
  try {
    const raw = sessionStorage.getItem(ROLL_LOG_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as RollPayload[]).slice(0, 20) : [];
  } catch {
    return [];
  }
}

export function appendStoredRollLog(payload: RollPayload): RollPayload[] {
  const existing = loadStoredRollLog();
  if (existing.some((r) => r.id === payload.id)) {
    return existing;
  }
  const next = [payload, ...existing].slice(0, 20);
  try {
    sessionStorage.setItem(ROLL_LOG_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors
  }
  return next;
}
