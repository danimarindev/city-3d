/**
 * Writes LANDMARKS.md from the index of landmarks.
 *   bun scripts/list-landmarks.ts
 */
import { writeFileSync } from "node:fs";
import { landmarkFile } from "../src/lib/city-maker/landmark-files";
import { readIndex, type Landmark } from "../src/lib/city-maker/landmarks";

/** Modelled in code by this project. The files do not say it, so a new one has to be added here. */
export const MODELLED = new Set([
  "25-de-abril-bridge",
  "ahu-tongariki",
  "angel-of-independence",
  "angkor-wat",
  "aqueduct-of-segovia",
  "arc-de-triomphe",
  "atomium",
  "brandenburg-gate",
  "brooklyn-bridge",
  "burj-al-arab",
  "burj-khalifa",
  "camp-nou",
  "canton-tower",
  "charles-bridge",
  "chichen-itza",
  "christ-the-redeemer",
  "colosseum",
  "dom-luis-i-bridge",
  "eiffel-tower",
  "erasmusbrug",
  "gateway-arch",
  "golden-gate-bridge",
  "great-pyramid-of-giza",
  "great-wall-of-china",
  "hagia-sophia",
  "leaning-tower-of-pisa",
  "machu-picchu",
  "mont-saint-michel",
  "neuschwanstein-castle",
  "obelisco-de-buenos-aires",
  "parthenon",
  "petra-treasury",
  "porxada",
  "pyramid-of-khafre",
  "pyramid-of-menkaure",
  "santiago-bernabeu-stadium",
  "space-needle",
  "st-basil-s-cathedral",
  "stari-most",
  "statue-of-liberty",
  "stonehenge",
  "sultan-ahmed-mosque",
  "sydney-harbour-bridge",
  "sydney-opera-house",
  "taj-mahal",
  "the-great-sphinx",
  "tower-bridge",
  "washington-monument",
  "wembley-stadium",
]);

function table(landmarks: Landmark[]) {
  const cell = (text: string) => text.replaceAll("|", "\\|");
  const rows = [...landmarks].sort((a, b) => a.name.localeCompare(b.name, "en") || a.id.localeCompare(b.id, "en"))
    .map(({ id, name, spanish, city }) => `| ${cell(name)} | ${cell(spanish)} | ${cell(city)} | \`${id}\` |`);
  return ["| Landmark | Spanish name | Place (in Spanish) | ID |", "| --- | --- | --- | --- |", ...rows].join("\n");
}

export function landmarkList(index: Landmark[]) {
  const modelled = index.filter(({ id }) => MODELLED.has(id));
  const mapped = index.filter(({ id, drawn }) => drawn && !MODELLED.has(id));
  const plain = index.filter(({ drawn }) => !drawn);
  return `<!-- Written by scripts/list-landmarks.ts. Do not edit by hand. -->

# Landmarks

City 3D knows ${index.length} landmarks. They get their shape in one of three ways:

| Shape | Landmarks |
| --- | --- |
| [Modelled by us](#modelled-by-us) | ${modelled.length} |
| [Built from map data](#built-from-map-data) | ${mapped.length} |
| [Search only](#search-only) | ${plain.length} |

## Modelled by us

Some of the most famous landmarks. We wrote code that builds each shape, with the help of Claude. None of them is a downloaded 3D model.

${table(modelled)}

## Built from map data

Prebuilt from the building outlines and parts in OpenStreetMap, some of them obtained through Overture Maps. Heights, colours and roof shapes are estimated when the map omits them, so the detail depends on how well each place is mapped.

${table(mapped)}

## Search only

These can be found in the search but have no model of their own. The scene shows whatever the map has there.

${table(plain)}
`;
}

if (import.meta.main) {
  writeFileSync("LANDMARKS.md", landmarkList(await readIndex(landmarkFile, new AbortController().signal)));
}
