import OBR from "@owlbear-rodeo/sdk";
import { ROLL_POPOVER_ID, RollPayload } from "../types";
import { formatRollNotification } from "./dice";

export async function showRollToastPopover(payload: RollPayload): Promise<void> {
  try {
    const [vw, vh] = await Promise.all([
      OBR.viewport.getWidth(),
      OBR.viewport.getHeight(),
    ]);

    const encoded = encodeURIComponent(JSON.stringify(payload));
    const width = payload.kind === "attack" ? 348 : 330;
    let height = 122;
    if (payload.kind === "duality") {
      height = 136;
    } else if (payload.kind === "attack") {
      height = payload.isHit ? 182 : 142;
    }

    await OBR.popover.open({
      id: ROLL_POPOVER_ID,
      url: `/roll-toast.html?r=${encoded}`,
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
