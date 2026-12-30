const DURATION = 10_000;
const FRAME_RATE = 30;
/** Browsers default to a few megabits, which smears windows and streets as the camera moves. */
const BITS_PER_SECOND = 12_000_000;

/** The largest frame of H.264 level 5.1, in blocks of 16 pixels: 4096 x 2304. Encoders refuse more. */
const H264_BLOCKS = 36_864;

/** From the most to the least widely playable. A plain MP4 can hold VP9, which opens in fewer places than H.264. */
const H264 = ["video/mp4;codecs=avc1.640033", "video/mp4;codecs=avc1"];
const FORMATS = [
  "video/mp4",
  "video/webm;codecs=vp9",
  "video/webm;codecs=vp8",
  "video/webm",
];

function formatFor({ width, height }: HTMLCanvasElement): string | undefined {
  if (typeof MediaRecorder === "undefined") return;
  const small = Math.ceil(width / 16) * Math.ceil(height / 16) <= H264_BLOCKS;
  return [...(small ? H264 : []), ...FORMATS].find((format) => MediaRecorder.isTypeSupported(format));
}

/**
 * Records what the canvas shows for ten seconds, without sound. The canvas has to keep painting
 * and keep its size: a new size halfway breaks the file, so it rejects.
 * The type of the file is `video/mp4` or `video/webm`, whichever the browser can write.
 * Rejects with the reason of `signal` when it aborts, and lets go of the canvas in every case.
 */
export async function recordVideo(canvas: HTMLCanvasElement, signal: AbortSignal): Promise<Blob> {
  signal.throwIfAborted();
  const mimeType = typeof canvas.captureStream === "function" ? formatFor(canvas) : undefined;
  if (!mimeType) throw new Error("This browser cannot record video");

  const { width, height } = canvas;
  const stream = canvas.captureStream(FRAME_RATE);
  let recorder: MediaRecorder | undefined, timer: ReturnType<typeof setTimeout> | undefined;
  let abort: (() => void) | undefined, resized: MutationObserver | undefined;
  try {
    const active = (recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: BITS_PER_SECOND }));
    return await new Promise<Blob>((resolve, reject) => {
      const parts: Blob[] = [];
      let complete = false;
      abort = () => reject(signal.reason);
      signal.addEventListener("abort", abort, { once: true });
      resized = new MutationObserver(() => {
        if (canvas.width !== width || canvas.height !== height) reject(new Error("The canvas changed size during the recording"));
      });
      resized.observe(canvas, { attributeFilter: ["width", "height"] });
      active.ondataavailable = ({ data }) => {
        if (data.size) parts.push(data);
      };
      active.onerror = (event) => reject((event as ErrorEvent).error ?? new Error("The browser could not record the video"));
      active.onstop = () => {
        // The browser also stops by itself, when the canvas gives no more frames. That video is cut short.
        if (!complete || !parts.length) return reject(new Error("The browser could not record the video"));
        resolve(new Blob(parts, { type: (active.mimeType || mimeType).split(";")[0] }));
      };
      active.start();
      timer = setTimeout(() => {
        complete = true;
        if (active.state !== "inactive") active.stop();
      }, DURATION);
    });
  } finally {
    clearTimeout(timer);
    resized?.disconnect();
    if (abort) signal.removeEventListener("abort", abort);
    if (recorder) {
      recorder.ondataavailable = recorder.onerror = recorder.onstop = null;
      if (recorder.state !== "inactive") recorder.stop();
    }
    for (const track of stream.getTracks()) track.stop();
  }
}
