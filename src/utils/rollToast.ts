import OBR from "@owlbear-rodeo/sdk";
import {
  LAST_TOAST_STORAGE_KEY,
  ROLL_POPOVER_ID,
  RollPayload,
} from "../types";
import { formatRollNotification } from "./dice";

export async function showRollToastPopover(payload: RollPayload): Promise<void> {
  try {
    const [vw, vh] = await Promise.all([
      OBR.viewport.getWidth(),
      OBR.viewport.getHeight(),
    ]);

    const json = JSON.stringify(payload);
    try {
      localStorage.setItem(LAST_TOAST_STORAGE_KEY, json);
    } catch {
      // Ignore storage errors
    }

    const encoded = encodeURIComponent(json);
    const query =
      encoded.length <= 1600
        ? `r=${encoded}`
        : `id=${encodeURIComponent(payload.id)}`;

    const width = payload.kind === "attack" ? 356 : 330;
    let height = 122;
    if (payload.kind === "duality") {
      height = 136;
    } else if (payload.kind === "attack") {
      if (payload.targets.length <= 1) {
        height = payload.anyHit ? 182 : 142;
      } else {
        const visibleRows = Math.min(payload.targets.length, 6);
        const base = payload.anyHit ? 188 : 146;
        height = base + visibleRows * 25;
      }
    }

    await OBR.popover.open({
      id: ROLL_POPOVER_ID,
      url: `/roll-toast.html?${query}`,
      width,
      height,
      anchorReference: "POSITION",
      anchorPosition: {
        left: Math.max(16, vw - 18),
        top: Math.max(16, vh - 18),
      },
      anchorOrigin: { horizontal: "RIGHT", vertical: "BOTTOM" },
      transformOrigin: { horizontal: "RIGHT", vertical: "BOTTOM" },
      disableClickAway: true,
      hidePaper: true,
    });
  } catch (err) {
    console.error("[Daggerheart Tracker] Roll toast error:", err);
    await OBR.notification.show(formatRollNotification(payload), "DEFAULT");
  }
}
