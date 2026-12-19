import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import OBR, { isImage, Item } from "@owlbear-rodeo/sdk";
import { Canvas } from "@react-three/fiber";
import { ContactShadows, Environment, PerspectiveCamera } from "@react-three/drei";

import {
  DICE_TRAY_ACK_CHANNEL,
  DICE_TRAY_PENDING_KEY,
  DICE_TRAY_STAGE_CHANNEL,
  Dice3DStyle,
  Dice3DType,
  DiceTermResult,
  DiceTrayRollRequest,
  GameActionPayload,
  GmAttackEntry,
  isDaggerheartStats,
  LAST_GM_ATTACK_ID_KEY,
  LAST_PC_ATTACK_ID_KEY,
  LOCAL_ROLL_LOG_CHANNEL,
  normalizeStats,
  ROLL_BROADCAST_CHANNEL,
  RollPayload,
  SELECTED_PC_STORAGE_KEY,
  StagedDieRole,
  StagedDieSpec,
  StagedFormulaTerm,
  StandardRollPayload,
  STATS_METADATA_KEY,
  TrackedCharacter,
} from "./types";
import {
  buildStagedDiceForTerms,
  makeId,
  normalizeSingle3DDieValue,
  parseFormulaToStagedTerms,
  resolveAttackRollFrom3D,
  resolveDualityRollFrom3D,
  resolveFormulaFrom3DValues,
  resolveGmAttackRollFrom3D,
} from "./utils/dice";
import {
  appendStoredRollLog,
  dispatchGameAction,
  readGmAttacksFromMetadata,
} from "./utils/obrHelpers";
import { showRollToastPopover } from "./utils/rollToast";
import {
  closeDiceTrayPopover,
  readPendingDiceTrayRequest,
  writeDiceTrayState,
  writePendingDiceTrayRequest,
} from "./utils/diceTray";

import environmentHdr from "./dice3d/environment.hdr";
import { Tray } from "./dice3d/components/Tray";
import { PreviewDiceRoll } from "./dice3d/components/PreviewDiceRoll";
import { DiceRoll } from "./dice3d/components/DiceRoll";
import { getRandomDiceThrow } from "./dice3d/helpers/DiceThrower";
import { DiceThrow } from "./dice3d/types/DiceThrow";
import { DiceTransform } from "./dice3d/types/DiceTransform";
import * as ironPreviews from "./dice3d/previews/iron";
import * as galaxyPreviews from "./dice3d/previews/galaxy";

interface SidebarPreset {
  id: string;
  label: string;
  formula: string;
  characterName: string;
  weaponName: string;
}

interface ActiveRollState {
  rollKey: string;
  dice: StagedDieSpec[];
  throws: Record<string, DiceThrow>;
  values: Record<string, number | null>;
  transforms: Record<string, DiceTransform | null>;
  request: DiceTrayRollRequest | null;
  presetMeta: {
    characterName: string;
    weaponName: string;
    formula: string;
    terms: StagedFormulaTerm[];
  } | null;
}

interface DicePickerItem {
  key: string;
  label: string;
  badge?: string;
  badgeTone?: "hope" | "fear";
  type: Dice3DType;
  style: Dice3DStyle;
  role: StagedDieRole;
  preview: string;
}

const SIDEBAR_DICE: DicePickerItem[] = [
  {
    key: "hope-d12",
    label: "Hope d12",
    badge: "H",
    badgeTone: "hope",
    type: "D12",
    style: "IRON",
    role: "hope",
    preview: ironPreviews.D12,
  },
  {
    key: "fear-d12",
    label: "Fear d12",
    badge: "F",
    badgeTone: "fear",
    type: "D12",
    style: "GALAXY",
    role: "fear",
    preview: galaxyPreviews.D12,
  },
  {
    key: "d4",
    label: "d4",
    type: "D4",
    style: "IRON",
    role: "generic",
    preview: ironPreviews.D4,
  },
  {
    key: "d6",
    label: "d6",
    type: "D6",
    style: "IRON",
    role: "generic",
    preview: ironPreviews.D6,
  },
  {
    key: "d8",
    label: "d8",
    type: "D8",
    style: "IRON",
    role: "generic",
    preview: ironPreviews.D8,
  },
  {
    key: "d10",
    label: "d10",
    type: "D10",
    style: "IRON",
    role: "generic",
    preview: ironPreviews.D10,
  },
  {
    key: "d20",
    label: "d20",
    type: "D20",
    style: "IRON",
    role: "generic",
    preview: ironPreviews.D20,
  },
  {
    key: "d100",
    label: "d100",
    type: "D100",
    style: "IRON",
    role: "generic",
    preview: ironPreviews.D100,
  },
];

