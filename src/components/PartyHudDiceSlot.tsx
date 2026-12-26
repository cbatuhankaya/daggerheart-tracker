import React, { Suspense, useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { ContactShadows, Environment, PerspectiveCamera } from "@react-three/drei";

import { StagedDieSpec } from "../types";
import { DiceTransform } from "../dice3d/types/DiceTransform";
import { Dice } from "../dice3d/components/Dice";
import environmentHdr from "../dice3d/environment.hdr";
import {
  createDiceMirrorChannel,
  DICE_MIRROR_SNAPSHOT_KEY,
  DiceMirrorMessage,
  DiceMirrorSnapshot,
  loadDiceMirrorSnapshot,
} from "../utils/diceMirror";

const EMPTY_SNAPSHOT: DiceMirrorSnapshot = {
  mode: "idle",
  dice: [],
  banner: null,
  updatedAt: 0,
};

function computeStagedSlotOffset(
  index: number,
  total: number
): [number, number] {
  if (total <= 1) return [0, -0.03];
  if (total === 2) {
    return [index === 0 ? -0.22 : 0.22, -0.03];
  }
  if (total === 3) {
    const pts: Array<[number, number]> = [
      [-0.22, -0.15],
      [0.22, -0.15],
      [0, 0.16],
    ];
    return pts[index] ?? [0, 0];
  }
  if (total === 4) {
    const pts: Array<[number, number]> = [
      [-0.22, -0.19],
      [0.22, -0.19],
      [-0.22, 0.15],
      [0.22, 0.15],
    ];
    return pts[index] ?? [0, 0];
  }
  const cols = Math.ceil(Math.sqrt(total));
  const rows = Math.ceil(total / cols);
  const col = index % cols;
  const row = Math.floor(index / cols);
  const spacing = total <= 6 ? 0.36 : 0.3;
  const x = (col - (cols - 1) / 2) * spacing;
  const z = (row - (rows - 1) / 2) * spacing - 0.03;
  return [x, z];
}

function SquareStagedDie({
  die,
  index,
  total,
  isPressingRoll,
}: {
  die: StagedDieSpec;
  index: number;
  total: number;
  isPressingRoll: boolean;
}) {
  const { invalidate } = useThree();
  const groupRef = useRef<THREE.Group>(null);
  const spinRef = useRef<THREE.Group>(null);
  const phaseRef = useRef(index * 1.37 + 0.4);
  const [ox, oz] = useMemo(
    () => computeStagedSlotOffset(index, total),
    [index, total]
  );

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05);
    const speed = isPressingRoll ? 8.5 : 1.15;
    phaseRef.current += dt * speed;
    const t = phaseRef.current;

    if (groupRef.current) {
      const jitter = isPressingRoll ? 0.025 : 0.008;
      groupRef.current.position.set(
        ox + Math.sin(t * 2.1) * jitter,
        0.16 + Math.sin(t * 1.6) * 0.02,
        oz + Math.cos(t * 1.9) * jitter
      );
    }
    if (spinRef.current) {
      const rotStep = dt * (isPressingRoll ? 5.2 : 0.65);
      spinRef.current.rotation.x += rotStep * 0.72;
      spinRef.current.rotation.y += rotStep * 1.0;
      spinRef.current.rotation.z += rotStep * 0.35;
    }
    invalidate();
  });

  return (
    <group ref={groupRef} position={[ox, 0.16, oz]}>
      <group ref={spinRef} rotation={[0.5 + index * 0.4, 0.4 + index * 0.6, 0.2]}>
        <Dice die={die} />
      </group>
    </group>
  );
}

