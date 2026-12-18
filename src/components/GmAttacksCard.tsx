import React, { useState } from "react";
import { AdvantageMode, GmAttackEntry } from "../types";
import {
  formatModifierDraft,
  parseModifierInput,
  sanitizeModifierDraft,
} from "../utils/dice";
import {
  CheckIcon,
  DiceIcon,
  PencilIcon,
  SwordIcon,
  TrashIcon,
} from "./Icons";

interface GmAttacksCardProps {
  attacks: GmAttackEntry[];
  gmAdvMode: AdvantageMode;
  onChangeGmAdvMode: (mode: AdvantageMode) => void;
  onSaveAttacks: (next: GmAttackEntry[]) => void;
  onStartGmAttack: (attack: GmAttackEntry) => void;
  onRollGmDamage: (attack: GmAttackEntry) => void;
}

function formatMod(mod: number): string {
  return mod >= 0 ? `+${mod}` : `${mod}`;
}

export const GmAttacksCard: React.FC<GmAttacksCardProps> = ({
  attacks,
  gmAdvMode,
  onChangeGmAdvMode,
  onSaveAttacks,
  onStartGmAttack,
  onRollGmDamage,
}) => {
  const [collapsed, setCollapsed] = useState(false);
  const [adding, setAdding] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);

  const [draftName, setDraftName] = useState("");
  const [draftMod, setDraftMod] = useState("0");
  const [draftFormula, setDraftFormula] = useState("1d8+1");

  const startAdd = () => {
    setCollapsed(false);
    setEditingId(null);
    setDraftName("");
    setDraftMod("0");
    setDraftFormula("1d8+1");
    setAdding(true);
  };

  const startEdit = (entry: GmAttackEntry) => {
    setAdding(false);
    setEditingId(entry.id);
    setDraftName(entry.name);
    setDraftMod(formatModifierDraft(entry.hitMod));
    setDraftFormula(entry.formula);
  };

  const cancelDraft = () => {
    setAdding(false);
    setEditingId(null);
  };

  const commitAdd = () => {
    const cleanName = draftName.trim();
    const cleanFormula = draftFormula.trim();
    if (!cleanName && !cleanFormula) {
      setAdding(false);
      return;
    }
    const entry: GmAttackEntry = {
      id: `gma-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: cleanName || "Adversary",
      hitMod: parseModifierInput(draftMod),
      formula: cleanFormula || "1d6",
    };
    onSaveAttacks([...attacks, entry]);
    setAdding(false);
  };

  const commitEdit = () => {
    if (!editingId) return;
    const safeMod = parseModifierInput(draftMod);
    const next = attacks.map((a) =>
      a.id === editingId
        ? {
            ...a,
            name: draftName.trim() || a.name,
            hitMod: safeMod,
            formula: draftFormula.trim() || a.formula,
          }
        : a
    );
    onSaveAttacks(next);
    setEditingId(null);
  };

  const deleteEntry = (id: string) => {
    if (editingId === id) {
      setEditingId(null);
    }
    onSaveAttacks(attacks.filter((a) => a.id !== id));
  };

  const handleDraftKeyDown = (
    e: React.KeyboardEvent<HTMLInputElement>,
    mode: "add" | "edit"
  ) => {
    if (e.key === "Enter") {
      e.preventDefault();
      if (mode === "add") commitAdd();
      else commitEdit();
    } else if (e.key === "Escape") {
      e.preventDefault();
      cancelDraft();
    }
  };

  const renderDraftRow = (mode: "add" | "edit") => (
    <div className="gm-attack-edit-row">
      <input
        type="text"
        autoFocus
        className="w-input"
        placeholder="Name (e.g. Goblin)"
        value={draftName}
        onChange={(e) => setDraftName(e.target.value)}
        onKeyDown={(e) => handleDraftKeyDown(e, mode)}
      />
      <input
        type="text"
        inputMode="numeric"
        className="w-input w-mod-input"
        title="Attack Modifier (+Mod)"
        placeholder="+0"
        value={draftMod}
        onFocus={(e) => e.currentTarget.select()}
        onChange={(e) => {
          const sanitized = sanitizeModifierDraft(e.target.value);
          if (sanitized !== null) {
            setDraftMod(sanitized);
          }
        }}
        onBlur={() =>
          setDraftMod(formatModifierDraft(parseModifierInput(draftMod)))
        }
        onKeyDown={(e) => handleDraftKeyDown(e, mode)}
      />
      <input
        type="text"
        className="w-input"
        placeholder="1d8+1"
        value={draftFormula}
        onChange={(e) => setDraftFormula(e.target.value)}
        onKeyDown={(e) => handleDraftKeyDown(e, mode)}
      />
      <button
        type="button"
        className="icon-btn active-confirm"
        title="Save (Enter)"
        onClick={mode === "add" ? commitAdd : commitEdit}
      >
        <CheckIcon size={13} />
      </button>
      <button
        type="button"
        className="icon-btn"
        title="Cancel (Esc)"
        onClick={cancelDraft}
      >
        ×
      </button>
    </div>
  );

  return (
    <section className="gm-attacks-card" aria-label="GM Attacks">
      <div className="gm-attacks-header">
        <button
          type="button"
          className="collapse-btn"
          title={collapsed ? "Expand GM Attacks" : "Collapse GM Attacks"}
          onClick={() => setCollapsed((v) => !v)}
        >
          {collapsed ? "▸" : "▾"}
        </button>

        <span
          className="gm-attacks-title"
          onClick={() => setCollapsed((v) => !v)}
        >
          GM Attacks
        </span>

        <span className="gm-attacks-count">{attacks.length}</span>

        <div className="gm-attacks-header-right">
          <div
            className="adv-toggle gm-adv-toggle"
            title="One-shot GM attack roll advantage / disadvantage (2d20)"
          >
            <button
              type="button"
              className={gmAdvMode === "dis" ? "active-dis" : ""}
              title="GM Disadvantage (2d20 keep lowest · resets after roll)"
              onClick={() =>
                onChangeGmAdvMode(gmAdvMode === "dis" ? "none" : "dis")
              }
            >
              DIS
            </button>
            <button
              type="button"
              className={gmAdvMode === "adv" ? "active-adv" : ""}
              title="GM Advantage (2d20 keep highest · resets after roll)"
              onClick={() =>
                onChangeGmAdvMode(gmAdvMode === "adv" ? "none" : "adv")
              }
            >
              ADV
            </button>
          </div>

          <button
            type="button"
            className={`icon-btn gm-add-btn ${adding ? "active-accent" : ""}`}
            title="Add GM Attack"
            onClick={() => (adding ? cancelDraft() : startAdd())}
          >
            +
          </button>
        </div>
      </div>

      {!collapsed && (
        <div className="gm-attacks-body">
          {attacks.map((entry) =>
            editingId === entry.id ? (
              <React.Fragment key={entry.id}>
                {renderDraftRow("edit")}
              </React.Fragment>
            ) : (
              <div key={entry.id} className="gm-attack-row">
                <span className="gm-attack-name" title={entry.name}>
                  {entry.name}
                </span>

                <button
                  type="button"
                  className="weapon-attack-btn"
                  title={`Attack PC on map (1d20 ${formatMod(
                    entry.hitMod
                  )} -> ${entry.formula}) · Shift+Click: Full → 1/2 → Remove`}
                  onClick={() => onStartGmAttack(entry)}
                >
                  <SwordIcon size={12} />
                  <span>{formatMod(entry.hitMod)}</span>
                </button>

                <button
                  type="button"
                  className="weapon-roll-btn"
                  title={`Roll damage only (${entry.formula})`}
                  onClick={() => onRollGmDamage(entry)}
                >
                  <DiceIcon size={11} />
                  <span>{entry.formula}</span>
                </button>

                <div className="gm-attack-row-actions">
                  <button
                    type="button"
                    className="icon-btn"
                    title="Edit GM Attack"
                    onClick={() => startEdit(entry)}
                  >
                    <PencilIcon size={12} />
                  </button>
                  <button
                    type="button"
                    className="icon-btn danger"
                    title="Delete GM Attack"
                    onClick={() => deleteEntry(entry.id)}
                  >
                    <TrashIcon size={12} />
                  </button>
                </div>
              </div>
            )
          )}

          {adding && renderDraftRow("add")}

          {!adding && attacks.length === 0 && (
            <div className="gm-attacks-empty">
              No GM attacks saved. Click <strong>+</strong> to add one.
            </div>
          )}
        </div>
      )}
    </section>
  );
};
