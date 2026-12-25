import OBR from "@owlbear-rodeo/sdk";
import {
  CARD_PLAY_ACK_CHANNEL,
  CARD_PLAY_BROADCAST_CHANNEL,
  CARD_PLAY_LOCAL_CHANNEL,
  CARD_PLAY_PENDING_KEY,
  CARD_PLAY_POPOVER_ID,
  CARD_PLAY_STATE_KEY,
  CARD_PREVIEW_ACK_CHANNEL,
  CARD_PREVIEW_CHANNEL,
  CARD_PREVIEW_PENDING_KEY,
  CARD_PREVIEW_POPOVER_ID,
  CARD_PREVIEW_STATE_KEY,
  CARDS_BAR_STATE_KEY,
  CARDS_POPOVER_ID,
  CardPreviewPayload,
  PARTY_HUD_POPOVER_ID,
  PARTY_HUD_STATE_KEY,
  PlayedCardPayload,
} from "../types";
import { getCardPlayPosition, getCardPreviewSize } from "./settings";

export const CARDS_BAR_WIDTH = 900;
export const CARDS_BAR_NORMAL_HEIGHT = 248;
export const CARDS_BAR_MINIMIZED_HEIGHT = 44;
export const CARDS_BAR_DRAWER_HEIGHT = 590;

export const CARD_PLAY_WIDTH = 286;
export const CARD_PLAY_HEIGHT = 446;

interface PopoverStateRecord {
  status: "opening" | "open" | "closed";
  updatedAt: number;
  position?: string;
}

const OPENING_GRACE_MS = 900;
const ACK_TIMEOUT_MS = 220;

let previewRequestSeq = 0;

function readState(key: string): PopoverStateRecord | null {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PopoverStateRecord>;
    if (
      (parsed.status === "opening" ||
        parsed.status === "open" ||
        parsed.status === "closed") &&
      typeof parsed.updatedAt === "number"
    ) {
      return {
        status: parsed.status,
        updatedAt: parsed.updatedAt,
        position: typeof parsed.position === "string" ? parsed.position : undefined,
      };
    }
    return null;
  } catch {
    return null;
  }
}

function writeState(
  key: string,
  status: "opening" | "open" | "closed",
  position?: string
): void {
  try {
    const record: PopoverStateRecord = {
      status,
      updatedAt: Date.now(),
      position,
    };
    localStorage.setItem(key, JSON.stringify(record));
  } catch {
    // Ignore storage errors
  }
}

export function writeCardsBarState(
  status: "opening" | "open" | "closed"
): void {
  writeState(CARDS_BAR_STATE_KEY, status);
}

export function isCardsBarReportedOpen(): boolean {
  const s = readState(CARDS_BAR_STATE_KEY);
  return s?.status === "open" || s?.status === "opening";
}

export async function openCardsBarPopover(): Promise<void> {
  try {
    // Mutually exclusive with bottom Party HUD so they never overlap
    try {
      localStorage.setItem(
        PARTY_HUD_STATE_KEY,
        JSON.stringify({ status: "closed", updatedAt: Date.now() })
      );
      await OBR.popover.close(PARTY_HUD_POPOVER_ID);
    } catch {
      // Ignore if Party HUD was already closed
    }

    const [vw, vh] = await Promise.all([
      OBR.viewport.getWidth(),
      OBR.viewport.getHeight(),
    ]);

    const width = Math.min(CARDS_BAR_WIDTH, Math.max(540, vw - 24));
    const height = Math.min(CARDS_BAR_NORMAL_HEIGHT, Math.max(180, vh - 24));

    writeCardsBarState("opening");

    await OBR.popover.open({
      id: CARDS_POPOVER_ID,
      url: "/cards.html",
      width,
      height,
      anchorReference: "POSITION",
      anchorPosition: {
        left: Math.round(vw / 2),
        top: Math.max(24, vh - 8),
      },
      anchorOrigin: { horizontal: "CENTER", vertical: "BOTTOM" },
      transformOrigin: { horizontal: "CENTER", vertical: "BOTTOM" },
      disableClickAway: true,
      hidePaper: true,
    });
  } catch (err) {
    console.error("[Daggerheart Tracker] Failed to open Cards bar:", err);
  }
}

export async function closeCardsBarPopover(): Promise<void> {
  writeCardsBarState("closed");
  void closeCardPreviewPopover();
  try {
    await OBR.popover.close(CARDS_POPOVER_ID);
  } catch {
    // Ignore if already closed
  }
}

