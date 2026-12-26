import assert from "node:assert/strict";
import { test } from "node:test";
import { EXAMPLES } from "../src/lib/city-maker/area";
import { tileFile } from "../src/lib/city-maker/landmark-files";
import { loadCity } from "../src/lib/city-maker/tiles";
import { buildingMesh } from "../src/lib/city-maker/buildings";
import { diskLandmarks } from "./disk-landmarks";

test("the two halves of a Granollers building share height, footprint and wall colour", async () => {
  const spot = EXAMPLES.find(({ name }) => name === "Granollers")!;
  const city = await loadCity({ ...spot, size: 1000, look: "day" }, new AbortController().signal, diskLandmarks, tileFile);
  // This 41 m edge lies along the boundary of tiles 8295/6105 and 8295/6106.
  const halves = city.blocks.filter(({ rings: [{ pts, wall }] }) =>
    pts.some(([x, z], i) => {
      const [end] = pts[(i + 1) % pts.length];
      return !wall[i] && Math.abs(z - 97.046) < 0.01 && Math.min(x, end) < -450 && Math.max(x, end) > -430;
    }),
  );
  assert.equal(halves.length, 2);
  const [a, b] = halves;
  assert.equal(a.top, b.top);
  assert.equal(a.seed, b.seed);
  assert.equal(a.area, b.area);
  assert.ok(Math.abs(a.area - 1207.75) < 0.1);
  const mesh = buildingMesh(city);
  assert.ok(mesh.index.length > 0);
  assert.ok(mesh.index.every((i) => i < mesh.position.length / 3));
  assert.ok(mesh.position.every(Number.isFinite));
  assert.ok(mesh.normal.every(Number.isFinite));
});
