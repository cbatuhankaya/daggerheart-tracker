import OBR from "@owlbear-rodeo/sdk";
import {
  DaggerheartStats,
  GROUPS_METADATA_KEY,
  normalizeStats,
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

export async function removeCharacterFromTracker(tokenId: string): Promise<void> {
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

export function readGroupsFromMetadata(metadata: Record<string, unknown>): string[] {
  const raw = metadata?.[GROUPS_METADATA_KEY];
  if (!Array.isArray(raw)) return [];
  return raw.filter((x): x is string => typeof x === "string" && x.trim().length > 0);
}

export async function saveGroupsToScene(groups: string[]): Promise<void> {
  const unique = Array.from(new Set(groups.map((g) => g.trim()).filter(Boolean)));
  await OBR.scene.setMetadata({
    [GROUPS_METADATA_KEY]: unique,
  });
}
