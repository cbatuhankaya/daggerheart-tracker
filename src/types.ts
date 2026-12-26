export const EXTENSION_ID = "com.daggerheart.tracker";
export const STATS_METADATA_KEY = `${EXTENSION_ID}/stats`;
export const OVERLAY_METADATA_KEY = `${EXTENSION_ID}/overlay`;
export const GROUPS_METADATA_KEY = `${EXTENSION_ID}/groups`;
export const ORDER_METADATA_KEY = `${EXTENSION_ID}/order`;
export const FEAR_METADATA_KEY = `${EXTENSION_ID}/fear`;
export const GM_ATTACKS_METADATA_KEY = `${EXTENSION_ID}/gm-attacks`;
export const CARDS_METADATA_KEY = `${EXTENSION_ID}/cards`;
export const CUSTOM_CARDS_METADATA_KEY = `${EXTENSION_ID}/custom-cards`;
export const SCENE_SETTINGS_METADATA_KEY = `${EXTENSION_ID}/scene-settings`;

export const ROLL_BROADCAST_CHANNEL = `${EXTENSION_ID}/rolls`;
export const LOCAL_ROLL_LOG_CHANNEL = `${EXTENSION_ID}/local-roll-log`;
export const ROLL_TOAST_CHANNEL = `${EXTENSION_ID}/roll-toast-push`;
export const ROLL_TOAST_ACK_CHANNEL = `${EXTENSION_ID}/roll-toast-ack`;
export const DICE_TRAY_STAGE_CHANNEL = `${EXTENSION_ID}/dice-tray-stage`;
export const DICE_TRAY_ACK_CHANNEL = `${EXTENSION_ID}/dice-tray-ack`;
export const CARD_PLAY_BROADCAST_CHANNEL = `${EXTENSION_ID}/card-play`;
export const CARD_PLAY_LOCAL_CHANNEL = `${EXTENSION_ID}/card-play-local`;
export const CARD_PLAY_ACK_CHANNEL = `${EXTENSION_ID}/card-play-ack`;
export const CARD_PREVIEW_CHANNEL = `${EXTENSION_ID}/card-preview`;
export const CARD_PREVIEW_ACK_CHANNEL = `${EXTENSION_ID}/card-preview-ack`;
export const PORTRAIT_UPDATE_CHANNEL = `${EXTENSION_ID}/portrait-update`;
export const START_ATTACK_CHANNEL = `${EXTENSION_ID}/start-attack`;
export const GM_ACTION_CHANNEL = `${EXTENSION_ID}/gm-action`;

export const ROLL_POPOVER_ID = `${EXTENSION_ID}/roll-toast`;
export const DICE_TRAY_POPOVER_ID = `${EXTENSION_ID}/dice-tray`;
export const CARDS_POPOVER_ID = `${EXTENSION_ID}/cards-bar`;
export const CARD_PLAY_POPOVER_ID = `${EXTENSION_ID}/card-play-toast`;
export const CARD_PREVIEW_POPOVER_ID = `${EXTENSION_ID}/card-preview`;
export const PARTY_HUD_POPOVER_ID = `${EXTENSION_ID}/party-hud`;
export const PORTRAIT_EDITOR_POPOVER_ID = `${EXTENSION_ID}/portrait-editor`;
export const TARGET_TOOL_ID = `${EXTENSION_ID}/target-tool`;
export const TARGET_MODE_ID = `${EXTENSION_ID}/target-mode`;