function MirroredDiceMeshes({
  dice,
  mode,
  hasBottomBanner,
  transformsRef,
  invalidateRef,
}: {
  dice: StagedDieSpec[];
  mode: "staged" | "rolling" | "finished";
  hasBottomBanner: boolean;
  transformsRef: React.MutableRefObject<Record<string, DiceTransform>>;
  invalidateRef: React.MutableRefObject<(() => void) | null>;
}) {
  const { camera, invalidate } = useThree();
  const meshRefs = useRef<Record<string, THREE.Group | null>>({});
  const targetPosRef = useRef(new THREE.Vector3(0, 2.2, 0));
  const tmpVecRef = useRef(new THREE.Vector3());
  const tmpQuatRef = useRef(new THREE.Quaternion());

  useEffect(() => {
    invalidateRef.current = invalidate;
    invalidate();
    return () => {
      if (invalidateRef.current === invalidate) {
        invalidateRef.current = null;
      }
    };
  }, [invalidate, invalidateRef]);

  useEffect(() => {
    invalidate();
  }, [dice, mode, hasBottomBanner, invalidate]);

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05);
    const lerpAlpha = 1 - Math.exp(-dt * (mode === "rolling" ? 11 : 7));

    if (mode === "staged") {
      const count = Math.max(1, dice.length);
      const desiredY =
        count <= 1
          ? 1.55
          : count === 2
          ? 1.95
          : count <= 4
          ? 2.25
          : count <= 6
          ? 2.75
          : 3.2;
      targetPosRef.current.set(0, desiredY, desiredY * 0.04);
      camera.position.lerp(targetPosRef.current, lerpAlpha);
      camera.rotation.set(-Math.PI / 2, 0, 0);
      invalidate();
      return;
    }

    const currentTransforms = transformsRef.current;
    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    let validCount = 0;

    for (const d of dice) {
      const grp = meshRefs.current[d.id];
      const tr = currentTransforms[d.id];
      if (!tr) continue;

      if (grp) {
        if (mode === "rolling") {
          const dieAlpha = 1 - Math.exp(-dt * 28);
          tmpVecRef.current.set(tr.position.x, tr.position.y, tr.position.z);
          grp.position.lerp(tmpVecRef.current, dieAlpha);
          tmpQuatRef.current.set(
            tr.rotation.x,
            tr.rotation.y,
            tr.rotation.z,
            tr.rotation.w
          );
          grp.quaternion.slerp(tmpQuatRef.current, dieAlpha);
        } else {
          grp.position.set(tr.position.x, tr.position.y, tr.position.z);
          grp.quaternion.set(
            tr.rotation.x,
            tr.rotation.y,
            tr.rotation.z,
            tr.rotation.w
          );
        }
      }

      if (tr.position.x < minX) minX = tr.position.x;
      if (tr.position.x > maxX) maxX = tr.position.x;
      if (tr.position.z < minZ) minZ = tr.position.z;
      if (tr.position.z > maxZ) maxZ = tr.position.z;
      validCount++;
    }

    if (validCount > 0) {
      const cx = (minX + maxX) / 2;
      const cz = (minZ + maxZ) / 2;
      const spanX = maxX - minX;
      const spanZ = maxZ - minZ;
      const padding = validCount === 1 ? 0.5 : 0.54;
      const span = Math.max(spanX, spanZ) + padding;

      // FOV = 28deg -> tan(14deg) = 0.24933
      const tanHalfFov = Math.tan(THREE.MathUtils.degToRad(14));
      const desiredY = THREE.MathUtils.clamp(
        (span / (2 * tanHalfFov)) * 1.2,
        1.45,
        4.4
      );
      const bottomShift = hasBottomBanner ? desiredY * 0.055 : 0;
      targetPosRef.current.set(cx, desiredY, cz + bottomShift);
    } else {
      targetPosRef.current.set(0, 2.4, 0);
    }

    const dist = camera.position.distanceTo(targetPosRef.current);
    camera.position.lerp(targetPosRef.current, lerpAlpha);
    camera.rotation.set(-Math.PI / 2, 0, 0);

    if (mode === "rolling" || dist > 0.003) {
      invalidate();
    }
  });

  if (mode === "staged") return null;

  return (
    <group>
      {dice.map((die) => {
        const init = transformsRef.current[die.id];
        return (
          <group
            key={die.id}
            ref={(el) => {
              meshRefs.current[die.id] = el;
            }}
            position={
              init
                ? [init.position.x, init.position.y, init.position.z]
                : [0, 0.2, 0]
            }
            quaternion={
              init
                ? [
                    init.rotation.x,
                    init.rotation.y,
                    init.rotation.z,
                    init.rotation.w,
                  ]
                : [0, 0, 0, 1]
            }
          >
            <Dice die={die} />
          </group>
        );
      })}
    </group>
  );
}

interface PartyHudDiceSlotProps {
  showDivider: boolean;
  cornerFiligree: React.ReactNode;
}

