import * as THREE from "three";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  CollisionEnterPayload,
  RigidBody,
  RapierRigidBody,
} from "@react-three/rapier";
import { useFrame } from "@react-three/fiber";

import { Die } from "../types/Die";
import { getValueFromDiceGroup } from "../helpers/getValueFromDiceGroup";
import { getDieDensity } from "../helpers/getDieDensity";
import { getDieWeightClass } from "../helpers/getDieWeightClass";
import { DiceThrow } from "../types/DiceThrow";
import { DiceTransform } from "../types/DiceTransform";
import { PhysicalMaterial } from "../types/PhysicalMaterial";
import { DiceCollider } from "../colliders/DiceCollider";
import { useAudioListener } from "../audio/AudioListenerProvider";
import { getNextBuffer } from "../audio/getAudioBuffer";

const MIN_ROLL_FINISHED_SPEED = 0.006;
const AUDIO_COOLDOWN = 180;
const MAX_ROLL_TIME = 4500;

function magnitude({ x, y, z }: { x: number; y: number; z: number }) {
  return Math.sqrt(x * x + y * y + z * z);
}

type Vector3Array = [number, number, number];

export function PhysicsDice({
  die,
  dieThrow,
  onRollFinished,
  onTransformTick,
  fixedTransform,
  children,
  ...props
}: JSX.IntrinsicElements["group"] & {
  die: Die;
  dieThrow: DiceThrow;
  onRollFinished?: (
    id: string,
    number: number,
    transform: DiceTransform
  ) => void;
  onTransformTick?: (id: string, transform: DiceTransform) => void;
  fixedTransform?: DiceTransform;
}) {
  const ref = useRef<THREE.Group>(null);
  const rigidBodyRef = useRef<RapierRigidBody>(null);
  const onRollFinishedRef = useRef(onRollFinished);
  onRollFinishedRef.current = onRollFinished;
  const onTransformTickRef = useRef(onTransformTick);
  onTransformTickRef.current = onTransformTick;

  const [position] = useState<Vector3Array>(() => {
    const p = fixedTransform ? fixedTransform.position : dieThrow.position;
    return [p.x, p.y, p.z];
  });

  const [rotation] = useState<Vector3Array>(() => {
    const r = fixedTransform ? fixedTransform.rotation : dieThrow.rotation;
    const quaternion = new THREE.Quaternion(r.x, r.y, r.z, r.w);
    const euler = new THREE.Euler().setFromQuaternion(quaternion);
    return [euler.x, euler.y, euler.z];
  });

  const [linearVelocity] = useState<Vector3Array>(() => {
    const v = fixedTransform ? { x: 0, y: 0, z: 0 } : dieThrow.linearVelocity;
    return [v.x, v.y, v.z];
  });

  const [angularVelocity] = useState<Vector3Array>(() => {
    const v = fixedTransform ? { x: 0, y: 0, z: 0 } : dieThrow.angularVelocity;
    return [v.x, v.y, v.z];
  });

  const lockedRef = useRef(false);
  const lockDice = useCallback(() => {
    const rigidBody = rigidBodyRef.current;
    if (rigidBody) {
      rigidBody.setEnabledRotations(false, false, false, false);
      rigidBody.setAngvel({ x: 0, y: 0, z: 0 }, false);
      rigidBody.setEnabledTranslations(false, false, false, false);
      rigidBody.setLinvel({ x: 0, y: 0, z: 0 }, false);
      lockedRef.current = true;
    }
  }, []);

  const checkRollFinished = useCallback(
    (ignorePhysics?: boolean) => {
      const rigidBody = rigidBodyRef.current;
      const group = ref.current;
      if (rigidBody && !lockedRef.current && group) {
        const linVel = rigidBody.linvel();
        const angVel = rigidBody.angvel();
        const speed = magnitude(linVel) + magnitude(angVel);
        const validPosition = rigidBody.translation().y < 1.5;
        if (
          ignorePhysics ||
          (speed < MIN_ROLL_FINISHED_SPEED && validPosition)
        ) {
          const value = getValueFromDiceGroup(group);
          const pos = rigidBody.translation();
          const rot = rigidBody.rotation();
          const transform: DiceTransform = {
            position: { x: pos.x, y: pos.y, z: pos.z },
            rotation: { x: rot.x, y: rot.y, z: rot.z, w: rot.w },
          };
          lockDice();
          onRollFinishedRef.current?.(die.id, value, transform);
        }
      }
    },
    [die.id, lockDice]
  );

  useFrame(() => {
    const rigidBody = rigidBodyRef.current;
    if (rigidBody && onTransformTickRef.current) {
      const pos = rigidBody.translation();
      const rot = rigidBody.rotation();
      onTransformTickRef.current(die.id, {
        position: { x: pos.x, y: pos.y, z: pos.z },
        rotation: { x: rot.x, y: rot.y, z: rot.z, w: rot.w },
      });
    }
    checkRollFinished();
  });

  // Lock dice immediately when keeping their previous resting transform (single-die reroll)
  useEffect(() => {
    if (fixedTransform) {
      lockDice();
    }
  }, [fixedTransform, lockDice]);

  useEffect(() => {
    if (fixedTransform) return;
    const timeout = window.setTimeout(() => {
      if (!lockedRef.current) {
        checkRollFinished(true);
      }
    }, MAX_ROLL_TIME);
    return () => window.clearTimeout(timeout);
  }, [checkRollFinished, fixedTransform]);

  const listener = useAudioListener();
  const listenerRef = useRef(listener);
  listenerRef.current = listener;
  const lastAudioTimeRef = useRef(0);

  const handleCollision = useCallback(
    ({ rigidBodyObject }: CollisionEnterPayload) => {
      if (fixedTransform) return;
      if (performance.now() - lastAudioTimeRef.current < AUDIO_COOLDOWN) {
        return;
      }
      const group = ref.current;
      const currentListener = listenerRef.current;
      const physicalMaterial: PhysicalMaterial =
        (rigidBodyObject?.userData?.material as PhysicalMaterial) || "LEATHER";
      const linvel = rigidBodyRef.current?.linvel();
      if (group && physicalMaterial && linvel && currentListener) {
        const speed = magnitude(linvel);
        if (speed < 0.08) return;
        const weightClass = getDieWeightClass(die);
        const buffer = getNextBuffer(weightClass, physicalMaterial);
        if (buffer) {
          const sound = new THREE.PositionalAudio(currentListener);
          sound.setBuffer(buffer);
          sound.setRefDistance(3);
          sound.setVolume(Math.min(speed / 4.5, 1));
          sound.play();
          sound.onEnded = () => {
            group.remove(sound);
          };
          group.add(sound);
          lastAudioTimeRef.current = performance.now();
        }
      }
    },
    [die, fixedTransform]
  );

  const userData = useMemo(
    () => ({ material: "DICE", dieId: die.id }),
    [die.id]
  );

  return (
    <RigidBody
      gravityScale={2}
      density={getDieDensity(die)}
      friction={0.1}
      position={position}
      rotation={rotation}
      linearVelocity={linearVelocity}
      angularVelocity={angularVelocity}
      ref={rigidBodyRef}
      onCollisionEnter={handleCollision}
      userData={userData}
    >
      <group ref={ref} {...props}>
        <DiceCollider diceType={die.type} />
        {children}
      </group>
    </RigidBody>
  );
}
