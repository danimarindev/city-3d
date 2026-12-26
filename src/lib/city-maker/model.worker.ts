import { prepare } from "./prepare";
import type { Download } from "./source";

self.onmessage = async ({ data }: MessageEvent<{ map: Download; maxTrees: number }>) => {
  try {
    const model = await prepare(data.map, data.maxTrees);
    const buffers = [model.shell, model.marks, model.props, model.deck, ...Object.values(model.banks)].flatMap(({ position, normal, index, tags, uvs }) => {
      const arrays = [position.buffer, normal.buffer, tags.buffer, uvs.buffer];
      if (index) arrays.push(index.buffer);
      return arrays;
    });
    if (model.city.terrain) buffers.push(model.city.terrain.heights.buffer);
    if (model.shade) buffers.push(model.shade.cells.buffer, model.shade.heights.buffer);
    self.postMessage(model, { transfer: buffers });
  } catch (error) {
    self.postMessage({ error });
  }
};
