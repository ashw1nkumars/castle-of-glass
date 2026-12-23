import { useMemo } from "react";
import * as THREE from "three";
import type { PieceType } from "../game";

type Profile = [number, number][];

const PROFILES: Record<Exclude<PieceType, "n">, Profile> = {
  p: [[0, 0], [0.3, 0], [0.31, 0.05], [0.27, 0.1], [0.17, 0.17], [0.12, 0.3], [0.15, 0.38], [0.2, 0.4], [0.2, 0.43], [0.12, 0.46], [0, 0.46]],
  r: [[0, 0], [0.33, 0], [0.34, 0.06], [0.28, 0.13], [0.21, 0.22], [0.2, 0.55], [0.27, 0.6], [0.28, 0.68], [0.28, 0.74], [0, 0.74]],
  b: [[0, 0], [0.31, 0], [0.32, 0.06], [0.26, 0.12], [0.17, 0.2], [0.11, 0.45], [0.17, 0.52], [0.17, 0.58], [0.1, 0.6], [0, 0.6]],
  q: [[0, 0], [0.34, 0], [0.35, 0.06], [0.29, 0.13], [0.19, 0.22], [0.13, 0.55], [0.2, 0.65], [0.27, 0.8], [0.25, 0.86], [0.15, 0.86], [0, 0.82]],
  k: [[0, 0], [0.35, 0], [0.36, 0.06], [0.3, 0.13], [0.2, 0.22], [0.14, 0.6], [0.22, 0.7], [0.26, 0.82], [0.2, 0.9], [0, 0.9]],
};

const lathe = (profile: Profile) =>
  new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), 40);

function knightHead(): THREE.BufferGeometry {
  const s = new THREE.Shape();
  const pts: [number, number][] = [
    [-0.2, 0.18], [-0.24, 0.5], [-0.17, 0.82], [-0.06, 0.96], [0.02, 0.88], [0.1, 0.9],
    [0.15, 0.78], [0.3, 0.55], [0.31, 0.45], [0.2, 0.42], [0.1, 0.44], [0.06, 0.34], [0.2, 0.18],
  ];
  s.moveTo(...pts[0]);
  pts.slice(1).forEach((p) => s.lineTo(...p));
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.2, bevelEnabled: true, bevelSize: 0.05, bevelThickness: 0.05, bevelSegments: 3 });
  g.translate(0, 0, -0.1);
  return g;
}

export interface PieceGeoms {
  bodies: Record<Exclude<PieceType, "n">, THREE.BufferGeometry>;
  knightBase: THREE.BufferGeometry;
  knightHead: THREE.BufferGeometry;
  sphere: THREE.SphereGeometry;
  torus: THREE.TorusGeometry;
  box: THREE.BoxGeometry;
}

export function usePieceGeometry(): PieceGeoms {
  return useMemo(
    () => ({
      bodies: { p: lathe(PROFILES.p), r: lathe(PROFILES.r), b: lathe(PROFILES.b), q: lathe(PROFILES.q), k: lathe(PROFILES.k) },
      knightBase: lathe([[0, 0], [0.33, 0], [0.34, 0.06], [0.28, 0.12], [0.24, 0.2], [0, 0.2]]),
      knightHead: knightHead(),
      sphere: new THREE.SphereGeometry(1, 28, 20),
      torus: new THREE.TorusGeometry(1, 0.2, 12, 36),
      box: new THREE.BoxGeometry(1, 1, 1),
    }),
    [],
  );
}
