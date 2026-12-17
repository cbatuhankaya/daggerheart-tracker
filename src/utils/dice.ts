import {
  DiceTermResult,
  DualityRollPayload,
  StandardRollPayload,
} from "../types";

function rollDie(sides: number): number {
  return Math.floor(Math.random() * sides) + 1;
}

function makeId(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export function rollFormula(
  rawFormula: string
): { terms: DiceTermResult[]; total: number } | null {
  const cleaned = rawFormula.replace(/\s+/g, "").toLowerCase();
  if (!cleaned) return null;

  const tokenRegex = /([+-]?)(\d*d\d+|\d+)/g;
  const matches = [...cleaned.matchAll(tokenRegex)];
  if (matches.length === 0) return null;

  const reconstructed = matches.map((m) => m[0]).join("");
  if (reconstructed !== cleaned) return null;

  const terms: DiceTermResult[] = [];
  let total = 0;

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

  return { terms, total };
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
    weaponName: params.weaponName || "Saldırı",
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
  advantageMode: "none" | "adv" | "dis";
  isSecret: boolean;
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
  let outcome: "critical" | "hope" | "fear" = "hope";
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
    isSecret: params.isSecret,
  };
}

export function formatRollNotification(
  roll: StandardRollPayload | DualityRollPayload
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

  const outcomeLabel =
    roll.outcome === "critical"
      ? "KRİTİK!"
      : roll.outcome === "hope"
      ? "Hope ile"
      : "Fear ile";
  const who = roll.characterName || roll.rollerName;
  return `${prefix}${who} · Duality: ${roll.total} (${outcomeLabel}) [H:${roll.hopeDie} / F:${roll.fearDie}]`;
}
