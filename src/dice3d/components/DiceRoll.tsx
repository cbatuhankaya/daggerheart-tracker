import { useCallback, useEffect, useRef, useState } from "react";
import { useFrame } from "@react-three/fiber";
import { Physics } from "@react-three/rapier";
import { TrayColliders } from "../colliders/TrayColliders";
import { DiceThrow } from "../types/DiceThrow";
import { DiceTransform } from "../types/DiceTransform";
import { Die } from "../types/Die";
import { Dice } from "./Dice";
import { PhysicsDice } from "./PhysicsDice";
import { InteractiveDice } from "./InteractiveDice";

function MirrorFrameBroadcaster({
  rollKey,
  transformsRef,
  onLiveTransforms,
}: {
  rollKey: string;
  transformsRef: React.MutableRefObject<Record<string, DiceTransform>>;
  onLiveTransforms?: (
    rollKey: string,
    transforms: Record<string, DiceTransform>
  ) => void;
}) {
  const lastEmitRef = useRef(0);
  const cbRef = useRef(onLiveTransforms);
  cbRef.current = onLiveTransforms;

  useFrame(() => {
    const cb = cbRef.current;
    if (!cb) return;
    const now = performance.now();
    if (now - lastEmitRef.current < 24) return;
    const current = transformsRef.current;
    if (Object.keys(current).length === 0) return;
    lastEmitRef.current = now;
    cb(rollKey, { ...current });
  });

  return null;
}

export function DiceRoll({
  rollKey,
  dice,
  rollThrows,
  fixedTransforms,
  finishedTransforms,
  onRollFinished,
  onRerollDie,
  onLiveTransforms,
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
  onLiveTransforms?: (
    rollKey: string,
    transforms: Record<string, DiceTransform>
  ) => void;
}) {
  const emptyCallback = useCallback(() => {}, []);
  const [paused, setPaused] = useState(true);
  const liveTransformsRef = useRef<Record<string, DiceTransform>>({});

  useEffect(() => {
    liveTransformsRef.current = {};
  }, [rollKey]);

  const handleTransformTick = useCallback(
    (id: string, transform: DiceTransform) => {
      liveTransformsRef.current[id] = transform;
    },
    []
  );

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
      {onLiveTransforms && (
        <MirrorFrameBroadcaster
          rollKey={rollKey}
          transformsRef={liveTransformsRef}
          onLiveTransforms={onLiveTransforms}
        />
      )}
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
            onTransformTick={onLiveTransforms ? handleTransformTick : undefined}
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
