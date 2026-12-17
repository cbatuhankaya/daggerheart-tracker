import OBR, { isImage, Item } from "@owlbear-rodeo/sdk";
import {
  createDefaultStats,
  EXTENSION_ID,
  ROLL_BROADCAST_CHANNEL,
  RollPayload,
  STATS_METADATA_KEY,
} from "./types";
import { removeTokenOverlays, syncAllOverlays } from "./utils/overlays";
import { showRollToastPopover } from "./utils/rollToast";

let syncTimer: number | null = null;
let isSyncing = false;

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
  // Single "Tracker'a Ekle" button (defaults to PC; PC/NPC toggled inside panel)
  await OBR.contextMenu.create({
    id: `${EXTENSION_ID}/add-token`,
    icons: [
      {
        icon: "/add-token.svg",
        label: "Tracker'a Ekle",
        filter: {
          every: [
            { key: "type", value: "IMAGE" },
            { key: ["metadata", STATS_METADATA_KEY], value: undefined, operator: "==" },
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
          const displayName = item.text?.plainText?.trim() || item.name || "Kahraman";
          item.metadata[STATS_METADATA_KEY] = createDefaultStats("pc", displayName);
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
        label: "Tracker'dan Kaldır",
        filter: {
          every: [
            { key: ["metadata", STATS_METADATA_KEY], value: undefined, operator: "!=" },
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

  // Embedded Daggerheart Stats panel directly inside the token click menu
  await OBR.contextMenu.create({
    id: `${EXTENSION_ID}/edit-stats`,
    icons: [
      {
        icon: "/edit-stats.svg",
        label: "Daggerheart Stats",
        filter: {
          every: [
            { key: ["metadata", STATS_METADATA_KEY], value: undefined, operator: "!=" },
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

OBR.onReady(async () => {
  await setupContextMenus();

  OBR.scene.onReadyChange((ready) => {
    if (ready) {
      scheduleOverlaySync();
    }
  });

  OBR.scene.items.onChange((items) => {
    scheduleOverlaySync(items);
  });

  // Show incoming public rolls from other players in bottom-right corner popup
  OBR.broadcast.onMessage(ROLL_BROADCAST_CHANNEL, (event) => {
    const payload = event.data as RollPayload;
    if (!payload || !payload.id) return;
    showRollToastPopover(payload);
  });

  if (await OBR.scene.isReady()) {
    scheduleOverlaySync();
  }
});