function extractTrackedCharacters(items: Item[]): TrackedCharacter[] {
  const result: TrackedCharacter[] = [];
  for (const item of items) {
    if (!isImage(item)) continue;
    const raw = item.metadata?.[STATS_METADATA_KEY];
    if (!isDaggerheartStats(raw)) continue;
    result.push({
      tokenId: item.id,
      imageUrl: item.image.url,
      tokenVisible: item.visible,
      stats: normalizeStats(raw),
    });
  }
  return result;
}

function readSelectedPcId(): string {
  try {
    return localStorage.getItem(SELECTED_PC_STORAGE_KEY) || "";
  } catch {
    return "";
  }
}

function summarizeResultBanner(roll: RollPayload): {
  primary: string;
  secondary?: string;
  tone: string;
} {
  if (roll.kind === "duality") {
    const label =
      roll.outcome === "critical"
        ? "CRITICAL!"
        : roll.outcome === "hope"
        ? "WITH HOPE"
        : "WITH FEAR";
    return {
      primary: `${roll.total}`,
      secondary: `${label} (H:${roll.hopeDie} F:${roll.fearDie})`,
      tone: `tone-${roll.outcome}`,
    };
  }
  if (roll.kind === "attack") {
    const hits = roll.targets.filter((t) => t.isHit).length;
    const hitStr =
      roll.targets.length > 1
        ? roll.anyHit
          ? `${hits}/${roll.targets.length} HIT`
          : "ALL MISS"
        : roll.anyHit
        ? roll.isCritical
          ? "CRIT HIT"
          : "HIT"
        : "MISS";
    const dmgStr = roll.anyHit ? ` · ${roll.damageTotal} DMG` : "";
    return {
      primary: `${roll.attackTotal}`,
      secondary: `${hitStr}${dmgStr}`,
      tone: !roll.anyHit
        ? "tone-miss"
        : roll.isCritical
        ? "tone-critical"
        : roll.attackSource === "gm"
        ? "tone-weapon"
        : `tone-${roll.outcome ?? "hope"}`,
    };
  }
  return {
    primary: `${roll.total}`,
    secondary: roll.formula,
    tone: "tone-weapon",
  };
}

