import {
  AdvantageMode,
  AttackRollPayload,
  AttackTargetResult,
  DamageSeverity,
  DamageThresholds,
  DiceTermResult,
  DualityOutcome,
  DualityRollPayload,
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
      weaponName: params.weaponName || "Saldırı",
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
    weaponName: params.weaponName || "Saldırı",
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
      weaponName: "GM Saldırısı",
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
    weaponName: "GM Saldırısı",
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
        ? "KRİTİK!"
        : roll.outcome === "hope"
        ? "Umut ile"
        : "Korku ile";
    const who = roll.characterName || roll.rollerName;
    return `${prefix}${who} · Duality: ${roll.total} (${outcomeLabel}) [H:${roll.hopeDie} / F:${roll.fearDie}]`;
  }

  const defLabel = roll.attackSource === "gm" ? "EVA" : "DIF";

  if (roll.targets.length === 1) {
    const t = roll.targets[0];
    const halfTag = t.damageMode === "half" ? " 1/2" : "";
    const dmgVal = t.effectiveDamage ?? roll.damageTotal ?? 0;
    const resultLabel = t.isHit
      ? `${roll.isCritical ? "KRİTİK " : ""}İSABET${halfTag} -> ${dmgVal} hasar (-${t.hpLost} HP)`
      : `MISS${halfTag} (${defLabel} ${t.defense})`;
    return `${prefix}${roll.attackerName} -> ${t.targetName} (${roll.weaponName}): ${roll.attackTotal} (${resultLabel})`;
  }

  const hitCount = roll.targets.filter((t) => t.isHit).length;
  const summary = roll.anyHit
    ? `${roll.isCritical ? "KRİTİK " : ""}${hitCount}/${roll.targets.length} İSABET -> ${roll.damageTotal} hasar`
    : `TÜMÜ MISS (${roll.targets.length} hedef)`;
  return `${prefix}${roll.attackerName} (${roll.weaponName}): ${roll.attackTotal} (${summary})`;
}
