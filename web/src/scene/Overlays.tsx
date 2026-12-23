import type { Square } from "chess.js";
import { useMemo } from "react";
import * as THREE from "three";
import type { RankedMove } from "../chess/policy";
import { squareIndex } from "../chess/encoding";
import { ALL_SQUARES, squareXZ } from "./coords";

export function arrowShape(length: number, width: number): THREE.Shape {
  const head = Math.min(0.42, length * 0.45);
  const headWidth = Math.max(0.3, width * 2.2);
  const s = new THREE.Shape();
  s.moveTo(0, -width / 2);
  s.lineTo(length - head, -width / 2);
  s.lineTo(length - head, -headWidth / 2);
  s.lineTo(length, 0);
  s.lineTo(length - head, headWidth / 2);
  s.lineTo(length - head, width / 2);
  s.lineTo(0, width / 2);
  s.closePath();
  return s;
}

function Arrow({ move, rank }: { move: RankedMove; rank: number }) {
  const [x1, z1] = squareXZ(move.from);
  const [x2, z2] = squareXZ(move.to);
  const dx = x2 - x1;
  const dz = z2 - z1;
  const length = Math.hypot(dx, dz) - 0.12;
  const width = 0.045 + 0.2 * Math.sqrt(move.prob);
  const geometry = useMemo(() => new THREE.ShapeGeometry(arrowShape(length, width)), [length, width]);
  const start = 0.2; // begin inside the source square, away from the piece centre
  const ux = dx / Math.hypot(dx, dz);
  const uz = dz / Math.hypot(dx, dz);
  return (
    <mesh
      geometry={geometry}
      position={[x1 + ux * start, 0.06 + rank * 0.002, z1 + uz * start]}
      rotation={[-Math.PI / 2, 0, Math.atan2(-dz, dx)]}
      renderOrder={10 - rank}
    >
      <meshBasicMaterial
        color={rank === 0 ? "#7fd4ff" : "#c3a6ff"}
        transparent
        opacity={Math.min(1, 0.55 + move.prob * 1.4)}
        depthWrite={false}
        side={THREE.DoubleSide}
      />
    </mesh>
  );
}

export function Arrows({ moves }: { moves: RankedMove[] }) {
  return (
    <>
      {moves.map((m, i) => (
        <Arrow key={`${m.from}${m.to}`} move={m} rank={i} />
      ))}
    </>
  );
}

const RAMP = [
  new THREE.Color("#2b1f6b"),
  new THREE.Color("#7a3fc7"),
  new THREE.Color("#ff6f91"),
  new THREE.Color("#ffd166"),
];

export function heatColor(t: number): THREE.Color {
  const x = Math.min(1, Math.max(0, t)) * (RAMP.length - 1);
  const i = Math.min(RAMP.length - 2, Math.floor(x));
  return RAMP[i].clone().lerp(RAMP[i + 1], x - i);
}

function queryPosition(query: Square): [number, number, number] {
  const [x, z] = squareXZ(query);
  return [x, 0.05, z];
}

/** `values` are normalised 0..1, indexed a1..h8. */
export function AttentionHeat({ values, query }: { values: Float32Array; query: Square | null }) {
  return (
    <>
      {ALL_SQUARES.map((sq) => {
        const v = values[squareIndex(sq)];
        if (v < 0.12) return null;
        const [x, z] = squareXZ(sq);
        return (
          <mesh key={sq} position={[x, 0.045, z]} rotation={[-Math.PI / 2, 0, 0]} renderOrder={5}>
            <planeGeometry args={[0.96, 0.96]} />
            <meshBasicMaterial color={heatColor(v)} transparent opacity={0.8 * Math.pow(v, 1.4)} depthWrite={false} />
          </mesh>
        );
      })}
      {query && (
        <mesh position={queryPosition(query)} rotation={[-Math.PI / 2, 0, 0]} renderOrder={6}>
          <ringGeometry args={[0.4, 0.47, 4, 1, Math.PI / 4]} />
          <meshBasicMaterial color="#ffffff" transparent opacity={0.9} depthWrite={false} />
        </mesh>
      )}
    </>
  );
}