export const DiceTrayApp: React.FC = () => {
  const [isGM, setIsGM] = useState(false);
  const [playerName, setPlayerName] = useState("Player");
  const [playerColor, setPlayerColor] = useState("#60a5fa");
  const [characters, setCharacters] = useState<TrackedCharacter[]>([]);
  const [gmAttacks, setGmAttacks] = useState<GmAttackEntry[]>([]);
  const [selectedPcId, setSelectedPcId] = useState<string>(readSelectedPcId);

  const [stagedDice, setStagedDice] = useState<StagedDieSpec[]>([]);
  const [stagedRequest, setStagedRequest] =
    useState<DiceTrayRollRequest | null>(null);
  const [stagedPresetMeta, setStagedPresetMeta] =
    useState<ActiveRollState["presetMeta"]>(null);
  const [rollPressTime, setRollPressTime] = useState<number | null>(null);

  const [activeRoll, setActiveRoll] = useState<ActiveRollState | null>(null);
  const [lastResult, setLastResult] = useState<RollPayload | null>(null);

  const handledRequestIdsRef = useRef<Set<string>>(new Set());
  const completedRollKeyRef = useRef<string | null>(null);

  const pcs = useMemo(
    () => characters.filter((c) => c.stats.type === "pc"),
    [characters]
  );

  const activePc = useMemo(
    () => pcs.find((p) => p.tokenId === selectedPcId) ?? null,
    [pcs, selectedPcId]
  );

  // Build quick formula presets for the left sidebar from selected PC weapons (or GM attacks)
  const sidebarPresets = useMemo<SidebarPreset[]>(() => {
    if (activePc && activePc.stats.weapons.length > 0) {
      return activePc.stats.weapons.slice(0, 6).map((w) => ({
        id: `pc-w-${w.id}`,
        label: w.formula,
        formula: w.formula,
        characterName: activePc.stats.name,
        weaponName: w.name || "Attack",
      }));
    }
    if (isGM && gmAttacks.length > 0) {
      return gmAttacks.slice(0, 6).map((a) => ({
        id: `gm-a-${a.id}`,
        label: a.formula,
        formula: a.formula,
        characterName: a.name,
        weaponName: "GM Attack",
      }));
    }
    // If no PC explicitly selected yet, show first PC's weapons if any
    if (!activePc && pcs.length > 0 && pcs[0].stats.weapons.length > 0) {
      return pcs[0].stats.weapons.slice(0, 6).map((w) => ({
        id: `pc0-w-${w.id}`,
        label: w.formula,
        formula: w.formula,
        characterName: pcs[0].stats.name,
        weaponName: w.name || "Attack",
      }));
    }
    return [];
  }, [activePc, isGM, gmAttacks, pcs]);

  const acceptStagedRequest = useCallback((req: DiceTrayRollRequest) => {
    if (!req || typeof req.requestId !== "string") return;
    if (handledRequestIdsRef.current.has(req.requestId)) return;
    handledRequestIdsRef.current.add(req.requestId);
    if (handledRequestIdsRef.current.size > 100) {
      const oldest = handledRequestIdsRef.current.values().next().value;
      if (oldest) handledRequestIdsRef.current.delete(oldest);
    }

    writePendingDiceTrayRequest(null);
    setActiveRoll(null);
    setLastResult(null);
    setStagedPresetMeta(null);
    setStagedRequest(req);
    setStagedDice(req.dice);
  }, []);

  // Lifecycle & OBR subscriptions
  useEffect(() => {
    writeDiceTrayState("open");

    const initialReq = readPendingDiceTrayRequest();
    if (initialReq) {
      acceptStagedRequest(initialReq);
    }

    let unsubItems: (() => void) | null = null;
    let unsubMeta: (() => void) | null = null;
    let unsubPlayer: (() => void) | null = null;
    let unsubStage: (() => void) | null = null;

    OBR.onReady(async () => {
      const [role, name, color, ready] = await Promise.all([
        OBR.player.getRole(),
        OBR.player.getName(),
        OBR.player.getColor(),
        OBR.scene.isReady(),
      ]);
      setIsGM(role === "GM");
      setPlayerName(name);
      setPlayerColor(color);

      if (ready) {
        const [items, meta] = await Promise.all([
          OBR.scene.items.getItems(),
          OBR.scene.getMetadata(),
        ]);
        setCharacters(extractTrackedCharacters(items));
        setGmAttacks(readGmAttacksFromMetadata(meta));
      }

      unsubItems = OBR.scene.items.onChange((items) => {
        setCharacters(extractTrackedCharacters(items));
      });
      unsubMeta = OBR.scene.onMetadataChange((meta) => {
        setGmAttacks(readGmAttacksFromMetadata(meta));
      });
      unsubPlayer = OBR.player.onChange((player) => {
        setIsGM(player.role === "GM");
        setPlayerName(player.name);
        setPlayerColor(player.color);
      });

      // Drain any request written during OBR initialization
      const lateReq = readPendingDiceTrayRequest();
      if (lateReq) {
        acceptStagedRequest(lateReq);
      }

      unsubStage = OBR.broadcast.onMessage(DICE_TRAY_STAGE_CHANNEL, (event) => {
        const req = event.data as DiceTrayRollRequest;
        if (req && req.requestId) {
          acceptStagedRequest(req);
          OBR.broadcast
            .sendMessage(
              DICE_TRAY_ACK_CHANNEL,
              { requestId: req.requestId },
              { destination: "LOCAL" }
            )
            .catch(() => {});
        }
      });
    });

    const handleStorage = (e: StorageEvent) => {
      if (e.key === SELECTED_PC_STORAGE_KEY) {
        setSelectedPcId(readSelectedPcId());
      } else if (e.key === DICE_TRAY_PENDING_KEY && e.newValue) {
        const pending = readPendingDiceTrayRequest();
        if (pending) {
          acceptStagedRequest(pending);
        }
      }
    };

    window.addEventListener("storage", handleStorage);
    return () => {
      window.removeEventListener("storage", handleStorage);
      unsubItems?.();
      unsubMeta?.();
      unsubPlayer?.();
      unsubStage?.();
      writeDiceTrayState("closed");
    };
  }, [acceptStagedRequest]);

  // Clear pointer press if released outside button
  useEffect(() => {
    if (rollPressTime === null) return;
    const handleUp = () => setRollPressTime(null);
    window.addEventListener("pointerup", handleUp);
    return () => window.removeEventListener("pointerup", handleUp);
  }, [rollPressTime]);

  const clearTray = useCallback(() => {
    setStagedDice([]);
    setStagedRequest(null);
    setStagedPresetMeta(null);
    setActiveRoll(null);
    setLastResult(null);
    setRollPressTime(null);
    writePendingDiceTrayRequest(null);
  }, []);

  // Sidebar actions: stage dice (do NOT auto-roll; wait for center -> button)
  const stageDualityPreset = () => {
    setActiveRoll(null);
    setLastResult(null);
    setStagedRequest(null);
    setStagedPresetMeta(null);
    setStagedDice([
      { id: makeId(), type: "D12", style: "IRON", role: "hope" },
      { id: makeId(), type: "D12", style: "GALAXY", role: "fear" },
    ]);
  };

  const stageWeaponPreset = (preset: SidebarPreset) => {
    const terms = parseFormulaToStagedTerms(preset.formula);
    if (!terms) return;
    const dice = buildStagedDiceForTerms(terms, "damage", "SUNSET");
    if (dice.length === 0) return;
    setActiveRoll(null);
    setLastResult(null);
    setStagedRequest(null);
    setStagedPresetMeta({
      characterName: preset.characterName,
      weaponName: preset.weaponName,
      formula: preset.formula,
      terms,
    });
    setStagedDice(dice);
  };

  const addSidebarDie = (item: DicePickerItem) => {
    setActiveRoll(null);
    setLastResult(null);
    setStagedRequest(null);
    setStagedPresetMeta(null);
    setStagedDice((prev) => {
      if (prev.length >= 16) return prev;
      if (item.type === "D100") {
        const pairId = makeId();
        return [
          ...prev,
          {
            id: `${pairId}-tens`,
            type: "D100",
            style: item.style,
            role: item.role,
            isTensDie: true,
            pairId,
          },
          {
            id: `${pairId}-ones`,
            type: "D10",
            style: item.style,
            role: item.role,
            isTensDie: false,
            pairId,
          },
        ];
      }
      return [
        ...prev,
        {
          id: makeId(),
          type: item.type,
          style: item.style,
          role: item.role,
        },
      ];
    });
  };

  const removeSidebarDie = (item: DicePickerItem) => {
    setStagedRequest(null);
    setStagedPresetMeta(null);
    setStagedDice((prev) => {
      if (item.type === "D100") {
        const lastTensIdx = [...prev]
          .reverse()
          .findIndex((d) => d.type === "D100" && d.isTensDie);
        if (lastTensIdx < 0) return prev;
        const actualIdx = prev.length - 1 - lastTensIdx;
        const pairId = prev[actualIdx].pairId;
        return prev.filter((d) => d.pairId !== pairId);
      }
      const revIdx = [...prev]
        .reverse()
        .findIndex(
          (d) =>
            d.type === item.type &&
            d.role === item.role &&
            d.style === item.style &&
            !d.pairId
        );
      if (revIdx < 0) return prev;
      const actualIdx = prev.length - 1 - revIdx;
      return [...prev.slice(0, actualIdx), ...prev.slice(actualIdx + 1)];
    });
  };

  const countForSidebarDie = (item: DicePickerItem): number => {
    if (item.type === "D100") {
      return stagedDice.filter((d) => d.type === "D100" && d.isTensDie).length;
    }
    return stagedDice.filter(
      (d) =>
        d.type === item.type &&
        d.role === item.role &&
        d.style === item.style &&
        !d.pairId
    ).length;
  };

  // Trigger physical 3D throw
  const launchPhysicsRoll = useCallback(
    (
      diceToRoll: StagedDieSpec[],
      request: DiceTrayRollRequest | null,
      presetMeta: ActiveRollState["presetMeta"],
      speedMultiplier: number
    ) => {
      if (diceToRoll.length === 0) return;

      // Fresh IDs per throw so Rapier creates clean rigid bodies
      const pairMap = new Map<string, string>();
      const clonedDice = diceToRoll.map((d) => {
        let nextPairId = d.pairId;
        if (d.pairId) {
          if (!pairMap.has(d.pairId)) {
            pairMap.set(d.pairId, makeId());
          }
          nextPairId = pairMap.get(d.pairId);
        }
        return {
          ...d,
          id: makeId(),
          pairId: nextPairId,
        };
      });

      const throws: Record<string, DiceThrow> = {};
      const values: Record<string, number | null> = {};
      const transforms: Record<string, DiceTransform | null> = {};
      for (const die of clonedDice) {
        throws[die.id] = getRandomDiceThrow(speedMultiplier);
        values[die.id] = null;
        transforms[die.id] = null;
      }

      setLastResult(null);
      setStagedDice([]);
      setStagedRequest(null);
      setStagedPresetMeta(null);
      setActiveRoll({
        rollKey: makeId(),
        dice: clonedDice,
        throws,
        values,
        transforms,
        request,
        presetMeta,
      });
    },
    []
  );

  const handleRollPointerUp = () => {
    if (stagedDice.length === 0) {
      setRollPressTime(null);
      return;
    }
    const elapsedSec =
      rollPressTime !== null ? (performance.now() - rollPressTime) / 1000 : 0.5;
    const speedMultiplier = Math.max(1, Math.min(8, 1 + elapsedSec * 2));
    setRollPressTime(null);
    launchPhysicsRoll(stagedDice, stagedRequest, stagedPresetMeta, speedMultiplier);
  };

  const handleDieFinished = useCallback(
    (id: string, value: number, transform: DiceTransform) => {
      setActiveRoll((prev) => {
        if (!prev || !(id in prev.values)) return prev;
        return {
          ...prev,
          values: { ...prev.values, [id]: value },
          transforms: { ...prev.transforms, [id]: transform },
        };
      });
    },
    []
  );

  const finishedTransforms = useMemo(() => {
    if (!activeRoll) return undefined;
    const entries = Object.values(activeRoll.transforms);
    if (entries.length === 0 || entries.some((t) => t === null)) {
      return undefined;
    }
    return activeRoll.transforms as Record<string, DiceTransform>;
  }, [activeRoll]);

  const allValuesReady = useMemo(() => {
    if (!activeRoll) return false;
    const vals = Object.values(activeRoll.values);
    return vals.length > 0 && vals.every((v) => v !== null);
  }, [activeRoll]);

  // Publish roll outcome to Tracker, Game State (HP/Hope/Fear), Roll Toast, Roll Log, and Remote Players
  useEffect(() => {
    if (!activeRoll || !allValuesReady) return;
    if (completedRollKeyRef.current === activeRoll.rollKey) return;
    completedRollKeyRef.current = activeRoll.rollKey;

    const rawValues: Record<string, number> = {};
    for (const [id, v] of Object.entries(activeRoll.values)) {
      if (v !== null) rawValues[id] = v;
    }

    void (async () => {
      let payload: RollPayload | null = null;
      const action: GameActionPayload = { actionId: makeId() };
      let shouldDispatchAction = false;

      const req = activeRoll.request;
      const dice = activeRoll.dice;

      if (req && req.kind === "duality") {
        const hopeSpec = dice.find((d) => d.role === "hope");
        const fearSpec = dice.find((d) => d.role === "fear");
        const advSpec = dice.find((d) => d.role === "adv" || d.role === "dis");

        const hopeDie = hopeSpec ? rawValues[hopeSpec.id] ?? 1 : 1;
        const fearDie = fearSpec ? rawValues[fearSpec.id] ?? 1 : 1;
        const advantageDie = advSpec
          ? {
              mode: advSpec.role as "adv" | "dis",
              value: rawValues[advSpec.id] ?? 1,
            }
          : undefined;

        const dualityPayload = resolveDualityRollFrom3D({
          rollerName: req.rollerName,
          rollerColor: req.rollerColor,
          characterName: req.characterName,
          hopeDie,
          fearDie,
          advantageDie,
          modifier: req.modifier,
          isSecret: req.isSecret,
          hasTrackedPc: Boolean(req.characterTokenId),
        });

        if (dualityPayload.hopeAdded && req.characterTokenId) {
          action.pcHope = { tokenId: req.characterTokenId, delta: 1 };
          shouldDispatchAction = true;
        } else if (dualityPayload.fearAdded) {
          action.dmFear = { delta: 1 };
          shouldDispatchAction = true;
        }

        payload = dualityPayload;
      } else if (req && req.kind === "weapon") {
        const resolved = resolveFormulaFrom3DValues(req.terms, dice, rawValues);
        payload = {
          id: makeId(),
          kind: "weapon",
          timestamp: Date.now(),
          rollerName: req.rollerName,
          rollerColor: req.rollerColor,
          characterName: req.characterName,
          weaponName: req.weaponName,
          formula: req.formula,
          terms: resolved.terms,
          total: resolved.total,
          isSecret: req.isSecret,
        };
      } else if (req && req.kind === "attack") {
        if (req.attackSource === "pc") {
          const hopeSpec = dice.find((d) => d.role === "hope");
          const fearSpec = dice.find((d) => d.role === "fear");
          const advSpec = dice.find(
            (d) => d.role === "adv" || d.role === "dis"
          );
          const hopeDie = hopeSpec ? rawValues[hopeSpec.id] ?? 1 : 1;
          const fearDie = fearSpec ? rawValues[fearSpec.id] ?? 1 : 1;
          const advantageDie = advSpec
            ? {
                mode: advSpec.role as "adv" | "dis",
                value: rawValues[advSpec.id] ?? 1,
              }
            : undefined;

          const attackPayload = resolveAttackRollFrom3D({
            rollerName: req.rollerName,
            rollerColor: req.rollerColor,
            attackerName: req.attackerName,
            weaponName: req.weaponName,
            hitMod: req.hitMod,
            hopeDie,
            fearDie,
            advantageDie,
            damageFormula: req.damageFormula,
            damageTerms: req.damageTerms,
            stagedDice: dice,
            rawValues,
            targets: req.targets,
            isSecret: req.isSecret,
          });

          const targetDamages = attackPayload.targets
            .filter((t) => t.isHit && (t.hpLost ?? 0) > 0)
            .map((t) => ({ tokenId: t.tokenId, hpLost: t.hpLost! }));
          if (targetDamages.length > 0) {
            action.targetDamages = targetDamages;
            shouldDispatchAction = true;
          }
          if (attackPayload.hopeAdded && req.attackerTokenId) {
            action.pcHope = { tokenId: req.attackerTokenId, delta: 1 };
            shouldDispatchAction = true;
          } else if (attackPayload.fearAdded) {
            action.dmFear = { delta: 1 };
            shouldDispatchAction = true;
          }

          try {
            localStorage.setItem(LAST_PC_ATTACK_ID_KEY, attackPayload.id);
          } catch {
            // Ignore
          }
          payload = attackPayload;
        } else {
          const d20Dice = dice.filter((d) => d.role === "d20");
          const d20Rolls = d20Dice.map((d) => rawValues[d.id] ?? 1);

          const attackPayload = resolveGmAttackRollFrom3D({
            rollerName: req.rollerName,
            rollerColor: req.rollerColor,
            attackerName: req.attackerName,
            hitMod: req.hitMod,
            advantageMode: req.advantageMode,
            d20Rolls,
            damageFormula: req.damageFormula,
            damageTerms: req.damageTerms,
            stagedDice: dice,
            rawValues,
            targets: req.targets,
            isSecret: req.isSecret,
          });

          const targetDamages = attackPayload.targets
            .filter((t) => t.isHit && (t.hpLost ?? 0) > 0)
            .map((t) => ({ tokenId: t.tokenId, hpLost: t.hpLost! }));
          if (targetDamages.length > 0) {
            action.targetDamages = targetDamages;
            shouldDispatchAction = true;
          }

          try {
            localStorage.setItem(LAST_GM_ATTACK_ID_KEY, attackPayload.id);
          } catch {
            // Ignore
          }
          payload = attackPayload;
        }
      } else if (activeRoll.presetMeta) {
        // Sidebar weapon preset roll
        const meta = activeRoll.presetMeta;
        const resolved = resolveFormulaFrom3DValues(
          meta.terms,
          dice,
          rawValues
        );
        payload = {
          id: makeId(),
          kind: "weapon",
          timestamp: Date.now(),
          rollerName: playerName,
          rollerColor: playerColor,
          characterName: meta.characterName,
          weaponName: meta.weaponName,
          formula: meta.formula,
          terms: resolved.terms,
          total: resolved.total,
          isSecret: false,
        };
      } else {
        // Free roll directly from 3D tray sidebar: auto-detect Hope + Fear Duality!
        const hopeDice = dice.filter((d) => d.role === "hope" && d.type === "D12");
        const fearDice = dice.filter((d) => d.role === "fear" && d.type === "D12");
        const otherDice = dice.filter(
          (d) =>
            !(d.role === "hope" && d.type === "D12") &&
            !(d.role === "fear" && d.type === "D12")
        );

        if (
          hopeDice.length === 1 &&
          fearDice.length === 1 &&
          otherDice.length === 0
        ) {
          const hopeDie = rawValues[hopeDice[0].id] ?? 1;
          const fearDie = rawValues[fearDice[0].id] ?? 1;
          const dualityPayload = resolveDualityRollFrom3D({
            rollerName: playerName,
            rollerColor: playerColor,
            characterName: activePc?.stats.name,
            hopeDie,
            fearDie,
            modifier: 0,
            isSecret: false,
            hasTrackedPc: Boolean(activePc),
          });
          if (dualityPayload.hopeAdded && activePc) {
            action.pcHope = { tokenId: activePc.tokenId, delta: 1 };
            shouldDispatchAction = true;
          } else if (dualityPayload.fearAdded) {
            action.dmFear = { delta: 1 };
            shouldDispatchAction = true;
          }
          payload = dualityPayload;
        } else {
          // Generic free dice roll (group by die type cleanly)
          const terms: DiceTermResult[] = [];
          const formulaParts: string[] = [];
          let total = 0;

          // Handle D100 pairs first
          const tensDice = dice.filter((d) => d.type === "D100" && d.isTensDie);
          if (tensDice.length > 0) {
            const rolls: number[] = [];
            for (const tens of tensDice) {
              const ones = dice.find(
                (d) => !d.isTensDie && d.pairId === tens.pairId
              );
              const v1 = rawValues[tens.id] ?? 0;
              const v2 = ones ? rawValues[ones.id] ?? 0 : 0;
              rolls.push(v1 === 0 && v2 === 0 ? 100 : v1 + v2);
            }
            const subtotal = rolls.reduce((a, b) => a + b, 0);
            total += subtotal;
            formulaParts.push(`${rolls.length}d100`);
            terms.push({
              sign: 1,
              label: `${rolls.length}d100`,
              rolls,
              subtotal,
            });
          }

          // Group remaining non-paired dice by type
          const byType = new Map<Dice3DType, number[]>();
          for (const d of dice) {
            if (d.pairId) continue;
            const val = normalizeSingle3DDieValue(d.type, rawValues[d.id] ?? 1);
            const list = byType.get(d.type) ?? [];
            list.push(val);
            byType.set(d.type, list);
          }
          for (const [type, rolls] of byType.entries()) {
            const label = `${rolls.length}${type.toLowerCase()}`;
            const subtotal = rolls.reduce((a, b) => a + b, 0);
            total += subtotal;
            formulaParts.push(label);
            terms.push({ sign: 1, label, rolls, subtotal });
          }

          const freePayload: StandardRollPayload = {
            id: makeId(),
            kind: "weapon",
            timestamp: Date.now(),
            rollerName: playerName,
            rollerColor: playerColor,
            characterName: activePc?.stats.name || playerName,
            weaponName: "3D Dice",
            formula: formulaParts.join(" + ") || "3D",
            terms,
            total,
            isSecret: false,
          };
          payload = freePayload;
        }
      }

      if (!payload) return;

      setLastResult(payload);

      if (shouldDispatchAction) {
        await dispatchGameAction(action);
      }

      appendStoredRollLog(payload);
      await OBR.broadcast.sendMessage(LOCAL_ROLL_LOG_CHANNEL, payload, {
        destination: "LOCAL",
      });
      await showRollToastPopover(payload);
      if (!payload.isSecret) {
        await OBR.broadcast.sendMessage(ROLL_BROADCAST_CHANNEL, payload, {
          destination: "REMOTE",
        });
      }
    })();
  }, [activeRoll, allValuesReady, playerName, playerColor, activePc]);

  const stagedTitle = useMemo(() => {
    if (stagedRequest) return stagedRequest.title;
    if (stagedPresetMeta) {
      return `${stagedPresetMeta.weaponName} · ${stagedPresetMeta.formula}`;
    }
    if (stagedDice.length > 0) {
      const hasHope = stagedDice.some((d) => d.role === "hope");
      const hasFear = stagedDice.some((d) => d.role === "fear");
      if (hasHope && hasFear && stagedDice.length === 2) {
        return "Duality (2d12)";
      }
      return `${stagedDice.length} ${stagedDice.length === 1 ? "Die" : "Dice"} Ready`;
    }
    return "";
  }, [stagedRequest, stagedPresetMeta, stagedDice]);

  const resultBanner = useMemo(
    () => (lastResult ? summarizeResultBanner(lastResult) : null),
    [lastResult]
  );

  const canRerollFinished =
    Boolean(activeRoll) &&
    allValuesReady &&
    activeRoll?.request?.kind !== "attack";

  return (
    <div className="dice-tray-shell">
      {/* Left Sidebar: Quick Presets + Individual Dice Picker */}
      <aside className="dice-sidebar">
        <div className="dice-sidebar-section">
          <button
            type="button"
            className="dice-preset-btn is-duality"
            title="Stage Duality Dice (Hope d12 + Fear d12)"
            onClick={stageDualityPreset}
          >
            Duality
          </button>

          {sidebarPresets.map((preset) => (
            <button
              key={preset.id}
              type="button"
              className="dice-preset-btn"
              title={`${preset.characterName} · ${preset.weaponName} (${preset.formula})`}
              onClick={() => stageWeaponPreset(preset)}
            >
              <span className="dice-preset-formula">{preset.label}</span>
              <span className="dice-preset-sub">{preset.weaponName}</span>
            </button>
          ))}
        </div>

        <div className="dice-sidebar-divider" />

        <div className="dice-sidebar-section dice-picker-list">
          {SIDEBAR_DICE.map((item) => {
            const count = countForSidebarDie(item);
            return (
              <button
                key={item.key}
                type="button"
                className={`dice-pick-btn ${count > 0 ? "has-count" : ""}`}
                title={`${item.label} (Left click: +1 | Right click: -1)`}
                onClick={() => addSidebarDie(item)}
                onContextMenu={(e) => {
                  e.preventDefault();
                  removeSidebarDie(item);
                }}
              >
                <img
                  src={item.preview}
                  alt={item.label}
                  className="dice-pick-img"
                />
                {item.badge && (
                  <span className={`dice-role-tag tag-${item.badgeTone}`}>
                    {item.badge}
                  </span>
                )}
                {count > 0 && <span className="dice-count-badge">{count}</span>}
              </button>
            );
          })}
        </div>
      </aside>

      {/* Right 3D Dice Tray */}
      <div className="dice-canvas-wrap">
        <Suspense
          fallback={<div className="dice-loading">Loading 3D Tray...</div>}
        >
          <Canvas frameloop="demand">
            <Environment files={environmentHdr} />
            <ContactShadows
              resolution={256}
              scale={[1, 2]}
              position={[0, 0, 0]}
              blur={0.5}
              opacity={0.5}
              far={1}
              color="#222222"
            />
            <Tray />
            {stagedDice.length > 0 && !activeRoll && (
              <PreviewDiceRoll
                dice={stagedDice}
                rollPressTime={rollPressTime}
              />
            )}
            {activeRoll && (
              <DiceRoll
                rollKey={activeRoll.rollKey}
                dice={activeRoll.dice}
                rollThrows={activeRoll.throws}
                finishedTransforms={finishedTransforms}
                onRollFinished={handleDieFinished}
              />
            )}
            <PerspectiveCamera
              makeDefault
              fov={28}
              position={[0, 4.3, 0]}
              rotation={[-Math.PI / 2, 0, 0]}
            />
          </Canvas>
        </Suspense>

        {/* Top Bar: Close Tray / Clear */}
        <div className="dice-tray-top-bar">
          {stagedTitle && !activeRoll && (
            <div className="dice-tray-stage-pill" title={stagedTitle}>
              {stagedTitle}
            </div>
          )}

          {resultBanner && (
            <div className={`dice-tray-result-pill ${resultBanner.tone}`}>
              <span className="dice-result-num">{resultBanner.primary}</span>
              {resultBanner.secondary && (
                <span className="dice-result-sub">{resultBanner.secondary}</span>
              )}
            </div>
          )}

          <div className="dice-tray-top-actions">
            {canRerollFinished && activeRoll && (
              <button
                type="button"
                className="dice-tray-icon-btn"
                title="Reroll"
                onClick={() =>
                  launchPhysicsRoll(
                    activeRoll.dice,
                    activeRoll.request,
                    activeRoll.presetMeta,
                    1.5
                  )
                }
              >
                ↻
              </button>
            )}
            {(stagedDice.length > 0 || activeRoll) && (
              <button
                type="button"
                className="dice-tray-icon-btn"
                title="Clear Tray"
                onClick={clearTray}
              >
                ⌫
              </button>
            )}
            <button
              type="button"
              className="dice-tray-icon-btn"
              title="Close 3D Dice Tray"
              onClick={() => void closeDiceTrayPopover()}
            >
              ×
            </button>
          </div>
        </div>

        {/* Center Roll Trigger Overlay (staged dice wait for click/hold on -> button) */}
        {stagedDice.length > 0 && !activeRoll && (
          <button
            type="button"
            className={`dice-roll-overlay ${
              rollPressTime !== null ? "is-pressing" : ""
            }`}
            aria-label="Roll Dice"
            onPointerDown={() => setRollPressTime(performance.now())}
            onPointerUp={handleRollPointerUp}
          >
            <span className="dice-roll-pill">
              <span className="dice-roll-pill-text">ROLL</span>
              <span className="dice-roll-pill-arrow">→</span>
            </span>
          </button>
        )}

        {/* Subtle empty hint when tray is completely empty */}
        {stagedDice.length === 0 && !activeRoll && (
          <div className="dice-tray-empty-hint">
            Pick dice or roll from Tracker
          </div>
        )}
      </div>
    </div>
  );
};
