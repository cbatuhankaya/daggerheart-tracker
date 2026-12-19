import React, { useEffect, useState } from "react";
import OBR from "@owlbear-rodeo/sdk";
import {
  CARD_PREVIEW_ACK_CHANNEL,
  CARD_PREVIEW_CHANNEL,
  CARD_PREVIEW_POPOVER_ID,
  CardPreviewPayload,
} from "./types";
import {
  readPendingCardPreview,
  writeCardPreviewState,
} from "./utils/cardsPopover";
import { CardVisual } from "./components/CardVisual";

export const CardPreviewApp: React.FC = () => {
  const [payload, setPayload] = useState<CardPreviewPayload | null>(() =>
    readPendingCardPreview()
  );

  const handleClose = async () => {
    writeCardPreviewState("closed");
    try {
      await OBR.popover.close(CARD_PREVIEW_POPOVER_ID);
    } catch {
      // Ignore if already closed
    }
  };

  useEffect(() => {
    let unsub: (() => void) | null = null;
    writeCardPreviewState("open");

    OBR.onReady(() => {
      writeCardPreviewState("open");
      const pending = readPendingCardPreview();
      if (pending) {
        setPayload((prev) => (prev?.id === pending.id ? prev : pending));
      }

      unsub = OBR.broadcast.onMessage(CARD_PREVIEW_CHANNEL, (event) => {
        const incoming = event.data as CardPreviewPayload;
        if (!incoming || typeof incoming.id !== "string" || !incoming.card) {
          return;
        }
        setPayload(incoming);
        void OBR.broadcast
          .sendMessage(
            CARD_PREVIEW_ACK_CHANNEL,
            { id: incoming.id },
            { destination: "LOCAL" }
          )
          .catch(() => {});
      });
    });

    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        void handleClose();
      }
    };
    const handleUnload = () => {
      writeCardPreviewState("closed");
    };

    window.addEventListener("keydown", handleKey);
    window.addEventListener("beforeunload", handleUnload);

    return () => {
      unsub?.();
      window.removeEventListener("keydown", handleKey);
      window.removeEventListener("beforeunload", handleUnload);
      writeCardPreviewState("closed");
    };
  }, []);

  if (!payload) return null;

  return (
    <div
      className="card-center-preview-shell"
      onClick={() => void handleClose()}
      title="Click to close preview"
    >
      <div className="card-center-preview-frame">
        <CardVisual card={payload.card} lazy={false} />
        {payload.interactive && (
          <button
            type="button"
            className="card-center-preview-close"
            onClick={(e) => {
              e.stopPropagation();
              void handleClose();
            }}
            title="Close preview"
          >
            ×
          </button>
        )}
      </div>
    </div>
  );
};
