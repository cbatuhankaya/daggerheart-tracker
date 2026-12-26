import OBR, { Item } from "@owlbear-rodeo/sdk";
import {
  CARDS_METADATA_KEY,
  CatalogCard,
  CharacterCardDeck,
  CUSTOM_CARDS_METADATA_KEY,
  DaggerheartStats,
  DEFAULT_SCENE_SETTINGS,
  FEAR_METADATA_KEY,
  FearState,
  GameActionPayload,
  GM_ACTION_CHANNEL,
  GM_ATTACKS_METADATA_KEY,
  GmAttackEntry,
  GROUPS_METADATA_KEY,
  MAX_FEAR,
  normalizeCardDeck,
  normalizeGmAttack,
  normalizeStats,
  ORDER_METADATA_KEY,
  ROLL_LOG_STORAGE_KEY,
  RollPayload,
  SCENE_SETTINGS_METADATA_KEY,
  SceneSettings,
  STATS_METADATA_KEY,
} from "../types";
import { syncSingleTokenOverlay } from "./overlays";
import { migratePortraitOnRename } from "./portraitStore";

export async function updateCharacterStats(
  tokenId: string,
  updater: (current: DaggerheartStats) => DaggerheartStats
): Promise<void> {
  const renames: Array<{ oldName: string; newName: string; id: string }> = [];
  await OBR.scene.items.updateItems([tokenId], (items) => {
    for (const item of items) {
      const existing = item.metadata?.[STATS_METADATA_KEY] as
        | DaggerheartStats
        | undefined;
      if (!existing) continue;
      const nextStats = normalizeStats(updater(existing));
      if (
        existing.name.trim().toLowerCase() !==
        nextStats.name.trim().toLowerCase()
      ) {
        renames.push({
          oldName: existing.name,
          newName: nextStats.name,
          id: item.id,
        });
      }
      item.metadata[STATS_METADATA_KEY] = nextStats;
    }
  });
  for (const r of renames) {
    await migratePortraitOnRename(r.oldName, r.newName, r.id);
  }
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

export function readOrderFromMetadata(
  metadata: Record<string, unknown>
): string[] {
  const raw = metadata?.[ORDER_METADATA_KEY];
  if (!Array.isArray(raw)) return [];
  return raw.filter((x): x is string => typeof x === "string" && x.length > 0);
}

export async function saveOrderToScene(order: string[]): Promise<void> {
  const unique = Array.from(new Set(order.filter(Boolean)));
  await OBR.scene.setMetadata({
    [ORDER_METADATA_KEY]: unique,
  });
}

export function readGmAttacksFromMetadata(
  metadata: Record<string, unknown>
): GmAttackEntry[] {
  const raw = metadata?.[GM_ATTACKS_METADATA_KEY];
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((x): x is GmAttackEntry => Boolean(x && typeof x === "object"))
    .map(normalizeGmAttack)
    .filter((a) => a.id.length > 0);
}

export async function saveGmAttacksToScene(
  attacks: GmAttackEntry[]
): Promise<void> {
  const normalized = attacks
    .map(normalizeGmAttack)
    .filter((a) => a.id.length > 0);
  await OBR.scene.setMetadata({
    [GM_ATTACKS_METADATA_KEY]: normalized,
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
  if (action.targetDamages && action.targetDamages.length > 0) {
    const lossById = new Map<string, number>();
    for (const d of action.targetDamages) {
      if (d.hpLost !== 0) {
        lossById.set(d.tokenId, (lossById.get(d.tokenId) ?? 0) + d.hpLost);
      }
    }
    const ids = Array.from(lossById.keys());
    if (ids.length > 0) {
      await OBR.scene.items.updateItems(ids, (items) => {
        for (const item of items) {
          const existing = item.metadata?.[STATS_METADATA_KEY] as
            | DaggerheartStats
            | undefined;
          const loss = lossById.get(item.id) ?? 0;
          if (!existing || loss === 0) continue;
          item.metadata[STATS_METADATA_KEY] = normalizeStats({
            ...existing,
            hp: {
              ...existing.hp,
              current: Math.max(
                0,
                Math.min(existing.hp.max, existing.hp.current - loss)
              ),
            },
          });
        }
      });
      await Promise.all(ids.map((id) => syncSingleTokenOverlay(id)));
    }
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

function isValidStoredRoll(val: unknown): val is RollPayload {
  if (!val || typeof val !== "object") return false;
  const obj = val as Record<string, unknown>;
  if (typeof obj.id !== "string" || typeof obj.kind !== "string") return false;
  if (obj.kind === "attack") {
    return Array.isArray(obj.targets) && obj.targets.length > 0;
  }
  return obj.kind === "weapon" || obj.kind === "duality";
}

export function loadStoredRollLog(): RollPayload[] {
  try {
    const raw = sessionStorage.getItem(ROLL_LOG_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter(isValidStoredRoll).slice(0, 20)
      : [];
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

// ==================== CARDS STORAGE HELPERS ====================

export function readCardDeckFromItem(item: Item): CharacterCardDeck {
  return normalizeCardDeck(item.metadata?.[CARDS_METADATA_KEY]);
}

export async function updateCharacterCardDeck(
  tokenId: string,
  updater: (current: CharacterCardDeck) => CharacterCardDeck
): Promise<void> {
  await OBR.scene.items.updateItems([tokenId], (items) => {
    for (const item of items) {
      const existing = normalizeCardDeck(item.metadata?.[CARDS_METADATA_KEY]);
      item.metadata[CARDS_METADATA_KEY] = normalizeCardDeck(updater(existing));
    }
  });
}

function isValidCustomCard(val: unknown): val is CatalogCard {
  if (!val || typeof val !== "object") return false;
  const obj = val as Record<string, unknown>;
  return (
    typeof obj.id === "string" &&
    obj.id.length > 0 &&
    typeof obj.name === "string" &&
    obj.name.trim().length > 0 &&
    (obj.category === "domain" ||
      obj.category === "subclass" ||
      obj.category === "ancestry" ||
      obj.category === "community" ||
      obj.category === "transformation")
  );
}

export function readCustomCardsFromMetadata(
  metadata: Record<string, unknown>
): CatalogCard[] {
  const raw = metadata?.[CUSTOM_CARDS_METADATA_KEY];
  if (!Array.isArray(raw)) return [];
  return raw.filter(isValidCustomCard).map((c) => ({
    ...c,
    isCustom: true,
    group: String(c.group || "Custom").trim() || "Custom",
    cardType: String(c.cardType || "Ability").trim() || "Ability",
    level:
      typeof c.level === "number" && Number.isFinite(c.level)
        ? Math.max(0, Math.min(10, Math.round(c.level)))
        : 1,
    recallCost:
      typeof c.recallCost === "number" && Number.isFinite(c.recallCost)
        ? Math.max(0, Math.min(12, Math.round(c.recallCost)))
        : 0,
    usesTokens: Boolean(c.usesTokens),
  }));
}

export async function saveCustomCardsToScene(
  cards: CatalogCard[]
): Promise<void> {
  const cleaned = cards.filter(isValidCustomCard).map((c) => ({
    ...c,
    isCustom: true,
  }));
  await OBR.scene.setMetadata({
    [CUSTOM_CARDS_METADATA_KEY]: cleaned,
  });
}

// ==================== SCENE SETTINGS (GM-MANAGED) ====================

export function readSceneSettingsFromMetadata(
  metadata: Record<string, unknown>
): SceneSettings {
  const raw = metadata?.[SCENE_SETTINGS_METADATA_KEY];
  if (!raw || typeof raw !== "object") {
    return { ...DEFAULT_SCENE_SETTINGS };
  }
  const obj = raw as Record<string, unknown>;
  return {
    restMode: Boolean(obj.restMode),
    showMapOverlays:
      typeof obj.showMapOverlays === "boolean"
        ? obj.showMapOverlays
        : DEFAULT_SCENE_SETTINGS.showMapOverlays,
  };
}

export async function saveSceneSettingsToScene(
  next: SceneSettings
): Promise<void> {
  const safe: SceneSettings = {
    restMode: Boolean(next.restMode),
    showMapOverlays: Boolean(next.showMapOverlays),
  };
  await OBR.scene.setMetadata({
    [SCENE_SETTINGS_METADATA_KEY]: safe,
  });
}
