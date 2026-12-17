export const EXTENSION_ID = "com.daggerheart.tracker";
export const STATS_METADATA_KEY = `${EXTENSION_ID}/stats`;
export const OVERLAY_METADATA_KEY = `${EXTENSION_ID}/overlay`;
export const GROUPS_METADATA_KEY = `${EXTENSION_ID}/groups`;
export const ROLL_BROADCAST_CHANNEL = `${EXTENSION_ID}/rolls`;
export const ROLL_POPOVER_ID = `${EXTENSION_ID}/roll-toast`;

export type CharacterType = "pc" | "npc";

export interface ResourcePool {
  current: number;
  max: number;
}

export interface DamageThresholds {
  major: number;
  severe: number;
}

export interface WeaponEntry {
  id: string;
  name: string;
  formula: string;
}

export interface DaggerheartStats {
  type: CharacterType;
  name: string;
  hp: ResourcePool;
  stress: ResourcePool;
  armor: ResourcePool;
  hope: ResourcePool;
  evasionOrDifficulty: number;
  thresholds: DamageThresholds;
  hiddenInPanel: boolean;
  group?: string;
  weapons: WeaponEntry[];
}

export interface OverlayMetadata {
  parentId: string;
  part:
    | "hp-bg"
    | "hp-fill"
    | "hp-text"
    | "stress-bg"
    | "stress-text"
    | "def-bg"
    | "def-text";
}

export interface TrackedCharacter {
  tokenId: string;
  imageUrl: string;
  tokenVisible: boolean;
  stats: DaggerheartStats;
}

export interface DiceTermResult {
  sign: 1 | -1;
  label: string;
  rolls?: number[];
  subtotal: number;
}

export interface StandardRollPayload {
  id: string;
  kind: "weapon";
  timestamp: number;
  rollerName: string;
  rollerColor: string;
  characterName: string;
  weaponName: string;
  formula: string;
  terms: DiceTermResult[];
  total: number;
  isSecret: boolean;
}

export interface DualityRollPayload {
  id: string;
  kind: "duality";
  timestamp: number;
  rollerName: string;
  rollerColor: string;
  characterName?: string;
  hopeDie: number;
  fearDie: number;
  advantageDie?: { mode: "adv" | "dis"; value: number };
  modifier: number;
  total: number;
  outcome: "critical" | "hope" | "fear";
  isSecret: boolean;
}

export type RollPayload = StandardRollPayload | DualityRollPayload;

export function clampPool(pool: ResourcePool): ResourcePool {
  const max = Math.max(0, Math.min(999, Math.round(pool.max)));
  const current = Math.max(0, Math.min(max, Math.round(pool.current)));
  return { current, max };
}

export function normalizeStats(stats: DaggerheartStats): DaggerheartStats {
  return {
    ...stats,
    hp: clampPool(stats.hp),
    stress: clampPool(stats.stress),
    armor: clampPool(stats.armor),
    hope: clampPool(stats.hope),
    evasionOrDifficulty: Math.max(0, Math.min(999, Math.round(stats.evasionOrDifficulty))),
    thresholds: {
      major: Math.max(0, Math.min(999, Math.round(stats.thresholds.major))),
      severe: Math.max(0, Math.min(999, Math.round(stats.thresholds.severe))),
    },
    weapons: Array.isArray(stats.weapons) ? stats.weapons : [],
  };
}

export function createDefaultStats(
  type: CharacterType,
  tokenName: string
): DaggerheartStats {
  const cleanName = tokenName.trim() || (type === "pc" ? "Kahraman" : "Düşman");
  if (type === "pc") {
    return {
      type: "pc",
      name: cleanName,
      hp: { current: 6, max: 6 },
      stress: { current: 0, max: 6 },
      armor: { current: 3, max: 3 },
      hope: { current: 2, max: 6 },
      evasionOrDifficulty: 12,
      thresholds: { major: 7, severe: 14 },
      hiddenInPanel: false,
      group: "",
      weapons: [],
    };
  }
  return {
    type: "npc",
    name: cleanName,
    hp: { current: 5, max: 5 },
    stress: { current: 0, max: 4 },
    armor: { current: 0, max: 0 },
    hope: { current: 0, max: 0 },
    evasionOrDifficulty: 14,
    thresholds: { major: 10, severe: 16 },
    hiddenInPanel: false,
    group: "",
    weapons: [],
  };
}

export function isDaggerheartStats(val: unknown): val is DaggerheartStats {
  if (!val || typeof val !== "object") return false;
  const obj = val as Record<string, unknown>;
  return (
    (obj.type === "pc" || obj.type === "npc") &&
    typeof obj.hp === "object" &&
    typeof obj.stress === "object"
  );
}
