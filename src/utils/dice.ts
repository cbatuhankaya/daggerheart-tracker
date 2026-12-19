import {
  AdvantageMode,
  AttackRollPayload,
  AttackTargetResult,
  DamageSeverity,
  DamageThresholds,
  Dice3DStyle,
  Dice3DType,
  DiceTermResult,
  DiceTrayAttackTargetSpec,
  DualityOutcome,
  DualityRollPayload,
  StagedDieSpec,
  StagedFormulaTerm,
  StandardRollPayload,
  TargetDamageMode,
} from "../types";

export function sanitizeModifierDraft(raw: string): string | null {
  if (!/^[+-]?\d{0,3}$/.test(raw)) {
    return null;
  }
  // Collapse leading zeros while preserving standalone "0" or bare sign "-" / "+"
  return raw.replace(/^([+-]?)0+(\d+)$/, "$1$2");
}

export function parseModifierInput(raw: string): number {
  const trimmed = raw.trim();
  if (!trimmed || trimmed === "-" || trimmed === "+") {
    return 0;
  }
  const parsed = parseInt(trimmed, 10);
  if (Number.isNaN(parsed) || parsed === 0) {
    return 0;
  }
  return Math.max(-99, Math.min(99, parsed));
}

export function formatModifierDraft(value: number): string {
  const safe = Number.isFinite(value)
    ? Math.max(-99, Math.min(99, Math.round(value)))
    : 0;
  if (safe > 0) return `+${safe}`;
  return `${safe}`;
}

function rollDie(sides: number): number {
  return Math.floor(Math.random() * sides) + 1;
}

