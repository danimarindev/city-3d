import assert from "node:assert/strict";
import { test } from "node:test";
import { EXAMPLES } from "../src/lib/city-maker/area";
import { landmarkFile, tileFile } from "../src/lib/city-maker/landmark-files";
import { prepare, type Model } from "../src/lib/city-maker/prepare";
import { downloadCity } from "../src/lib/city-maker/source";

test("the model worker transfers the same meshes as the main-thread fallback", async () => {
  const area = { ...EXAMPLES[0], look: "day" } as const;
  const map = await downloadCity(area, new AbortController().signal, landmarkFile, tileFile);
  const expected = await prepare(map, 1500);
  assert.ok(expected.shell.position.length && expected.marks.position.length);
  const worker = new Worker(new URL("../src/lib/city-maker/model.worker.ts", import.meta.url));
  try {
    const actual = await new Promise<Model>((resolve, reject) => {
      worker.onmessage = ({ data }) => data.error ? reject(data.error) : resolve(data);
      worker.onerror = (error) => reject(error.message);
      worker.postMessage({ map, maxTrees: 1500 });
    });
    for (const key of ["shell", "marks", "props", "deck"] as const) {
      assert.deepEqual(actual[key], expected[key]);
    }
  } finally {
    worker.terminate();
  }
});