export const PENDING_ATTACK_STORAGE_KEY = `${EXTENSION_ID}/pending-attack`;
export const ROLL_LOG_STORAGE_KEY = `${EXTENSION_ID}/roll-log`;
export const SELECTED_PC_STORAGE_KEY = `${EXTENSION_ID}/selected-pc`;
export const LAST_PC_ATTACK_ID_KEY = `${EXTENSION_ID}/last-pc-attack-id`;
export const LAST_GM_ATTACK_ID_KEY = `${EXTENSION_ID}/last-gm-attack-id`;
export const LAST_TOAST_STORAGE_KEY = `${EXTENSION_ID}/last-toast`;
export const TOAST_QUEUE_STORAGE_KEY = `${EXTENSION_ID}/toast-queue`;
export const ROLL_TOAST_STATE_KEY = `${EXTENSION_ID}/toast-state`;
export const DICE_3D_ENABLED_KEY = `${EXTENSION_ID}/dice-3d-enabled`;
export const DICE_3D_AUTO_ROLL_KEY = `${EXTENSION_ID}/dice-3d-auto-roll`;
export const DICE_TRAY_STATE_KEY = `${EXTENSION_ID}/dice-tray-state`;
export const DICE_TRAY_PENDING_KEY = `${EXTENSION_ID}/dice-tray-pending`;
export const CARD_PLAY_PENDING_KEY = `${EXTENSION_ID}/card-play-pending`;
export const CARD_PLAY_STATE_KEY = `${EXTENSION_ID}/card-play-state`;
export const CARD_PREVIEW_PENDING_KEY = `${EXTENSION_ID}/card-preview-pending`;
export const CARD_PREVIEW_STATE_KEY = `${EXTENSION_ID}/card-preview-state`;
export const CARDS_BAR_STATE_KEY = `${EXTENSION_ID}/cards-bar-state`;
export const PARTY_HUD_STATE_KEY = `${EXTENSION_ID}/party-hud-state`;
export const DICE_3D_SOUND_KEY = `${EXTENSION_ID}/dice-3d-sound`;
export const CARD_PREVIEW_SIZE_KEY = `${EXTENSION_ID}/card-preview-size`;
export const CARD_PLAY_POSITION_KEY = `${EXTENSION_ID}/card-play-position`;
export const POPUP_DURATION_KEY = `${EXTENSION_ID}/popup-duration`;
export const FEAR_THEME_KEY = `${EXTENSION_ID}/fear-theme`;

export const MAX_FEAR = 12;

export type CharacterType = "pc" | "npc";
export type AttackSource = "pc" | "gm";
export type AdvantageMode = "none" | "adv" | "dis";
export type DualityOutcome = "critical" | "hope" | "fear";
export type DamageSeverity = "none" | "minor" | "major" | "severe";
export type TargetDamageMode = "full" | "half";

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
  hitMod?: number;
}

