import type { CityData } from "./tiles";

/** Who made the data of a city, for its pictures and files. `more` goes after the map. */
export function creditOf({ terrain }: Pick<CityData, "terrain">, more: string[] = []) {
  return ["© OpenStreetMap contributors", "Overture Maps Foundation", ...more, terrain?.credit].filter(Boolean).join(", ");
}
