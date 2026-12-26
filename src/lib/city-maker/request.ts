export class ResponseError extends Error {
  constructor(url: string, readonly status: number) {
    super(`${url} answered ${status}`);
  }
}

/**
 * Downloads a file, giving up when nothing arrives for `wait` milliseconds. In-app browsers can
 * leave a request hanging for ever, but a big file on a slow phone must be let to finish.
 */
export async function fetchWithin(url: string, wait: number, signal?: AbortSignal): Promise<Uint8Array<ArrayBuffer>> {
  signal?.throwIfAborted();
  const control = new AbortController();
  const stop = () => control.abort(signal?.reason);
  signal?.addEventListener("abort", stop);
  let timer: ReturnType<typeof setTimeout> | undefined;
  const rearm = () => {
    clearTimeout(timer);
    timer = setTimeout(() => control.abort(new Error(`No answer from ${new URL(url, "http://here").host}`)), wait);
  };
  try {
    rearm();
    const res = await fetch(url, { signal: control.signal });
    if (!res.ok) throw new ResponseError(res.url, res.status);
    if (!res.body) return new Uint8Array(await res.arrayBuffer());
    const parts: Uint8Array[] = [];
    const reader = res.body.getReader();
    for (let step = await reader.read(); !step.done; step = await reader.read()) {
      rearm();
      parts.push(step.value);
    }
    const all = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
    let at = 0;
    for (const part of parts) {
      all.set(part, at);
      at += part.length;
    }
    return all;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", stop);
  }
}
