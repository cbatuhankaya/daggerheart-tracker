import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { resolve } from "path";

export default defineConfig({
  plugins: [react()],
  assetsInclude: ["**/*.glb", "**/*.hdr"],
  server: {
    port: 5173,
    cors: true,
  },
  build: {
    rollupOptions: {
      input: {
        main: resolve(__dirname, "index.html"),
        background: resolve(__dirname, "background.html"),
        embed: resolve(__dirname, "embed.html"),
        rollToast: resolve(__dirname, "roll-toast.html"),
        diceTray: resolve(__dirname, "dice-tray.html"),
        cards: resolve(__dirname, "cards.html"),
        cardPlay: resolve(__dirname, "card-play.html"),
        cardPreview: resolve(__dirname, "card-preview.html"),
        partyHud: resolve(__dirname, "party-hud.html"),
        portraitEditor: resolve(__dirname, "portrait-editor.html"),
      },
    },
  },
});
