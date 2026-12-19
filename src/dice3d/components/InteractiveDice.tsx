import { useCallback, useEffect, useRef, useState } from "react";
import { ThreeEvent, useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";

import { Die } from "../types/Die";
import { Dice } from "./Dice";
import { DiceVector3 } from "../types/DiceVector3";
import { DiceThrow } from "../types/DiceThrow";
import {
  randomAngularVelocity,
  randomLinearVelocity,
  randomLinearVelocityFromDirection,
  randomRotation,
} from "../helpers/DiceThrower";

const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();

const DRAG_HEIGHT = 0.5;
const DRAG_HISTORY_WINDOW_SIZE = 6;

type DragState = { p: { x: number; z: number }; t: number };

/** Settled die that can be grabbed and dragged with the mouse to reroll individually */
export function InteractiveDice({
  die,
  onRerollDie,
  ...props
}: JSX.IntrinsicElements["group"] & {
  die: Die;
  onRerollDie?: (dieId: string, diceThrow: DiceThrow) => void;
}) {
  const outerRef = useRef<THREE.Group>(null);
  const diceRef = useRef<THREE.Group>(null);
  const [dragging, setDragging] = useState(false);
  const dragOffsetRef = useRef<DiceVector3>({ x: 0, y: 0, z: 0 });
  const targetLiftRef = useRef(0);
  const currentLiftRef = useRef(0);

  const { invalidate, camera, size, gl } = useThree();

  const pointerDownPositionRef = useRef({ x: 0, y: 0 });
  const dragHistoryRef = useRef<DragState[]>([]);
  const onRerollDieRef = useRef(onRerollDie);
  onRerollDieRef.current = onRerollDie;

  const projectPointerToPlane = useCallback(
    (clientX: number, clientY: number) => {
      const rect = gl.domElement.getBoundingClientRect();
      const x = Math.min(Math.max(clientX - rect.left, 0), rect.width || size.width);
      const y = Math.min(Math.max(clientY - rect.top, 0), rect.height || size.height);
      const w = rect.width || size.width;
      const h = rect.height || size.height;
      pointer.x = (x / w) * 2 - 1;
      pointer.y = -(y / h) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      const hit = raycaster.ray.origin
        .clone()
        .add(
          raycaster.ray.direction
            .clone()
            .multiplyScalar(camera.position.y - DRAG_HEIGHT)
        );
      return { x: hit.x, z: hit.z };
    },
    [camera, gl.domElement, size.height, size.width]
  );

  const handlePointerDown = useCallback(
    (e: ThreeEvent<PointerEvent>) => {
      e.stopPropagation();
      const diceObj = diceRef.current;
      if (!diceObj) return;

      const world = projectPointerToPlane(e.clientX, e.clientY);
      dragOffsetRef.current = {
        x: world.x - diceObj.position.x,
        y: DRAG_HEIGHT,
        z: world.z - diceObj.position.z,
      };
      pointerDownPositionRef.current = { x: e.clientX, y: e.clientY };
      dragHistoryRef.current = [
        { p: { x: diceObj.position.x, z: diceObj.position.z }, t: performance.now() },
      ];
      targetLiftRef.current = DRAG_HEIGHT;
      setDragging(true);
      invalidate();
    },
    [invalidate, projectPointerToPlane]
  );

  useFrame((_, delta) => {
    const outer = outerRef.current;
    if (!outer) return;
    const diff = targetLiftRef.current - currentLiftRef.current;
    if (Math.abs(diff) > 0.002) {
      currentLiftRef.current += diff * Math.min(1, delta * 18);
      outer.position.y = currentLiftRef.current;
      invalidate();
    } else if (currentLiftRef.current !== targetLiftRef.current) {
      currentLiftRef.current = targetLiftRef.current;
      outer.position.y = currentLiftRef.current;
      invalidate();
    }
  });

  useEffect(() => {
    if (!dragging) return;

    const handleMove = (e: PointerEvent) => {
      const diceObj = diceRef.current;
      if (!diceObj) return;
      const world = projectPointerToPlane(e.clientX, e.clientY);
      const nextX = Math.max(-0.4, Math.min(0.4, world.x - dragOffsetRef.current.x));
      const nextZ = Math.max(-0.88, Math.min(0.88, world.z - dragOffsetRef.current.z));

      const history = dragHistoryRef.current;
      history.push({ p: { x: nextX, z: nextZ }, t: performance.now() });
      if (history.length > DRAG_HISTORY_WINDOW_SIZE) {
        history.shift();
      }

      diceObj.position.set(nextX, diceObj.position.y, nextZ);
      invalidate();
    };

    const handleUp = (e: PointerEvent) => {
      setDragging(false);
      targetLiftRef.current = 0;
      document.body.style.cursor = "";

      const diceObj = diceRef.current;
      if (diceObj) {
        const deltaX = Math.abs(pointerDownPositionRef.current.x - e.clientX);
        const deltaY = Math.abs(pointerDownPositionRef.current.y - e.clientY);
        if (deltaX > 6 || deltaY > 6) {
          const position: DiceVector3 = {
            x: Math.max(-0.36, Math.min(0.36, diceObj.position.x)),
            y: 1,
            z: Math.max(-0.82, Math.min(0.82, diceObj.position.z)),
          };
          const { direction, speed } = findDragVelocity(dragHistoryRef.current);
          let linearVelocity: DiceVector3;
          if (direction && speed) {
            const speedMultiplier = Math.max(1, Math.min(8, speed * 90));
            linearVelocity = randomLinearVelocityFromDirection(
              { x: direction.x, y: 0, z: direction.z },
              speedMultiplier
            );
          } else {
            linearVelocity = randomLinearVelocity(position);
          }
          const diceThrow: DiceThrow = {
            position,
            linearVelocity,
            angularVelocity: randomAngularVelocity(),
            rotation: randomRotation(),
          };
          onRerollDieRef.current?.(die.id, diceThrow);
        }
      }
      invalidate();
    };

    window.addEventListener("pointermove", handleMove);
    window.addEventListener("pointerup", handleUp);
    return () => {
      window.removeEventListener("pointermove", handleMove);
      window.removeEventListener("pointerup", handleUp);
    };
  }, [die.id, dragging, invalidate, projectPointerToPlane]);

  return (
    <group ref={outerRef}>
      <Dice
        ref={diceRef}
        die={die}
        onPointerDown={handlePointerDown}
        onPointerOver={() => {
          document.body.style.cursor = "grab";
        }}
        onPointerOut={() => {
          if (!dragging) {
            document.body.style.cursor = "";
          }
        }}
        {...props}
      />
    </group>
  );
}

function findDragVelocity(history: DragState[]) {
  if (history.length > 1) {
    let avgDx = 0;
    let avgDz = 0;
    let avgSpeed = 0;
    let count = 0;
    for (let i = 0; i < history.length - 1; i++) {
      const curr = history[i];
      const next = history[i + 1];
      const dt = Math.max(1, next.t - curr.t);
      const dx = next.p.x - curr.p.x;
      const dz = next.p.z - curr.p.z;
      avgDx += dx;
      avgDz += dz;
      avgSpeed += Math.sqrt(dx * dx + dz * dz) / dt;
      count += 1;
    }
    if (count > 0) {
      avgSpeed /= count;
    }
    const len = Math.sqrt(avgDx * avgDx + avgDz * avgDz);
    if (!Number.isNaN(len) && len > 0.0001) {
      return {
        direction: { x: avgDx / len, z: avgDz / len },
        speed: avgSpeed,
      };
    }
  }
  return { direction: undefined, speed: undefined };
}