export interface GmAttackEntry {
  id: string;
  name: string;
  hitMod: number;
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

export interface FearState {
  current: number;
  hidden: boolean;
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
  outcome: DualityOutcome;
  hopeAdded?: boolean;
  fearAdded?: boolean;
  isSecret: boolean;
}

export interface AttackTargetResult {
  tokenId: string;
  targetName: string;
  defense: number;
  isHit: boolean;
  damageMode?: TargetDamageMode;
  effectiveDamage?: number;
  severity?: DamageSeverity;
  hpLost?: number;
}

export interface AttackRollPayload {
  id: string;
  kind: "attack";
  attackSource: AttackSource;
  timestamp: number;
  rollerName: string;
  rollerColor: string;
  attackerName: string;
  weaponName: string;
  targets: AttackTargetResult[];
  // PC Duality attack fields
  hopeDie?: number;
  fearDie?: number;
  advantageDie?: { mode: "adv" | "dis"; value: number };
  outcome?: DualityOutcome;
  // GM Adversary d20 attack fields
  d20Rolls?: number[];
  d20Chosen?: number;
  gmAdvantageMode?: AdvantageMode;
  isCritical?: boolean;
  // Shared roll & damage fields
  hitMod: number;
  attackTotal: number;
  anyHit: boolean;
  damageFormula?: string;
  damageTerms?: DiceTermResult[];
  critBonusDamage?: number;
  damageTotal?: number;
  hopeAdded?: boolean;
  fearAdded?: boolean;
  isSecret: boolean;
}

export type RollPayload =
  | StandardRollPayload
  | DualityRollPayload
  | AttackRollPayload;

export interface PendingAttack {
  attackSource: AttackSource;
  attackerTokenId?: string;
  attackerName: string;
  weaponName: string;
  hitMod: number;
  damageFormula: string;
  advantageMode: AdvantageMode;
  isSecret: boolean;
  rollerName: string;
  rollerColor: string;
  createdAt: number;
}

export interface GameActionPayload {
  actionId: string;
  targetDamages?: Array<{ tokenId: string; hpLost: number }>;
  pcHope?: { tokenId: string; delta: number };
  dmFear?: { delta: number };
}

export type Dice3DStyle = "IRON" | "GALAXY" | "GEMSTONE" | "SUNRISE" | "SUNSET";
export type Dice3DType = "D4" | "D6" | "D8" | "D10" | "D12" | "D20" | "D100";
export type StagedDieRole =
  | "hope"
  | "fear"
  | "adv"
  | "dis"
  | "d20"
  | "damage"
  | "generic";

export interface StagedDieSpec {
  id: string;
  type: Dice3DType;
  style: Dice3DStyle;
  role: StagedDieRole;
  termIndex?: number;
  isTensDie?: boolean;
  pairId?: string;
}

export interface StagedFormulaTerm {
  sign: 1 | -1;
  kind: "dice" | "flat";
  label: string;
  count?: number;
  sides?: number;
  value?: number;
}

export interface DiceTrayAttackTargetSpec {
  tokenId: string;
  name: string;
  defense: number;
  thresholds: DamageThresholds;
  damageMode: TargetDamageMode;
}

export type DiceTrayRollRequest =
  | {
      requestId: string;
      kind: "duality";
      title: string;
      rollerName: string;
      rollerColor: string;
      characterTokenId?: string;
      characterName?: string;
      modifier: number;
      advantageMode: AdvantageMode;
      isSecret: boolean;
      dice: StagedDieSpec[];
      createdAt: number;
    }
  | {
      requestId: string;
      kind: "weapon";
      title: string;
      rollerName: string;
      rollerColor: string;
      characterName: string;
      weaponName: string;
      formula: string;
      terms: StagedFormulaTerm[];
      isSecret: boolean;
      dice: StagedDieSpec[];
      createdAt: number;
    }
  | {
      requestId: string;
      kind: "attack";
      attackSource: AttackSource;
      title: string;
      rollerName: string;
      rollerColor: string;
      attackerTokenId?: string;
      attackerName: string;
      weaponName: string;
      hitMod: number;
      advantageMode: AdvantageMode;
      damageFormula: string;
      damageTerms: StagedFormulaTerm[];
      targets: DiceTrayAttackTargetSpec[];
      isSecret: boolean;
      dice: StagedDieSpec[];
      createdAt: number;
    };

export function clampPool(pool: ResourcePool): ResourcePool {
  const max = Math.max(0, Math.min(999, Math.round(pool.max)));
  const current = Math.max(0, Math.min(max, Math.round(pool.current)));
  return { current, max };
}

export function normalizeWeapon(w: WeaponEntry): WeaponEntry {
  const parsedMod =
    typeof w.hitMod === "number" && Number.isFinite(w.hitMod)
      ? Math.max(-99, Math.min(99, Math.round(w.hitMod)))
      : 0;
  return {
    id: w.id,
    name: w.name,
    formula: w.formula,
    hitMod: parsedMod,
  };
}

export function normalizeGmAttack(a: GmAttackEntry): GmAttackEntry {
  const parsedMod =
    typeof a.hitMod === "number" && Number.isFinite(a.hitMod)
      ? Math.max(-99, Math.min(99, Math.round(a.hitMod)))
      : 0;
  return {
    id: String(a.id || ""),
    name: String(a.name || "Adversary").trim() || "Adversary",
    hitMod: parsedMod,
    formula: String(a.formula || "1d6").trim() || "1d6",
  };
}

export function normalizeStats(stats: DaggerheartStats): DaggerheartStats {
  return {
    ...stats,
    hp: clampPool(stats.hp),
    stress: clampPool(stats.stress),
    armor: clampPool(stats.armor),
    hope: clampPool(stats.hope),
    evasionOrDifficulty: Math.max(
      0,
      Math.min(999, Math.round(stats.evasionOrDifficulty))
    ),
    thresholds: {
      major: Math.max(0, Math.min(999, Math.round(stats.thresholds.major))),
      severe: Math.max(0, Math.min(999, Math.round(stats.thresholds.severe))),
    },
    weapons: Array.isArray(stats.weapons)
      ? stats.weapons.map(normalizeWeapon)
      : [],
  };
}

export function createDefaultStats(
  type: CharacterType,
  tokenName: string
): DaggerheartStats {
  const cleanName = tokenName.trim() || (type === "pc" ? "Hero" : "Enemy");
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

// ==================== CARDS SYSTEM TYPES ====================

export type CardCategory =
  | "domain"
  | "subclass"
  | "ancestry"
  | "community"
  | "transformation";

export interface CatalogCard {
  id: string;
  name: string;
  category: CardCategory;
  /** Domain (e.g. Blade, Arcana) for domain cards, Class (e.g. Warrior) for subclass, or Ancestry/Community */
  group: string;
  /** Ability, Spell, Grimoire, Foundation, Specialization, Mastery, Ancestry, Community */
  cardType: string;
  level: number;
  recallCost: number;
  usesTokens: boolean;
  image?: string;
  text?: string;
  isCustom?: boolean;
}

export interface OwnedCardInstance {
  cardId: string;
  tokens?: number;
  showTokens?: boolean;
  exhausted?: boolean;
}

export interface CharacterCardDeck {
  core: OwnedCardInstance[];
  loadout: OwnedCardInstance[];
  vault: OwnedCardInstance[];
}

export interface PlayedCardPayload {
  id: string;
  timestamp: number;
  playerName: string;
  characterName: string;
  card: CatalogCard;
  tokens?: number;
}

export interface CardPreviewPayload {
  id: string;
  card?: CatalogCard;
  interactive?: boolean;
  close?: boolean;
}

export interface SceneSettings {
  restMode: boolean;
  showMapOverlays: boolean;
}

export type CardPreviewSize = "small" | "normal";
export type CardPlayPosition = "bottom-right" | "center";
export type PopupDurationPreset = "short" | "normal" | "long";
export type FearTheme = "classic" | "gilded";

export const DEFAULT_SCENE_SETTINGS: SceneSettings = {
  restMode: false,
  showMapOverlays: true,
};

export function createEmptyCardDeck(): CharacterCardDeck {
  return { core: [], loadout: [], vault: [] };
}

export function normalizeCardDeck(raw: unknown): CharacterCardDeck {
  if (!raw || typeof raw !== "object") return createEmptyCardDeck();
  const obj = raw as Record<string, unknown>;
  const cleanList = (arr: unknown): OwnedCardInstance[] => {
    if (!Array.isArray(arr)) return [];
    const seen = new Set<string>();
    const out: OwnedCardInstance[] = [];
    for (const item of arr) {
      if (!item || typeof item !== "object") continue;
      const rec = item as Record<string, unknown>;
      if (typeof rec.cardId !== "string" || !rec.cardId || seen.has(rec.cardId)) {
        continue;
      }
      seen.add(rec.cardId);
      out.push({
        cardId: rec.cardId,
        tokens:
          typeof rec.tokens === "number" && Number.isFinite(rec.tokens)
            ? Math.max(0, Math.min(99, Math.round(rec.tokens)))
            : 0,
        showTokens:
          typeof rec.showTokens === "boolean" ? rec.showTokens : undefined,
        exhausted: Boolean(rec.exhausted),
      });
    }
    return out;
  };

  return {
    core: cleanList(obj.core),
    loadout: cleanList(obj.loadout).slice(0, 5),
    vault: cleanList(obj.vault),
  };
}
