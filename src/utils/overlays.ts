import OBR, {
  buildPath,
  buildShape,
  buildText,
  Command,
  Image,
  isImage,
  Item,
  PathCommand,
} from "@owlbear-rodeo/sdk";
import {
  DaggerheartStats,
  isDaggerheartStats,
  normalizeStats,
  OVERLAY_METADATA_KEY,
  OverlayMetadata,
  SCENE_SETTINGS_METADATA_KEY,
  STATS_METADATA_KEY,
} from "../types";

const COLORS = {
  hpTrack: "#64748b",
  hpFill: "#dc4a4a",
  stressBadge: "#f5d75c",
  stressText: "#181c24",
  defBadge: "#4f7de0",
  text: "#ffffff",
};

const KAPPA = 0.5522847498;

/**
 * Generates a rounded-pill SVG path segment in local coordinates [x0..x1] x [0..h].
 * Drawing filled and empty segments side-by-side avoids overlapping translucent areas.
 */
function buildRoundedSegmentPath(
  x0: number,
  x1: number,
  h: number,
  roundLeft: boolean,
  roundRight: boolean
): PathCommand[] {
  const w = x1 - x0;
  if (w <= 0.1 || h <= 0.1) return [];

  const maxR = h / 2;
  const rL = roundLeft ? Math.min(maxR, w / (roundRight ? 2 : 1)) : 0;
  const rR = roundRight ? Math.min(maxR, w / (roundLeft ? 2 : 1)) : 0;
  const kL = rL * KAPPA;
  const kR = rR * KAPPA;

  const cmds: PathCommand[] = [];
  cmds.push([Command.MOVE, x0 + rL, 0]);
  cmds.push([Command.LINE, x1 - rR, 0]);

  if (rR > 0) {
    cmds.push([Command.CUBIC, x1 - rR + kR, 0, x1, rR - kR, x1, rR]);
    if (h > 2 * rR) {
      cmds.push([Command.LINE, x1, h - rR]);
    }
    cmds.push([Command.CUBIC, x1, h - rR + kR, x1 - rR + kR, h, x1 - rR, h]);
  } else {
    cmds.push([Command.LINE, x1, h]);
  }

  cmds.push([Command.LINE, x0 + rL, h]);

  if (rL > 0) {
    cmds.push([Command.CUBIC, x0 + rL - kL, h, x0, h - rL + kL, x0, h - rL]);
    if (h > 2 * rL) {
      cmds.push([Command.LINE, x0, rL]);
    }
    cmds.push([Command.CUBIC, x0, rL - kL, x0 + rL - kL, 0, x0 + rL, 0]);
  } else {
    cmds.push([Command.LINE, x0, 0]);
  }

  cmds.push([Command.CLOSE]);
  return cmds;
}

function getOverlayMeta(item: Item): OverlayMetadata | null {
  const raw = item.metadata?.[OVERLAY_METADATA_KEY];
  if (!raw || typeof raw !== "object") return null;
  const obj = raw as Record<string, unknown>;
  if (typeof obj.parentId === "string" && typeof obj.part === "string") {
    return obj as unknown as OverlayMetadata;
  }
  return null;
}

function getTokenBounds(token: Image, sceneDpi: number) {
  const dpiScale = sceneDpi / (token.grid.dpi || sceneDpi);
  const absScaleX = Math.abs(token.scale.x || 1);
  const absScaleY = Math.abs(token.scale.y || 1);
  const width = token.image.width * dpiScale * absScaleX;
  const height = token.image.height * dpiScale * absScaleY;

  const centerX =
    token.position.x +
    (token.image.width / 2 - token.grid.offset.x) *
      dpiScale *
      (token.scale.x || 1);
  const centerY =
    token.position.y +
    (token.image.height / 2 - token.grid.offset.y) *
      dpiScale *
      (token.scale.y || 1);

  return {
    width,
    height,
    centerX,
    centerY,
    left: centerX - width / 2,
    right: centerX + width / 2,
    bottom: centerY + height / 2,
  };
}

