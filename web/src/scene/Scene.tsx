import { Canvas, useFrame, useThree, type ThreeEvent } from "@react-three/fiber";
import { ContactShadows, Environment, Lightformer, OrbitControls } from "@react-three/drei";
import type { Square } from "chess.js";
import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from "react";
import * as THREE from "three";
import type { PieceState } from "../game";
import { Board, type Highlights } from "./Board";
import type { LabelTarget } from "./Overlays";
import { Piece } from "./Piece";
import { token } from "../tokens";
import { squareAt } from "./coords";

interface Props {
  pieces: PieceState[];
  highlights: Highlights;
  flipped: boolean;
  mobile: boolean;
  onBounds: (b: BoardBounds) => void;
  labelTarget: RefObject<LabelTarget | null>;
  onSquare: (sq: Square) => void;
  onHover?: (sq: Square) => void;
  onPieceDown: (piece: PieceState) => boolean; // true when the piece can be dragged
  onDrop: (from: Square, to: Square) => void;
  children?: React.ReactNode;
}

export interface BoardBounds {
  right: number;
  top: number;
  height: number;
}

const ELEVATION_DESKTOP = (38 * Math.PI) / 180;
const ELEVATION_MOBILE = (64 * Math.PI) / 180;
const FOV = 30;

/** Place the camera so the board fits the free width between the panels (or the screen on mobile). */
function FitCamera({ flipped, mobile }: { flipped: boolean; mobile: boolean }) {
  const camera = useThree((s) => s.camera);
  const size = useThree((s) => s.size);
  useEffect(() => {
    const aspect = size.width / size.height;
    const reserve = mobile ? 24 : 2 * (Number.parseFloat(token("--fit-reserve")) || 320);
    const usable = Math.max(120, size.width - reserve);
    const unitsPerDist = 2 * Math.tan((FOV * Math.PI) / 360) * aspect; // visible width per unit distance
    const need = ((mobile ? 10.2 : 11.5) * size.width) / usable / unitsPerDist;
    const distance = Math.min(mobile ? 28 : 36, Math.max(mobile ? 14 : 17, need));
    const sign = flipped ? -1 : 1;
    const ELEVATION = mobile ? ELEVATION_MOBILE : ELEVATION_DESKTOP;
    camera.position.set(0, Math.sin(ELEVATION) * distance, sign * Math.cos(ELEVATION) * distance);
    camera.lookAt(0, 0, 0);
  }, [camera, size.width, size.height, flipped, mobile]);
  return null;
}

/** Report where the board lands on screen so the HTML win tube can sit beside it. */
function BoardProjector({ onBounds }: { onBounds: (b: BoardBounds) => void }) {
  const camera = useThree((s) => s.camera);
  const size = useThree((s) => s.size);
  const last = useRef({ right: 0, top: 0, height: 0 });
  const v = useMemo(() => new THREE.Vector3(), []);
  useFrame(() => {
    let right = -Infinity;
    let top = Infinity;
    let bottom = -Infinity;
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        for (const [half, y] of [[4.65, -0.57], [4.06, 0]] as const) {
          v.set(sx * half, y, sz * half).project(camera);
          const px = ((v.x + 1) / 2) * size.width + size.left;
          const py = ((1 - v.y) / 2) * size.height + size.top;
          if (half > 4.1) right = Math.max(right, px);
          else {
            top = Math.min(top, py);
            bottom = Math.max(bottom, py);
          }
        }
      }
    }
    const next = { right: Math.round(right), top: Math.round(top), height: Math.round(bottom - top) };
    const l = last.current;
    if (Math.abs(next.right - l.right) + Math.abs(next.top - l.top) + Math.abs(next.height - l.height) > 1) {
      last.current = next;
      onBounds(next);
    }
  });
  return null;
}

