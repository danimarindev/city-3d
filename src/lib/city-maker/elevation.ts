import { mercator, worldSide, type Area } from "./area";
import { fetchWithin } from "./request";

const EDGE = 256;
const cache = new Map<string, Float32Array>();

export type DecodeTile = (bytes: Uint8Array<ArrayBuffer>, edge: number) => Promise<Uint8Array | Uint8ClampedArray>;

const canvasPixels: DecodeTile = async (bytes) => {
  const image = await createImageBitmap(new Blob([bytes], { type: "image/png" }), { colorSpaceConversion: "none" });
  try {
    if (image.width !== EDGE || image.height !== EDGE) throw new Error("Invalid Terrarium tile");
    const canvas = typeof OffscreenCanvas === "undefined" ? document.createElement("canvas") : new OffscreenCanvas(EDGE, EDGE);
    canvas.width = canvas.height = EDGE;
    const ctx = canvas.getContext("2d", { willReadFrequently: true }) as CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
    ctx.drawImage(image, 0, 0);
    return ctx.getImageData(0, 0, EDGE, EDGE).data;
  } finally {
    image.close();
  }
};

/** One decoded tile is 256 KiB. Keep a few recent squares across worker lifetimes. */
async function tile(url: string, signal: AbortSignal, decode: DecodeTile) {
  const cached = cache.get(url);
  if (cached) return cached;
  const bytes = await fetchWithin(url, 4500, signal);
  const rgba = await decode(bytes, EDGE);
  signal.throwIfAborted();
  const metres = new Float32Array(EDGE * EDGE);
  for (let i = 0, p = 0; i < metres.length; i++, p += 4) {
    metres[i] = rgba[p] * 256 + rgba[p + 1] + rgba[p + 2] / 256 - 32768;
  }
  cache.set(url, metres);
  if (cache.size > 16) cache.delete(cache.keys().next().value!);
  return metres;
}

export type Terrain = { segments: number; heights: Float32Array<ArrayBuffer>; minElevation: number; relief: number };

/** A one-pixel Gaussian on the joined DEM, then bilinear sampling at the mesh vertices. */
export function heightfield(pixels: Float32Array, width: number, x0: number, z0: number, span: number, segments: number): Terrain {
  // Some source mosaics contain single-pixel voids hundreds of metres deep
  // (notably Manhattan). Reject isolated spikes before they affect the minimum.
  const clean = pixels.slice(), smooth = new Float32Array(pixels.length);
  const neighbours = [-width - 1, -width, -width + 1, -1, 1, width - 1, width, width + 1];
  for (let i = width + 1; i < pixels.length - width - 1; i++) {
    if (i % width === 0 || i % width === width - 1) continue;
    let above = 0, below = 0;
    for (const offset of neighbours) {
      const delta = pixels[i + offset] - pixels[i];
      if (delta > 20) above++;
      if (delta < -20) below++;
    }
    if (above >= 5 || below >= 5) clean[i] = neighbours.map((d) => pixels[i + d]).sort((a, b) => a - b)[4];
  }
  const row = (p: number) => clean[p - 1] + 2 * clean[p] + clean[p + 1];
  for (let i = width + 1; i < pixels.length - width - 1; i++) {
    smooth[i] = (row(i - width) + 2 * row(i) + row(i + width)) / 16;
  }
  const getElevation = (x: number, z: number) => {
    const col = Math.floor(x), row = Math.floor(z), i = row * width + col;
    const line = (p: number) => smooth[p] + (x - col) * (smooth[p + 1] - smooth[p]);
    return line(i) * (1 - z + row) + line(i + width) * (z - row);
  };
  const heights = new Float32Array((segments + 1) ** 2);
  let minElevation = Infinity, peak = -Infinity;
  for (let i = 0; i < heights.length; i++) {
    const x = i % (segments + 1), z = Math.floor(i / (segments + 1));
    heights[i] = getElevation(x0 + x * span / segments, z0 + z * span / segments);
    minElevation = Math.min(minElevation, heights[i]);
    peak = Math.max(peak, heights[i]);
  }
  const relief = peak - minElevation;
  const gain = relief < 0.5 ? 0 : 1 + 0.2 * Math.max(0, 1 - relief / 250);
  for (let i = 0; i < heights.length; i++) heights[i] = (heights[i] - minElevation) * gain;
  return { segments, heights, minElevation, relief: relief * gain };
}

/** The first page can start these downloads while the 3D code loads. */
export function terrainTiles(area: Area) {
  const side = worldSide(area.lat);
  let zoom = area.size >= 1600 ? 13 : 14;
  // Keep even high-latitude squares within two tiles per axis, including the filter halo.
  while (area.size * 2 ** zoom / side > 0.97) zoom--;
  const n = 2 ** zoom, span = area.size * n * EDGE / side;
  const [west, north] = mercator(area).map((v) => v * n * EDGE - 0.5 - span / 2);
  const left = Math.floor(west) - 2, top = Math.floor(north) - 2, width = Math.ceil(span) + 6;
  const tiles = [];
  for (let y = Math.floor(top / EDGE); y * EDGE < top + width; y++) {
    for (let x = Math.floor(left / EDGE); x * EDGE < left + width; x++) {
      const url = `https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${zoom}/${(x + n) % n}/${y}.png`;
      tiles.push({ url, ox: x * EDGE - left, oz: y * EDGE - top });
    }
  }
  return { tiles, width, x0: west - left, z0: north - top, span };
}

export async function fetchTerrain(area: Area, segments: number, signal: AbortSignal, decode = canvasPixels) {
  try {
    const { tiles, width, x0, z0, span } = terrainTiles(area);
    const pixels = new Float32Array(width ** 2);
    await Promise.all(tiles.map(async ({ url, ox, oz }) => {
      const values = await tile(url, signal, decode);
      const start = Math.max(0, -ox), end = Math.min(EDGE, width - ox);
      for (let row = Math.max(0, -oz); row < Math.min(EDGE, width - oz); row++) {
        pixels.set(values.subarray(row * EDGE + start, row * EDGE + end), (row + oz) * width + ox + start);
      }
    }));
    return heightfield(pixels, width, x0, z0, span, segments);
  } catch {
    // A partial map would leave a cliff at the missing tile.
    signal.throwIfAborted();
    return undefined;
  }
}
