import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { gunzipSync } from "node:zlib";

/** Monuments from the disk, for the share cards: this server does not know its own address. */
export async function landmarkFile(file: string) {
  const bytes = await readFile(join(process.cwd(), "public/projects/landmarks", file));
  return new Uint8Array(file.endsWith(".bin") ? gunzipSync(bytes) : bytes);
}

/** The page and the card use the same local edition of example tiles. */
export async function tileFile(x: number, y: number, signal: AbortSignal) {
  return new Uint8Array(await readFile(join(process.cwd(), "public/projects/tiles", `${x}-${y}.pbf`), { signal }));
}
