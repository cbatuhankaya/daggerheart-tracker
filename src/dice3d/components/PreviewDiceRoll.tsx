import * as THREE from "three";
import { useEffect, useRef, useState } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { Dice } from "./Dice";
import { DiceThrower } from "../helpers/DiceThrower";
import { DiceVector3 } from "../types/DiceVector3";
import { DiceQuaternion } from "../types/DiceQuaternion";
import { Die } from "../types/Die";

function lerp(from: number, to: number, alpha: number): number {
  return from * (1 - alpha) + to * alpha;
}

export function PreviewDiceRoll({
  dice,
  rollPressTime,
}: {
  dice: Die[];
  rollPressTime: number | null;
}) {
  const [diceThrower] = useState(() => new DiceThrower());

  useEffect(() => {
    if (dice.length === 0) {
      diceThrower.clearHistory();
    }
  }, [dice.length, diceThrower]);

  if (dice.length === 0) return null;

  return (
    <group position={[0, -0.8, 0]}>
      {dice.map((die, index) => {
        const dieThrow = diceThrower.getDiceThrow(index);
        return (
          <AnimatedPreviewDie
            key={die.id}
            die={die}
            p={dieThrow.position}
            r={dieThrow.rotation}
            rollPressTime={rollPressTime}
          />
        );
      })}
    </group>
  );
}

function AnimatedPreviewDie({
  die,
  p,
  r,
  rollPressTime,
}: {
  die: Die;
  p: DiceVector3;
  r: DiceQuaternion;
  rollPressTime: number | null;
}) {
  const { invalidate } = useThree();
  const groupRef = useRef<THREE.Group>(null);
  const diceRef = useRef<THREE.Group>(null);
  const [seed] = useState(() => Math.random());
  const animationTimeRef = useRef(0);

  useFrame((_, delta) => {
    const group = groupRef.current;
    const diceObj = diceRef.current;
    if (diceObj && group) {
      let speedAlpha = 0;
      if (rollPressTime) {
        const activeTimeSeconds = (performance.now() - rollPressTime) / 1000;
        speedAlpha = Math.min(activeTimeSeconds / 5, 1);
      }
      const timeSpeed = lerp(1, 3, speedAlpha);
      animationTimeRef.current += delta * timeSpeed;
      const t = animationTimeRef.current;
      const offset = seed * 5;

      const rotAmplitude = lerp(1 / 50, 1 / 35, speedAlpha);
      diceObj.rotation.y = Math.sin(t * 20 + offset) * rotAmplitude * Math.PI;
      const posAmplitude = lerp(1 / 100, 1 / 80, speedAlpha);
      group.position.z = Math.cos(t * 10 + offset) * posAmplitude;

      if (diceObj.scale.x < 1) {
        diceObj.scale.setScalar(Math.min(diceObj.scale.x + delta * 5, 1));
      }
      invalidate();
    }
  });

  return (
    <group ref={diceRef} position={[p.x, p.y, p.z]} scale={0}>
      <group ref={groupRef}>
        <Dice
          userData={{ dieId: die.id }}
          die={die}
          quaternion={[r.x, r.y, r.z, r.w]}
        />
      </group>
    </group>
  );
}
