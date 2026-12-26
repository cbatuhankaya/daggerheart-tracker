import { useCallback, useEffect, useState } from "react";
import { Physics } from "@react-three/rapier";
import { TrayColliders } from "../colliders/TrayColliders";
import { DiceThrow } from "../types/DiceThrow";
import { DiceTransform } from "../types/DiceTransform";
import { Die } from "../types/Die";
import { Dice } from "./Dice";
import { PhysicsDice } from "./PhysicsDice";
import { InteractiveDice } from "./InteractiveDice";

export function DiceRoll({
  rollKey,
  dice,
  rollThrows,
  fixedTransforms,
  finishedTransforms,
  onRollFinished,
  onRerollDie,
}: {
  rollKey: string;
  dice: Die[];
  rollThrows: Record<string, DiceThrow>;
  fixedTransforms?: Record<string, DiceTransform | null>;
  finishedTransforms?: Record<string, DiceTransform>;
  onRollFinished?: (
    id: string,
    number: number,
    transform: DiceTransform
  ) => void;
  onRerollDie?: (dieId: string, diceThrow: DiceThrow) => void;
}) {
  const emptyCallback = useCallback(() => {}, []);
  const [paused, setPaused] = useState(true);

  useEffect(() => {
    if (finishedTransforms) {
      setPaused(true);
    } else {
      setPaused(true);
      const raf = requestAnimationFrame(() => {
        setPaused(false);
      });
      return () => cancelAnimationFrame(raf);
    }
  }, [finishedTransforms, rollKey]);

  if (finishedTransforms) {
    return (
      <group>
        {dice.map((die) => {
          const dieTransform = finishedTransforms[die.id];
          if (!dieTransform) return null;
          const p = dieTransform.position;
          const r = dieTransform.rotation;
          return (
            <InteractiveDice
              key={die.id}
              userData={{ dieId: die.id }}
              die={die}
              position={[p.x, p.y, p.z]}
              quaternion={[r.x, r.y, r.z, r.w]}
              onRerollDie={onRerollDie}
            />
          );
        })}
      </group>
    );
  }

  return (
    <Physics
      key={rollKey}
      colliders={false}
      interpolate={false}
      timeStep={1 / 120}
      updateLoop="independent"
      paused={paused}
    >
      <TrayColliders />
      {dice.map((die) => {
        const dieThrow = rollThrows[die.id];
        if (!dieThrow) return null;
        const fixedTransform = fixedTransforms?.[die.id] ?? undefined;
        return (
          <PhysicsDice
            key={die.id}
            die={die}
            dieThrow={dieThrow}
            fixedTransform={fixedTransform}
            onRollFinished={onRollFinished}
          >
            <Dice
              die={die}
              onClick={emptyCallback}
              onPointerDown={emptyCallback}
            />
          </PhysicsDice>
        );
      })}
    </Physics>
  );
}