function buildTokenOverlayItems(
  token: Image,
  rawStats: DaggerheartStats,
  sceneDpi: number
): Item[] {
  const stats = normalizeStats(rawStats);
  const b = getTokenBounds(token, sceneDpi);
  // Overlay visibility mirrors Owlbear's native token visibility only.
  const visible = token.visible;
  const baseZ = (token.zIndex ?? 0) + 10;

  const items: Item[] = [];
  const barWidth = Math.max(b.width * 0.96, sceneDpi * 0.6);
  const barHeight = Math.max(b.height * 0.135, 19);
  const barLeft = b.centerX - barWidth / 2;
  const barTop = b.bottom - barHeight * 0.82;

  // 1. Soft translucent pill HP bar with large crisp numbers
  if (stats.hp.max > 0) {
    const ratio = Math.max(0, Math.min(1, stats.hp.current / stats.hp.max));
    const fillWidth = barWidth * ratio;
    const hpFontSize = Math.max(15, Math.round(barHeight * 1.12));
    const hpTextBoxW = barWidth * 1.25;
    const hpTextBoxH = Math.max(barHeight, hpFontSize * 1.3);

    const isFull = ratio >= 0.995;
    const isEmpty = ratio <= 0.005;

    if (!isEmpty) {
      const fillCmds = buildRoundedSegmentPath(
        0,
        isFull ? barWidth : fillWidth,
        barHeight,
        true,
        isFull
      );

      items.push(
        buildPath()
          .id(`dh-${token.id}-hp-fill`)
          .name("DH HP Fill")
          .layer("ATTACHMENT")
          .attachedTo(token.id)
          .locked(true)
          .disableHit(true)
          .disableAttachmentBehavior(["ROTATION"])
          .visible(visible)
          .zIndex(baseZ + 1)
          .position({ x: barLeft, y: barTop })
          .commands(fillCmds)
          .fillColor(COLORS.hpFill)
          .fillOpacity(0.78)
          .strokeOpacity(0)
          .strokeWidth(0)
          .metadata({
            [OVERLAY_METADATA_KEY]: { parentId: token.id, part: "hp-fill" },
          })
          .build()
      );
    }

    if (!isFull) {
      const trackCmds = buildRoundedSegmentPath(
        isEmpty ? 0 : fillWidth,
        barWidth,
        barHeight,
        isEmpty,
        true
      );

      items.push(
        buildPath()
          .id(`dh-${token.id}-hp-bg`)
          .name("DH HP Track")
          .layer("ATTACHMENT")
          .attachedTo(token.id)
          .locked(true)
          .disableHit(true)
          .disableAttachmentBehavior(["ROTATION"])
          .visible(visible)
          .zIndex(baseZ + 1)
          .position({ x: barLeft, y: barTop })
          .commands(trackCmds)
          .fillColor(COLORS.hpTrack)
          .fillOpacity(0.48)
          .strokeOpacity(0)
          .strokeWidth(0)
          .metadata({
            [OVERLAY_METADATA_KEY]: { parentId: token.id, part: "hp-bg" },
          })
          .build()
      );
    }

    items.push(
      buildText()
        .id(`dh-${token.id}-hp-text`)
        .name("DH HP Text")
        .layer("ATTACHMENT")
        .attachedTo(token.id)
        .locked(true)
        .disableHit(true)
        .disableAttachmentBehavior(["ROTATION"])
        .visible(visible)
        .zIndex(baseZ + 3)
        .textType("PLAIN")
        .plainText(`${stats.hp.current}/${stats.hp.max}`)
        .position({
          x: b.centerX - hpTextBoxW / 2,
          y: barTop + barHeight / 2 - hpTextBoxH / 2,
        })
        .width(hpTextBoxW)
        .height(hpTextBoxH)
        .fontSize(hpFontSize)
        .fontWeight(500)
        .fontFamily("Inter, system-ui, sans-serif")
        .textAlign("CENTER")
        .textAlignVertical("MIDDLE")
        .lineHeight(1)
        .padding(0)
        .fillColor(COLORS.text)
        .fillOpacity(0.98)
        .strokeOpacity(0)
        .strokeWidth(0)
        .metadata({
          [OVERLAY_METADATA_KEY]: { parentId: token.id, part: "hp-text" },
        })
        .build()
    );
  }

  // Translucent borderless circular badges tucked above the right edge of the HP bar
  const badgeDiameter = Math.max(b.height * 0.2, 25);
  const badgeGap = badgeDiameter * 0.08;
  const badgeCenterY =
    stats.hp.max > 0
      ? barTop - badgeDiameter * 0.42
      : b.bottom - badgeDiameter * 0.56;
  const badgeFontSize = Math.max(14, Math.round(badgeDiameter * 0.8));
  const badgeTextBox = badgeDiameter * 1.5;

  const showDef = stats.evasionOrDifficulty > 0;
  const showStress = stats.stress.max > 0 || stats.stress.current > 0;

  let nextRightCenterX = barLeft + barWidth - badgeDiameter * 0.5;

  // 2. Evasion / Difficulty Badge (soft translucent blue)
  if (showDef) {
    const cx = nextRightCenterX;
    const cy = badgeCenterY;

    items.push(
      buildShape()
        .id(`dh-${token.id}-def-bg`)
        .name("DH Def Badge")
        .layer("ATTACHMENT")
        .attachedTo(token.id)
        .locked(true)
        .disableHit(true)
        .disableAttachmentBehavior(["ROTATION"])
        .visible(visible)
        .zIndex(baseZ + 4)
        .shapeType("CIRCLE")
        .position({ x: cx, y: cy })
        .width(badgeDiameter)
        .height(badgeDiameter)
        .fillColor(COLORS.defBadge)
        .fillOpacity(0.76)
        .strokeOpacity(0)
        .strokeWidth(0)
        .metadata({
          [OVERLAY_METADATA_KEY]: { parentId: token.id, part: "def-bg" },
        })
        .build()
    );

    items.push(
      buildText()
        .id(`dh-${token.id}-def-text`)
        .name("DH Def Text")
        .layer("ATTACHMENT")
        .attachedTo(token.id)
        .locked(true)
        .disableHit(true)
        .disableAttachmentBehavior(["ROTATION"])
        .visible(visible)
        .zIndex(baseZ + 5)
        .textType("PLAIN")
        .plainText(`${stats.evasionOrDifficulty}`)
        .position({ x: cx - badgeTextBox / 2, y: cy - badgeTextBox / 2 })
        .width(badgeTextBox)
        .height(badgeTextBox)
        .fontSize(badgeFontSize)
        .fontWeight(500)
        .fontFamily("Inter, system-ui, sans-serif")
        .textAlign("CENTER")
        .textAlignVertical("MIDDLE")
        .lineHeight(1)
        .padding(0)
        .fillColor(COLORS.text)
        .fillOpacity(0.98)
        .strokeOpacity(0)
        .strokeWidth(0)
        .metadata({
          [OVERLAY_METADATA_KEY]: { parentId: token.id, part: "def-text" },
        })
        .build()
    );

    nextRightCenterX -= badgeDiameter + badgeGap;
  }

  // 3. Stress Badge (soft translucent light yellow with crisp dark text)
  if (showStress) {
    const cx = nextRightCenterX;
    const cy = badgeCenterY;

    items.push(
      buildShape()
        .id(`dh-${token.id}-stress-bg`)
        .name("DH Stress Badge")
        .layer("ATTACHMENT")
        .attachedTo(token.id)
        .locked(true)
        .disableHit(true)
        .disableAttachmentBehavior(["ROTATION"])
        .visible(visible)
        .zIndex(baseZ + 4)
        .shapeType("CIRCLE")
        .position({ x: cx, y: cy })
        .width(badgeDiameter)
        .height(badgeDiameter)
        .fillColor(COLORS.stressBadge)
        .fillOpacity(0.8)
        .strokeOpacity(0)
        .strokeWidth(0)
        .metadata({
          [OVERLAY_METADATA_KEY]: { parentId: token.id, part: "stress-bg" },
        })
        .build()
    );

    items.push(
      buildText()
        .id(`dh-${token.id}-stress-text`)
        .name("DH Stress Text")
        .layer("ATTACHMENT")
        .attachedTo(token.id)
        .locked(true)
        .disableHit(true)
        .disableAttachmentBehavior(["ROTATION"])
        .visible(visible)
        .zIndex(baseZ + 5)
        .textType("PLAIN")
        .plainText(`${stats.stress.current}`)
        .position({ x: cx - badgeTextBox / 2, y: cy - badgeTextBox / 2 })
        .width(badgeTextBox)
        .height(badgeTextBox)
        .fontSize(badgeFontSize)
        .fontWeight(600)
        .fontFamily("Inter, system-ui, sans-serif")
        .textAlign("CENTER")
        .textAlignVertical("MIDDLE")
        .lineHeight(1)
        .padding(0)
        .fillColor(COLORS.stressText)
        .fillOpacity(0.95)
        .strokeOpacity(0)
        .strokeWidth(0)
        .metadata({
          [OVERLAY_METADATA_KEY]: { parentId: token.id, part: "stress-text" },
        })
        .build()
    );
  }

  return items;
}