export async function toggleCardsBarPopover(): Promise<boolean> {
  if (isCardsBarReportedOpen()) {
    await closeCardsBarPopover();
    return false;
  }
  await openCardsBarPopover();
  return true;
}

// ==================== LARGE CENTER CARD PREVIEW ====================

export function writeCardPreviewState(
  status: "opening" | "open" | "closed"
): void {
  writeState(CARD_PREVIEW_STATE_KEY, status);
}

export function storePendingCardPreview(payload: CardPreviewPayload): void {
  try {
    localStorage.setItem(CARD_PREVIEW_PENDING_KEY, JSON.stringify(payload));
  } catch {
    // Ignore
  }
}

export function readPendingCardPreview(): CardPreviewPayload | null {
  try {
    const raw = localStorage.getItem(CARD_PREVIEW_PENDING_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CardPreviewPayload;
    if (
      parsed &&
      typeof parsed.id === "string" &&
      parsed.card &&
      typeof parsed.card.name === "string"
    ) {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

async function tryDeliverToOpenPreview(
  payload: CardPreviewPayload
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
      unsub = OBR.broadcast.onMessage(CARD_PREVIEW_ACK_CHANNEL, (event) => {
        const data = event.data as { id?: string } | undefined;
        if (data && data.id === payload.id) {
          finish(true);
        }
      });

      void OBR.broadcast
        .sendMessage(CARD_PREVIEW_CHANNEL, payload, { destination: "LOCAL" })
        .catch(() => finish(false));
    } catch {
      finish(false);
    }
  });
}

export async function showCardPreviewPopover(
  payload: CardPreviewPayload
): Promise<void> {
  const seq = ++previewRequestSeq;
  try {
    storePendingCardPreview(payload);
    const state = readState(CARD_PREVIEW_STATE_KEY);

    if (
      state?.status === "opening" &&
      Date.now() - state.updatedAt < OPENING_GRACE_MS
    ) {
      await OBR.broadcast
        .sendMessage(CARD_PREVIEW_CHANNEL, payload, { destination: "LOCAL" })
        .catch(() => {});
      return;
    }

    if (state?.status === "open") {
      const delivered = await tryDeliverToOpenPreview(payload);
      if (delivered || seq !== previewRequestSeq) {
        return;
      }
    }

    const [vw, vh] = await Promise.all([
      OBR.viewport.getWidth(),
      OBR.viewport.getHeight(),
    ]);

    if (seq !== previewRequestSeq) return;

    const sizePref = getCardPreviewSize();
    const desiredHeight = sizePref === "small" ? 375 : 475;
    const maxHeight = Math.min(Math.round(vh * 0.7), Math.max(240, vh - 84));
    const height = Math.min(desiredHeight, maxHeight);
    const width = Math.min(Math.round((height * 5) / 7), Math.max(180, vw - 32));

    writeCardPreviewState("opening");

    await OBR.popover.open({
      id: CARD_PREVIEW_POPOVER_ID,
      url: "/card-preview.html",
      width: width + 16,
      height: height + 16,
      anchorReference: "POSITION",
      anchorPosition: {
        left: Math.round(vw / 2),
        top: Math.round(vh / 2),
      },
      anchorOrigin: { horizontal: "CENTER", vertical: "CENTER" },
      transformOrigin: { horizontal: "CENTER", vertical: "CENTER" },
      disableClickAway: true,
      hidePaper: true,
    });

    // If user hovered off or started dragging while popover.open was in flight, close immediately
    if (seq !== previewRequestSeq) {
      writeCardPreviewState("closed");
      await OBR.popover.close(CARD_PREVIEW_POPOVER_ID).catch(() => {});
    }
  } catch (err) {
    console.error("[Daggerheart Tracker] Failed to open card preview:", err);
  }
}

export async function closeCardPreviewPopover(): Promise<void> {
  previewRequestSeq += 1;
  writeCardPreviewState("closed");
  try {
    localStorage.removeItem(CARD_PREVIEW_PENDING_KEY);
  } catch {
    // Ignore
  }
  // Instantly hide any live preview iframe before OBR finishes closing the popover
  void OBR.broadcast
    .sendMessage(
      CARD_PREVIEW_CHANNEL,
      { id: `close-${Date.now()}`, close: true } satisfies CardPreviewPayload,
      { destination: "LOCAL" }
    )
    .catch(() => {});
  try {
    await OBR.popover.close(CARD_PREVIEW_POPOVER_ID);
  } catch {
    // Ignore if already closed
  }
}

export async function repositionCardsBarPopover(
  vw: number,
  vh: number,
  targetHeight: number
): Promise<void> {
  const width = Math.min(CARDS_BAR_WIDTH, Math.max(460, vw - 24));
  const height = Math.min(targetHeight, Math.max(44, vh - 20));
  try {
    await OBR.popover.open({
      id: CARDS_POPOVER_ID,
      url: "/cards.html",
      width,
      height,
      anchorReference: "POSITION",
      anchorPosition: {
        left: Math.round(vw / 2),
        top: Math.max(24, vh - 8),
      },
      anchorOrigin: { horizontal: "CENTER", vertical: "BOTTOM" },
      transformOrigin: { horizontal: "CENTER", vertical: "BOTTOM" },
      disableClickAway: true,
      hidePaper: true,
    });
  } catch {
    // Ignore if closed
  }
}

// ==================== PLAYED CARD SHOWCASE ====================

export function writeCardPlayState(
  status: "opening" | "open" | "closed",
  position?: string
): void {
  writeState(CARD_PLAY_STATE_KEY, status, position);
}

export function storePendingPlayedCard(payload: PlayedCardPayload): void {
  try {
    localStorage.setItem(CARD_PLAY_PENDING_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage errors
  }
}

export function readPendingPlayedCard(): PlayedCardPayload | null {
  try {
    const raw = localStorage.getItem(CARD_PLAY_PENDING_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as PlayedCardPayload;
    if (
      parsed &&
      typeof parsed.id === "string" &&
      parsed.card &&
      typeof parsed.card.name === "string"
    ) {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

async function tryDeliverToOpenCardPlay(
  payload: PlayedCardPayload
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
      unsub = OBR.broadcast.onMessage(CARD_PLAY_ACK_CHANNEL, (event) => {
        const data = event.data as { id?: string } | undefined;
        if (data && data.id === payload.id) {
          finish(true);
        }
      });

      void OBR.broadcast
        .sendMessage(CARD_PLAY_LOCAL_CHANNEL, payload, { destination: "LOCAL" })
        .catch(() => finish(false));
    } catch {
      finish(false);
    }
  });
}

export async function showPlayedCardPopover(
  payload: PlayedCardPayload
): Promise<void> {
  try {
    storePendingPlayedCard(payload);
    const pos = getCardPlayPosition();
    const state = readState(CARD_PLAY_STATE_KEY);

    if (
      state?.status === "opening" &&
      state.position === pos &&
      Date.now() - state.updatedAt < OPENING_GRACE_MS
    ) {
      await OBR.broadcast
        .sendMessage(CARD_PLAY_LOCAL_CHANNEL, payload, { destination: "LOCAL" })
        .catch(() => {});
      return;
    }

    if (state?.status === "open" && state.position === pos) {
      const delivered = await tryDeliverToOpenCardPlay(payload);
      if (delivered) {
        return;
      }
    }

    const [vw, vh] = await Promise.all([
      OBR.viewport.getWidth(),
      OBR.viewport.getHeight(),
    ]);

    const isCenter = pos === "center";
    const desiredW = isCenter ? 344 : CARD_PLAY_WIDTH;
    const desiredH = isCenter ? 526 : CARD_PLAY_HEIGHT;
    const height = Math.min(desiredH, Math.max(320, vh - 40));
    const width = Math.min(desiredW, Math.max(240, vw - 24));

    writeCardPlayState("opening", pos);

    await OBR.popover.open({
      id: CARD_PLAY_POPOVER_ID,
      url: `/card-play.html?id=${encodeURIComponent(payload.id)}`,
      width,
      height,
      anchorReference: "POSITION",
      anchorPosition: isCenter
        ? { left: Math.round(vw / 2), top: Math.round(vh / 2) }
        : { left: Math.max(16, vw - 20), top: Math.max(16, vh - 20) },
      anchorOrigin: isCenter
        ? { horizontal: "CENTER", vertical: "CENTER" }
        : { horizontal: "RIGHT", vertical: "BOTTOM" },
      transformOrigin: isCenter
        ? { horizontal: "CENTER", vertical: "CENTER" }
        : { horizontal: "RIGHT", vertical: "BOTTOM" },
      disableClickAway: true,
      hidePaper: true,
    });
  } catch (err) {
    console.error("[Daggerheart Tracker] Failed to open played card popup:", err);
  }
}

export async function playAndBroadcastCard(
  payload: PlayedCardPayload
): Promise<void> {
  await showPlayedCardPopover(payload);
  await OBR.broadcast.sendMessage(CARD_PLAY_BROADCAST_CHANNEL, payload, {
    destination: "REMOTE",
  });
}
