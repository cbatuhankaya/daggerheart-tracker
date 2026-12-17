import OBR, { buildShape, isImage, Item } from "@owlbear-rodeo/sdk";
import {
  createDefaultStats,
  EXTENSION_ID,
  GameActionPayload,
  GM_ACTION_CHANNEL,
  isDaggerheartStats,
  LAST_GM_ATTACK_ID_KEY,
  LAST_PC_ATTACK_ID_KEY,
  LOCAL_ROLL_LOG_CHANNEL,
  normalizeStats,
  PENDING_ATTACK_STORAGE_KEY,
  PendingAttack,
  ROLL_BROADCAST_CHANNEL,
  RollPayload,
  START_ATTACK_CHANNEL,
  STATS_METADATA_KEY,
  TARGET_MODE_ID,
  TARGET_TOOL_ID,
} from "./types";
import {
  AttackTargetInput,
  createAttackRoll,
  createGmAttackRoll,
  makeId,
} from "./utils/dice";
import {
  appendStoredRollLog,
  applyGameActionAsGM,
  dispatchGameAction,
} from "./utils/obrHelpers";
import { removeTokenOverlays, syncAllOverlays } from "./utils/overlays";
import { showRollToastPopover } from "./utils/rollToast";

const TARGET_RING_PREFIX = "dh-target-ring-";

let syncTimer: number | null = null;
let isSyncing = false;
let activePendingAttack: PendingAttack | null = null;
let selectedTargetIds: string[] = [];
let isExecutingAttack = false;
let toggleChain: Promise<void> = Promise.resolve();
const activeRingIds = new Set<string>();
const processedActions = new Set<string>();

function isValidPendingAttack(val: unknown): val is PendingAttack {
  if (!val || typeof val !== "object") return false;
  const obj = val as Record<string, unknown>;
  if (obj.attackSource !== "pc" && obj.attackSource !== "gm") return false;
  if (typeof obj.attackerName !== "string") return false;
  if (obj.attackSource === "pc" && typeof obj.attackerTokenId !== "string") {
    return false;
  }
  return typeof obj.createdAt === "number";
}

