# Daggerheart Tracker for Owlbear Rodeo

A lightweight, unofficial Owlbear Rodeo extension designed for tracking **Daggerheart** PC and NPC stats, token overlays, DM Fear, Duality dice, and automated attack resolution.

## Features

- **PC & NPC Cards:** Track HP, Stress, Armor (PC), Hope (PC), Evasion/Difficulty, and clickable Damage Thresholds (`1`, `2`, `3` subtract HP directly).
- **Translucent Token Overlays:** Soft rounded HP bar, Stress badge, and Evasion/Difficulty badge attached cleanly to map tokens.
- **Embedded Token Context Menu:** Quick HP/Stress `−`/`+` buttons, Evasion/Difficulty display, and an interactive Damage Threshold bar directly on token click.
- **DM Fear Tracker:** Dedicated 12-skull Fear card at the top of the panel with one-click toggle and GM visibility control.
- **Automated Target Attacks (PC → NPC):** Click the sword icon next to any PC weapon, then click an NPC token on the map to automatically roll 2d12 Duality + Hit Mod, compare against Difficulty, roll damage (with Critical max-dice bonus), apply threshold HP loss, and grant `+1 Hope` or `+1 DM Fear`.
- **Duality Roller & Broadcast Toasts:** Roll 2d12 with optional Advantage/Disadvantage (`±1d6`), auto Hope/Fear for a selected PC, and live bottom-right roll result popups.

## Local Development

```bash
npm install
npm run dev
```

## Production Build

```bash
npm run build
```

## Disclaimer

This is an unofficial fan-made extension compatible with Daggerheart and is not affiliated with or endorsed by Darrington Press.