function itemsSignature(items: Item[]): string {
  return items
    .map((it) => {
      const base = `${it.id}|${it.type}|${it.visible}|${Math.round(
        it.position.x
      )}|${Math.round(it.position.y)}`;
      if (it.type === "SHAPE") {
        const s = it as unknown as {
          width: number;
          height: number;
          style?: {
            fillColor?: string;
            fillOpacity?: number;
            strokeWidth?: number;
          };
        };
        return `${base}|${Math.round(s.width)}|${Math.round(s.height)}|${
          s.style?.fillColor ?? ""
        }|${s.style?.fillOpacity ?? ""}|${s.style?.strokeWidth ?? ""}`;
      }
      if (it.type === "PATH") {
        const p = it as unknown as {
          commands: PathCommand[];
          style?: { fillColor?: string; fillOpacity?: number };
        };
        const roundedCmds = p.commands
          .map((c) =>
            c.map((n) => (typeof n === "number" ? Math.round(n) : n)).join(",")
          )
          .join("|");
        return `${base}|${p.style?.fillColor ?? ""}|${
          p.style?.fillOpacity ?? ""
        }|${roundedCmds}`;
      }
      if (it.type === "TEXT") {
        const t = it as unknown as {
          text: {
            plainText: string;
            style?: {
              fontSize?: number;
              fillColor?: string;
              strokeWidth?: number;
            };
          };
        };
        return `${base}|${t.text?.plainText ?? ""}|${
          t.text?.style?.fontSize ?? ""
        }|${t.text?.style?.fillColor ?? ""}|${t.text?.style?.strokeWidth ?? ""}`;
      }
      return base;
    })
    .sort()
    .join(";");
}