function readPendingAttack(): PendingAttack | null {
  if (activePendingAttack) return activePendingAttack;
  try {
    const raw = localStorage.getItem(PENDING_ATTACK_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!isValidPendingAttack(parsed)) return null;
    // Expire stale pending attacks after 5 minutes
    if (Date.now() - parsed.createdAt > 5 * 60 * 1000) {
      clearPendingAttack();
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function clearPendingAttack(): void {
  activePendingAttack = null;
  try {
    localStorage.removeItem(PENDING_ATTACK_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}

async function addTargetRing(token: Item, ringColor: string): Promise<void> {
  const ringId = `${TARGET_RING_PREFIX}${token.id}`;
  try {
    const bounds = await OBR.scene.items.getItemBounds([token.id]);
    // Guard against deselection or attack execution completing during await
    if (!selectedTargetIds.includes(token.id)) return;

    const diameter = Math.max(bounds.width, bounds.height) * 1.14;
    const strokeW = Math.max(4, Math.round(diameter * 0.038));

    const ring = buildShape()
      .id(ringId)
      .name("DH Target Ring")
      .layer("ATTACHMENT")
      .locked(true)
      .disableHit(true)
      .visible(true)
      .zIndex((token.zIndex ?? 0) + 50)
      .shapeType("CIRCLE")
      .position({ x: bounds.center.x, y: bounds.center.y })
      .width(diameter)
      .height(diameter)
      .fillColor(ringColor)
      .fillOpacity(0.14)
      .strokeColor(ringColor)
      .strokeWidth(strokeW)
      .strokeOpacity(0.95)
      .build();

    if (activeRingIds.has(ringId)) {
      await OBR.scene.local.deleteItems([ringId]);
    }
    activeRingIds.add(ringId);
    await OBR.scene.local.addItems([ring]);
  } catch (err) {
    console.error("[Daggerheart Tracker] Failed to add target ring:", err);
  }
}

async function removeTargetRing(tokenId: string): Promise<void> {
  const ringId = `${TARGET_RING_PREFIX}${tokenId}`;
  activeRingIds.delete(ringId);
  try {
    await OBR.scene.local.deleteItems([ringId]);
  } catch {
    // Ignore if already removed
  }
}

async function clearAllTargetRings(): Promise<void> {
  selectedTargetIds = [];
  const toDelete = new Set<string>(activeRingIds);
  activeRingIds.clear();
  try {
    const existing = await OBR.scene.local.getItems((item) =>
      item.id.startsWith(TARGET_RING_PREFIX)
    );
    for (const item of existing) {
      toDelete.add(item.id);
    }
    if (toDelete.size > 0) {
      await OBR.scene.local.deleteItems(Array.from(toDelete));
    }
  } catch {
    // Ignore if scene is not ready
  }
}

async function exitTargetingTool(): Promise<void> {
  clearPendingAttack();
  await clearAllTargetRings();
  try {
    await OBR.tool.activateTool("rodeo.owlbear.tool/move");
  } catch {
    // Ignore if tool switch fails
  }
}

function scheduleOverlaySync(items?: Item[]) {
  if (syncTimer !== null) {
    window.clearTimeout(syncTimer);
  }
  syncTimer = window.setTimeout(async () => {
    syncTimer = null;
    if (isSyncing) return;
    isSyncing = true;
    try {
      const role = await OBR.player.getRole();
      if (role === "GM") {
        await syncAllOverlays(items);
      }
    } catch (err) {
      console.error("[Daggerheart Tracker] Overlay sync error:", err);
    } finally {
      isSyncing = false;
    }
  }, 80);
}

async function setupContextMenus() {
  // Single "Add to Tracker" action (defaults to PC; PC/NPC can be toggled inside panel)
  await OBR.contextMenu.create({
    id: `${EXTENSION_ID}/add-token`,
    icons: [
      {
        icon: "/add-token.svg",
        label: "Add to Tracker",
        filter: {
          every: [
            { key: "type", value: "IMAGE" },
            {
              key: ["metadata", STATS_METADATA_KEY],
              value: undefined,
              operator: "==",
            },
          ],
          some: [
            { key: "layer", value: "CHARACTER", coordinator: "||" },
            { key: "layer", value: "MOUNT" },
          ],
        },
      },
    ],
    async onClick(context) {
      const targetIds = context.items.filter(isImage).map((i) => i.id);
      if (targetIds.length === 0) return;

      await OBR.scene.items.updateItems(targetIds, (items) => {
        for (const item of items) {
          if (!isImage(item)) continue;
          const displayName = item.text?.plainText?.trim() || item.name || "Hero";
          item.metadata[STATS_METADATA_KEY] = createDefaultStats(
            "pc",
            displayName
          );
        }
      });
      await syncAllOverlays();
    },
  });

  // Remove from Tracker (GM only)
  await OBR.contextMenu.create({
    id: `${EXTENSION_ID}/remove`,
    icons: [
      {
        icon: "/remove.svg",
        label: "Remove from Tracker",
        filter: {
          every: [
            {
              key: ["metadata", STATS_METADATA_KEY],
              value: undefined,
              operator: "!=",
            },
          ],
          roles: ["GM"],
        },
      },
    ],
    async onClick(context) {
      const targetIds = context.items.map((i) => i.id);
      if (targetIds.length === 0) return;

      await OBR.scene.items.updateItems(targetIds, (items) => {
        for (const item of items) {
          if (item.metadata && STATS_METADATA_KEY in item.metadata) {
            delete item.metadata[STATS_METADATA_KEY];
          }
        }
      });
      await removeTokenOverlays(targetIds);
    },
  });

  // Embedded Daggerheart Stats editor inside the token context menu
  await OBR.contextMenu.create({
    id: `${EXTENSION_ID}/edit-stats`,
    icons: [
      {
        icon: "/edit-stats.svg",
        label: "Daggerheart Stats",
        filter: {
          every: [
            {
              key: ["metadata", STATS_METADATA_KEY],
              value: undefined,
              operator: "!=",
            },
          ],
          max: 1,
        },
      },
    ],
    embed: {
      url: "/embed.html",
      height: 136,
    },
  });
}

async function resolveTargetToken(
  clickedItem: Item | undefined
): Promise<Item | null> {
  if (!clickedItem) return null;
  if (isDaggerheartStats(clickedItem.metadata?.[STATS_METADATA_KEY])) {
    return clickedItem;
  }
  if (clickedItem.attachedTo) {
    const parents = await OBR.scene.items.getItems([clickedItem.attachedTo]);
    const parent = parents[0];
    if (parent && isDaggerheartStats(parent.metadata?.[STATS_METADATA_KEY])) {
      return parent;
    }
  }
  return null;
}

function validateTargetForPending(
  pending: PendingAttack,
  token: Item | null
): { ok: true; token: Item } | { ok: false; message: string } {
  const expectedType = pending.attackSource === "gm" ? "pc" : "npc";
  const expectedLabel = expectedType === "pc" ? "PC" : "NPC";

  if (!token) {
    return {
      ok: false,
      message: `Click a tracked ${expectedLabel} token to target (Shift+Click for multi-target, Esc to cancel).`,
    };
  }

  const rawStats = token.metadata?.[STATS_METADATA_KEY];
  if (!isDaggerheartStats(rawStats)) {
    return {
      ok: false,
      message: "That token is not tracked.",
    };
  }

  const stats = normalizeStats(rawStats);
  if (stats.type !== expectedType) {
    return {
      ok: false,
      message:
        pending.attackSource === "gm"
          ? "GM attacks can only target PC tokens (Esc to cancel)."
          : "PC attacks can only target NPC tokens (Esc to cancel).",
    };
  }

  return { ok: true, token };
}

async function executeAttackOnTargetIds(
  pending: PendingAttack,
  targetIds: string[]
): Promise<void> {
  if (isExecutingAttack || targetIds.length === 0) return;
  isExecutingAttack = true;

  try {
    if (pending.attackSource === "gm") {
      const role = await OBR.player.getRole();
      if (role !== "GM") {
        await exitTargetingTool();
        return;
      }
    }

    const expectedType = pending.attackSource === "gm" ? "pc" : "npc";
    const freshItems = await OBR.scene.items.getItems(targetIds);
    const byId = new Map<string, Item>();
    for (const item of freshItems) {
      byId.set(item.id, item);
    }

    const targetInputs: AttackTargetInput[] = [];
    for (const id of targetIds) {
      const item = byId.get(id);
      if (!item) continue;
      const raw = item.metadata?.[STATS_METADATA_KEY];
      if (!isDaggerheartStats(raw)) continue;
      const stats = normalizeStats(raw);
      if (stats.type !== expectedType) continue;
      targetInputs.push({
        tokenId: item.id,
        name: stats.name,
        defense: stats.evasionOrDifficulty,
        thresholds: stats.thresholds,
      });
    }

    // Consume pending attack, remove local rings, and switch back to Move tool immediately
    await exitTargetingTool();

    if (targetInputs.length === 0) {
      await OBR.notification.show(
        "No valid targets remained for the attack.",
        "WARNING"
      );
      return;
    }

    const attackPayload =
      pending.attackSource === "gm"
        ? createGmAttackRoll({
            rollerName: pending.rollerName,
            rollerColor: pending.rollerColor,
            attackerName: pending.attackerName,
            hitMod: pending.hitMod,
            damageFormula: pending.damageFormula,
            advantageMode: pending.advantageMode,
            targets: targetInputs,
            isSecret: pending.isSecret,
          })
        : createAttackRoll({
            rollerName: pending.rollerName,
            rollerColor: pending.rollerColor,
            attackerName: pending.attackerName,
            weaponName: pending.weaponName,
            hitMod: pending.hitMod,
            damageFormula: pending.damageFormula,
            advantageMode: pending.advantageMode,
            targets: targetInputs,
            isSecret: pending.isSecret,
          });

    if (!attackPayload) {
      await OBR.notification.show(
        `Invalid damage formula: "${pending.damageFormula}" (e.g. 1d8+2)`,
        "WARNING"
      );
      return;
    }

    // Record execution ID so one-shot advantage/disadvantage toggles reset reliably
    try {
      const storageKey =
        pending.attackSource === "gm"
          ? LAST_GM_ATTACK_ID_KEY
          : LAST_PC_ATTACK_ID_KEY;
      localStorage.setItem(storageKey, attackPayload.id);
    } catch {
      // Ignore storage errors
    }

    // Build automated HP / Hope / Fear state updates (Hope/Fear granted at most once)
    const action: GameActionPayload = { actionId: makeId() };
    const targetDamages = attackPayload.targets
      .filter((t) => t.isHit && (t.hpLost ?? 0) > 0)
      .map((t) => ({ tokenId: t.tokenId, hpLost: t.hpLost! }));

    if (targetDamages.length > 0) {
      action.targetDamages = targetDamages;
    }

    if (pending.attackSource === "pc") {
      if (attackPayload.hopeAdded && pending.attackerTokenId) {
        action.pcHope = {
          tokenId: pending.attackerTokenId,
          delta: 1,
        };
      } else if (attackPayload.fearAdded) {
        action.dmFear = { delta: 1 };
      }
    }

    await dispatchGameAction(action);

    // Persist in local roll log & notify local panel if open
    appendStoredRollLog(attackPayload);
    await OBR.broadcast.sendMessage(LOCAL_ROLL_LOG_CHANNEL, attackPayload, {
      destination: "LOCAL",
    });

    // Show bottom-right toast locally & broadcast to other players if public
    await showRollToastPopover(attackPayload);
    if (!attackPayload.isSecret) {
      await OBR.broadcast.sendMessage(ROLL_BROADCAST_CHANNEL, attackPayload, {
        destination: "REMOTE",
      });
    }
  } finally {
    isExecutingAttack = false;
  }
}

async function handleAttackTargetClick(
  clickedItem: Item | undefined,
  shiftKey: boolean
): Promise<void> {
  if (isExecutingAttack) return;

  const pending = readPendingAttack();
  if (!pending) {
    await OBR.notification.show(
      "Click a sword icon in Daggerheart Tracker first to start targeting.",
      "INFO"
    );
    await exitTargetingTool();
    return;
  }

  // Shift + Left Click toggles multi-target selection with local-only highlight rings
  if (shiftKey) {
    toggleChain = toggleChain.then(async () => {
      if (isExecutingAttack) return;
      const resolved = await resolveTargetToken(clickedItem);
      const check = validateTargetForPending(pending, resolved);
      if (!check.ok) {
        await OBR.notification.show(check.message, "WARNING");
        return;
      }

      const token = check.token;
      const existingIdx = selectedTargetIds.indexOf(token.id);
      if (existingIdx >= 0) {
        selectedTargetIds.splice(existingIdx, 1);
        await removeTargetRing(token.id);
      } else {
        selectedTargetIds.push(token.id);
        const ringColor =
          pending.attackSource === "gm" ? "#f59e0b" : "#ef4444";
        await addTargetRing(token, ringColor);
      }
    });
    await toggleChain;
    return;
  }

  // Ensure any recent Shift+Click toggle finished before handling normal click
  await toggleChain;
  if (isExecutingAttack) return;

  const resolved = await resolveTargetToken(clickedItem);

  if (selectedTargetIds.length > 0) {
    if (resolved) {
      const check = validateTargetForPending(pending, resolved);
      if (check.ok && !selectedTargetIds.includes(check.token.id)) {
        selectedTargetIds.push(check.token.id);
      }
      await executeAttackOnTargetIds(pending, [...selectedTargetIds]);
    } else {
      await OBR.notification.show(
        "Press Enter to confirm selected targets, Shift+Click to toggle targets, or Esc to cancel.",
        "INFO"
      );
    }
    return;
  }

  const check = validateTargetForPending(pending, resolved);
  if (!check.ok) {
    await OBR.notification.show(check.message, "WARNING");
    return;
  }

  await executeAttackOnTargetIds(pending, [check.token.id]);
}

async function confirmMultiTargetsIfReady(): Promise<void> {
  await toggleChain;
  if (isExecutingAttack || selectedTargetIds.length === 0) return;
  const pending = readPendingAttack();
  if (!pending) {
    await exitTargetingTool();
    return;
  }
  await executeAttackOnTargetIds(pending, [...selectedTargetIds]);
}

async function setupTargetingTool() {
  await OBR.tool.create({
    id: TARGET_TOOL_ID,
    icons: [
      {
        icon: "/target-tool.svg",
        label: "Daggerheart Attack Target",
      },
    ],
    defaultMode: TARGET_MODE_ID,
  });

  await OBR.tool.createMode({
    id: TARGET_MODE_ID,
    icons: [
      {
        icon: "/target-tool.svg",
        label: "Select Attack Target",
        filter: {
          activeTools: [TARGET_TOOL_ID],
        },
      },
    ],
    cursors: [{ cursor: "crosshair" }],
    onDeactivate() {
      clearPendingAttack();
      void clearAllTargetRings();
    },
    onKeyDown(_context, event) {
      if (event.key === "Escape") {
        void (async () => {
          await OBR.notification.show("Attack targeting cancelled.", "INFO");
          await exitTargetingTool();
        })();
      } else if (event.key === "Enter") {
        void confirmMultiTargetsIfReady();
      }
    },
    onKeyUp(_context, event) {
      if (event.key === "Shift") {
        void confirmMultiTargetsIfReady();
      }
    },
    onToolClick(_context, event) {
      void handleAttackTargetClick(event.target, Boolean(event.shiftKey));
    },
  });
}

OBR.onReady(async () => {
  await Promise.all([setupContextMenus(), setupTargetingTool()]);

  OBR.scene.onReadyChange((ready) => {
    if (ready) {
      scheduleOverlaySync();
    } else {
      clearPendingAttack();
      selectedTargetIds = [];
      activeRingIds.clear();
    }
  });

  OBR.scene.items.onChange((items) => {
    scheduleOverlaySync(items);
  });

  // Receive pending attack setup from the local panel iframe
  OBR.broadcast.onMessage(START_ATTACK_CHANNEL, (event) => {
    const data = event.data;
    if (isValidPendingAttack(data)) {
      activePendingAttack = data;
      void clearAllTargetRings();
    }
  });

  // Show incoming public rolls from other players in the bottom-right popup
  OBR.broadcast.onMessage(ROLL_BROADCAST_CHANNEL, (event) => {
    const payload = event.data as RollPayload;
    if (!payload || !payload.id) return;
    appendStoredRollLog(payload);
    showRollToastPopover(payload);
  });

  // GM receives automated combat/resource actions triggered by Players
  OBR.broadcast.onMessage(GM_ACTION_CHANNEL, (event) => {
    void (async () => {
      const action = event.data as GameActionPayload;
      if (!action || typeof action.actionId !== "string") return;
      if (processedActions.has(action.actionId)) return;

      const role = await OBR.player.getRole();
      if (role !== "GM") return;

      processedActions.add(action.actionId);
      if (processedActions.size > 200) {
        const oldest = processedActions.values().next().value;
        if (oldest) processedActions.delete(oldest);
      }

      try {
        await applyGameActionAsGM(action);
      } catch (err) {
        console.error(
          "[Daggerheart Tracker] Failed to apply player action:",
          err
        );
      }
    })();
  });

  if (await OBR.scene.isReady()) {
    scheduleOverlaySync();
  }
});