/** Place the top arrow's probability label (a plain DOM element) at the arrow head. */
function LabelProjector({ target }: { target: RefObject<LabelTarget | null> }) {
  const camera = useThree((s) => s.camera);
  const size = useThree((s) => s.size);
  const host = useThree((s) => s.gl.domElement.parentElement);
  const node = useRef<HTMLDivElement | null>(null);
  const v = useMemo(() => new THREE.Vector3(), []);
  useEffect(() => {
    const el = document.createElement("div");
    el.className = "arrow-label";
    el.setAttribute("aria-hidden", "true");
    host?.appendChild(el);
    node.current = el;
    return () => {
      el.remove();
      node.current = null;
    };
  }, [host]);
  useFrame(() => {
    const el = node.current;
    if (!el) return;
    const t = target.current;
    if (!t) {
      el.style.opacity = "0";
      return;
    }
    v.copy(t.point).project(camera);
    const x = ((v.x + 1) / 2) * size.width;
    const y = ((1 - v.y) / 2) * size.height;
    if (el.textContent !== t.text) el.textContent = t.text;
    el.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) translate(8px, -22px)`;
    el.style.opacity = "1";
  });
  return null;
}

interface Drag {
  id: string;
  from: Square;
  position: THREE.Vector3;
}

export function Scene({ pieces, highlights, flipped, mobile, onBounds, labelTarget, onSquare, onHover, onPieceDown, onDrop, children }: Props) {
  const [drag, setDrag] = useState<Drag | null>(null);
  const controls = useRef<{ enabled: boolean } | null>(null);
  const moved = useRef(false);

  const endDrag = useCallback(() => {
    setDrag(null);
    if (controls.current) controls.current.enabled = true;
  }, []);

  useEffect(() => {
    window.addEventListener("pointerup", endDrag);
    return () => window.removeEventListener("pointerup", endDrag);
  }, [endDrag]);

  const pieceDown = (piece: PieceState, e: ThreeEvent<PointerEvent>) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    if (!onPieceDown(piece)) return;
    if (controls.current) controls.current.enabled = false;
    moved.current = false;
    setDrag({ id: piece.id, from: piece.square, position: new THREE.Vector3(e.point.x, 0, e.point.z) });
  };

  const squareDown = (sq: Square, e: ThreeEvent<PointerEvent>) => {
    if (e.button !== 0) return;
    onSquare(sq);
  };

  const ice = useMemo(() => token("--accent"), []);
  return (
    <Canvas
      shadows
      camera={{ position: [0, 11, 14], fov: FOV, near: 0.1, far: 80 }}
      gl={{ antialias: true, alpha: true }}
      dpr={[1, 2]}
      frameloop="always"
    >
      <FitCamera flipped={flipped} mobile={mobile} />
      <BoardProjector onBounds={onBounds} />
      <LabelProjector target={labelTarget} />
      <ambientLight intensity={0.25} />
      <directionalLight position={[5, 10, 4]} intensity={1.4} castShadow shadow-mapSize={[2048, 2048]} shadow-camera-left={-6} shadow-camera-right={6} shadow-camera-top={6} shadow-camera-bottom={-6} />
      <Environment resolution={256}>
        <Lightformer form="rect" intensity={3} position={[0, 6, 0]} scale={[10, 10, 1]} rotation-x={Math.PI / 2} />
        <Lightformer form="rect" intensity={1.6} position={[-6, 3, 2]} scale={[6, 4, 1]} rotation-y={Math.PI / 2} color={ice} />
        <Lightformer form="rect" intensity={1.6} position={[6, 2, -3]} scale={[6, 4, 1]} rotation-y={-Math.PI / 2} color={ice} />
      </Environment>

      <Board highlights={highlights} onSquareDown={squareDown} onSquareHover={onHover} flipped={flipped} />
      {pieces.map((p) => (
        <Piece key={p.id} piece={p} dragPosition={drag?.id === p.id ? drag.position : null} onPointerDown={pieceDown} />
      ))}
      {children}
      <ContactShadows position={[0, 0.001, 0]} opacity={0.5} scale={11} blur={2.2} far={2.2} />

      {drag && (
        <mesh
          rotation={[-Math.PI / 2, 0, 0]}
          position={[0, 0.02, 0]}
          onPointerMove={(e) => {
            moved.current = true;
            setDrag((d) => (d ? { ...d, position: new THREE.Vector3(e.point.x, 0, e.point.z) } : d));
          }}
          onPointerUp={(e) => {
            const to = squareAt(e.point.x, e.point.z);
            if (to && to !== drag.from && moved.current) onDrop(drag.from, to);
            else if (to === drag.from) onSquare(to);
            endDrag();
          }}
        >
          <planeGeometry args={[40, 40]} />
          <meshBasicMaterial transparent opacity={0} depthWrite={false} />
        </mesh>
      )}
      <OrbitControls
        ref={controls as never}
        enablePan={false}
        minDistance={9}
        maxDistance={40}
        maxPolarAngle={Math.PI / 2.2}
        target={[0, mobile ? 0 : -0.35, 0]}
      />
    </Canvas>
  );
}
