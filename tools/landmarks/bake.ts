/**
 * Makes all of public/projects/landmarks: the monuments that replace the plain blocks of the map.
 * Shapes come from the building parts of OpenStreetMap (osm.ts) and, for the most famous ones, from models/.
 *   bun tools/landmarks/bake.ts <input directory from fetch.py> [output directory]
 * To make a single model, without any download, use cli.ts.
 */
import { mkdirSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { project } from "../../src/lib/city-maker/area";
import type { Part } from "./file";
import type { Monument } from "./landmark";
import { writeList } from "./list";
import { Model, type P2 } from "./model";
import { area, centre, draw, inside, read, simple, type Building, type Element } from "./osm";
import { build, loadModel, modelled, OUT, readPlaces, save, slug, writeRows, type Place, type Row } from "./places";

const [source, out = OUT] = process.argv.slice(2);
// Without map data every landmark that comes from it would be deleted.
if (!source || !readdirSync(source).some((f) => f.endsWith(".json"))) throw new Error("Give the input directory that fetch.py makes. For a single model, use bun run landmark bake <id>.");
mkdirSync(out, { recursive: true });

const ids = readPlaces(), places = [...ids.values()];
const made = new Map<string, Monument>();
for (const id of modelled()) {
  const it = await loadModel(id), place = ids.get(id);
  if (!place) throw new Error(`models/${id}.ts is not in places.json`);
  made.set(id, it);
  // A model knows better where it stands than the list does.
  Object.assign(place, { lat: it.lat, lon: it.lon });
}

// A pin in a square may be metres away from the building, or on another one.
// These are OSM way/relation IDs, including the individual halls of large complexes.
const sites: Record<number, string[]> = JSON.parse(readFileSync(join(import.meta.dirname, "sites.json"), "utf8"));
const preferred = new Map(places.flatMap((p) => (sites[p.n] ?? []).map((id) => [id, p] as const)));
const elements = new Map<string, Element>();
for (const file of readdirSync(source).filter((f) => f.endsWith(".json")).sort().reverse()) {
  for (const e of JSON.parse(readFileSync(join(source, file), "utf8")) as Element[]) {
    const id = e.type[0] + e.id;
    // Keep Overture's parent link even when we have the original OSM tags and geometry.
    elements.set(id, { ...elements.get(id), ...e });
  }
}

function matches(place: Place, t: Element["tags"]) {
  const name = slug(place.en);
  return (place.q && place.q === t.wikidata) || (name.length >= 4 && [t.name, t["name:en"]].some((v) => v && slug(v) === name));
}

// Pick an owner once per building, never per spire. The first node can be
// hundreds of metres away, on the opposite side of the complex.
const own = new Map<Place, Element[]>(), owners = new Map<string, Place>();
function assign(id: string, e: Element) {
  const ring = e.geometry ?? e.members?.find((m) => m.geometry && m.role !== "inner")?.geometry;
  if (!ring?.length) return;
  const lat = ring.reduce((s, p) => s + p.lat, 0) / ring.length, lon = ring.reduce((s, p) => s + p.lon, 0) / ring.length;
  const scale = Math.cos(lat * Math.PI / 180);
  let best = preferred.get(id) ?? (e.group ? owners.get(e.group) : undefined), least = 1200;
  if (!best) for (const place of places) {
    if (Math.abs(place.lat - lat) > 0.011) continue;
    const far = Math.hypot((place.lon - lon) * scale, place.lat - lat) * 111320;
    if (far < 300 && matches(place, e.tags)) { best = place; break; }
    if (far < least) [best, least] = [place, far];
  }
  if (!best) return;
  if (e.group && !e.tags["building:part"]) owners.set(e.group, best);
  if (!own.has(best)) own.set(best, []);
  own.get(best)!.push(e);
}
for (const [id, e] of elements) if (e.tags?.building && !e.tags["building:part"]) assign(id, e);
for (const [id, e] of elements) if (e.tags?.["building:part"]) assign(id, e);

function fromMap(place: Place): Part[] {
  const found = (own.get(place) ?? []).map((e) => read(e, (p) => project(place, p))).filter((b): b is Building => !!b);
  // Roofs drawn as parts of their own, canopies and things under the ground stay out.
  const parts = found.filter((b) => b.tags["building:part"] && b.tags["building:part"] !== "no" && !(parseFloat(b.tags.layer) < 0) && b.tags.location !== "underground");
  const whole = found.filter((b) => b.tags.building && b.tags.building !== "no" && !b.tags["building:part"]);
  const holds = (b: Building, p: P2) => b.polygons.some(({ outer }) => inside(p, outer));
  const picked = (b: Building) => sites[place.n]?.includes(b.id) ?? (matches(place, b.tags) || holds(b, [0, 0]));
  const parents = new Map(whole.filter((b) => b.group).map((b) => [b.group, b]));
  const groups = new Map<Building | undefined, Building[]>();
  for (const part of parts) {
    const at = centre(part.polygons[0].outer);
    const home = parents.get(part.group) ?? whole.find((b) => holds(b, at));
    groups.set(home, [...(groups.get(home) ?? []), part]);
  }
  const lat = Math.abs(place.lat), warm = lat < 46.2;
  const out: (Part & { far: number })[] = [];
  const cover = (list: Building[]) => {
    const solid = list.filter((b) => b.tags.height).map((b) => ({ b, top: parseFloat(b.tags.height), low: parseFloat(b.tags.min_height) || 0 }));
    return (p: P2, y: number) => solid.some((s) => s.top > y && s.low < y && holds(s.b, p));
  };
  // Some sites have only the towers surveyed as parts. Keep the nave or
  // prayer hall when the parts together cannot cover even half of its area.
  const floor = (b: Building) => b.polygons.reduce((n, p) => n + area(p.outer) + p.holes.reduce((s, h) => s + area(h), 0), 0);
  const add = (list: Building[], mask: P2[][], home?: Building, hero = false) => {
    const itself = hero || (home ? picked(home) : list.some(picked));
    const far = itself ? 0 : Math.min(...mask.flat().map(([x, z]) => Math.hypot(x, z)));
    if (far >= 75 || (far > 0 && sites[place.n])) return;
    // Dahshur's lower pyramid is a frustum. The upper survey starts where
    // the slope changes, so join the two outlines instead of stacking tips.
    if (home?.id === "w39918834" && list.length === 1 && list[0].tags.min_height) {
      const lower = home.polygons[0].outer, upper = list[0].polygons[0].outer;
      if (lower.length === 4 && upper.length === 4) {
        const start = upper.reduce((best, p, i) => Math.hypot(p[0] - lower[0][0], p[1] - lower[0][1]) <
          Math.hypot(upper[best][0] - lower[0][0], upper[best][1] - lower[0][1]) ? i : best, 0);
        const ring = [...upper.slice(start), ...upper.slice(0, start)];
        const model = new Model();
        model.color("#dabb87").loft([{ ring: lower, y: 0 }, { ring, y: parseFloat(list[0].tags.min_height) },
          { ring: ring.map(() => centre(ring)), y: parseFloat(list[0].tags.height) }], { top: false });
        out.push({ model, mask, far });
        return;
      }
    }
    if (home && itself && (home.id === "r9194723" || list.reduce((s, b) => s + floor(b), 0) < floor(home) * 0.55)) {
      // A height on the outline often measures the tallest spire.
      const tags = { ...home.tags };
      if (parseFloat(tags.height) >= Math.max(...list.map((b) => parseFloat(b.tags.height) || 0))) delete tags.height;
      // Sagrada Família's overlapping tiers account for the area several
      // times over, but there is no separate part for its nave.
      if (home.id === "r9194723") tags.height = "42";
      list = [{ ...home, tags }, ...list];
    }
    // Tile is a material, not necessarily red clay. Keep the marble and
    // glazed shells light, and temper a few very saturated map colours.
    if (itself) for (const { tags } of list) {
      if (place.n === 980) {
        tags["roof:colour"] = "#ede8db";
        if (!tags.height && ["round", "spherical"].includes(tags["roof:shape"])) {
          tags.height = tags["roof:shape"] === "spherical" ? "52" : "34";
          tags["roof:height"] = String(Number(tags.height) - 13);
        }
      }
      if (place.n === 162) {
        tags["building:colour"] = "#e3c88a";
        tags["roof:colour"] = "#80a598";
      }
      if (place.n === 486) tags["roof:colour"] = tags["building:colour"] = "#f3ede1";
      if ((place.n === 85 || place.n === 86) && tags["roof:shape"] !== "dome") tags["roof:colour"] = "#afa298";
      if (place.n >= 695 && place.n <= 701) tags["roof:colour"] = tags["building:colour"] = "#dabb87";
    }
    const model = new Model(), covered = cover(list);
    let done = 0;
    for (const b of list) if (draw(model, b, { tall: true, warm, covered: (p, y) => covered(p, y), parent: home, hero })) done++;
    if (done) out.push({ model, mask: mask.map((r) => simple(r, 0.4)), far });
  };
  for (const [home, list] of groups) {
    if (home) add(list, [...home.polygons.map((p) => p.outer), ...list.flatMap((b) => b.polygons.map((p) => p.outer)).filter((r) => !holds(home, centre(r)))], home);
    else {
      // Parts without a building: those that touch go together.
      const boxes = list.map((b) => { const r = b.polygons[0].outer; return { b, x0: Math.min(...r.map((p) => p[0])) - 1, x1: Math.max(...r.map((p) => p[0])) + 1, z0: Math.min(...r.map((p) => p[1])) - 1, z1: Math.max(...r.map((p) => p[1])) + 1 }; });
      while (boxes.length) {
        const group = [boxes.pop()!];
        for (let i = 0; i < group.length; i++) for (let k = boxes.length - 1; k >= 0; k--) {
          const a = group[i], c = boxes[k];
          if (a.x0 < c.x1 && c.x0 < a.x1 && a.z0 < c.z1 && c.z0 < a.z1) group.push(...boxes.splice(k, 1));
        }
        add(group.map((g) => g.b), group.flatMap((g) => g.b.polygons.map((p) => p.outer)));
      }
    }
  }
  for (const b of whole) {
    if (groups.has(b)) continue;
    // Only the monument itself, not the houses around it.
    if (picked(b)) add([b], b.polygons.map((p) => p.outer), undefined, true);
  }
  // A church down the street does not count as a model of a missing statue.
  const main = out.filter((p) => p.far === 0);
  if (!main.length) return [];
  let room = 1100 - main.reduce((sum, p) => sum + p.model.triangles.length, 0);
  return main.concat(out.filter((p) => p.far > 0 && p.far < 40).sort((a, b) => a.far - b.far)
    .filter((p) => {
      if (p.model.triangles.length > room) return false;
      room -= p.model.triangles.length;
      return true;
    }));
}

const rows: Row[] = [];
let bytes = 0, most = 0;
for (const [id, place] of ids) {
  const it = made.get(id);
  const saved = save(id, place, it ? [build(id, it)] : fromMap(place), it, out);
  rows.push(saved.row);
  bytes += saved.bytes;
  most = Math.max(most, saved.bytes);
  if (saved.bytes > 60_000) console.log(`${id}: ${(saved.bytes / 1000).toFixed(0)} kB, ${saved.triangles} triangles`);
}
// Files of monuments that changed their name.
const kept = new Set(rows.filter((r) => r[7]).map((r) => `${r[0]}.bin`));
for (const file of readdirSync(out)) if (file.endsWith(".bin") && !kept.has(file)) rmSync(join(out, file));
writeRows(rows, out);
if (out === OUT) writeList();
console.log(`${rows.length} monuments, ${kept.size} with a shape (${made.size} by hand), ${(bytes / 1e6).toFixed(1)} MB, the biggest ${(most / 1000).toFixed(0)} kB`);
