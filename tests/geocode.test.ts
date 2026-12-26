import assert from "node:assert/strict";
import { test } from "node:test";
import { nameAt, searchPlaces } from "../src/lib/city-maker/geocode";
import { withFetch } from "./fake-fetch";

type Properties = Record<string, string | number | undefined>;
const feature = (lon: number, lat: number, properties: Properties) =>
  ({ geometry: { coordinates: [lon, lat] }, properties: { osm_type: "N", osm_id: 1, ...properties } });
const index = [["eiffel-tower", "Eiffel Tower", "Torre Eiffel", "Paris", 48.85826, 2.2945, 600, 1]];
/** The search service and the list of monuments of the site. */
const answers = (features: unknown[] | undefined, asked: string[] = []) => (url: string) => {
  asked.push(url);
  if (url.endsWith("/landmarks/index.json")) return Response.json(index);
  return features ? Response.json({ features }) : new Response(null, { status: 503 });
};
const search = (query: string) => searchPlaces(query, new AbortController().signal);

test("the query travels encoded and cannot add parameters", async () => {
  const asked: string[] = [];
  const query = "Girona&limit=999#x/../é";
  await withFetch(answers([], asked), () => search(query));
  const url = new URL(asked.find((u) => u.includes("photon"))!);
  assert.equal(url.origin + url.pathname, "https://photon.komoot.io/api/");
  assert.equal(url.searchParams.get("q"), query);
  assert.deepEqual(url.searchParams.getAll("limit"), ["6"]);
});

test("results that repeat, have no name or lie off the map are left out", async () => {
  const hits = await withFetch(answers([
    feature(2.82, 41.98, { name: "Girona", state: "Catalonia", country: "Spain" }),
    feature(2.83, 41.97, { name: "Girona", state: "Catalonia", country: "Spain" }),
    feature(0, 89, { name: "North Pole" }),
    feature(0, 0, { country: "Nowhere" }),
  ]), () => search("Girona"));
  assert.deepEqual(hits.map(({ name, detail }) => [name, detail]), [["Girona", "Catalonia, Spain"]]);
});

test("landmarks are found in both languages even when the search service is down", async () => {
  for (const query of ["eiffel", "TORRE eiff"]) {
    const [hit] = await withFetch(answers(undefined), () => search(query));
    assert.equal(hit.id, "eiffel-tower");
  }
  await assert.rejects(withFetch(answers(undefined), () => search("zzzz")), /503/);
});

test("a point without an answer has no name instead of an error", async () => {
  assert.equal(await withFetch(answers([feature(0, 0, { type: "city", name: "Vic", city: "Other" })]), () => nameAt(41.9, 2.2)), "Vic");
  assert.equal(await withFetch(answers([]), () => nameAt(0, 0)), undefined);
  assert.equal(await withFetch(() => new Response("<html>"), () => nameAt(0, 0)), undefined);
});
