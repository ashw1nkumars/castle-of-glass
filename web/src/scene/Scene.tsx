import { Canvas, type ThreeEvent } from "@react-three/fiber";
import { ContactShadows, Environment, Lightformer, OrbitControls } from "@react-three/drei";
import type { Square } from "chess.js";
import { useCallback, useEffect, useRef, useState } from "react";
import * as THREE from "three";
import type { PieceState } from "../game";
import { Board, type Highlights } from "./Board";
import { Piece } from "./Piece";
import { squareAt } from "./coords";

interface Props {
  pieces: PieceState[];
  highlights: Highlights;
  flipped: boolean;
  onSquare: (sq: Square) => void;
  onHover?: (sq: Square) => void;
  onPieceDown: (piece: PieceState) => boolean; // true when the piece can be dragged
  onDrop: (from: Square, to: Square) => void;
  children?: React.ReactNode;
}

interface Drag {
  id: string;
  from: Square;
  position: THREE.Vector3;
}

export function Scene({ pieces, highlights, flipped, onSquare, onHover, onPieceDown, onDrop, children }: Props) {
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

  return (
    <Canvas
      shadows
      camera={{ position: [0, 12.5, flipped ? -12.5 : 12.5], fov: 30, near: 0.1, far: 80 }}
      gl={{ antialias: true }}
      dpr={[1, 2]}
    >
      <color attach="background" args={["#07090f"]} />
      <fog attach="fog" args={["#07090f", 18, 38]} />
      <ambientLight intensity={0.25} />
      <directionalLight position={[5, 10, 4]} intensity={1.4} castShadow shadow-mapSize={[2048, 2048]} shadow-camera-left={-6} shadow-camera-right={6} shadow-camera-top={6} shadow-camera-bottom={-6} />
      <Environment resolution={256}>
        <Lightformer form="rect" intensity={3} position={[0, 6, 0]} scale={[10, 10, 1]} rotation-x={Math.PI / 2} />
        <Lightformer form="rect" intensity={2} position={[-6, 3, 2]} scale={[6, 4, 1]} rotation-y={Math.PI / 2} color="#7fd4ff" />
        <Lightformer form="rect" intensity={1.5} position={[6, 2, -3]} scale={[6, 4, 1]} rotation-y={-Math.PI / 2} color="#b79cff" />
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
        maxDistance={26}
        maxPolarAngle={Math.PI / 2.2}
        target={[0, 0, 0]}
      />
    </Canvas>
  );
}
