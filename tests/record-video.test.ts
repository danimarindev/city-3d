import assert from "node:assert/strict";
import { test } from "node:test";
import { recordVideo } from "../src/lib/city-maker/record-video";

test("a cancelled recording never opens the canvas stream", async () => {
  const controller = new AbortController();
  controller.abort();
  const canvas = { captureStream: () => assert.fail("unexpected capture") } as unknown as HTMLCanvasElement;
  await assert.rejects(recordVideo(canvas, controller.signal), { name: "AbortError" });
});

test("recording reports a missing capture API", async () => {
  await assert.rejects(recordVideo({} as HTMLCanvasElement, new AbortController().signal), /cannot record/);
});
