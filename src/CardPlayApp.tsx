import React, { useEffect, useRef, useState } from "react";
import OBR from "@owlbear-rodeo/sdk";
import {
  CARD_PLAY_ACK_CHANNEL,
  CARD_PLAY_LOCAL_CHANNEL,
  CARD_PLAY_POPOVER_ID,
  PlayedCardPayload,
} from "./types";
import {
  readPendingPlayedCard,
  writeCardPlayState,
} from "./utils/cardsPopover";
import { getCardPlayPosition, getPopupDurationMs } from "./utils/settings";
import { CardVisual } from "./components/CardVisual";

const TICK_MS = 100;

export const CardPlayApp: React.FC = () => {
  const [payload, setPayload] = useState<PlayedCardPayload | null>(() =>
    readPendingPlayedCard()
  );
  const [totalMs, setTotalMs] = useState<number>(() =>
    getPopupDurationMs("card")
  );
  const [remainingMs, setRemainingMs] = useState<number>(() =>
    getPopupDurationMs("card")
  );
  const [hovered, setHovered] = useState(false);
  const [closing, setClosing] = useState(false);
  const closingRef = useRef(false);

  const dismiss = async () => {
    if (closingRef.current) return;
    closingRef.current = true;
    setClosing(true);
    writeCardPlayState("closed");
    try {
      await OBR.popover.close(CARD_PLAY_POPOVER_ID);
    } catch {
      // Ignore if already closed
    }
  };

  useEffect(() => {
    let unsubLocal: (() => void) | null = null;
    writeCardPlayState("open", getCardPlayPosition());

    OBR.onReady(() => {
      writeCardPlayState("open", getCardPlayPosition());
      const pending = readPendingPlayedCard();
      if (pending) {
        setPayload((prev) => (prev?.id === pending.id ? prev : pending));
      }

      unsubLocal = OBR.broadcast.onMessage(CARD_PLAY_LOCAL_CHANNEL, (event) => {
        const incoming = event.data as PlayedCardPayload;
        if (!incoming || typeof incoming.id !== "string" || !incoming.card) {
          return;
        }
        const nextDur = getPopupDurationMs("card");
        closingRef.current = false;
        setClosing(false);
        setPayload(incoming);
        setTotalMs(nextDur);
        setRemainingMs(nextDur);
        void OBR.broadcast
          .sendMessage(
            CARD_PLAY_ACK_CHANNEL,
            { id: incoming.id },
            { destination: "LOCAL" }
          )
          .catch(() => {});
      });
    });

    const handleUnload = () => {
      writeCardPlayState("closed");
    };
    window.addEventListener("beforeunload", handleUnload);

    return () => {
      unsubLocal?.();
      window.removeEventListener("beforeunload", handleUnload);
      writeCardPlayState("closed");
    };
  }, []);

  // Auto-dismiss countdown (pauses on hover)
  useEffect(() => {
    if (!payload || closing) return;
    const id = window.setInterval(() => {
      if (hovered) return;
      setRemainingMs((prev) => Math.max(0, prev - TICK_MS));
    }, TICK_MS);
    return () => window.clearInterval(id);
  }, [payload, hovered, closing]);

  useEffect(() => {
    if (payload && remainingMs <= 0 && !closing) {
      void dismiss();
    }
  }, [payload, remainingMs, closing]);

  if (!payload) return null;

  const pct = Math.max(0, Math.min(100, (remainingMs / Math.max(1, totalMs)) * 100));

  return (
    <div
      className={`card-play-showcase ${closing ? "is-closing" : ""}`}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
    >
      <div className="card-play-header">
        <div className="card-play-meta">
          <span className="card-play-actor">{payload.characterName}</span>
          <span className="card-play-verb">played</span>
          <span className="card-play-name">{payload.card.name}</span>
        </div>
        <button
          type="button"
          className="card-play-close"
          title="Dismiss"
          onClick={() => void dismiss()}
        >
          ×
        </button>
      </div>

      <div className="card-play-frame">
        <CardVisual card={payload.card} lazy={false} />
        {typeof payload.tokens === "number" && payload.tokens > 0 && (
          <div className="card-play-tokens-badge">
            {payload.tokens} {payload.tokens === 1 ? "Token" : "Tokens"}
          </div>
        )}
      </div>

      <div className="card-play-progress">
        <div
          className={`card-play-progress-fill ${hovered ? "is-paused" : ""}`}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
};
