import {
  CARD_PLAY_POSITION_KEY,
  CARD_PREVIEW_SIZE_KEY,
  CardPlayPosition,
  CardPreviewSize,
  DICE_3D_AUTO_ROLL_KEY,
  DICE_3D_SOUND_KEY,
  FEAR_THEME_KEY,
  FearTheme,
  POPUP_DURATION_KEY,
  PopupDurationPreset,
} from "../types";

export function is3dDiceAutoRollEnabled(): boolean {
  try {
    return localStorage.getItem(DICE_3D_AUTO_ROLL_KEY) === "true";
  } catch {
    return false;
  }
}

export function set3dDiceAutoRollEnabled(enabled: boolean): void {
  try {
    localStorage.setItem(DICE_3D_AUTO_ROLL_KEY, enabled ? "true" : "false");
  } catch {
    // Ignore storage errors
  }
}

export function is3dDiceSoundEnabled(): boolean {
  try {
    return localStorage.getItem(DICE_3D_SOUND_KEY) !== "false";
  } catch {
    return true;
  }
}

export function set3dDiceSoundEnabled(enabled: boolean): void {
  try {
    localStorage.setItem(DICE_3D_SOUND_KEY, enabled ? "true" : "false");
  } catch {
    // Ignore storage errors
  }
}

export function getCardPreviewSize(): CardPreviewSize {
  try {
    const raw = localStorage.getItem(CARD_PREVIEW_SIZE_KEY);
    return raw === "small" ? "small" : "normal";
  } catch {
    return "normal";
  }
}

export function setCardPreviewSize(size: CardPreviewSize): void {
  try {
    localStorage.setItem(CARD_PREVIEW_SIZE_KEY, size);
  } catch {
    // Ignore storage errors
  }
}

export function getCardPlayPosition(): CardPlayPosition {
  try {
    const raw = localStorage.getItem(CARD_PLAY_POSITION_KEY);
    return raw === "center" ? "center" : "bottom-right";
  } catch {
    return "bottom-right";
  }
}

export function setCardPlayPosition(pos: CardPlayPosition): void {
  try {
    localStorage.setItem(CARD_PLAY_POSITION_KEY, pos);
  } catch {
    // Ignore storage errors
  }
}

export function getPopupDurationPreset(): PopupDurationPreset {
  try {
    const raw = localStorage.getItem(POPUP_DURATION_KEY);
    if (raw === "short" || raw === "long") return raw;
    return "normal";
  } catch {
    return "normal";
  }
}

export function setPopupDurationPreset(preset: PopupDurationPreset): void {
  try {
    localStorage.setItem(POPUP_DURATION_KEY, preset);
  } catch {
    // Ignore storage errors
  }
}

export function getPopupDurationMs(kind: "roll" | "card"): number {
  const preset = getPopupDurationPreset();
  if (preset === "short") return kind === "card" ? 5500 : 4500;
  if (preset === "long") return kind === "card" ? 14000 : 12000;
  return kind === "card" ? 8500 : 7000;
}

export function getFearTheme(): FearTheme {
  try {
    return localStorage.getItem(FEAR_THEME_KEY) === "gilded"
      ? "gilded"
      : "classic";
  } catch {
    return "classic";
  }
}

export function setFearTheme(theme: FearTheme): void {
  try {
    localStorage.setItem(FEAR_THEME_KEY, theme);
  } catch {
    // Ignore storage errors
  }
}
