import OBR from "@owlbear-rodeo/sdk";
import {
  LAST_TOAST_STORAGE_KEY,
  ROLL_POPOVER_ID,
  ROLL_TOAST_ACK_CHANNEL,
  ROLL_TOAST_CHANNEL,
  ROLL_TOAST_STATE_KEY,
  RollPayload,
  TOAST_QUEUE_STORAGE_KEY,
} from "../types";
import { formatRollNotification } from "./dice";

export const TOAST_POPOVER_WIDTH = 356;
export const MAX_ACTIVE_TOASTS = 4;
const TOAST_QUEUE_TTL_MS = 8000;
const OPENING_GRACE_MS = 900;
const ACK_TIMEOUT_MS = 220;

export interface QueuedToastEntry {
  payload: RollPayload;
  enqueuedAt: number;
}

export interface ToastPopoverState {
  status: "opening" | "open" | "closed";
  updatedAt: number;
}

export function estimateToastCardHeight(payload: RollPayload): number {
  if (payload.kind === "duality") {
    return 126;
  }
  if (payload.kind === "attack") {
    if (payload.targets.length <= 1) {
      return payload.anyHit ? 170 : 132;
    }
    const visibleRows = Math.min(payload.targets.length, 6);
    const base = payload.anyHit ? 174 : 134;
    return base + visibleRows * 26;
  }
  return 116;
}

export function readToastQueue(): QueuedToastEntry[] {
  try {
    const raw = localStorage.getItem(TOAST_QUEUE_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const now = Date.now();
    return parsed
      .filter(
        (entry): entry is QueuedToastEntry =>
          Boolean(
            entry &&
              typeof entry === "object" &&
              entry.payload &&
              typeof entry.payload.id === "string" &&
              typeof entry.enqueuedAt === "number" &&
              now - entry.enqueuedAt <= TOAST_QUEUE_TTL_MS
          )
      )
      .slice(-MAX_ACTIVE_TOASTS);
  } catch {
    return [];
  }
}

export function clearToastQueueStorage(): void {
  try {
    localStorage.removeItem(TOAST_QUEUE_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}

export function enqueueToastInStorage(payload: RollPayload): QueuedToastEntry[] {
  const existing = readToastQueue().filter((e) => e.payload.id !== payload.id);
  const next = [...existing, { payload, enqueuedAt: Date.now() }].slice(
    -MAX_ACTIVE_TOASTS
  );
  try {
    localStorage.setItem(TOAST_QUEUE_STORAGE_KEY, JSON.stringify(next));
    localStorage.setItem(LAST_TOAST_STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage errors
  }
  return next;
}

export function readToastPopoverState(): ToastPopoverState | null {
  try {
    const raw = localStorage.getItem(ROLL_TOAST_STATE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<ToastPopoverState>;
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

export function writeToastPopoverState(
  status: "opening" | "open" | "closed"
): void {
  try {
    const state: ToastPopoverState = { status, updatedAt: Date.now() };
    localStorage.setItem(ROLL_TOAST_STATE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage errors
  }
}

/**
 * Attempts to push a roll to an already-mounted RollToastApp iframe via LOCAL broadcast
 * and waits briefly for an ACK. Returns false if no live popover responded, so caller
 * safely falls back to opening a fresh popover.
 */
async function tryDeliverToOpenToast(payload: RollPayload): Promise<boolean> {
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
        // Ignore unsubscribe errors
      }
      resolve(acked);
    };

    const timer = window.setTimeout(() => finish(false), ACK_TIMEOUT_MS);

    try {
      unsub = OBR.broadcast.onMessage(ROLL_TOAST_ACK_CHANNEL, (event) => {
        const data = event.data as { id?: string } | undefined;
        if (data && data.id === payload.id) {
          finish(true);
        }
      });

      void OBR.broadcast
        .sendMessage(ROLL_TOAST_CHANNEL, payload, { destination: "LOCAL" })
        .catch(() => finish(false));
    } catch {
      finish(false);
    }
  });
}

export async function showRollToastPopover(payload: RollPayload): Promise<void> {
  try {
    const queue = enqueueToastInStorage(payload);
    const state = readToastPopoverState();

    // If a popover is currently opening (rapid back-to-back rolls), let it drain storage + broadcast
    if (
      state?.status === "opening" &&
      Date.now() - state.updatedAt < OPENING_GRACE_MS
    ) {
      await OBR.broadcast
        .sendMessage(ROLL_TOAST_CHANNEL, payload, { destination: "LOCAL" })
        .catch(() => {});
      return;
    }

    // If a popover reports itself open, confirm it is actually alive via fast ACK before skipping open()
    if (state?.status === "open") {
      const delivered = await tryDeliverToOpenToast(payload);
      if (delivered) {
        return;
      }
    }

    const [vw, vh] = await Promise.all([
      OBR.viewport.getWidth(),
      OBR.viewport.getHeight(),
    ]);

    const json = JSON.stringify(payload);
    const encoded = encodeURIComponent(json);
    const query =
      encoded.length <= 1600
        ? `r=${encoded}`
        : `id=${encodeURIComponent(payload.id)}`;

    const stackForHeight = queue.length > 0 ? queue.map((e) => e.payload) : [payload];
    const estimatedStackHeight =
      stackForHeight.reduce(
        (sum, item) => sum + estimateToastCardHeight(item),
        0
      ) +
      Math.max(0, stackForHeight.length - 1) * 8 +
      10;
    const initialHeight = Math.max(
      110,
      Math.min(Math.max(160, vh - 36), estimatedStackHeight)
    );

    writeToastPopoverState("opening");

    await OBR.popover.open({
      id: ROLL_POPOVER_ID,
      url: `/roll-toast.html?${query}`,
      width: TOAST_POPOVER_WIDTH,
      height: initialHeight,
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
