import React, { useState } from "react";
import { CatalogCard } from "../types";
import { getCardAccentColor } from "../data/cardsCatalog";

interface CardVisualProps {
  card: CatalogCard;
  className?: string;
  lazy?: boolean;
}

/**
 * Renders a full-size, uncropped Daggerheart card (5:7 aspect ratio).
 * Official cards render their full WebP scan (including Darrington Press footer).
 * Homebrew / custom cards without an image URL render a crisp Daggerheart-styled template.
 */
export const CardVisual: React.FC<CardVisualProps> = ({
  card,
  className = "",
  lazy = true,
}) => {
  const [imgFailed, setImgFailed] = useState(false);
  const accent = getCardAccentColor(card.group);

  if (card.image && !imgFailed) {
    return (
      <div className={`dh-card-visual ${className}`}>
        <img
          src={card.image}
          alt={card.name}
          className="dh-card-img"
          loading={lazy ? "lazy" : "eager"}
          draggable={false}
          onError={() => setImgFailed(true)}
        />
      </div>
    );
  }

  return (
    <div
      className={`dh-card-visual dh-card-custom-tpl ${className}`}
      style={{ "--card-accent": accent } as React.CSSProperties}
    >
      <div className="dh-tpl-banner">
        {card.category === "domain" && card.level > 0 && (
          <span className="dh-tpl-lvl">{card.level}</span>
        )}
        <span className="dh-tpl-group">{card.group}</span>
        {card.category === "domain" && (
          <span className="dh-tpl-recall" title="Recall Cost">
            {card.recallCost}⚡
          </span>
        )}
      </div>
      <div className="dh-tpl-art">
        <span className="dh-tpl-type-pill">{card.cardType}</span>
      </div>
      <div className="dh-tpl-body">
        <div className="dh-tpl-title">{card.name}</div>
        <div className="dh-tpl-text">
          {card.text?.trim() || "Custom Daggerheart card."}
        </div>
        <div className="dh-tpl-footer">
          <span>Custom Homebrew</span>
          <span>Daggerheart</span>
        </div>
      </div>
    </div>
  );
};
