import * as ort from "onnxruntime-web/wasm";
import { encodeFen } from "./chess/encoding";
import { MODEL_URL } from "./model";

export interface Prediction {
  policy: Float32Array; // 4096 logits in the mover's frame
  value: number; // mover's win probability
  attention: Float32Array; // [layers, heads, 64, 64], mover's frame
  layers: number;
  heads: number;
}

export interface Engine {
  predict(fen: string): Promise<Prediction>;
}

export async function loadEngine(url: string = MODEL_URL): Promise<Engine> {
  ort.env.wasm.wasmPaths = new URL(`${import.meta.env.BASE_URL}ort/`, document.baseURI).href;
  ort.env.wasm.numThreads = 1; // avoids needing cross-origin isolation for threads
  const session = await ort.InferenceSession.create(url, { executionProviders: ["wasm"] });
  return {
    async predict(fen: string): Promise<Prediction> {
      const e = encodeFen(fen);
      const out = await session.run({
        board: new ort.Tensor("int64", BigInt64Array.from(e.board, BigInt), [1, 64]),
        castle: new ort.Tensor("int64", BigInt64Array.from([BigInt(e.castle)]), [1]),
        ep: new ort.Tensor("int64", BigInt64Array.from([BigInt(e.ep)]), [1]),
      });
      const attention = out.attention;
      return {
        policy: out.policy.data as Float32Array,
        value: (out.value.data as Float32Array)[0],
        attention: attention.data as Float32Array,
        layers: attention.dims[1],
        heads: attention.dims[2],
      };
    },
  };
}