const PartyHudDiceSlot: React.FC<PartyHudDiceSlotProps> = ({
  showDivider,
  cornerFiligree,
}) => {
  const [snapshot, setSnapshot] = useState<DiceMirrorSnapshot>(
    () => loadDiceMirrorSnapshot() ?? EMPTY_SNAPSHOT
  );
  const transformsRef = useRef<Record<string, DiceTransform>>(
    snapshot.transforms ? { ...snapshot.transforms } : {}
  );
  const invalidateRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    const ch = createDiceMirrorChannel();

    const applySnapshot = (next: DiceMirrorSnapshot) => {
      if (next.transforms) {
        transformsRef.current = { ...next.transforms };
      } else if (next.mode === "idle" || next.mode === "staged") {
        transformsRef.current = {};
      }
      setSnapshot(next);
      invalidateRef.current?.();
    };

    const onMessage = (ev: MessageEvent<DiceMirrorMessage>) => {
      const msg = ev.data;
      if (!msg) return;
      if (msg.type === "snapshot") {
        applySnapshot(msg.snapshot);
      } else if (msg.type === "frame") {
        transformsRef.current = msg.transforms;
        invalidateRef.current?.();
      }
    };

    if (ch) {
      ch.addEventListener("message", onMessage);
      try {
        ch.postMessage({ type: "request-sync" } satisfies DiceMirrorMessage);
      } catch {
        // Ignore
      }
    }

    const onStorage = (e: StorageEvent) => {
      if (e.key === DICE_MIRROR_SNAPSHOT_KEY) {
        const fresh = loadDiceMirrorSnapshot();
        if (fresh) applySnapshot(fresh);
      }
    };
    window.addEventListener("storage", onStorage);

    return () => {
      if (ch) {
        ch.removeEventListener("message", onMessage);
        ch.close();
      }
      window.removeEventListener("storage", onStorage);
    };
  }, []);

  const hasDice = snapshot.dice.length > 0 && snapshot.mode !== "idle";
  const banner = snapshot.mode === "finished" ? snapshot.banner : null;

  return (
    <div className="stream-pc-frame stream-dice-frame">
      {showDivider && (
        <>
          <div className="stream-divider-bar" />
          <div className="stream-divider-gem a" />
          <div className="stream-divider-gem b" />
        </>
      )}

      {/* Velvet dark felt background */}
      <div className="stream-dice-felt" />

      {/* Read-only 3D Mirror Canvas */}
      {hasDice ? (
        <div className="stream-dice-canvas-wrap">
          <Suspense fallback={null}>
            <Canvas
              frameloop="demand"
              dpr={[1, 2]}
              gl={{ alpha: true, antialias: true }}
            >
              <ambientLight intensity={0.35} />
              <directionalLight position={[1.5, 4.2, 1.4]} intensity={0.65} />
              <Environment files={environmentHdr} />
              <ContactShadows
                resolution={128}
                scale={[2.6, 2.6]}
                position={[0, 0.002, 0]}
                blur={0.75}
                opacity={0.55}
                far={1.4}
                color="#000000"
              />
              {snapshot.mode === "staged" &&
                snapshot.dice.map((die, idx) => (
                  <SquareStagedDie
                    key={die.id}
                    die={die}
                    index={idx}
                    total={snapshot.dice.length}
                    isPressingRoll={Boolean(snapshot.isPressingRoll)}
                  />
                ))}
              <MirroredDiceMeshes
                dice={snapshot.dice}
                mode={snapshot.mode as "staged" | "rolling" | "finished"}
                hasBottomBanner={Boolean(banner) || snapshot.mode === "staged"}
                transformsRef={transformsRef}
                invalidateRef={invalidateRef}
              />
              <PerspectiveCamera
                makeDefault
                fov={28}
                position={[0, 2.2, 0]}
                rotation={[-Math.PI / 2, 0, 0]}
              />
            </Canvas>
          </Suspense>
        </div>
      ) : (
        <div className="stream-dice-idle">
          <svg
            viewBox="0 0 64 64"
            width="38"
            height="38"
            className="stream-dice-idle-icon"
            aria-hidden="true"
          >
            <polygon
              points="32,4 57,18 57,46 32,60 7,46 7,18"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.4"
            />
            <polygon
              points="32,12 49,23 44,45 20,45 15,23"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.4"
              opacity="0.65"
            />
            <line
              x1="32"
              y1="4"
              x2="32"
              y2="12"
              stroke="currentColor"
              strokeWidth="1.4"
              opacity="0.6"
            />
            <line
              x1="57"
              y1="18"
              x2="49"
              y2="23"
              stroke="currentColor"
              strokeWidth="1.4"
              opacity="0.6"
            />
            <line
              x1="7"
              y1="18"
              x2="15"
              y2="23"
              stroke="currentColor"
              strokeWidth="1.4"
              opacity="0.6"
            />
            <text
              x="32"
              y="36"
              textAnchor="middle"
              fill="currentColor"
              fontSize="13"
              fontWeight="800"
              fontFamily="Cinzel, Georgia, serif"
            >
              12
            </text>
          </svg>
          <span className="stream-dice-idle-label">3D DICE</span>
        </div>
      )}

      {/* Subtle bottom vignette matching PC frames */}
      <div className="stream-dice-scrim" />

      {/* Ornate gold filigree & 4 corner flourishes */}
      <div className="stream-pc-filigree">{cornerFiligree}</div>

      {/* Staged / Ready overlay (shows arrow cue + staged title when dice are staged) */}
      {snapshot.mode === "staged" && hasDice && (
        <>
          <div className="stream-dice-ready-cue" aria-hidden="true">
            <span>ROLL</span>
            <span className="stream-dice-ready-arrow">→</span>
          </div>
          <div className="stream-dice-footer">
            <div
              className="stream-dice-stage-bar"
              title={snapshot.stagedTitle || "Ready to Roll"}
            >
              {snapshot.stagedTitle || "Ready to Roll"}
            </div>
          </div>
        </>
      )}

      {/* Settled Result overlay */}
      {banner && (
        <div className="stream-dice-footer">
          <div className={`stream-dice-result-card ${banner.tone}`}>
            <span className="stream-dice-result-primary">{banner.primary}</span>
            {banner.secondary && (
              <span
                className="stream-dice-result-secondary"
                title={banner.secondary}
              >
                {banner.secondary}
              </span>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export default PartyHudDiceSlot;
