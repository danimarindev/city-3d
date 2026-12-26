/** LANDMARKS.md: every landmark of the index and where its shape comes from. */
import { writeFileSync } from "node:fs";
import { fromRows, type Landmark } from "../../src/lib/city-maker/landmarks";
import { modelled, readRows } from "./places";

function table(landmarks: Landmark[]) {
  const cell = (text: string) => text.replaceAll("|", "\\|");
  const rows = [...landmarks].sort((a, b) => a.name.localeCompare(b.name, "en") || a.id.localeCompare(b.id, "en"))
    .map(({ id, name, spanish, city }) => `| ${cell(name)} | ${cell(spanish)} | ${cell(city)} | \`${id}\` |`);
  return ["| Landmark | Spanish name | Place (in Spanish) | ID |", "| --- | --- | --- | --- |", ...rows].join("\n");
}

export function landmarkList(index = fromRows(readRows())) {
  const ours = new Set(modelled());
  const byHand = index.filter(({ id, drawn }) => drawn && ours.has(id));
  const mapped = index.filter(({ id, drawn }) => drawn && !ours.has(id));
  const plain = index.filter(({ drawn }) => !drawn);
  return `<!-- Written by bun run landmark list. Do not edit by hand. -->

# Landmarks

City 3D knows ${index.length} landmarks. They get their shape in one of three ways:

| Shape | Landmarks |
| --- | --- |
| [Modelled by us](#modelled-by-us) | ${byHand.length} |
| [Built from map data](#built-from-map-data) | ${mapped.length} |
| [Search only](#search-only) | ${plain.length} |

To add or improve one, follow the [landmark guide](tools/landmarks/README.md).

## Modelled by us

Some of the most famous landmarks. The code in [\`tools/landmarks/models\`](tools/landmarks/models) builds each shape, and we wrote it with the help of Claude. None of them is a downloaded 3D model.

${table(byHand)}

## Built from map data

Prebuilt from the building outlines and parts in OpenStreetMap, some of them obtained through Overture Maps. Heights, colours and roof shapes are estimated when the map omits them, so the detail depends on how well each place is mapped.

${table(mapped)}

## Search only

These can be found in the search but have no model of their own. The scene shows whatever the map has there.

${table(plain)}
`;
}

export const writeList = () => writeFileSync("LANDMARKS.md", landmarkList());
