import type { Area } from "./area";
import type { Model } from "./prepare";
import { downloadCity } from "./source";

/** One worker per square: terminating it cancels even a long triangulation. */
export async function modelFor(area: Area, signal: AbortSignal): Promise<Model> {
  const maxTrees = matchMedia("(pointer: coarse)").matches ? 1500 : 3500;
  let worker: Worker | undefined;
  try {
    worker = new Worker(new URL("./model.worker.ts", import.meta.url));
    worker.onerror = () => {
      worker?.terminate();
      worker = undefined;
    };
  } catch {
    // Some in-app browsers disallow workers.
  }
  let timer: ReturnType<typeof setTimeout> | undefined;
  let cancel: (() => void) | undefined;
  try {
    const map = await downloadCity(area, signal);
    signal.throwIfAborted();
    const fallback = async () => (await import("./prepare")).prepare(map, maxTrees, signal);
    const running = worker;
    if (!running) return fallback();
    const result = await new Promise<Model | undefined>((resolve, reject) => {
      cancel = () => reject(signal.reason);
      signal.addEventListener("abort", cancel);
      running.onmessage = ({ data }) => data.error ? reject(data.error) : resolve(data);
      running.onerror = running.onmessageerror = () => resolve(undefined);
      // A stalled worker script must not leave the page building forever.
      timer = setTimeout(() => resolve(undefined), 8000);
      running.postMessage({ map, maxTrees });
    });
    return result ?? fallback();
  } finally {
    clearTimeout(timer);
    if (cancel) signal.removeEventListener("abort", cancel);
    worker?.terminate();
  }
}