async function areMapOverlaysEnabled(): Promise<boolean> {
  try {
    const meta = await OBR.scene.getMetadata();
    const raw = meta?.[SCENE_SETTINGS_METADATA_KEY];
    if (raw && typeof raw === "object") {
      const obj = raw as Record<string, unknown>;
      if (typeof obj.showMapOverlays === "boolean") {
        return obj.showMapOverlays;
      }
    }
  } catch {
    // Fallback to enabled
  }
  return true;
}

export async function syncSingleTokenOverlay(tokenId: string): Promise<void> {
  const ready = await OBR.scene.isReady();
  if (!ready) return;

  const [allItems, sceneDpi, overlaysEnabled] = await Promise.all([
    OBR.scene.items.getItems(),
    OBR.scene.grid.getDpi(),
    areMapOverlaysEnabled(),
  ]);

  const token = allItems.find((i) => i.id === tokenId);
  const existingOverlays = allItems.filter(
    (i) => getOverlayMeta(i)?.parentId === tokenId
  );

  if (!overlaysEnabled || !token || !isImage(token)) {
    if (existingOverlays.length > 0) {
      await OBR.scene.items.deleteItems(existingOverlays.map((i) => i.id));
    }
    return;
  }

  const rawStats = token.metadata?.[STATS_METADATA_KEY];
  if (!isDaggerheartStats(rawStats)) {
    if (existingOverlays.length > 0) {
      await OBR.scene.items.deleteItems(existingOverlays.map((i) => i.id));
    }
    return;
  }

  const desired = buildTokenOverlayItems(token, rawStats, sceneDpi);
  if (itemsSignature(existingOverlays) === itemsSignature(desired)) {
    return;
  }

  if (existingOverlays.length > 0) {
    await OBR.scene.items.deleteItems(existingOverlays.map((i) => i.id));
  }
  if (desired.length > 0) {
    await OBR.scene.items.addItems(desired);
  }
}

