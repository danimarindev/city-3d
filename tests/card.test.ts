import { strict as assert } from "node:assert";
import { test } from "node:test";
import sharp from "sharp";
import { SIZES, type Area } from "../src/lib/city-maker/area";
import { tilePixels } from "../src/lib/city-maker/card-ink";
import { cardPath, parseCard } from "../src/lib/city-maker/card-url";
import { fetchTerrain } from "../src/lib/city-maker/elevation";

const area: Area = { name: "Machu Picchu", lat: -13.16325, lon: -72.5453, size: SIZES[0], look: "day" };

/** A tile in the Terrarium encoding, at the same height everywhere. */
const terrarium = (metres: number) => {
  const v = metres + 32768, background = { r: Math.floor(v / 256), g: Math.floor(v % 256), b: Math.round((v % 1) * 256) };
  return sharp({ create: { width: 256, height: 256, channels: 3, background } }).png().toBuffer();
};

test("the card address keeps the shared coordinates", () => {
  const file = decodeURIComponent(cardPath(area).split("/").at(-1)!);
  assert.deepEqual(parseCard(file), area);
  assert.equal(parseCard(file.replace("-13.16325", "-13.1633")), undefined);
});

test("the server decodes elevation without changing its colour channels", async () => {
  const rgba = await tilePixels(new Uint8Array(await terrarium(2430.5)), 256);
  assert.equal(rgba.length, 256 * 256 * 4);
  assert.equal(rgba[0] * 256 + rgba[1] + rgba[2] / 256 - 32768, 2430.5);
  await assert.rejects(tilePixels(new Uint8Array(await terrarium(0)), 128));
});

test("a missing tile gives flat ground, and a later visit gets the terrain", async () => {
  const real = globalThis.fetch, png = new Uint8Array(await terrarium(2430.5));
  try {
    globalThis.fetch = (async () => new Response(null, { status: 503 })) as unknown as typeof fetch;
    assert.equal(await fetchTerrain(area, 8, AbortSignal.timeout(3000), tilePixels), undefined);
    globalThis.fetch = (async () => new Response(png)) as unknown as typeof fetch;
    assert.equal((await fetchTerrain(area, 8, AbortSignal.timeout(3000), tilePixels))?.minElevation, 2430.5);
  } finally {
    globalThis.fetch = real;
  }
});
