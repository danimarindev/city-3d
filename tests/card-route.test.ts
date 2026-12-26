import assert from "node:assert/strict";
import { test } from "node:test";
import sharp from "sharp";
import { GET } from "../src/app/projects/card/[file]/route";
import { EXAMPLES, type Area } from "../src/lib/city-maker/area";
import { cardPath } from "../src/lib/city-maker/card-url";
import { withFetch } from "./fake-fetch";

const get = (path: string) =>
  GET(new Request(`https://example.com${path}`), { params: Promise.resolve({ file: path.split("?")[0].split("/").pop()! }) });
const down = () => new Response(null, { status: 429 });
const card = (area: Partial<Area>) => cardPath({ ...EXAMPLES[0], look: "day", ...area });

test("only the exact address of a card draws one", async () => {
  const good = card({});
  let asked = 0;
  for (const path of [
    `${good}?x=1`, good.replace(".jpg", ".png"), good.replace("_600_", "_601_"), good.replace("Eiffel", "%20Eiffel"),
    "/city/projects/card/..%2F..%2Fpackage.json", "/city/projects/card/%E0%A4%A", "/city/projects/card/%00.jpg",
    "/city/projects/card/4_NaN_0.00000_600_day_x.jpg", "/city/projects/card/__proto__",
  ]) {
    assert.equal((await withFetch(() => (asked++, down()), () => get(path))).status, 404, path);
  }
  assert.equal(asked, 0);
});

test("a card without elevation is a JPEG that is soon drawn again", async () => {
  const response = await withFetch(down, () => get(card({})));
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("content-type"), "image/jpeg");
  assert.equal(response.headers.get("cache-control"), "public, max-age=60");
  const { format, width, height } = await sharp(await response.arrayBuffer()).metadata();
  assert.deepEqual([format, width, height], ["jpeg", 1200, 630]);
});

test("a flood of cards gets the fallback picture instead of an endless queue", async () => {
  let release = () => {};
  const open = new Promise<void>((resolve) => (release = resolve));
  const asked: string[] = [];
  await withFetch(async (url) => {
    asked.push(url);
    await open;
    return down();
  }, async () => {
    // One is drawn and 30 wait: the rest are turned away at once.
    const all = Array.from({ length: 40 }, (_, i) => get(card({ name: "", lat: 10 + i, lon: 20 })));
    const rejected = await Promise.all(all.slice(31));
    for (const response of rejected) {
      assert.equal(response.status, 302);
      assert.equal(response.headers.get("location"), "/city/projects/city.jpg");
      assert.equal(response.headers.get("cache-control"), "no-store");
    }
    assert.ok(asked.length < 10, "the ones that wait ask for nothing yet");
    release();
    assert.ok((await Promise.all(all)).every(({ status }) => status === 302));
  });
});
