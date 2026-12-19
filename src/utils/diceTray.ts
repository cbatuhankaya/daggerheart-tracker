import OBR from "@owlbear-rodeo/sdk";
import {
  DICE_3D_ENABLED_KEY,
  DICE_TRAY_ACK_CHANNEL,
  DICE_TRAY_PENDING_KEY,
  DICE_TRAY_POPOVER_ID,
  DICE_TRAY_STAGE_CHANNEL,
  DICE_TRAY_STATE_KEY,
  DiceTrayRollRequest,
} from "../types";

export const DICE_TRAY_WIDTH = 382;
export const DICE_TRAY_HEIGHT = 600;
const OPENING_GRACE_MS = 1400;
const ACK_TIMEOUT_MS = 240;

interface TrayStateRecord {
  status: "opening" | "open" | "closed";
  updatedAt: number;
}

export function is3dDiceEnabled(): boolean {
  try {
    const raw = localStorage.getItem(DICE_3D_ENABLED_KEY);
    if (raw === null) return true; // Enabled by default on +dice branch
    return raw === "true";
  } catch {
    return true;
  }
}

export function set3dDiceEnabled(enabled: boolean): void {
  try {
    localStorage.setItem(DICE_3D_ENABLED_KEY, enabled ? "true" : "false");
  } catch {
    // Ignore storage errors
  }
}

export function readDiceTrayState(): TrayStateRecord | null {
  try {
    const raw = localStorage.getItem(DICE_TRAY_STATE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<TrayStateRecord>;
    if (
      (parsed.status === "opening" ||
        parsed.status === "open" ||
        parsed.status === "closed") &&
      typeof parsed.updatedAt === "number"
    ) {
      return { status: parsed.status, updatedAt: parsed.updatedAt };
    }
    return null;
  } catch {
    return null;
  }
}

export function writeDiceTrayState(
  status: "opening" | "open" | "closed"
): void {
  try {
    const rec: TrayStateRecord = { status, updatedAt: Date.now() };
    localStorage.setItem(DICE_TRAY_STATE_KEY, JSON.stringify(rec));
  } catch {
    // Ignore storage errors
  }
}

export function writePendingDiceTrayRequest(
  req: DiceTrayRollRequest | null
): void {
  try {
    if (!req) {
      localStorage.removeItem(DICE_TRAY_PENDING_KEY);
    } else {
      localStorage.setItem(DICE_TRAY_PENDING_KEY, JSON.stringify(req));
    }
  } catch {
    // Ignore storage errors
  }
}

export function readPendingDiceTrayRequest(): DiceTrayRollRequest | null {
  try {
    const raw = localStorage.getItem(DICE_TRAY_PENDING_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as DiceTrayRollRequest;
    if (
      !parsed ||
      typeof parsed.requestId !== "string" ||
      typeof parsed.createdAt !== "number"
    ) {
      return null;
    }
    // Expire stale requests older than 3 minutes
    if (Date.now() - parsed.createdAt > 3 * 60 * 1000) {
      localStorage.removeItem(DICE_TRAY_PENDING_KEY);
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

async function tryDeliverToOpenTray(
  req: DiceTrayRollRequest
): Promise<boolean> {
  return new Promise<boolean>((resolve) => {
    let settled = false;
    let unsub: (() => void) | null = null;

    const finish = (acked: boolean) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      try {
        unsub?.();
      } catch {
        // Ignore
      }
      resolve(acked);
    };

    const timer = window.setTimeout(() => finish(false), ACK_TIMEOUT_MS);

    try {
      unsub = OBR.broadcast.onMessage(DICE_TRAY_ACK_CHANNEL, (event) => {
        const data = event.data as { requestId?: string } | undefined;
        if (data && data.requestId === req.requestId) {
          finish(true);
        }
      });

      void OBR.broadcast
        .sendMessage(DICE_TRAY_STAGE_CHANNEL, req, { destination: "LOCAL" })
        .catch(() => finish(false));
    } catch {
      finish(false);
    }
  });
}

export async function openDiceTrayPopover(): Promise<void> {
  const [vw, vh] = await Promise.all([
    OBR.viewport.getWidth(),
    OBR.viewport.getHeight(),
  ]);

  const height = Math.min(DICE_TRAY_HEIGHT, Math.max(360, vh - 36));
  const width = Math.min(DICE_TRAY_WIDTH, Math.max(260, vw - 36));

  writeDiceTrayState("opening");

  await OBR.popover.open({
    id: DICE_TRAY_POPOVER_ID,
    url: "/dice-tray.html",
    width,
    height,
    anchorReference: "POSITION",
    anchorPosition: {
      left: Math.max(16, vw - 18),
      top: 18,
    },
    anchorOrigin: { horizontal: "RIGHT", vertical: "TOP" },
    transformOrigin: { horizontal: "RIGHT", vertical: "TOP" },
    disableClickAway: true,
    hidePaper: true,
  });
}

export async function repositionDiceTrayPopover(
  vw: number,
  vh: number
): Promise<void> {
  const height = Math.min(DICE_TRAY_HEIGHT, Math.max(360, vh - 36));
  const width = Math.min(DICE_TRAY_WIDTH, Math.max(260, vw - 36));
  try {
    await OBR.popover.open({
      id: DICE_TRAY_POPOVER_ID,
      url: "/dice-tray.html",
      width,
      height,
      anchorReference: "POSITION",
      anchorPosition: {
        left: Math.max(16, vw - 18),
        top: 18,
      },
      anchorOrigin: { horizontal: "RIGHT", vertical: "TOP" },
      transformOrigin: { horizontal: "RIGHT", vertical: "TOP" },
      disableClickAway: true,
      hidePaper: true,
    });
  } catch {
    // Ignore if closed
  }
}

export async function closeDiceTrayPopover(): Promise<void> {
  writeDiceTrayState("closed");
  writePendingDiceTrayRequest(null);
  try {
    await OBR.popover.close(DICE_TRAY_POPOVER_ID);
  } catch {
    // Ignore if already closed
  }
}

export async function stageRollInDiceTray(
  req: DiceTrayRollRequest
): Promise<void> {
  writePendingDiceTrayRequest(req);
  const state = readDiceTrayState();

  if (
    state?.status === "opening" &&
    Date.now() - state.updatedAt < OPENING_GRACE_MS
  ) {
    await OBR.broadcast
      .sendMessage(DICE_TRAY_STAGE_CHANNEL, req, { destination: "LOCAL" })
      .catch(() => {});
    return;
  }

  if (state?.status === "open") {
    const delivered = await tryDeliverToOpenTray(req);
    if (delivered) {
      return;
    }
  }

  await openDiceTrayPopover();
}