export async function removeTokenOverlays(tokenIds: string[]): Promise<void> {
  const idSet = new Set(tokenIds);
  const allItems = await OBR.scene.items.getItems();
  const toDelete = allItems
    .filter((i) => {
      const meta = getOverlayMeta(i);
      return meta && idSet.has(meta.parentId);
    })
    .map((i) => i.id);

  if (toDelete.length > 0) {
    await OBR.scene.items.deleteItems(toDelete);
  }
}

export async function syncAllOverlays(sceneItems?: Item[]): Promise<void> {
  const ready = await OBR.scene.isReady();
  if (!ready) return;

  const [items, sceneDpi, overlaysEnabled] = await Promise.all([
    sceneItems ? Promise.resolve(sceneItems) : OBR.scene.items.getItems(),
    OBR.scene.grid.getDpi(),
    areMapOverlaysEnabled(),
  ]);

  if (!overlaysEnabled) {
    const allOverlayIds = items
      .filter((item) => getOverlayMeta(item) !== null)
      .map((item) => item.id);
    if (allOverlayIds.length > 0) {
      await OBR.scene.items.deleteItems(allOverlayIds);
    }
    return;
  }

  const trackedTokens = new Map<
    string,
    { token: Image; stats: DaggerheartStats }
  >();
  const overlaysByParent = new Map<string, Item[]>();

  for (const item of items) {
    const oMeta = getOverlayMeta(item);
    if (oMeta) {
      const list = overlaysByParent.get(oMeta.parentId) ?? [];
      list.push(item);
      overlaysByParent.set(oMeta.parentId, list);
      continue;
    }

    if (isImage(item)) {
      const rawStats = item.metadata?.[STATS_METADATA_KEY];
      if (isDaggerheartStats(rawStats)) {
        trackedTokens.set(item.id, { token: item, stats: rawStats });
      }
    }
  }

  const toDelete: string[] = [];
  const toAdd: Item[] = [];

  for (const [parentId, overlays] of overlaysByParent.entries()) {
    if (!trackedTokens.has(parentId)) {
      toDelete.push(...overlays.map((o) => o.id));
    }
  }

  for (const [tokenId, { token, stats }] of trackedTokens.entries()) {
    const existing = overlaysByParent.get(tokenId) ?? [];
    const desired = buildTokenOverlayItems(token, stats, sceneDpi);
    if (itemsSignature(existing) !== itemsSignature(desired)) {
      toDelete.push(...existing.map((o) => o.id));
      toAdd.push(...desired);
    }
  }

  if (toDelete.length > 0) {
    await OBR.scene.items.deleteItems(toDelete);
  }
  if (toAdd.length > 0) {
    await OBR.scene.items.addItems(toAdd);
  }
}
