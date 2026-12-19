import { useCallback, useEffect, useState } from "react";
import { Physics } from "@react-three/rapier";
import { TrayColliders } from "../colliders/TrayColliders";
import { DiceThrow } from "../types/DiceThrow";
import { DiceTransform } from "../types/DiceTransform";
import { Die } from "../types/Die";
import { Dice } from "./Dice";
import { PhysicsDice } from "./PhysicsDice";

export function DiceRoll({
  rollKey,
  dice,
  rollThrows,
  finishedTransforms,
  onRollFinished,
}: {
  rollKey: string;
  dice: Die[];
  rollThrows: Record<string, DiceThrow>;
  finishedTransforms?: Record<string, DiceTransform>;
  onRollFinished?: (
    id: string,
    number: number,
    transform: DiceTransform
  ) => void;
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
            <Dice
              key={die.id}
              userData={{ dieId: die.id }}
              die={die}
              position={[p.x, p.y, p.z]}
              quaternion={[r.x, r.y, r.z, r.w]}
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
        return (
          <PhysicsDice
            key={die.id}
            die={die}
            dieThrow={dieThrow}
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
