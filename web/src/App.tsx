import { useEffect, useState } from "react";
import { modelAvailable } from "./model";

export function App() {
  const [ready, setReady] = useState<boolean | null>(null);
  useEffect(() => {
    modelAvailable().then(setReady);
  }, []);

  return (
    <main className="shell">
      <h1>castle of glass</h1>
      {ready === false && (
        <p className="note">No trained model yet. Train one and export it to web/public/model.onnx.</p>
      )}
    </main>
  );
}
