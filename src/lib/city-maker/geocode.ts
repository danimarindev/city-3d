import { onMap, project } from "./area";
import { readIndex, type Landmark } from "./landmarks";
import { fetchWithin } from "./request";
import { landmarkBytes } from "./source";

/** Place search by Photon (komoot), on OpenStreetMap data. Meant for typing, unlike Nominatim. */
export type Hit = { id: string; name: string; detail: string; lat: number; lon: number; /** For monuments, the side of the square that suits them. */ size?: number };

type Feature = {
  geometry: { coordinates: [number, number] };
  properties: Record<"osm_type" | "type" | "name" | "city" | "county" | "state" | "country", string | undefined> & {
    osm_id: number;
  };
};

async function ask(path: string, wait: number, signal?: AbortSignal): Promise<Feature[]> {
  const bytes = await fetchWithin(`https://photon.komoot.io/${path}`, wait, signal);
  return JSON.parse(new TextDecoder().decode(bytes)).features;
}

/** Letters that are not a plain one with a mark. */
const LETTERS: Record<string, string> = { ı: "i", ø: "o", ł: "l", đ: "d", ð: "d", ß: "ss", æ: "ae", œ: "oe", þ: "th", ħ: "h" };
const plain = (text: string) =>
  text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[ıøłđðßæœþħ]/g, (c) => LETTERS[c]);