export function makeId(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export function rollFormula(
  rawFormula: string
): { terms: DiceTermResult[]; total: number; maxDiceSum: number } | null {
  const cleaned = rawFormula.replace(/\s+/g, "").toLowerCase();
  if (!cleaned) return null;

  const tokenRegex = /([+-]?)(\d*d\d+|\d+)/g;
  const matches = [...cleaned.matchAll(tokenRegex)];
  if (matches.length === 0) return null;

  const reconstructed = matches.map((m) => m[0]).join("");
  if (reconstructed !== cleaned) return null;

  const terms: DiceTermResult[] = [];
  let total = 0;
  let maxDiceSum = 0;

  for (const match of matches) {
    const sign: 1 | -1 = match[1] === "-" ? -1 : 1;
    const body = match[2];

    if (body.includes("d")) {
      const [countStr, sidesStr] = body.split("d");
      const count = countStr === "" ? 1 : parseInt(countStr, 10);
      const sides = parseInt(sidesStr, 10);
      if (
        Number.isNaN(count) ||
        Number.isNaN(sides) ||
        count < 1 ||
        count > 50 ||
        sides < 2 ||
        sides > 1000
      ) {
        return null;
      }

      const rolls: number[] = [];
      let sum = 0;
      for (let i = 0; i < count; i++) {
        const r = rollDie(sides);
        rolls.push(r);
        sum += r;
      }
      total += sign * sum;
      if (sign > 0) {
        maxDiceSum += count * sides;
      }
      terms.push({
        sign,
        label: `${count}d${sides}`,
        rolls,
        subtotal: sum,
      });
    } else {
      const val = parseInt(body, 10);
      if (Number.isNaN(val)) return null;
      total += sign * val;
      terms.push({
        sign,
        label: `${val}`,
        subtotal: val,
      });
    }
  }

  return { terms, total, maxDiceSum };
}

export function evaluateDamageThresholds(
  damageTotal: number,
  thresholds: DamageThresholds
): { severity: DamageSeverity; hpLost: number } {
  if (damageTotal <= 0) {
    return { severity: "none", hpLost: 0 };
  }
  if (thresholds.severe > 0 && damageTotal >= thresholds.severe) {
    return { severity: "severe", hpLost: 3 };
  }
  if (thresholds.major > 0 && damageTotal >= thresholds.major) {
    return { severity: "major", hpLost: 2 };
  }
  return { severity: "minor", hpLost: 1 };
}

export function createWeaponRoll(params: {
  rollerName: string;
  rollerColor: string;
  characterName: string;
  weaponName: string;
  formula: string;
  isSecret: boolean;
}): StandardRollPayload | null {
  const result = rollFormula(params.formula);
  if (!result) return null;

  return {
    id: makeId(),
    kind: "weapon",
    timestamp: Date.now(),
    rollerName: params.rollerName,
    rollerColor: params.rollerColor,
    characterName: params.characterName,
    weaponName: params.weaponName || "Attack",
    formula: params.formula.trim(),
    terms: result.terms,
    total: result.total,
    isSecret: params.isSecret,
  };
}

export function createDualityRoll(params: {
  rollerName: string;
  rollerColor: string;
  characterName?: string;
  modifier: number;
  advantageMode: AdvantageMode;
  isSecret: boolean;
  hopeAdded?: boolean;
  fearAdded?: boolean;
}): DualityRollPayload {
  const hopeDie = rollDie(12);
  const fearDie = rollDie(12);

  let advantageDie: { mode: "adv" | "dis"; value: number } | undefined;
  let advDelta = 0;
  if (params.advantageMode === "adv") {
    const val = rollDie(6);
    advantageDie = { mode: "adv", value: val };
    advDelta = val;
  } else if (params.advantageMode === "dis") {
    const val = rollDie(6);
    advantageDie = { mode: "dis", value: val };
    advDelta = -val;
  }

  const total = hopeDie + fearDie + advDelta + params.modifier;
  let outcome: DualityOutcome = "hope";
  if (hopeDie === fearDie) {
    outcome = "critical";
  } else if (fearDie > hopeDie) {
    outcome = "fear";
  }

  return {
    id: makeId(),
    kind: "duality",
    timestamp: Date.now(),
    rollerName: params.rollerName,
    rollerColor: params.rollerColor,
    characterName: params.characterName,
    hopeDie,
    fearDie,
    advantageDie,
    modifier: params.modifier,
    total,
    outcome,
    hopeAdded: params.hopeAdded,
    fearAdded: params.fearAdded,
    isSecret: params.isSecret,
  };
}

export interface AttackTargetInput {
  tokenId: string;
  name: string;
  defense: number;
  thresholds: DamageThresholds;
  damageMode?: TargetDamageMode;
}

/**
 * PC attack roll (single or multi-target):
 * Rolls ONE 2d12 Duality attack roll and ONE shared damage roll (if any target is hit).
 * Evaluates each target's Difficulty and Damage Thresholds individually.
 */
export function createAttackRoll(params: {
  rollerName: string;
  rollerColor: string;
  attackerName: string;
  weaponName: string;
  hitMod: number;
  damageFormula: string;
  advantageMode: AdvantageMode;
  targets: AttackTargetInput[];
  isSecret: boolean;
}): AttackRollPayload | null {
  if (params.targets.length === 0) return null;

  const hopeDie = rollDie(12);
  const fearDie = rollDie(12);

  let advantageDie: { mode: "adv" | "dis"; value: number } | undefined;
  let advDelta = 0;
  if (params.advantageMode === "adv") {
    const val = rollDie(6);
    advantageDie = { mode: "adv", value: val };
    advDelta = val;
  } else if (params.advantageMode === "dis") {
    const val = rollDie(6);
    advantageDie = { mode: "dis", value: val };
    advDelta = -val;
  }

  const attackTotal = hopeDie + fearDie + advDelta + params.hitMod;
  let outcome: DualityOutcome = "hope";
  if (hopeDie === fearDie) {
    outcome = "critical";
  } else if (fearDie > hopeDie) {
    outcome = "fear";
  }

  const isCritical = outcome === "critical";
  const hopeAdded = outcome === "hope" || outcome === "critical";
  const fearAdded = outcome === "fear";

  const preliminaryHits = params.targets.map((t) => ({
    target: t,
    isHit: isCritical || attackTotal >= t.defense,
  }));

  const anyHit = preliminaryHits.some((h) => h.isHit);

  if (!anyHit) {
    const targets: AttackTargetResult[] = preliminaryHits.map(({ target }) => ({
      tokenId: target.tokenId,
      targetName: target.name,
      defense: target.defense,
      isHit: false,
      damageMode: target.damageMode ?? "full",
    }));

    return {
      id: makeId(),
      kind: "attack",
      attackSource: "pc",
      timestamp: Date.now(),
      rollerName: params.rollerName,
      rollerColor: params.rollerColor,
      attackerName: params.attackerName,
      weaponName: params.weaponName || "Attack",
      targets,
      hopeDie,
      fearDie,
      advantageDie,
      outcome,
      isCritical,
      hitMod: params.hitMod,
      attackTotal,
      anyHit: false,
      hopeAdded,
      fearAdded,
      isSecret: params.isSecret,
    };
  }

  const dmgRoll = rollFormula(params.damageFormula);
  if (!dmgRoll) return null;

  // Daggerheart critical damage adds the maximum value of the weapon's damage dice
  const critBonusDamage = isCritical ? dmgRoll.maxDiceSum : 0;
  const damageTotal = Math.max(0, dmgRoll.total + critBonusDamage);

  const targets: AttackTargetResult[] = preliminaryHits.map(
    ({ target, isHit }) => {
      const damageMode: TargetDamageMode = target.damageMode ?? "full";
      if (!isHit) {
        return {
          tokenId: target.tokenId,
          targetName: target.name,
          defense: target.defense,
          isHit: false,
          damageMode,
        };
      }
      const effectiveDamage =
        damageMode === "half" ? Math.ceil(damageTotal / 2) : damageTotal;
      const { severity, hpLost } = evaluateDamageThresholds(
        effectiveDamage,
        target.thresholds
      );
      return {
        tokenId: target.tokenId,
        targetName: target.name,
        defense: target.defense,
        isHit: true,
        damageMode,
        effectiveDamage,
        severity,
        hpLost,
      };
    }
  );

  return {
    id: makeId(),
    kind: "attack",
    attackSource: "pc",
    timestamp: Date.now(),
    rollerName: params.rollerName,
    rollerColor: params.rollerColor,
    attackerName: params.attackerName,
    weaponName: params.weaponName || "Attack",
    targets,
    hopeDie,
    fearDie,
    advantageDie,
    outcome,
    isCritical,
    hitMod: params.hitMod,
    attackTotal,
    anyHit: true,
    damageFormula: params.damageFormula.trim(),
    damageTerms: dmgRoll.terms,
    critBonusDamage,
    damageTotal,
    hopeAdded,
    fearAdded,
    isSecret: params.isSecret,
  };
}

/**
 * GM Adversary attack roll (single or multi-target):
 * Rolls ONE 1d20 (or 2d20 keep high/low for ADV/DIS) + Mod against each PC's Evasion.
 * Natural 20 automatically hits and adds maximum weapon dice value to damage.
 * Rolls ONE shared damage roll if any target is hit, and evaluates each PC's thresholds separately.
 */
export function createGmAttackRoll(params: {
  rollerName: string;
  rollerColor: string;
  attackerName: string;
  hitMod: number;
  damageFormula: string;
  advantageMode: AdvantageMode;
  targets: AttackTargetInput[];
  isSecret: boolean;
}): AttackRollPayload | null {
  if (params.targets.length === 0) return null;

  let d20Rolls: number[];
  let d20Chosen: number;

  if (params.advantageMode === "adv") {
    const r1 = rollDie(20);
    const r2 = rollDie(20);
    d20Rolls = [r1, r2];
    d20Chosen = Math.max(r1, r2);
  } else if (params.advantageMode === "dis") {
    const r1 = rollDie(20);
    const r2 = rollDie(20);
    d20Rolls = [r1, r2];
    d20Chosen = Math.min(r1, r2);
  } else {
    const r1 = rollDie(20);
    d20Rolls = [r1];
    d20Chosen = r1;
  }

  const isCritical = d20Chosen === 20;
  const attackTotal = d20Chosen + params.hitMod;

  const preliminaryHits = params.targets.map((t) => ({
    target: t,
    isHit: isCritical || attackTotal >= t.defense,
  }));

  const anyHit = preliminaryHits.some((h) => h.isHit);

  if (!anyHit) {
    const targets: AttackTargetResult[] = preliminaryHits.map(({ target }) => ({
      tokenId: target.tokenId,
      targetName: target.name,
      defense: target.defense,
      isHit: false,
      damageMode: target.damageMode ?? "full",
    }));

    return {
      id: makeId(),
      kind: "attack",
      attackSource: "gm",
      timestamp: Date.now(),
      rollerName: params.rollerName,
      rollerColor: params.rollerColor,
      attackerName: params.attackerName,
      weaponName: "GM Attack",
      targets,
      d20Rolls,
      d20Chosen,
      gmAdvantageMode: params.advantageMode,
      isCritical,
      hitMod: params.hitMod,
      attackTotal,
      anyHit: false,
      isSecret: params.isSecret,
    };
  }

  const dmgRoll = rollFormula(params.damageFormula);
  if (!dmgRoll) return null;

  const critBonusDamage = isCritical ? dmgRoll.maxDiceSum : 0;
  const damageTotal = Math.max(0, dmgRoll.total + critBonusDamage);

  const targets: AttackTargetResult[] = preliminaryHits.map(
    ({ target, isHit }) => {
      const damageMode: TargetDamageMode = target.damageMode ?? "full";
      if (!isHit) {
        return {
          tokenId: target.tokenId,
          targetName: target.name,
          defense: target.defense,
          isHit: false,
          damageMode,
        };
      }
      const effectiveDamage =
        damageMode === "half" ? Math.ceil(damageTotal / 2) : damageTotal;
      const { severity, hpLost } = evaluateDamageThresholds(
        effectiveDamage,
        target.thresholds
      );
      return {
        tokenId: target.tokenId,
        targetName: target.name,
        defense: target.defense,
        isHit: true,
        damageMode,
        effectiveDamage,
        severity,
        hpLost,
      };
    }
  );

  return {
    id: makeId(),
    kind: "attack",
    attackSource: "gm",
    timestamp: Date.now(),
    rollerName: params.rollerName,
    rollerColor: params.rollerColor,
    attackerName: params.attackerName,
    weaponName: "GM Attack",
    targets,
    d20Rolls,
    d20Chosen,
    gmAdvantageMode: params.advantageMode,
    isCritical,
    hitMod: params.hitMod,
    attackTotal,
    anyHit: true,
    damageFormula: params.damageFormula.trim(),
    damageTerms: dmgRoll.terms,
    critBonusDamage,
    damageTotal,
    isSecret: params.isSecret,
  };
}

export function formatRollNotification(
  roll: StandardRollPayload | DualityRollPayload | AttackRollPayload
): string {
  const prefix = roll.isSecret ? "[GM] " : "";

  if (roll.kind === "weapon") {
    const breakdown = roll.terms
      .map((t, idx) => {
        const s = idx === 0 ? (t.sign < 0 ? "-" : "") : t.sign < 0 ? " - " : " + ";
        return t.rolls ? `${s}[${t.rolls.join(",")}]` : `${s}${t.subtotal}`;
      })
      .join("");
    return `${prefix}${roll.characterName} · ${roll.weaponName}: ${roll.total} (${breakdown})`;
  }

  if (roll.kind === "duality") {
    const outcomeLabel =
      roll.outcome === "critical"
        ? "CRITICAL!"
        : roll.outcome === "hope"
        ? "with Hope"
        : "with Fear";
    const who = roll.characterName || roll.rollerName;
    return `${prefix}${who} · Duality: ${roll.total} (${outcomeLabel}) [H:${roll.hopeDie} / F:${roll.fearDie}]`;
  }

  const defLabel = roll.attackSource === "gm" ? "EVA" : "DIF";

  if (roll.targets.length === 1) {
    const t = roll.targets[0];
    const halfTag = t.damageMode === "half" ? " 1/2" : "";
    const dmgVal = t.effectiveDamage ?? roll.damageTotal ?? 0;
    const resultLabel = t.isHit
      ? `${roll.isCritical ? "CRIT " : ""}HIT${halfTag} -> ${dmgVal} dmg (-${t.hpLost} HP)`
      : `MISS${halfTag} vs ${defLabel} ${t.defense}`;
    return `${prefix}${roll.attackerName} -> ${t.targetName} (${roll.weaponName}): ${roll.attackTotal} (${resultLabel})`;
  }

  const hitCount = roll.targets.filter((t) => t.isHit).length;
  const summary = roll.anyHit
    ? `${roll.isCritical ? "CRIT " : ""}${hitCount}/${roll.targets.length} HIT -> ${roll.damageTotal} dmg`
    : `ALL MISS (${roll.targets.length} targets)`;
  return `${prefix}${roll.attackerName} (${roll.weaponName}): ${roll.attackTotal} (${summary})`;
}

// ==================== 3D DICE FORMULA & RESULT RESOLVERS ====================

const SIDES_TO_3D_TYPE: Record<number, Dice3DType> = {
  4: "D4",
  6: "D6",
  8: "D8",
  10: "D10",
  12: "D12",
  20: "D20",
  100: "D100",
};

export function parseFormulaToStagedTerms(
  rawFormula: string
): StagedFormulaTerm[] | null {
  const cleaned = rawFormula.replace(/\s+/g, "").toLowerCase();
  if (!cleaned) return null;

  const tokenRegex = /([+-]?)(\d*d\d+|\d+)/g;
  const matches = [...cleaned.matchAll(tokenRegex)];
  if (matches.length === 0) return null;
  if (matches.map((m) => m[0]).join("") !== cleaned) return null;

  const terms: StagedFormulaTerm[] = [];
  for (const match of matches) {
    const sign: 1 | -1 = match[1] === "-" ? -1 : 1;
    const body = match[2];
    if (body.includes("d")) {
      const [countStr, sidesStr] = body.split("d");
      const count = countStr === "" ? 1 : parseInt(countStr, 10);
      const sides = parseInt(sidesStr, 10);
      if (
        Number.isNaN(count) ||
        Number.isNaN(sides) ||
        count < 1 ||
        count > 20 ||
        sides < 2 ||
        sides > 1000
      ) {
        return null;
      }
      terms.push({
        sign,
        kind: "dice",
        label: `${count}d${sides}`,
        count,
        sides,
      });
    } else {
      const value = parseInt(body, 10);
      if (Number.isNaN(value)) return null;
      terms.push({
        sign,
        kind: "flat",
        label: `${value}`,
        value,
      });
    }
  }
  return terms;
}

export function buildStagedDiceForTerms(
  terms: StagedFormulaTerm[],
  role: "damage" | "generic",
  style: Dice3DStyle
): StagedDieSpec[] {
  const dice: StagedDieSpec[] = [];
  terms.forEach((term, termIndex) => {
    if (term.kind !== "dice" || !term.count || !term.sides) return;
    const dieType = SIDES_TO_3D_TYPE[term.sides];
    if (!dieType) return;
    for (let i = 0; i < term.count; i++) {
      if (dieType === "D100") {
        const pairId = makeId();
        dice.push({
          id: `${pairId}-tens`,
          type: "D100",
          style,
          role,
          termIndex,
          isTensDie: true,
          pairId,
        });
        dice.push({
          id: `${pairId}-ones`,
          type: "D10",
          style,
          role,
          termIndex,
          isTensDie: false,
          pairId,
        });
      } else {
        dice.push({
          id: makeId(),
          type: dieType,
          style,
          role,
          termIndex,
        });
      }
    }
  });
  return dice;
}

/** Normalize raw 3D face values (D10 face 0 => 10). */
export function normalizeSingle3DDieValue(
  type: Dice3DType,
  rawValue: number
): number {
  if (type === "D10" && rawValue === 0) return 10;
  return rawValue;
}

export function resolveFormulaFrom3DValues(
  terms: StagedFormulaTerm[],
  stagedDice: StagedDieSpec[],
  rawValues: Record<string, number>
): { terms: DiceTermResult[]; total: number; maxDiceSum: number } {
  const results: DiceTermResult[] = [];
  let total = 0;
  let maxDiceSum = 0;

  terms.forEach((term, termIndex) => {
    if (term.kind === "flat") {
      const val = term.value ?? 0;
      total += term.sign * val;
      results.push({
        sign: term.sign,
        label: term.label,
        subtotal: val,
      });
      return;
    }

    const count = term.count ?? 1;
    const sides = term.sides ?? 6;
    const termDice = stagedDice.filter((d) => d.termIndex === termIndex);
    const rolls: number[] = [];

    if (sides === 100 && termDice.length > 0) {
      const tensDice = termDice.filter((d) => d.isTensDie);
      for (const tens of tensDice) {
        const ones = termDice.find(
          (d) => !d.isTensDie && d.pairId === tens.pairId
        );
        const v1 = rawValues[tens.id] ?? 0;
        const v2 = ones ? rawValues[ones.id] ?? 0 : 0;
        const combined = v1 === 0 && v2 === 0 ? 100 : v1 + v2;
        rolls.push(combined);
      }
    } else if (termDice.length > 0) {
      for (const die of termDice) {
        const raw = rawValues[die.id];
        const val =
          typeof raw === "number"
            ? normalizeSingle3DDieValue(die.type, raw)
            : rollDie(sides);
        rolls.push(val);
      }
    } else {
      // Fallback for non-standard die sides (e.g. d3)
      for (let i = 0; i < count; i++) {
        rolls.push(rollDie(sides));
      }
    }

    const subtotal = rolls.reduce((a, b) => a + b, 0);
    total += term.sign * subtotal;
    if (term.sign > 0) {
      maxDiceSum += count * sides;
    }
    results.push({
      sign: term.sign,
      label: term.label,
      rolls,
      subtotal,
    });
  });

  return { terms: results, total, maxDiceSum };
}

export function resolveDualityRollFrom3D(params: {
  rollerName: string;
  rollerColor: string;
  characterName?: string;
  hopeDie: number;
  fearDie: number;
  advantageDie?: { mode: "adv" | "dis"; value: number };
  modifier: number;
  isSecret: boolean;
  hasTrackedPc: boolean;
}): DualityRollPayload {
  const advDelta = params.advantageDie
    ? params.advantageDie.mode === "adv"
      ? params.advantageDie.value
      : -params.advantageDie.value
    : 0;
  const total = params.hopeDie + params.fearDie + advDelta + params.modifier;
  let outcome: DualityOutcome = "hope";
  if (params.hopeDie === params.fearDie) {
    outcome = "critical";
  } else if (params.fearDie > params.hopeDie) {
    outcome = "fear";
  }

  return {
    id: makeId(),
    kind: "duality",
    timestamp: Date.now(),
    rollerName: params.rollerName,
    rollerColor: params.rollerColor,
    characterName: params.characterName,
    hopeDie: params.hopeDie,
    fearDie: params.fearDie,
    advantageDie: params.advantageDie,
    modifier: params.modifier,
    total,
    outcome,
    hopeAdded:
      params.hasTrackedPc && (outcome === "hope" || outcome === "critical"),
    fearAdded: params.hasTrackedPc && outcome === "fear",
    isSecret: params.isSecret,
  };
}

export function resolveAttackRollFrom3D(params: {
  rollerName: string;
  rollerColor: string;
  attackerName: string;
  weaponName: string;
  hitMod: number;
  hopeDie: number;
  fearDie: number;
  advantageDie?: { mode: "adv" | "dis"; value: number };
  damageFormula: string;
  damageTerms: StagedFormulaTerm[];
  stagedDice: StagedDieSpec[];
  rawValues: Record<string, number>;
  targets: DiceTrayAttackTargetSpec[];
  isSecret: boolean;
}): AttackRollPayload {
  const advDelta = params.advantageDie
    ? params.advantageDie.mode === "adv"
      ? params.advantageDie.value
      : -params.advantageDie.value
    : 0;
  const attackTotal = params.hopeDie + params.fearDie + advDelta + params.hitMod;

  let outcome: DualityOutcome = "hope";
  if (params.hopeDie === params.fearDie) {
    outcome = "critical";
  } else if (params.fearDie > params.hopeDie) {
    outcome = "fear";
  }

  const isCritical = outcome === "critical";
  const hopeAdded = outcome === "hope" || outcome === "critical";
  const fearAdded = outcome === "fear";

  const preliminaryHits = params.targets.map((t) => ({
    target: t,
    isHit: isCritical || attackTotal >= t.defense,
  }));
  const anyHit = preliminaryHits.some((h) => h.isHit);

  if (!anyHit) {
    return {
      id: makeId(),
      kind: "attack",
      attackSource: "pc",
      timestamp: Date.now(),
      rollerName: params.rollerName,
      rollerColor: params.rollerColor,
      attackerName: params.attackerName,
      weaponName: params.weaponName || "Attack",
      targets: preliminaryHits.map(({ target }) => ({
        tokenId: target.tokenId,
        targetName: target.name,
        defense: target.defense,
        isHit: false,
        damageMode: target.damageMode,
      })),
      hopeDie: params.hopeDie,
      fearDie: params.fearDie,
      advantageDie: params.advantageDie,
      outcome,
      isCritical,
      hitMod: params.hitMod,
      attackTotal,
      anyHit: false,
      hopeAdded,
      fearAdded,
      isSecret: params.isSecret,
    };
  }

  const dmgRoll = resolveFormulaFrom3DValues(
    params.damageTerms,
    params.stagedDice,
    params.rawValues
  );
  const critBonusDamage = isCritical ? dmgRoll.maxDiceSum : 0;
  const damageTotal = Math.max(0, dmgRoll.total + critBonusDamage);

  const targets: AttackTargetResult[] = preliminaryHits.map(
    ({ target, isHit }) => {
      if (!isHit) {
        return {
          tokenId: target.tokenId,
          targetName: target.name,
          defense: target.defense,
          isHit: false,
          damageMode: target.damageMode,
        };
      }
      const effectiveDamage =
        target.damageMode === "half"
          ? Math.ceil(damageTotal / 2)
          : damageTotal;
      const { severity, hpLost } = evaluateDamageThresholds(
        effectiveDamage,
        target.thresholds
      );
      return {
        tokenId: target.tokenId,
        targetName: target.name,
        defense: target.defense,
        isHit: true,
        damageMode: target.damageMode,
        effectiveDamage,
        severity,
        hpLost,
      };
    }
  );

  return {
    id: makeId(),
    kind: "attack",
    attackSource: "pc",
    timestamp: Date.now(),
    rollerName: params.rollerName,
    rollerColor: params.rollerColor,
    attackerName: params.attackerName,
    weaponName: params.weaponName || "Attack",
    targets,
    hopeDie: params.hopeDie,
    fearDie: params.fearDie,
    advantageDie: params.advantageDie,
    outcome,
    isCritical,
    hitMod: params.hitMod,
    attackTotal,
    anyHit: true,
    damageFormula: params.damageFormula.trim(),
    damageTerms: dmgRoll.terms,
    critBonusDamage,
    damageTotal,
    hopeAdded,
    fearAdded,
    isSecret: params.isSecret,
  };
}

export function resolveGmAttackRollFrom3D(params: {
  rollerName: string;
  rollerColor: string;
  attackerName: string;
  hitMod: number;
  advantageMode: AdvantageMode;
  d20Rolls: number[];
  damageFormula: string;
  damageTerms: StagedFormulaTerm[];
  stagedDice: StagedDieSpec[];
  rawValues: Record<string, number>;
  targets: DiceTrayAttackTargetSpec[];
  isSecret: boolean;
}): AttackRollPayload {
  const rolls = params.d20Rolls.length > 0 ? params.d20Rolls : [rollDie(20)];
  const d20Chosen =
    params.advantageMode === "adv" && rolls.length >= 2
      ? Math.max(...rolls)
      : params.advantageMode === "dis" && rolls.length >= 2
      ? Math.min(...rolls)
      : rolls[0];

  const isCritical = d20Chosen === 20;
  const attackTotal = d20Chosen + params.hitMod;

  const preliminaryHits = params.targets.map((t) => ({
    target: t,
    isHit: isCritical || attackTotal >= t.defense,
  }));
  const anyHit = preliminaryHits.some((h) => h.isHit);

  if (!anyHit) {
    return {
      id: makeId(),
      kind: "attack",
      attackSource: "gm",
      timestamp: Date.now(),
      rollerName: params.rollerName,
      rollerColor: params.rollerColor,
      attackerName: params.attackerName,
      weaponName: "GM Attack",
      targets: preliminaryHits.map(({ target }) => ({
        tokenId: target.tokenId,
        targetName: target.name,
        defense: target.defense,
        isHit: false,
        damageMode: target.damageMode,
      })),
      d20Rolls: rolls,
      d20Chosen,
      gmAdvantageMode: params.advantageMode,
      isCritical,
      hitMod: params.hitMod,
      attackTotal,
      anyHit: false,
      isSecret: params.isSecret,
    };
  }

  const dmgRoll = resolveFormulaFrom3DValues(
    params.damageTerms,
    params.stagedDice,
    params.rawValues
  );
  const critBonusDamage = isCritical ? dmgRoll.maxDiceSum : 0;
  const damageTotal = Math.max(0, dmgRoll.total + critBonusDamage);

  const targets: AttackTargetResult[] = preliminaryHits.map(
    ({ target, isHit }) => {
      if (!isHit) {
        return {
          tokenId: target.tokenId,
          targetName: target.name,
          defense: target.defense,
          isHit: false,
          damageMode: target.damageMode,
        };
      }
      const effectiveDamage =
        target.damageMode === "half"
          ? Math.ceil(damageTotal / 2)
          : damageTotal;
      const { severity, hpLost } = evaluateDamageThresholds(
        effectiveDamage,
        target.thresholds
      );
      return {
        tokenId: target.tokenId,
        targetName: target.name,
        defense: target.defense,
        isHit: true,
        damageMode: target.damageMode,
        effectiveDamage,
        severity,
        hpLost,
      };
    }
  );

  return {
    id: makeId(),
    kind: "attack",
    attackSource: "gm",
    timestamp: Date.now(),
    rollerName: params.rollerName,
    rollerColor: params.rollerColor,
    attackerName: params.attackerName,
    weaponName: "GM Attack",
    targets,
    d20Rolls: rolls,
    d20Chosen,
    gmAdvantageMode: params.advantageMode,
    isCritical,
    hitMod: params.hitMod,
    attackTotal,
    anyHit: true,
    damageFormula: params.damageFormula.trim(),
    damageTerms: dmgRoll.terms,
    critBonusDamage,
    damageTotal,
    isSecret: params.isSecret,
  };
}
