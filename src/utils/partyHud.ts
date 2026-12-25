import OBR from "@owlbear-rodeo/sdk";
import { PARTY_HUD_POPOVER_ID, PARTY_HUD_STATE_KEY } from "../types";

export const PARTY_HUD_WIDTH = 296;
export const PARTY_HUD_DEFAULT_HEIGHT = 440;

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

export async function openPartyHudPopover(): Promise<void> {
  try {
    const [vw, vh] = await Promise.all([
      OBR.viewport.getWidth(),
      OBR.viewport.getHeight(),
    ]);

    const width = Math.min(PARTY_HUD_WIDTH, Math.max(240, vw - 24));
    const height = Math.min(PARTY_HUD_DEFAULT_HEIGHT, Math.max(180, vh - 40));

    writePartyHudState("opening");

    await OBR.popover.open({
      id: PARTY_HUD_POPOVER_ID,
      url: "/party-hud.html",
      width,
      height,
      anchorReference: "POSITION",
      anchorPosition: {
        left: 18,
        top: Math.max(18, vh - 18),
      },
      anchorOrigin: { horizontal: "LEFT", vertical: "BOTTOM" },
      transformOrigin: { horizontal: "LEFT", vertical: "BOTTOM" },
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
  targetHeight: number
): Promise<void> {
  const width = Math.min(PARTY_HUD_WIDTH, Math.max(240, vw - 24));
  const height = Math.min(targetHeight, Math.max(120, vh - 36));
  try {
    await OBR.popover.open({
      id: PARTY_HUD_POPOVER_ID,
      url: "/party-hud.html",
      width,
      height,
      anchorReference: "POSITION",
      anchorPosition: {
        left: 18,
        top: Math.max(18, vh - 18),
      },
      anchorOrigin: { horizontal: "LEFT", vertical: "BOTTOM" },
      transformOrigin: { horizontal: "LEFT", vertical: "BOTTOM" },
      disableClickAway: true,
      hidePaper: true,
    });
  } catch {
    // Ignore if closed
  }
}

export async function closePartyHudPopover(): Promise<void> {
  writePartyHudState("closed");
  try {
    await OBR.popover.close(PARTY_HUD_POPOVER_ID);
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