const SMALL = new Set(["the", "of", "in", "at", "and", "la", "el", "los", "las", "le", "les", "de", "del", "en", "y"]);
/** The words that count. The last one stays as it is, because it may be half written. */
function wordsOf(text: string) {
  const words = plain(text).replace(/['’‘`´ʻʼ]/g, "").split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  return words.flatMap((w, i) => (i === words.length - 1 ? [w] : SMALL.has(w) ? [] : [w === "st" ? "saint" : w]));
}

/** Whether two places are closer than some kilometres. */
function near(a: Pick<Hit, "lat" | "lon">, b: Pick<Hit, "lat" | "lon">, km: number) {
  const [x, y] = project(a, b);
  return Math.hypot(x, y) < km * 1000;
}

let monuments: Promise<Landmark[]> | undefined;
function allMonuments() {
  monuments ??= readIndex(landmarkBytes, new AbortController().signal).catch(() => {
    monuments = undefined;
    return [];
  });
  return monuments;
}

/** The monuments of the list by their English or Spanish name, those that begin like the query first. */
function matchMonuments(all: Landmark[], query: string): Landmark[] {
  const words = wordsOf(query), whole = words.join(" ");
  if (!words.length) return [];
  return all
    .flatMap((l) => {
      const names = [wordsOf(l.name), wordsOf(l.spanish)], own = names.flat(), known = [...own, ...wordsOf(l.city)];
      // A city alone means the city, not its monuments.
      if (!words.some((w) => own.some((o) => o.startsWith(w)))) return [];
      if (!words.every((w) => known.some((k) => k.startsWith(w)))) return [];
      return [{ l, rank: (names.some((n) => n.join(" ").startsWith(whole)) ? 0 : 2) + (l.drawn ? 0 : 1) }];
    })
    .sort((a, b) => a.rank - b.rank)
    .slice(0, 4)
    .map(({ l }) => l);
}

/**
 * A city of the list, for when the search does not know its Spanish name: "Nueva York" only gives villages.
 * It is centred on the monument with the least distance to the others, and needs three of them to be sure of the place.
 */
function cityOf(sights: Landmark[]): Hit | undefined {
  const around = (l: Landmark) => sights.filter((o) => near(l, o, 30));
  const far = (l: Landmark) => around(l).reduce((sum, o) => sum + Math.hypot(...project(l, o)), 0);
  const [middle] = sights.filter((l) => around(l).length > 2)
    .sort((a, b) => around(b).length - around(a).length || far(a) - far(b));
  return middle && { id: `city-${middle.id}`, name: middle.city, detail: "City", lat: middle.lat, lon: middle.lon };
}

export async function searchPlaces(query: string, signal: AbortSignal): Promise<Hit[]> {
  signal.throwIfAborted();
  const control = new AbortController();
  const stop = () => control.abort();
  signal.addEventListener("abort", stop);
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const all = allMonuments();
    const local = all.then((list) => matchMonuments(list, query));
    const same = (name: string) => plain(name) === plain(query);
    // The list has the cities in Spanish: "Londres" is London before the villages that have that name.
    const namesakes = all.then((list) => list.filter((l) => same(l.city)));
    const places = searchTowns(query, control.signal).catch(async (error) => {
      if ((await local).length || cityOf(await namesakes)) return [];
      throw error;
    });
    const known = await local, sights = await namesakes, city = cityOf(sights);
    // With a landmark in hand there is no need to wait for a search that is down. A slow phone still
    // needs its time: without the towns, "Girona" would only offer the cathedral.
    if (known.length || city) timer = setTimeout(stop, 2500);
    const found = await places;
    signal.throwIfAborted();
    const home: Town | undefined = found.find((p) => p.type === "city" && sights.some((l) => near(p, l, 30))) ?? city;
    const rest = (home ? [home, ...found.filter((p) => p !== home)] : found)
      // The map also has the monuments of the list.
      .filter((p) => !known.some((l) => [l.name, l.spanish].some((n) => plain(n) === plain(p.name)) && near(p, l, 1)));
    // A town called like the query goes before a monument that only begins like it.
    const first = rest[0], town = first && (first === home || (same(first.name) && first.type !== "house" && first.type !== "street"));
    const ahead = town && !(known[0] && (same(known[0].name) || same(known[0].spanish))) ? 1 : 0;
    const hits = known.map((l): Hit => ({ id: l.id, name: l.name, detail: "Landmark", lat: l.lat, lon: l.lon, size: l.size }));
    return [...rest.slice(0, ahead).map(toHit), ...hits, ...rest.slice(ahead).map(toHit)].slice(0, 7);
  } finally {
    clearTimeout(timer);
    signal.removeEventListener("abort", stop);
  }
}

type Town = Hit & { type?: string };
const toHit = ({ id, name, detail, lat, lon }: Town): Hit => ({ id, name, detail, lat, lon });

/** The last answers, so that deleting a letter or searching again asks nothing: the service is free and shared. */
const answers = new Map<string, Feature[]>();
const KEPT = 50;

const searchPath = (query: string) => `api/?limit=15&lang=en&q=${encodeURIComponent(query)}`;
export const hasSearch = (query: string) => answers.has(searchPath(query));

async function searchTowns(query: string, signal: AbortSignal): Promise<Town[]> {
  const path = searchPath(query);
  let features = answers.get(path);
  if (!features) {
    features = await ask(path, 8000, signal);
    answers.set(path, features);
    if (answers.size > KEPT) answers.delete(answers.keys().next().value!);
  }
  const towns = features.flatMap(({ geometry, properties: p }): Town[] => {
    const [lon, lat] = geometry.coordinates;
    if (!p.name || !onMap(lat, lon)) return [];
    const detail = [...new Set([p.city, p.state, p.country])].filter((part) => part && part !== p.name).join(", ");
    return [{ id: `${p.osm_type}${p.osm_id}`, name: p.name, detail, lat, lon, type: p.type }];
  });
  // The middle of a province is open country: its city goes before it.
  const region = towns[0]?.type === "county" || towns[0]?.type === "state" ? towns[0] : undefined;
  const capital = region && towns.find((t) => t.type === "city" && near(region, t, 100));
  const seen = new Set<string>();
  return (capital ? [capital, ...towns.filter((t) => t !== capital)] : towns).filter(({ name, detail }) => {
    // A city often comes twice: as a point and as its boundary.
    const key = `${name}|${detail}`;
    return !seen.has(key) && seen.add(key);
  });
}

/** The town at a point, or nothing if there is none or the search does not answer. */
export async function nameAt(lat: number, lon: number, signal?: AbortSignal) {
  try {
    const [found] = await ask(`reverse?lang=en&lat=${lat}&lon=${lon}`, 4000, signal);
    const p = found?.properties;
    // The centre of a city is the city itself, and it does not say that it is in one.
    if (p?.type === "city" && p.name) return p.name;
    return p?.city ?? p?.county ?? p?.state ?? p?.name;
  } catch {
    return undefined;
  }
}
