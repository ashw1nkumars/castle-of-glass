import type { Square } from "chess.js";
import { useEffect, useMemo, type RefObject } from "react";
import * as THREE from "three";
import type { RankedMove } from "../chess/policy";
import { squareIndex } from "../chess/encoding";
import { token } from "../tokens";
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

export interface LabelTarget {
  point: THREE.Vector3;
  text: string;
}

/** Publishes where the top arrow's label belongs; the scene projects it to the screen each frame. */
function LabelAnchor({ targetRef, x, y, z, text }: { targetRef: RefObject<LabelTarget | null>; x: number; y: number; z: number; text: string }) {
  useEffect(() => {
    targetRef.current = { point: new THREE.Vector3(x, y, z), text };
    return () => {
      targetRef.current = null;
    };
  }, [targetRef, x, y, z, text]);
  return null;
}

function Arrow({ move, rank, color, target }: { move: RankedMove; rank: number; color: string; target: RefObject<LabelTarget | null> }) {
  const [x1, z1] = squareXZ(move.from);
  const [x2, z2] = squareXZ(move.to);
  const dx = x2 - x1;
  const dz = z2 - z1;
  const dist = Math.hypot(dx, dz);
  const length = dist - 0.12;
  const width = 0.04 + 0.17 * Math.sqrt(move.prob);
  const geometry = useMemo(() => new THREE.ShapeGeometry(arrowShape(length, width)), [length, width]);
  const halo = useMemo(() => new THREE.ShapeGeometry(arrowShape(length + 0.06, width + 0.16)), [length, width]);
  const start = 0.2; // begin inside the source square, away from the piece centre
  const ux = dx / dist;
  const uz = dz / dist;
  const y = 0.06 + rank * 0.002;
  const rotation: [number, number, number] = [-Math.PI / 2, 0, Math.atan2(-dz, dx)];
  const strength = Math.min(1, 0.45 + move.prob * 1.6);
  return (
    <group>
      <mesh geometry={halo} position={[x1 + ux * (start - 0.03), y - 0.001, z1 + uz * (start - 0.03)]} rotation={rotation} renderOrder={9 - rank}>
        <meshBasicMaterial color={color} transparent opacity={0.28 * strength} depthWrite={false} blending={THREE.AdditiveBlending} side={THREE.DoubleSide} toneMapped={false} />
      </mesh>
      <mesh geometry={geometry} position={[x1 + ux * start, y, z1 + uz * start]} rotation={rotation} renderOrder={10 - rank}>
        <meshBasicMaterial color={color} transparent opacity={strength} depthWrite={false} side={THREE.DoubleSide} toneMapped={false} />
      </mesh>
      {rank === 0 && <LabelAnchor targetRef={target} x={x1 + ux * (start + length)} y={0.12} z={z1 + uz * (start + length)} text={`${Math.round(move.prob * 100)}%`} />}
    </group>
  );
}

export function Arrows({ moves, target }: { moves: RankedMove[]; target: RefObject<LabelTarget | null> }) {
  const ice = useMemo(() => token("--accent"), []);
  return (
    <>
      {moves.map((m, i) => (
        <Arrow key={`${m.from}${m.to}`} move={m} rank={i} color={ice} target={target} />
      ))}
    </>
  );
}

const GLOW_VERT = `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

// Light pooling on the square: bright in the middle, fading before the edge so the outline stays visible.
const POOL_FRAG = `
uniform vec3 uColor;
uniform float uV;
varying vec2 vUv;
void main() {
  vec2 p = vUv - 0.5;
  float core = smoothstep(0.62, 0.0, length(p) * 1.6);
  float edge = 1.0 - smoothstep(0.34, 0.47, max(abs(p.x), abs(p.y)));
  float a = uV * (0.7 * core + 0.12) * edge;
  gl_FragColor = vec4(uColor * a * 1.4, a);
}`;

// A short column of light rising from the square, strongest at the floor.
const COLUMN_FRAG = `
uniform vec3 uColor;
uniform float uV;
varying vec2 vUv;
void main() {
  float a = pow(1.0 - vUv.y, 1.8) * uV * 0.3;
  gl_FragColor = vec4(uColor * a * 1.6, a);
}`;

function GlowSquare({ sq, v, color }: { sq: Square; v: number; color: THREE.Color }) {
  const uniforms = useMemo(() => ({ uColor: { value: color }, uV: { value: v } }), [color, v]);
  const [x, z] = squareXZ(sq);
  const h = 0.25 + 0.85 * v;
  const common = { vertexShader: GLOW_VERT, uniforms, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false };
  return (
    <>
      <mesh position={[x, 0.045, z]} rotation={[-Math.PI / 2, 0, 0]} renderOrder={5}>
        <planeGeometry args={[0.98, 0.98]} />
        <shaderMaterial {...common} fragmentShader={POOL_FRAG} />
      </mesh>
      {v > 0.3 && (
        <mesh position={[x, 0.045 + h / 2, z]} rotation={[0, Math.PI / 4, 0]} renderOrder={5}>
          <cylinderGeometry args={[0.3, 0.3, h, 4, 1, true]} />
          <shaderMaterial {...common} fragmentShader={COLUMN_FRAG} />
        </mesh>
      )}
    </>
  );
}

function queryPosition(query: Square): [number, number, number] {
  const [x, z] = squareXZ(query);
  return [x, 0.05, z];
}

/** `values` are normalised 0..1, indexed a1..h8. */
export function AttentionHeat({ values, query }: { values: Float32Array; query: Square | null }) {
  const ice = useMemo(() => new THREE.Color(token("--accent")), []);
  return (
    <>
      {ALL_SQUARES.map((sq) => {
        const v = values[squareIndex(sq)];
        if (v < 0.1) return null;
        return <GlowSquare key={sq} sq={sq} v={Math.pow(v, 1.3)} color={ice} />;
      })}
      {query && (
        <mesh position={queryPosition(query)} rotation={[-Math.PI / 2, 0, 0]} renderOrder={6}>
          <ringGeometry args={[0.4, 0.45, 4, 1, Math.PI / 4]} />
          <meshBasicMaterial color={ice} transparent opacity={0.9} depthWrite={false} toneMapped={false} />
        </mesh>
      )}
    </>
  );
}
