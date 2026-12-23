// Copies the onnxruntime-web wasm runtime next to the app so it works offline.
import { cpSync, mkdirSync } from "node:fs";

const from = "node_modules/onnxruntime-web/dist";
const to = "public/ort";
mkdirSync(to, { recursive: true });
for (const f of ["ort-wasm-simd-threaded.mjs", "ort-wasm-simd-threaded.wasm"]) {
  cpSync(`${from}/${f}`, `${to}/${f}`);
}
