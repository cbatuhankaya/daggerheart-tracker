import { StagedDieSpec } from "../types";
import { DiceTransform } from "../dice3d/types/DiceTransform";

export const DICE_MIRROR_CHANNEL_NAME = "com.daggerheart.tracker/dice-mirror";
export const DICE_MIRROR_SNAPSHOT_KEY =
  "com.daggerheart.tracker/dice-mirror-snapshot";

export interface DiceMirrorBanner {
  primary: string;
  secondary?: string;
  tone: string;
}

export interface DiceMirrorSnapshot {
  mode: "idle" | "staged" | "rolling" | "finished";
  rollKey?: string;
  dice: StagedDieSpec[];
  stagedTitle?: string;
  isPressingRoll?: boolean;
  transforms?: Record<string, DiceTransform>;
  banner?: DiceMirrorBanner | null;
  updatedAt: number;
}

export type DiceMirrorMessage =
  | { type: "snapshot"; snapshot: DiceMirrorSnapshot }
  | {
      type: "frame";
      rollKey: string;
      transforms: Record<string, DiceTransform>;
    }
  | { type: "request-sync" };

export function createDiceMirrorChannel(): BroadcastChannel | null {
  try {
    if (typeof BroadcastChannel !== "undefined") {
      return new BroadcastChannel(DICE_MIRROR_CHANNEL_NAME);
    }
  } catch {
    // Ignore if unavailable
  }
  return null;
}

export function saveDiceMirrorSnapshot(snapshot: DiceMirrorSnapshot): void {
  try {
    localStorage.setItem(DICE_MIRROR_SNAPSHOT_KEY, JSON.stringify(snapshot));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadDiceMirrorSnapshot(): DiceMirrorSnapshot | null {
  try {
    const raw = localStorage.getItem(DICE_MIRROR_SNAPSHOT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<DiceMirrorSnapshot>;
    if (
      parsed &&
      (parsed.mode === "idle" ||
        parsed.mode === "staged" ||
        parsed.mode === "rolling" ||
        parsed.mode === "finished") &&
      Array.isArray(parsed.dice)
    ) {
      return {
        mode: parsed.mode,
        rollKey: typeof parsed.rollKey === "string" ? parsed.rollKey : undefined,
        dice: parsed.dice,
        stagedTitle:
          typeof parsed.stagedTitle === "string" ? parsed.stagedTitle : undefined,
        isPressingRoll: Boolean(parsed.isPressingRoll),
        transforms: parsed.transforms,
        banner: parsed.banner ?? null,
        updatedAt:
          typeof parsed.updatedAt === "number" ? parsed.updatedAt : Date.now(),
      };
    }
  } catch {
    // Ignore parse errors
  }
  return null;
}
