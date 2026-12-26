import assert from "node:assert/strict";
import { test } from "node:test";
import { areaQuery, EXAMPLES, LOOKS, parseArea, project, SIZES } from "../src/lib/city-maker/area";
import { cardPath, parseCard } from "../src/lib/city-maker/card-url";

test("shared links and cards preserve locations up to the Mercator limit", () => {
  for (const lat of [-85.05112878, 85.02, 85.05112878]) {
    for (const look of LOOKS) for (const size of SIZES) {
      const area = { name: "Ålesund & 東京", lat, lon: -180, look, size };
      const shared = parseArea(new URLSearchParams(areaQuery(area)));
      assert.deepEqual(shared, { ...area, lat: Number(lat.toFixed(5)) });
      const file = decodeURIComponent(cardPath(shared).split("/").pop()!);
      assert.deepEqual(parseCard(file), { ...area, lat: Number(lat.toFixed(4)) });
    }
  }
});

test("incomplete or out-of-range coordinates fall back to the default example", () => {
  for (const at of ["0,", ",0", "0,0,1", "85.06,0", "0,-181", "NaN,0"]) {
    assert.deepEqual(parseArea(new URLSearchParams({ at, look: "day" })), { ...EXAMPLES[0], look: "day" });
  }
});

test("projection crosses the date line by the short route", () => {
  const [x, y] = project({ lat: 0, lon: 179.999 }, { lat: 0, lon: -179.999 });
  assert.ok(Math.abs(x - 222.64) < 0.01);
  assert.equal(y, 0);
});
