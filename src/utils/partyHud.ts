import OBR from "@owlbear-rodeo/sdk";
import {
  PARTY_HUD_POPOVER_ID,
  PARTY_HUD_STATE_KEY,
  PORTRAIT_EDITOR_POPOVER_ID,
} from "../types";

export type PartyHudLayout = "row" | "col";
export type PartyHudColSide = "left" | "right";

const HUD_LAYOUT_KEY = "com.daggerheart.tracker/party-hud-layout";
const HUD_COL_SIDE_KEY = "com.daggerheart.tracker/party-hud-col-side";
const HUD_SHOW_STATS_KEY = "com.daggerheart.tracker/party-hud-show-stats";
const HUD_SHOW_DICE_KEY = "com.daggerheart.tracker/party-hud-show-dice";

export const PARTY_HUD_ROW_HEIGHT = 256;
export const PARTY_HUD_COL_WIDTH = 246;

interface HudStateRecord {
  status: "opening" | "open" | "closed";
  updatedAt: number;
}

function readHudState(): HudStateRecord | null {
  try {
    const raw = localStorage.getItem(PARTY_HUD_STATE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<HudStateRecord>;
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

export function writePartyHudState(
  status: "opening" | "open" | "closed"
): void {
  try {
    const rec: HudStateRecord = { status, updatedAt: Date.now() };
    localStorage.setItem(PARTY_HUD_STATE_KEY, JSON.stringify(rec));
  } catch {
    // Ignore storage errors
  }
}

export function isPartyHudReportedOpen(): boolean {
  const s = readHudState();
  return s?.status === "open" || s?.status === "opening";
}

export function getSavedPartyHudLayout(): PartyHudLayout {
  try {
    return localStorage.getItem(HUD_LAYOUT_KEY) === "col" ? "col" : "row";
  } catch {
    return "row";
  }
}

export function savePartyHudLayout(layout: PartyHudLayout): void {
  try {
    localStorage.setItem(HUD_LAYOUT_KEY, layout);
  } catch {
    // Ignore
  }
}

export function getSavedPartyHudColSide(): PartyHudColSide {
  try {
    return localStorage.getItem(HUD_COL_SIDE_KEY) === "left" ? "left" : "right";
  } catch {
    return "right";
  }
}

export function savePartyHudColSide(side: PartyHudColSide): void {
  try {
    localStorage.setItem(HUD_COL_SIDE_KEY, side);
  } catch {
    // Ignore
  }
}

export function getSavedPartyHudShowStats(): boolean {
  try {
    const raw = localStorage.getItem(HUD_SHOW_STATS_KEY);
    return raw === null ? true : raw === "1";
  } catch {
    return true;
  }
}

export function savePartyHudShowStats(show: boolean): void {
  try {
    localStorage.setItem(HUD_SHOW_STATS_KEY, show ? "1" : "0");
  } catch {
    // Ignore
  }
}

export function getSavedPartyHudShowDice(): boolean {
  try {
    return localStorage.getItem(HUD_SHOW_DICE_KEY) === "1";
  } catch {
    return false;
  }
}

export function savePartyHudShowDice(show: boolean): void {
  try {
    localStorage.setItem(HUD_SHOW_DICE_KEY, show ? "1" : "0");
  } catch {
    // Ignore
  }
}

function computePopoverGeometry(
  vw: number,
  vh: number,
  layout: PartyHudLayout,
  colSide: PartyHudColSide,
  slotCount: number
) {
  const count = Math.max(1, Math.min(9, slotCount || 5));

  if (layout === "col") {
    const width = Math.min(PARTY_HUD_COL_WIDTH, Math.max(200, vw - 24));
    const maxHeight = Math.max(220, vh - 24);
    const desiredHeight = count * 184 + 34;
    const height = Math.min(desiredHeight, maxHeight);
    const isLeft = colSide === "left";

    return {
      width,
      height,
      anchorPosition: {
        left: isLeft ? 10 : Math.max(10, vw - 10),
        top: Math.round(vh / 2),
      },
      anchorOrigin: {
        horizontal: isLeft ? ("LEFT" as const) : ("RIGHT" as const),
        vertical: "CENTER" as const,
      },
      transformOrigin: {
        horizontal: isLeft ? ("LEFT" as const) : ("RIGHT" as const),
        vertical: "CENTER" as const,
      },
    };
  }

  // Row (Horizontal) — bottom-center (supports 5 PCs + 1 compact 3D Dice slot cleanly at ~224px/slot)
  const desiredWidth = count * 224 + 16;
  const maxWidth = Math.max(460, vw - 24);
  const width = Math.min(desiredWidth, Math.min(1420, maxWidth));
  const height = Math.min(PARTY_HUD_ROW_HEIGHT, Math.max(160, vh - 28));

  return {
    width,
    height,
    anchorPosition: {
      left: Math.round(vw / 2),
      top: Math.max(24, vh - 6),
    },
    anchorOrigin: { horizontal: "CENTER" as const, vertical: "BOTTOM" as const },
    transformOrigin: { horizontal: "CENTER" as const, vertical: "BOTTOM" as const },
  };
}

export async function openPartyHudPopover(pcCount = 5): Promise<void> {
  try {
    const [vw, vh] = await Promise.all([
      OBR.viewport.getWidth(),
      OBR.viewport.getHeight(),
    ]);

    const layout = getSavedPartyHudLayout();
    const colSide = getSavedPartyHudColSide();
    const showDice = getSavedPartyHudShowDice();
    const slotCount = Math.max(1, pcCount) + (showDice ? 1 : 0);
    const geom = computePopoverGeometry(vw, vh, layout, colSide, slotCount);

    writePartyHudState("opening");

    await OBR.popover.open({
      id: PARTY_HUD_POPOVER_ID,
      url: "/party-hud.html",
      width: geom.width,
      height: geom.height,
      anchorReference: "POSITION",
      anchorPosition: geom.anchorPosition,
      anchorOrigin: geom.anchorOrigin,
      transformOrigin: geom.transformOrigin,
      disableClickAway: true,
      hidePaper: true,
    });
  } catch (err) {
    console.error("[Daggerheart Tracker] Failed to open Party HUD:", err);
  }
}

export async function repositionPartyHudPopover(
  vw: number,
  vh: number,
  layout: PartyHudLayout,
  colSide: PartyHudColSide,
  pcCount: number
): Promise<void> {
  const geom = computePopoverGeometry(vw, vh, layout, colSide, pcCount);
  try {
    await OBR.popover.open({
      id: PARTY_HUD_POPOVER_ID,
      url: "/party-hud.html",
      width: geom.width,
      height: geom.height,
      anchorReference: "POSITION",
      anchorPosition: geom.anchorPosition,
      anchorOrigin: geom.anchorOrigin,
      transformOrigin: geom.transformOrigin,
      disableClickAway: true,
      hidePaper: true,
    });
  } catch {
    // Ignore if closed
  }
}

export async function closePartyHudPopover(): Promise<void> {
  writePartyHudState("closed");
  void closePortraitEditorPopover();
  try {
    await OBR.popover.close(PARTY_HUD_POPOVER_ID);
  } catch {
    // Ignore if already closed
  }
}

export async function openPortraitEditorPopover(
  tokenId: string,
  aspectRatio: number
): Promise<void> {
  try {
    const [vw, vh] = await Promise.all([
      OBR.viewport.getWidth(),
      OBR.viewport.getHeight(),
    ]);

    const width = Math.min(760, Math.max(460, vw - 40));
    const height = Math.min(600, Math.max(400, vh - 40));
    const safeRatio =
      Number.isFinite(aspectRatio) && aspectRatio > 0.25 && aspectRatio < 4
        ? aspectRatio.toFixed(4)
        : "0.9500";

    await OBR.popover.open({
      id: PORTRAIT_EDITOR_POPOVER_ID,
      url: `/portrait-editor.html?token=${encodeURIComponent(
        tokenId
      )}&ar=${encodeURIComponent(safeRatio)}`,
      width,
      height,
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
  } catch (err) {
    console.error("[Daggerheart Tracker] Failed to open Portrait Editor:", err);
  }
}

export async function closePortraitEditorPopover(): Promise<void> {
  try {
    await OBR.popover.close(PORTRAIT_EDITOR_POPOVER_ID);
  } catch {
    // Ignore if already closed
  }
}

export async function togglePartyHudPopover(): Promise<boolean> {
  if (isPartyHudReportedOpen()) {
    await closePartyHudPopover();
    return false;
  }
  await openPartyHudPopover();
  return true;
}
