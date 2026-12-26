/** Commands to add and change the models made by hand. Run them from the root of the project: bun run landmark. */
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { areaQuery, onMap } from "../../src/lib/city-maker/area";
import { audit } from "./audit";
import { writeList } from "./list";
import { preview } from "./preview";
import { build, loadModel, modelled, MODELS, readPlaces, readRows, save, writePlaces, writeRows } from "./places";

const HELP = `bun run landmark add <English name> <Spanish name> <city in Spanish> <lat> <lon>
    Adds a place that LANDMARKS.md does not have.
bun run landmark new <id>
    Starts a model for a place of LANDMARKS.md.
bun run landmark preview <id> [zoom]
    Draws the model from four sides in .tmp/<id>.png.
bun run landmark bake <id>
    Writes the file that the app loads, its row of the index and LANDMARKS.md.
bun run landmark list
    Writes LANDMARKS.md again.
bun run landmark audit [how many]
    Asks Wikidata which landmarks most need a model and writes them to .tmp/landmark-audit.md.`;

const fail = (text: string): never => {
  console.error(text);
  process.exit(1);
};
const [command, ...args] = process.argv.slice(2), [id = ""] = args;
const places = readPlaces();

function place() {
  return places.get(id) ?? fail(`"${id}" is not an ID of LANDMARKS.md. Add new places with bun run landmark add.`);
}
function model() {
  place();
  return modelled().includes(id) ? loadModel(id) : fail(`${id} has no model yet. Start it with bun run landmark new ${id}.`);
}

if (command === "add") {
  const [en, name, city] = args.map((v) => v.trim()), [lat, lon] = args.slice(3).map((v) => (v.trim() ? Number(v) : NaN));
  // Negative longitudes start with a dash, so these are plain arguments and not options.
  if (args.length !== 5 || !en || !name || !city || !onMap(lat, lon)) fail(HELP);
  const list = [...places.values()];
  if (list.some((p) => p.en.toLowerCase() === en.toLowerCase() && p.city === city)) fail(`${en}, in ${city}, is already in the list.`);
  const added = { n: Math.max(...list.map((p) => p.n)) + 1, name, city, lon, lat, en };
  writePlaces([...list, added]);
  const [key] = [...readPlaces()].at(-1)!;
  // It can be searched for from now on, even without a model.
  writeRows([...readRows(), save(key, added, []).row]);
  writeList();
  console.log(`Added as ${key}. Start its model with bun run landmark new ${key}.`);
} else if (command === "new") {
  const { lat, lon } = place(), file = join(MODELS, `${id}.ts`);
  if (modelled().includes(id)) fail(`${file} already exists.`);
  // "wx" never replaces a file.
  writeFileSync(file, `import { monument } from "../landmark";
import { rect } from "../model";

export default monument({
  lat: ${lat}, lon: ${lon}, size: 400,
  // The buildings of the map under this outline are taken away.
  mask: [rect(20, 20)],
  build(m) {
    // Metres: x goes east, y up and z south. See model.ts for all the shapes.
    m.color("#d9d3c6").box(0, 0, 0, 20, 12, 20);
    m.color("#a85f45").pyramid(0, 12, 0, 20, 20, 8);
  },
});
`, { flag: "wx" });
  console.log(`Edit ${file} and look at it with bun run landmark preview ${id}.`);
} else if (command === "preview") {
  await model();
  const zoom = Number(args[1] ?? 1), out = join(".tmp", `${id}.png`);
  if (!(zoom > 0)) fail(HELP);
  await preview(id, out, zoom);
  console.log(out);
} else if (command === "bake") {
  const it = await model(), { row, triangles, bytes } = save(id, place(), build(id, it), it);
  if (!triangles) fail(`${id} is empty.`);
  writeRows(readRows().map((r) => (r[0] === id ? row : r)));
  writeList();
  console.log(`${id}: ${triangles} triangles, ${(bytes / 1000).toFixed(1)} kB. With bun run dev, see it at
http://localhost:3000/city?${areaQuery({ name: row[1], lat: row[4], lon: row[5], size: row[6], look: "day" })}`);
} else if (command === "list") writeList();
else if (command === "audit") {
  const show = Number(args[0] ?? 25);
  if (!Number.isInteger(show) || show < 1) fail(HELP);
  await audit(join(".tmp", "landmark-audit.md"), show);
}
else fail(HELP);
