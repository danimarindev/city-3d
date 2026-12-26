import { onMap } from "./area";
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

const plain = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
let monuments: Promise<Landmark[]> | undefined;

/** The monuments of the list by their English or Spanish name, those that begin like the query first. */
async function searchMonuments(query: string): Promise<Hit[]> {
  monuments ??= readIndex(landmarkBytes, new AbortController().signal).catch(() => {
    monuments = undefined;
    return [];
  });
  const words = plain(query).split(/\s+/), whole = words.join(" ");
  return (await monuments)
    .flatMap((l) => {
      const names = [plain(l.name), plain(l.spanish)], all = `${names.join(" ")} ${plain(l.city)}`.split(/[^\p{L}\p{N}]+/u);
      // A city alone means the city, not its monuments.
      if (!names.some((n) => n.split(/[^\p{L}\p{N}]+/u).some((w) => w.startsWith(words[0])))) return [];
      if (!words.every((w) => all.some((a) => a.startsWith(w)))) return [];
      return [{ l, rank: (names.some((n) => n.startsWith(whole)) ? 0 : 2) + (l.drawn ? 0 : 1) }];
    })
    .sort((a, b) => a.rank - b.rank)
    .slice(0, 4)
    .map(({ l }) => ({ id: l.id, name: l.name, detail: "Landmark", lat: l.lat, lon: l.lon, size: l.size }));
}

export async function searchPlaces(query: string, signal: AbortSignal): Promise<Hit[]> {
  signal.throwIfAborted();
  const control = new AbortController();
  const stop = () => control.abort();
  signal.addEventListener("abort", stop);
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const local = searchMonuments(query);
    const places = searchTowns(query, control.signal).catch(async (error) => {
      if ((await local).length) return [];
      throw error;
    });
    const known = await local;
    // With a landmark in hand there is no need to wait for a search that is down. A slow phone still
    // needs its time: without the towns, "Girona" would only offer the cathedral.
    if (known.length) timer = setTimeout(stop, 2500);
    const rest = await places;
    signal.throwIfAborted();
    // A town called like the query goes before a monument that only begins like it.
    const town = rest[0] && plain(rest[0].name) === plain(query) && known[0] && plain(known[0].name) !== plain(query) ? 1 : 0;
    return [...rest.slice(0, town), ...known, ...rest.slice(town)].slice(0, 7);
  } finally {
    clearTimeout(timer);
    signal.removeEventListener("abort", stop);
  }
}

async function searchTowns(query: string, signal: AbortSignal): Promise<Hit[]> {
  const found = await ask(`api/?limit=6&lang=en&q=${encodeURIComponent(query)}`, 8000, signal);
  const seen = new Set<string>();
  return found.flatMap(({ geometry, properties: p }) => {
    const [lon, lat] = geometry.coordinates;
    if (!p.name || !onMap(lat, lon)) return [];
    const detail = [...new Set([p.city, p.state, p.country])].filter((part) => part && part !== p.name).join(", ");
    // A city often comes twice: as a point and as its boundary.
    const key = `${p.name}|${detail}`;
    if (seen.has(key)) return [];
    seen.add(key);
    return [{ id: `${p.osm_type}${p.osm_id}`, name: p.name, detail, lat, lon }];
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
