import { CITY_RESOURCES } from "@/lib/city-path";
import type { Area } from "@/lib/city-maker/area";
import { renderCard } from "@/lib/city-maker/card";
import { parseCard } from "@/lib/city-maker/card-url";
import { landmarkFile, tileFile } from "@/lib/city-maker/landmark-files";
import { loadCity } from "@/lib/city-maker/tiles";

/** Pictures kept in memory, at some 150 kB each. */
const KEPT = 200;
/** Cards that may wait for their turn. They are drawn one at a time. */
const WAITING = 30;
const TILES_MS = 5000;
/** X does not wait much longer for a picture. */
const PATIENCE_MS = 8000;

const done = new Map<string, Buffer>();
const working = new Map<string, Promise<Buffer>>();
const queue: (() => void)[] = [];
let busy = false;

function late(ms: number, what: string) {
  return new Promise<never>((_, reject) => {
    setTimeout(() => reject(new Error(`${what} took too long`)), ms).unref();
  });
}

async function draw(area: Area) {
  if (busy) {
    if (queue.length >= WAITING) throw new Error("Too many cards are waiting");
    // Whoever finishes hands its turn over, so `busy` stays true.
    await new Promise<void>((turn) => queue.push(turn));
  }
  busy = true;
  try {
    // The race also covers what the signal does not reach.
    const city = await Promise.race([loadCity(area, AbortSignal.timeout(TILES_MS), landmarkFile, tileFile), late(TILES_MS, "Map data")]);
    return await renderCard(city, area);
  } finally {
    const next = queue.shift();
    if (next) next();
    else busy = false;
  }
}

function card(file: string, area: Area): Promise<Buffer> {
  const ready = done.get(file);
  if (ready) {
    // Back to the end: the first one is always the least used.
    done.delete(file);
    done.set(file, ready);
    return Promise.resolve(ready);
  }
  const started = working.get(file);
  if (started) return started;
  const job = draw(area)
    .then((jpg) => {
      done.set(file, jpg);
      if (done.size > KEPT) done.delete(done.keys().next().value!);
      return jpg;
    })
    .finally(() => working.delete(file));
  working.set(file, job);
  return job;
}

export async function GET(request: Request, { params }: { params: Promise<{ file: string }> }) {
  const file = decode((await params).file);
  const area = parseCard(file);
  if (!area || new URL(request.url).search) {
    return new Response("Not found", { status: 404, headers: { "Cache-Control": "public, max-age=3600" } });
  }
  try {
    const jpg = await Promise.race([card(file, area), late(PATIENCE_MS, "The card")]);
    return new Response(new Uint8Array(jpg), {
      headers: {
        "Content-Type": "image/jpeg",
        "Content-Length": `${jpg.length}`,
        "Cache-Control": "public, max-age=86400, s-maxage=2592000",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    console.error(`City card ${encodeURIComponent(file)}: ${error instanceof Error ? error.message : error}`);
    return new Response(null, { status: 302, headers: { Location: `${CITY_RESOURCES}/city.jpg`, "Cache-Control": "no-store" } });
  }
}

function decode(file: string) {
  try {
    return decodeURIComponent(file);
  } catch {
    return file;
  }
}
