import React, { useEffect, useState } from "react";

interface NumInputProps {
  value: number;
  onCommit: (next: number) => void;
  disabled?: boolean;
  className?: string;
  min?: number;
  max?: number;
  ariaLabel?: string;
}

export const NumInput: React.FC<NumInputProps> = ({
  value,
  onCommit,
  disabled = false,
  className = "",
  min = 0,
  max = 999,
  ariaLabel,
}) => {
  const [draft, setDraft] = useState<string>(String(value));

  useEffect(() => {
    setDraft(String(value));
  }, [value]);

  const commit = () => {
    const parsed = parseInt(draft.trim(), 10);
    if (Number.isNaN(parsed)) {
      setDraft(String(value));
      return;
    }
    const clamped = Math.max(min, Math.min(max, parsed));
    setDraft(String(clamped));
    if (clamped !== value) {
      onCommit(clamped);
    }
  };

  return (
    <input
      type="text"
      inputMode="numeric"
      aria-label={ariaLabel}
      disabled={disabled}
      className={`num-input ${className}`}
      value={draft}
      onFocus={(e) => e.currentTarget.select()}
      onChange={(e) => {
        const v = e.target.value;
        if (/^-?\d*$/.test(v)) {
          setDraft(v);
        }
      }}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === "Enter") {
          e.currentTarget.blur();
        } else if (e.key === "Escape") {
          setDraft(String(value));
          e.currentTarget.blur();
        } else if (e.key === "ArrowUp") {
          e.preventDefault();
          const next = Math.min(max, value + 1);
          setDraft(String(next));
          onCommit(next);
        } else if (e.key === "ArrowDown") {
          e.preventDefault();
          const next = Math.max(min, value - 1);
          setDraft(String(next));
          onCommit(next);
        }
      }}
    />
  );
};
