import type { ThreeEvent } from "@react-three/fiber";
import { useMemo } from "react";
import * as THREE from "three";
import type { Square } from "chess.js";
import { ALL_SQUARES, FILES, squareXZ } from "./coords";

const LIGHT = "#3a4560";
const DARK = "#171c2a";

function labelTexture(text: string): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 64;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#8d98b3";
  ctx.font = "600 38px ui-sans-serif, system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, 32, 34);
  const tex = new THREE.CanvasTexture(canvas);
  tex.anisotropy = 4;
  return tex;
}

export interface Highlights {
  selected: Square | null;
  targets: Map<Square, boolean>; // square -> is capture
  lastMove: [Square, Square] | null;
  check: Square | null;
}

interface Props {
  highlights: Highlights;
  onSquareDown: (sq: Square, e: ThreeEvent<PointerEvent>) => void;
  onSquareHover?: (sq: Square) => void;
  flipped: boolean;
}

export function Board({ highlights, onSquareDown, onSquareHover, flipped }: Props) {
  const labels = useMemo(() => {
    const items: { text: string; pos: [number, number, number]; flat: [number, number, number] }[] = [];
    for (let i = 0; i < 8; i++) {
      items.push({ text: FILES[i], pos: [i - 3.5, 0.01, flipped ? -4.35 : 4.35], flat: [-Math.PI / 2, 0, flipped ? Math.PI : 0] });
      items.push({ text: String(i + 1), pos: [flipped ? 4.35 : -4.35, 0.01, 3.5 - i], flat: [-Math.PI / 2, 0, flipped ? Math.PI : 0] });
    }
    return items.map((l) => ({ ...l, tex: labelTexture(l.text) }));
  }, [flipped]);

  return (
    <group>
      <mesh position={[0, -0.32, 0]} receiveShadow>
        <boxGeometry args={[9.3, 0.5, 9.3]} />
        <meshStandardMaterial color="#10141f" roughness={0.35} metalness={0.6} />
      </mesh>
      <mesh position={[0, -0.06, 0]}>
        <boxGeometry args={[8.12, 0.1, 8.12]} />
        <meshStandardMaterial color="#7fd4ff" emissive="#7fd4ff" emissiveIntensity={0.35} />
      </mesh>
      {ALL_SQUARES.map((sq) => {
        const [x, z] = squareXZ(sq);
        const light = (FILES.indexOf(sq[0]) + Number(sq[1])) % 2 === 1;
        return (
          <mesh key={sq} position={[x, -0.03, z]} receiveShadow onPointerDown={(e) => onSquareDown(sq, e)} onPointerOver={() => onSquareHover?.(sq)}>
            <boxGeometry args={[0.98, 0.12, 0.98]} />
            <meshPhysicalMaterial color={light ? LIGHT : DARK} roughness={0.25} metalness={0.1} clearcoat={0.8} clearcoatRoughness={0.2} />
          </mesh>
        );
      })}
      <Marks highlights={highlights} />
      {labels.map((l) => (
        <mesh key={l.text + l.pos.join()} position={l.pos} rotation={l.flat}>
          <planeGeometry args={[0.5, 0.5]} />
          <meshBasicMaterial map={l.tex} transparent />
        </mesh>
      ))}
    </group>
  );
}

function Plane({ sq, color, opacity, y = 0.032 }: { sq: Square; color: string; opacity: number; y?: number }) {
  const [x, z] = squareXZ(sq);
  return (
    <mesh position={[x, y, z]} rotation={[-Math.PI / 2, 0, 0]}>
      <planeGeometry args={[0.98, 0.98]} />
      <meshBasicMaterial color={color} transparent opacity={opacity} depthWrite={false} />
    </mesh>
  );
}

function Marks({ highlights }: { highlights: Highlights }) {
  const { selected, targets, lastMove, check } = highlights;
  return (
    <>
      {lastMove?.map((sq) => <Plane key={`l${sq}`} sq={sq} color="#f4c065" opacity={0.28} />)}
      {check && <Plane sq={check} color="#ff4d5e" opacity={0.55} y={0.034} />}
      {selected && <Plane sq={selected} color="#7fd4ff" opacity={0.45} y={0.036} />}
      {[...targets].map(([sq, capture]) => {
        const [x, z] = squareXZ(sq);
        return (
          <mesh key={`t${sq}`} position={[x, 0.04, z]} rotation={[-Math.PI / 2, 0, 0]}>
            {capture ? <ringGeometry args={[0.36, 0.45, 40]} /> : <circleGeometry args={[0.13, 28]} />}
            <meshBasicMaterial color="#7fd4ff" transparent opacity={capture ? 0.9 : 0.75} depthWrite={false} />
          </mesh>
        );
      })}
    </>
  );
}
