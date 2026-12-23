import { useFrame, type ThreeEvent } from "@react-three/fiber";
import { useMemo, useRef, useState } from "react";
import * as THREE from "three";
import type { Color, PieceState } from "../game";
import { token } from "../tokens";
import { squareXZ } from "./coords";
import { usePieceGeometry } from "./pieceGeometry";

function materialParams(color: Color): THREE.MeshPhysicalMaterialParameters {
  const ice = new THREE.Color(token("--accent"));
  return color === "w"
    ? {
        color: token("--piece-white"),
        transmission: 0.45,
        roughness: 0.12,
        thickness: 0.7,
        ior: 1.45,
        clearcoat: 1,
        clearcoatRoughness: 0.05,
        envMapIntensity: 1.1,
      }
    : {
        color: token("--piece-black"),
        roughness: 0.2,
        ior: 1.5,
        clearcoat: 1,
        clearcoatRoughness: 0.1,
        envMapIntensity: 0.4,
        sheen: 0.5,
        sheenColor: ice.multiplyScalar(0.25),
        sheenRoughness: 0.5,
      };
}

interface Props {
  piece: PieceState;
  dragPosition: THREE.Vector3 | null;
  onPointerDown: (piece: PieceState, e: ThreeEvent<PointerEvent>) => void;
}

export function Piece({ piece, dragPosition, onPointerDown }: Props) {
  const group = useRef<THREE.Group>(null);
  const geoms = usePieceGeometry();
  const material = useMemo(() => new THREE.MeshPhysicalMaterial(materialParams(piece.color)), [piece.color]);
  const [x, z] = squareXZ(piece.square);
  const [start] = useState<[number, number, number]>([x, 0, z]);

  useFrame((_, dt) => {
    const g = group.current;
    if (!g) return;
    const target = dragPosition ?? new THREE.Vector3(x, 0, z);
    const k = dragPosition ? 1 : 1 - Math.exp(-14 * dt);
    g.position.x += (target.x - g.position.x) * k;
    g.position.z += (target.z - g.position.z) * k;
    const lift = dragPosition ? 0.45 : Math.min(0.5, Math.hypot(target.x - g.position.x, target.z - g.position.z) * 0.6);
    g.position.y += (lift - g.position.y) * (dragPosition ? 0.5 : k);
  });

  const body = (() => {
    switch (piece.type) {
      case "n":
        return (
          <>
            <mesh geometry={geoms.knightBase} material={material} castShadow />
            <mesh geometry={geoms.knightHead} material={material} rotation={[0, Math.PI / 4, 0]} castShadow />
          </>
        );
      case "r":
        return (
          <>
            <mesh geometry={geoms.bodies.r} material={material} castShadow />
            {[0, 1, 2, 3].map((i) => (
              <mesh
                key={i}
                geometry={geoms.box}
                material={material}
                position={[Math.cos((i * Math.PI) / 2) * 0.2, 0.8, Math.sin((i * Math.PI) / 2) * 0.2]}
                rotation={[0, -(i * Math.PI) / 2, 0]}
                scale={[0.14, 0.12, 0.2]}
                castShadow
              />
            ))}
          </>
        );
      case "p":
        return (
          <>
            <mesh geometry={geoms.bodies.p} material={material} castShadow />
            <mesh geometry={geoms.sphere} material={material} position={[0, 0.58, 0]} scale={0.16} castShadow />
          </>
        );
      case "b":
        return (
          <>
            <mesh geometry={geoms.bodies.b} material={material} castShadow />
            <mesh geometry={geoms.sphere} material={material} position={[0, 0.8, 0]} scale={[0.15, 0.24, 0.15]} castShadow />
            <mesh geometry={geoms.sphere} material={material} position={[0, 1.04, 0]} scale={0.045} />
          </>
        );
      case "q":
        return (
          <>
            <mesh geometry={geoms.bodies.q} material={material} castShadow />
            <mesh geometry={geoms.torus} material={material} position={[0, 0.9, 0]} rotation={[Math.PI / 2, 0, 0]} scale={0.24} castShadow />
            <mesh geometry={geoms.sphere} material={material} position={[0, 1.02, 0]} scale={0.08} />
          </>
        );
      default:
        return (
          <>
            <mesh geometry={geoms.bodies.k} material={material} castShadow />
            <mesh geometry={geoms.box} material={material} position={[0, 1.08, 0]} scale={[0.07, 0.32, 0.07]} castShadow />
            <mesh geometry={geoms.box} material={material} position={[0, 1.13, 0]} scale={[0.24, 0.07, 0.07]} castShadow />
          </>
        );
    }
  })();

  return (
    <group
      ref={group}
      position={start}
      rotation={[0, piece.color === "w" ? 0 : Math.PI, 0]}
      scale={1.18}
      onPointerDown={(e) => onPointerDown(piece, e)}
    >
      {body}
    </group>
  );
}
