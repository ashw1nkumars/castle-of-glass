// The browser app needs a trained network at this path (see the README).
export const MODEL_URL = "model.onnx";

export async function modelAvailable(fetcher: typeof fetch = fetch): Promise<boolean> {
  try {
    const res = await fetcher(MODEL_URL, { method: "HEAD" });
    const type = res.headers.get("content-type") ?? "";
    return res.ok && !type.includes("text/html");
  } catch {
    return false;
  }
}
