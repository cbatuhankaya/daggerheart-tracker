import OBR, { buildLabel, buildShape, isImage, Item } from "@owlbear-rodeo/sdk";
import {
  AttackSource,
  CARD_PLAY_BROADCAST_CHANNEL,
  createDefaultStats,
  DiceTrayRollRequest,
  EXTENSION_ID,
  GameActionPayload,
  GM_ACTION_CHANNEL,
  isDaggerheartStats,
  LAST_GM_ATTACK_ID_KEY,
  LAST_PC_ATTACK_ID_KEY,
  LOCAL_ROLL_LOG_CHANNEL,
  normalizeStats,
  PENDING_ATTACK_STORAGE_KEY,
  PendingAttack,
  PlayedCardPayload,
  ROLL_BROADCAST_CHANNEL,
  RollPayload,
  StagedDieSpec,
  START_ATTACK_CHANNEL,
  STATS_METADATA_KEY,
  TARGET_MODE_ID,
  TARGET_TOOL_ID,
  TargetDamageMode,
} from "./types";
import {
  AttackTargetInput,
  buildStagedDiceForTerms,
  createAttackRoll,
  createGmAttackRoll,
  makeId,
  parseFormulaToStagedTerms,
} from "./utils/dice";
import {
  is3dDiceEnabled,
  set3dDiceEnabled,
  stageRollInDiceTray,
  writeDiceTrayState,
} from "./utils/diceTray";
import {
  appendStoredRollLog,
  applyGameActionAsGM,
  dispatchGameAction,
} from "./utils/obrHelpers";
import { removeTokenOverlays, syncAllOverlays } from "./utils/overlays";
import {
  showPlayedCardPopover,
  writeCardsBarState,
} from "./utils/cardsPopover";
import { writePartyHudState } from "./utils/partyHud";
import { showRollToastPopover } from "./utils/rollToast";

const TARGET_RING_PREFIX = "dh-target-ring-";
const TARGET_HALF_LABEL_PREFIX = "dh-target-ring-half-";

interface SelectedTarget {
  tokenId: string;
  damageMode: TargetDamageMode;
}

let syncTimer: number | null = null;
let isSyncing = false;
let activePendingAttack: PendingAttack | null = null;
let selectedTargets: SelectedTarget[] = [];
let targetingSessionId = 0;
let lastToolClickAt = 0;
let isExecutingAttack = false;
let toggleChain: Promise<void> = Promise.resolve();
const activeRingIds = new Set<string>();
const processedActions = new Set<string>();

function isValidPendingAttack(val: unknown): val is PendingAttack {
  if (!val || typeof val !== "object") return false;
  const obj = val as Record<string, unknown>;
  if (obj.attackSource !== "pc" && obj.attackSource !== "gm") return false;
  if (typeof obj.attackerName !== "string") return false;
  if (obj.attackSource === "pc" && typeof obj.attackerTokenId !== "string") {
    return false;
  }
  return typeof obj.createdAt === "number";
}

