import OBR, { isImage, Item } from "@owlbear-rodeo/sdk";
import {
  createDefaultStats,
  EXTENSION_ID,
  GameActionPayload,
  GM_ACTION_CHANNEL,
  isDaggerheartStats,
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
import { createAttackRoll, makeId } from "./utils/dice";
import {
  appendStoredRollLog,
  applyGameActionAsGM,
  dispatchGameAction,
} from "./utils/obrHelpers";
import { removeTokenOverlays, syncAllOverlays } from "./utils/overlays";
import { showRollToastPopover } from "./utils/rollToast";

let syncTimer: number | null = null;
let isSyncing = false;
let activePendingAttack: PendingAttack | null = null;
const processedActions = new Set<string>();

function readPendingAttack(): PendingAttack | null {
  if (activePendingAttack) return activePendingAttack;
  try {
    const raw = localStorage.getItem(PENDING_ATTACK_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as PendingAttack;
    if (!parsed || typeof parsed.attackerTokenId !== "string") return null;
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

async function exitTargetingTool(): Promise<void> {
  clearPendingAttack();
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

async function resolveTargetToken(clickedItem: Item | undefined): Promise<Item | null> {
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

async function handleAttackTargetClick(clickedItem: Item | undefined): Promise<void> {
  const pending = readPendingAttack();
  if (!pending) {
    await OBR.notification.show(
      "Click the sword icon next to a PC weapon in Daggerheart Tracker first.",
      "INFO"
    );
    await exitTargetingTool();
    return;
  }

  const targetToken = await resolveTargetToken(clickedItem);
  if (!targetToken) {
    await OBR.notification.show(
      "Click a tracked NPC token to attack (press Esc to cancel).",
      "WARNING"
    );
    return;
  }

  const rawTargetStats = targetToken.metadata?.[STATS_METADATA_KEY];
  if (!isDaggerheartStats(rawTargetStats)) {
    await OBR.notification.show("That token is not tracked.", "WARNING");
    return;
  }

  const targetStats = normalizeStats(rawTargetStats);
  if (targetStats.type !== "npc") {
    await OBR.notification.show(
      "Automated attacks only target NPC tokens (press Esc to cancel).",
      "INFO"
    );
    return;
  }

  // Consume pending attack and switch back to Move tool right away
  await exitTargetingTool();

  const attackPayload = createAttackRoll({
    rollerName: pending.rollerName,
    rollerColor: pending.rollerColor,
    attackerName: pending.attackerName,
    targetName: targetStats.name,
    weaponName: pending.weaponName,
    hitMod: pending.hitMod,
    damageFormula: pending.damageFormula,
    advantageMode: pending.advantageMode,
    targetDifficulty: targetStats.evasionOrDifficulty,
    targetThresholds: targetStats.thresholds,
    isSecret: pending.isSecret,
  });

  if (!attackPayload) {
    await OBR.notification.show(
      `Invalid damage formula: "${pending.damageFormula}" (e.g. 1d8+2)`,
      "WARNING"
    );
    return;
  }

  // Build automated HP / Hope / Fear state updates
  const action: GameActionPayload = { actionId: makeId() };
  if (attackPayload.isHit && (attackPayload.hpLost ?? 0) > 0) {
    action.npcDamage = {
      tokenId: targetToken.id,
      hpLost: attackPayload.hpLost!,
    };
  }
  if (attackPayload.hopeAdded) {
    action.pcHope = {
      tokenId: pending.attackerTokenId,
      delta: 1,
    };
  } else if (attackPayload.fearAdded) {
    action.dmFear = { delta: 1 };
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
        label: "Select NPC Target",
        filter: {
          activeTools: [TARGET_TOOL_ID],
        },
      },
    ],
    cursors: [{ cursor: "crosshair" }],
    onDeactivate() {
      clearPendingAttack();
    },
    onKeyDown(_context, event) {
      if (event.key === "Escape") {
        void (async () => {
          await OBR.notification.show("Attack targeting cancelled.", "INFO");
          await exitTargetingTool();
        })();
      }
    },
    onToolClick(_context, event) {
      void handleAttackTargetClick(event.target);
    },
  });
}

OBR.onReady(async () => {
  await Promise.all([setupContextMenus(), setupTargetingTool()]);

  OBR.scene.onReadyChange((ready) => {
    if (ready) {
      scheduleOverlaySync();
    }
  });

  OBR.scene.items.onChange((items) => {
    scheduleOverlaySync(items);
  });

  // Receive pending attack setup from the local panel iframe
  OBR.broadcast.onMessage(START_ATTACK_CHANNEL, (event) => {
    const data = event.data as PendingAttack;
    if (data && typeof data.attackerTokenId === "string") {
      activePendingAttack = data;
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
      console.error("[Daggerheart Tracker] Failed to apply player action:", err);
    }
    })();
  });

  if (await OBR.scene.isReady()) {
    scheduleOverlaySync();
  }
});
