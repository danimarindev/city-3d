import { buildingMesh } from "./buildings";
import { plantTrees } from "./ground";
import { landmarkMesh } from "./landmarks";
import { propsMesh } from "./props";
import { atOnce, shadeOf } from "./shade";
import type { Download } from "./source";
import { decodeCity } from "./tiles";

export async function prepare(data: Download, maxTrees: number, signal?: AbortSignal) {
  const city = await decodeCity(data, signal);
  const shell = buildingMesh(city), marks = landmarkMesh(city.landmarks), props = propsMesh(city);
  let trees: ReturnType<typeof plantTrees> | undefined;
  if (typeof OffscreenCanvas !== "undefined") {
    const canvas = new OffscreenCanvas(1, 1);
    if (canvas.getContext("2d", { willReadFrequently: true })) trees = plantTrees(city, maxTrees, canvas);
  }
  // The page works out what is missing here.
  const shade = trees && atOnce(shadeOf(city, [shell, marks], trees));
  return { city, shell, marks, trees, shade, ...props };
}

export type Model = Awaited<ReturnType<typeof prepare>>;