function readPendingAttack(): PendingAttack | null {
  if (activePendingAttack) return activePendingAttack;
  try {
    const raw = localStorage.getItem(PENDING_ATTACK_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!isValidPendingAttack(parsed)) return null;
    // Expire stale pending attacks after 5 minutes
    if (Date.now() - parsed.createdAt > 5 * 60 * 1000) {
      clearPendingAttack();
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function clearPendingAttack(): void {
  activePendingAttack = null;
  try {
    localStorage.removeItem(PENDING_ATTACK_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}

async function renderTargetRing(
  token: Item,
  attackSource: AttackSource,
  damageMode: TargetDamageMode,
  sessionId: number
): Promise<void> {
  const ringId = `${TARGET_RING_PREFIX}${token.id}`;
  const halfLabelId = `${TARGET_HALF_LABEL_PREFIX}${token.id}`;

  try {
    const bounds = await OBR.scene.items.getItemBounds([token.id]);
    // Guard against deselection, mode change, new attack start, or execution during await
    if (sessionId !== targetingSessionId) return;
    const current = selectedTargets.find((t) => t.tokenId === token.id);
    if (!current || current.damageMode !== damageMode) return;

    const diameter = Math.max(bounds.width, bounds.height) * 1.14;
    const strokeW = Math.max(4, Math.round(diameter * 0.038));

    const isHalf = damageMode === "half";
    const ringColor = isHalf
      ? "#38bdf8"
      : attackSource === "gm"
      ? "#f59e0b"
      : "#ef4444";

    const ringBuilder = buildShape()
      .id(ringId)
      .name(isHalf ? "DH Target Ring (1/2)" : "DH Target Ring")
      .layer("ATTACHMENT")
      .locked(true)
      .disableHit(true)
      .visible(true)
      .zIndex((token.zIndex ?? 0) + 50)
      .shapeType("CIRCLE")
      .position({ x: bounds.center.x, y: bounds.center.y })
      .width(diameter)
      .height(diameter)
      .fillColor(ringColor)
      .fillOpacity(isHalf ? 0.12 : 0.14)
      .strokeColor(ringColor)
      .strokeWidth(strokeW)
      .strokeOpacity(0.95);

    if (isHalf) {
      ringBuilder.strokeDash([
        Math.max(10, Math.round(diameter * 0.12)),
        Math.max(8, Math.round(diameter * 0.08)),
      ]);
    }

    const itemsToAdd: Item[] = [ringBuilder.build()];
    const toDelete: string[] = [];
    if (activeRingIds.has(ringId)) toDelete.push(ringId);
    if (activeRingIds.has(halfLabelId)) {
      toDelete.push(halfLabelId);
      activeRingIds.delete(halfLabelId);
    }

    if (isHalf) {
      const halfLabel = buildLabel()
        .id(halfLabelId)
        .name("DH Target Half Badge")
        .layer("ATTACHMENT")
        .locked(true)
        .disableHit(true)
        .visible(true)
        .zIndex((token.zIndex ?? 0) + 51)
        .position({
          x: bounds.center.x,
          y: bounds.min.y - Math.max(6, Math.round(diameter * 0.04)),
        })
        .plainText("1/2")
        .fontSize(14)
        .fontWeight(700)
        .fillColor("#e0f2fe")
        .backgroundColor("#0c4a6e")
        .backgroundOpacity(0.94)
        .cornerRadius(6)
        .padding(4)
        .pointerWidth(0)
        .pointerHeight(0)
        .build();
      itemsToAdd.push(halfLabel);
      activeRingIds.add(halfLabelId);
    }

    if (toDelete.length > 0) {
      await OBR.scene.local.deleteItems(toDelete);
    }

    // Final guard right before writing local items
    if (sessionId !== targetingSessionId) {
      activeRingIds.delete(ringId);
      activeRingIds.delete(halfLabelId);
      return;
    }

    activeRingIds.add(ringId);
    await OBR.scene.local.addItems(itemsToAdd);
  } catch (err) {
    console.error("[Daggerheart Tracker] Failed to render target ring:", err);
  }
}

async function removeTargetRing(tokenId: string): Promise<void> {
  const ringId = `${TARGET_RING_PREFIX}${tokenId}`;
  const halfLabelId = `${TARGET_HALF_LABEL_PREFIX}${tokenId}`;
  activeRingIds.delete(ringId);
  activeRingIds.delete(halfLabelId);
  try {
    await OBR.scene.local.deleteItems([ringId, halfLabelId]);
  } catch {
    // Ignore if already removed
  }
}

async function clearAllTargetRings(): Promise<void> {
  targetingSessionId += 1;
  selectedTargets = [];
  const toDelete = new Set<string>(activeRingIds);
  activeRingIds.clear();
  try {
    const existing = await OBR.scene.local.getItems((item) =>
      item.id.startsWith(TARGET_RING_PREFIX)
    );
    for (const item of existing) {
      toDelete.add(item.id);
    }
    if (toDelete.size > 0) {
      await OBR.scene.local.deleteItems(Array.from(toDelete));
    }
  } catch {
    // Ignore if scene is not ready
  }
}

async function exitTargetingTool(): Promise<void> {
  clearPendingAttack();
  await clearAllTargetRings();
  try {
    await OBR.tool.activateTool("rodeo.owlbear.tool/move");
  } catch {
    // Ignore if tool switch fails
  }
}

function scheduleOverlaySync(items?: Item[]) {
  if (syncTimer !== null) {
    window.clearTimeout(syncTimer);
  }
  syncTimer = window.setTimeout(async () => {
    syncTimer = null;
    if (isSyncing) return;
    isSyncing = true;
    try {
      const role = await OBR.player.getRole();
      if (role === "GM") {
        await syncAllOverlays(items);
      }
    } catch (err) {
      console.error("[Daggerheart Tracker] Overlay sync error:", err);
    } finally {
      isSyncing = false;
    }
  }, 80);
}

async function setupContextMenus() {
  // Single "Add to Tracker" action (defaults to PC; PC/NPC can be toggled inside panel)
  await OBR.contextMenu.create({
    id: `${EXTENSION_ID}/add-token`,
    icons: [
      {
        icon: "/add-token.svg",
        label: "Add to Tracker",
        filter: {
          every: [
            { key: "type", value: "IMAGE" },
            {
              key: ["metadata", STATS_METADATA_KEY],
              value: undefined,
              operator: "==",
            },
          ],
          some: [
            { key: "layer", value: "CHARACTER", coordinator: "||" },
            { key: "layer", value: "MOUNT" },
          ],
        },
      },
    ],
    async onClick(context) {
      const targetIds = context.items.filter(isImage).map((i) => i.id);
      if (targetIds.length === 0) return;

      await OBR.scene.items.updateItems(targetIds, (items) => {
        for (const item of items) {
          if (!isImage(item)) continue;
          const displayName = item.text?.plainText?.trim() || item.name || "Hero";
          item.metadata[STATS_METADATA_KEY] = createDefaultStats(
            "pc",
            displayName
          );
        }
      });
      await syncAllOverlays();
    },
  });

  // Remove from Tracker (GM only)
  await OBR.contextMenu.create({
    id: `${EXTENSION_ID}/remove`,
    icons: [
      {
        icon: "/remove.svg",
        label: "Remove from Tracker",
        filter: {
          every: [
            {
              key: ["metadata", STATS_METADATA_KEY],
              value: undefined,
              operator: "!=",
            },
          ],
          roles: ["GM"],
        },
      },
    ],
    async onClick(context) {
      const targetIds = context.items.map((i) => i.id);
      if (targetIds.length === 0) return;

      await OBR.scene.items.updateItems(targetIds, (items) => {
        for (const item of items) {
          if (item.metadata && STATS_METADATA_KEY in item.metadata) {
            delete item.metadata[STATS_METADATA_KEY];
          }
        }
      });
      await removeTokenOverlays(targetIds);
    },
  });

  // Embedded Daggerheart Stats editor inside the token context menu
  await OBR.contextMenu.create({
    id: `${EXTENSION_ID}/edit-stats`,
    icons: [
      {
        icon: "/edit-stats.svg",
        label: "Daggerheart Stats",
        filter: {
          every: [
            {
              key: ["metadata", STATS_METADATA_KEY],
              value: undefined,
              operator: "!=",
            },
          ],
          max: 1,
        },
      },
    ],
    embed: {
      url: "/embed.html",
      height: 136,
    },
  });
}

async function resolveTargetToken(
  clickedItem: Item | undefined
): Promise<Item | null> {
  if (!clickedItem) return null;
  if (isDaggerheartStats(clickedItem.metadata?.[STATS_METADATA_KEY])) {
    return clickedItem;
  }
  if (clickedItem.attachedTo) {
    const parents = await OBR.scene.items.getItems([clickedItem.attachedTo]);
    const parent = parents[0];
    if (parent && isDaggerheartStats(parent.metadata?.[STATS_METADATA_KEY])) {
      return parent;
    }
  }
  return null;
}

function validateTargetForPending(
  pending: PendingAttack,
  token: Item | null
): { ok: true; token: Item } | { ok: false; message: string } {
  const expectedType = pending.attackSource === "gm" ? "pc" : "npc";
  const expectedLabel = expectedType === "pc" ? "PC" : "NPC";

  if (!token) {
    return {
      ok: false,
      message: `Click a tracked ${expectedLabel} token to target.`,
    };
  }

  const rawStats = token.metadata?.[STATS_METADATA_KEY];
  if (!isDaggerheartStats(rawStats)) {
    return {
      ok: false,
      message: "That token is not tracked.",
    };
  }

  const stats = normalizeStats(rawStats);
  if (stats.type !== expectedType) {
    return {
      ok: false,
      message:
        pending.attackSource === "gm"
          ? "GM attacks can only target PC tokens."
          : "PC attacks can only target NPC tokens.",
    };
  }

  return { ok: true, token };
}

async function executeAttackOnTargets(
  pending: PendingAttack,
  targets: SelectedTarget[]
): Promise<void> {
  if (isExecutingAttack || targets.length === 0) return;
  isExecutingAttack = true;

  try {
    if (pending.attackSource === "gm") {
      const role = await OBR.player.getRole();
      if (role !== "GM") {
        await exitTargetingTool();
        return;
      }
    }

    const expectedType = pending.attackSource === "gm" ? "pc" : "npc";
    const freshItems = await OBR.scene.items.getItems(
      targets.map((t) => t.tokenId)
    );
    const byId = new Map<string, Item>();
    for (const item of freshItems) {
      byId.set(item.id, item);
    }

    const targetInputs: AttackTargetInput[] = [];
    for (const selected of targets) {
      const item = byId.get(selected.tokenId);
      if (!item) continue;
      const raw = item.metadata?.[STATS_METADATA_KEY];
      if (!isDaggerheartStats(raw)) continue;
      const stats = normalizeStats(raw);
      if (stats.type !== expectedType) continue;
      targetInputs.push({
        tokenId: item.id,
        name: stats.name,
        defense: stats.evasionOrDifficulty,
        thresholds: stats.thresholds,
        damageMode: selected.damageMode,
      });
    }

    // Consume pending attack, remove local rings, and switch back to Move tool immediately
    await exitTargetingTool();

    if (targetInputs.length === 0) {
      await OBR.notification.show(
        "No valid targets remained for the attack.",
        "WARNING"
      );
      return;
    }

    // If 3D Dice mode is enabled, stage attack dice + damage dice together in the 3D tray
    if (is3dDiceEnabled()) {
      const damageTerms = parseFormulaToStagedTerms(pending.damageFormula);
      if (!damageTerms) {
        await OBR.notification.show(
          `Invalid damage formula: "${pending.damageFormula}" (e.g. 1d8+2)`,
          "WARNING"
        );
        return;
      }

      const dice: StagedDieSpec[] = [];
      if (pending.attackSource === "pc") {
        dice.push(
          { id: makeId(), type: "D12", style: "GALAXY", role: "hope" },
          { id: makeId(), type: "D12", style: "GEMSTONE", role: "fear" }
        );
        if (pending.advantageMode === "adv") {
          dice.push({
            id: makeId(),
            type: "D6",
            style: "SUNRISE",
            role: "adv",
          });
        } else if (pending.advantageMode === "dis") {
          dice.push({
            id: makeId(),
            type: "D6",
            style: "SUNSET",
            role: "dis",
          });
        }
      } else {
        const d20Count =
          pending.advantageMode === "adv" || pending.advantageMode === "dis"
            ? 2
            : 1;
        for (let i = 0; i < d20Count; i++) {
          dice.push({
            id: makeId(),
            type: "D20",
            style: "GEMSTONE",
            role: "d20",
          });
        }
      }

      // Line up damage dice at the same time in distinct SUNSET style
      dice.push(...buildStagedDiceForTerms(damageTerms, "damage", "SUNSET"));

      const targetSummary =
        targetInputs.length === 1
          ? targetInputs[0].name
          : `${targetInputs.length} Targets`;
      const modStr =
        pending.hitMod >= 0 ? `+${pending.hitMod}` : `${pending.hitMod}`;

      const trayRequest: DiceTrayRollRequest = {
        requestId: makeId(),
        kind: "attack",
        attackSource: pending.attackSource,
        title: `${pending.attackerName} → ${targetSummary} (${modStr})`,
        rollerName: pending.rollerName,
        rollerColor: pending.rollerColor,
        attackerTokenId: pending.attackerTokenId,
        attackerName: pending.attackerName,
        weaponName: pending.weaponName,
        hitMod: pending.hitMod,
        advantageMode: pending.advantageMode,
        damageFormula: pending.damageFormula.trim(),
        damageTerms,
        targets: targetInputs.map((t) => ({
          tokenId: t.tokenId,
          name: t.name,
          defense: t.defense,
          thresholds: t.thresholds,
          damageMode: t.damageMode ?? "full",
        })),
        isSecret: pending.isSecret,
        dice,
        createdAt: Date.now(),
      };

      await stageRollInDiceTray(trayRequest);
      return;
    }

    const attackPayload =
      pending.attackSource === "gm"
        ? createGmAttackRoll({
            rollerName: pending.rollerName,
            rollerColor: pending.rollerColor,
            attackerName: pending.attackerName,
            hitMod: pending.hitMod,
            damageFormula: pending.damageFormula,
            advantageMode: pending.advantageMode,
            targets: targetInputs,
            isSecret: pending.isSecret,
          })
        : createAttackRoll({
            rollerName: pending.rollerName,
            rollerColor: pending.rollerColor,
            attackerName: pending.attackerName,
            weaponName: pending.weaponName,
            hitMod: pending.hitMod,
            damageFormula: pending.damageFormula,
            advantageMode: pending.advantageMode,
            targets: targetInputs,
            isSecret: pending.isSecret,
          });

    if (!attackPayload) {
      await OBR.notification.show(
        `Invalid damage formula: "${pending.damageFormula}" (e.g. 1d8+2)`,
        "WARNING"
      );
      return;
    }

    // Record execution ID so one-shot advantage/disadvantage toggles reset reliably
    try {
      const storageKey =
        pending.attackSource === "gm"
          ? LAST_GM_ATTACK_ID_KEY
          : LAST_PC_ATTACK_ID_KEY;
      localStorage.setItem(storageKey, attackPayload.id);
    } catch {
      // Ignore storage errors
    }

    // Build automated HP / Hope / Fear state updates (Hope/Fear granted at most once)
    const action: GameActionPayload = { actionId: makeId() };
    const targetDamages = attackPayload.targets
      .filter((t) => t.isHit && (t.hpLost ?? 0) > 0)
      .map((t) => ({ tokenId: t.tokenId, hpLost: t.hpLost! }));

    if (targetDamages.length > 0) {
      action.targetDamages = targetDamages;
    }

    if (pending.attackSource === "pc") {
      if (attackPayload.hopeAdded && pending.attackerTokenId) {
        action.pcHope = {
          tokenId: pending.attackerTokenId,
          delta: 1,
        };
      } else if (attackPayload.fearAdded) {
        action.dmFear = { delta: 1 };
      }
    }

    await dispatchGameAction(action);

    // Persist in local roll log & notify local panel if open
    appendStoredRollLog(attackPayload);
    await OBR.broadcast.sendMessage(LOCAL_ROLL_LOG_CHANNEL, attackPayload, {
      destination: "LOCAL",
    });

    // Show bottom-right toast locally & broadcast to other players if public
    await showRollToastPopover(attackPayload);
    if (!attackPayload.isSecret) {
      await OBR.broadcast.sendMessage(ROLL_BROADCAST_CHANNEL, attackPayload, {
        destination: "REMOTE",
      });
    }
  } finally {
    isExecutingAttack = false;
  }
}

async function handleAttackTargetClick(
  clickedItem: Item | undefined,
  shiftKey: boolean
): Promise<void> {
  if (isExecutingAttack) return;

  const pending = readPendingAttack();
  if (!pending) {
    await exitTargetingTool();
    return;
  }

  // Shift + Left Click 3-step cycle: 1st = Full (100%), 2nd = Half (1/2), 3rd = Remove
  if (shiftKey) {
    toggleChain = toggleChain.then(async () => {
      if (isExecutingAttack) return;
      const sessionId = targetingSessionId;
      const resolved = await resolveTargetToken(clickedItem);
      const check = validateTargetForPending(pending, resolved);
      if (!check.ok) {
        await OBR.notification.show(check.message, "WARNING");
        return;
      }

      const token = check.token;
      const existing = selectedTargets.find((t) => t.tokenId === token.id);
      if (!existing) {
        selectedTargets.push({ tokenId: token.id, damageMode: "full" });
        await renderTargetRing(token, pending.attackSource, "full", sessionId);
      } else if (existing.damageMode === "full") {
        existing.damageMode = "half";
        await renderTargetRing(token, pending.attackSource, "half", sessionId);
      } else {
        selectedTargets = selectedTargets.filter((t) => t.tokenId !== token.id);
        await removeTargetRing(token.id);
      }
    });
    await toggleChain;
    return;
  }

  // Ensure any recent Shift+Click toggle finished before handling normal click
  await toggleChain;
  if (isExecutingAttack) return;

  const resolved = await resolveTargetToken(clickedItem);

  if (selectedTargets.length > 0) {
    if (resolved) {
      const check = validateTargetForPending(pending, resolved);
      if (
        check.ok &&
        !selectedTargets.some((t) => t.tokenId === check.token.id)
      ) {
        selectedTargets.push({ tokenId: check.token.id, damageMode: "full" });
      }
      await executeAttackOnTargets(pending, [...selectedTargets]);
    }
    return;
  }

  const check = validateTargetForPending(pending, resolved);
  if (!check.ok) {
    await OBR.notification.show(check.message, "WARNING");
    return;
  }

  await executeAttackOnTargets(pending, [
    { tokenId: check.token.id, damageMode: "full" },
  ]);
}

async function confirmMultiTargetsIfReady(): Promise<void> {
  await toggleChain;
  if (isExecutingAttack || selectedTargets.length === 0) return;
  const pending = readPendingAttack();
  if (!pending) {
    await exitTargetingTool();
    return;
  }
  await executeAttackOnTargets(pending, [...selectedTargets]);
}

async function setupTargetingTool() {
  await OBR.tool.create({
    id: TARGET_TOOL_ID,
    icons: [
      {
        icon: "/target-tool.svg",
        label: "Daggerheart Attack Target",
      },
    ],
    defaultMode: TARGET_MODE_ID,
  });

  await OBR.tool.createMode({
    id: TARGET_MODE_ID,
    icons: [
      {
        icon: "/target-tool.svg",
        label: "Select Attack Target",
        filter: {
          activeTools: [TARGET_TOOL_ID],
        },
      },
    ],
    cursors: [{ cursor: "crosshair" }],
    onDeactivate() {
      clearPendingAttack();
      void clearAllTargetRings();
    },
    onKeyDown(_context, event) {
      if (event.key === "Escape") {
        void exitTargetingTool();
      } else if (event.key === "Enter") {
        void confirmMultiTargetsIfReady();
      }
    },
    onKeyUp(_context, event) {
      if (event.key === "Shift") {
        void confirmMultiTargetsIfReady();
      }
    },
    onToolClick(_context, event) {
      lastToolClickAt = Date.now();
      void handleAttackTargetClick(event.target, Boolean(event.shiftKey));
      return false;
    },
    onToolDoubleClick(_context, event) {
      // Prevent OBR's default double-click token selection (OBR_PLAYER_SELECT)
      // and handle fast 2nd Shift+Click if OBR skipped onToolClick.
      if (Date.now() - lastToolClickAt > 60) {
        lastToolClickAt = Date.now();
        void handleAttackTargetClick(event.target, Boolean(event.shiftKey));
      }
      return false;
    },
  });
}

OBR.onReady(async () => {
  // Fresh Owlbear session starts with all popovers closed and 3D Dice toggle OFF
  set3dDiceEnabled(false);
  writeDiceTrayState("closed");
  writeCardsBarState("closed");
  writePartyHudState("closed");

  await Promise.all([setupContextMenus(), setupTargetingTool()]);

  OBR.scene.onReadyChange((ready) => {
    if (ready) {
      scheduleOverlaySync();
    } else {
      clearPendingAttack();
      targetingSessionId += 1;
      selectedTargets = [];
      activeRingIds.clear();
    }
  });

  OBR.scene.items.onChange((items) => {
    scheduleOverlaySync(items);
  });

  OBR.scene.onMetadataChange(() => {
    scheduleOverlaySync();
  });

  // Receive pending attack setup from the local panel iframe
  OBR.broadcast.onMessage(START_ATTACK_CHANNEL, (event) => {
    const data = event.data;
    if (isValidPendingAttack(data)) {
      activePendingAttack = data;
      toggleChain = toggleChain.then(() => clearAllTargetRings());
    }
  });

  // Show incoming public rolls from other players in the bottom-right popup
  OBR.broadcast.onMessage(ROLL_BROADCAST_CHANNEL, (event) => {
    const payload = event.data as RollPayload;
    if (!payload || !payload.id) return;
    appendStoredRollLog(payload);
    showRollToastPopover(payload);
  });

  // Show cards played by other players in the bottom-right card showcase
  OBR.broadcast.onMessage(CARD_PLAY_BROADCAST_CHANNEL, (event) => {
    const payload = event.data as PlayedCardPayload;
    if (!payload || typeof payload.id !== "string" || !payload.card) return;
    void showPlayedCardPopover(payload);
  });

  // GM receives automated combat/resource actions triggered by Players
  OBR.broadcast.onMessage(GM_ACTION_CHANNEL, (event) => {
    void (async () => {
      const action = event.data as GameActionPayload;
      if (!action || typeof action.actionId !== "string") return;
      if (processedActions.has(action.actionId)) return;

      const role = await OBR.player.getRole();
      if (role !== "GM") return;

      processedActions.add(action.actionId);
      if (processedActions.size > 200) {
        const oldest = processedActions.values().next().value;
        if (oldest) processedActions.delete(oldest);
      }

      try {
        await applyGameActionAsGM(action);
      } catch (err) {
        console.error(
          "[Daggerheart Tracker] Failed to apply player action:",
          err
        );
      }
    })();
  });

  if (await OBR.scene.isReady()) {
    scheduleOverlaySync();
  }
});
