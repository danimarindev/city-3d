import { landmarkFile } from "@/lib/city-maker/landmark-files";
import { readIndex, UNIT, unpack, type Locations } from "@/lib/city-maker/landmarks";

export const dynamic = "force-static";

/** Only models, without the names used by search. Include outlying pieces and long bridges. */
export async function GET() {
  const locations: Locations = [];
  for (const { id, lat, lon, drawn } of await readIndex(landmarkFile, new AbortController().signal)) {
    if (!drawn) continue;
    let reach = 0;
    for (const { points } of unpack(await landmarkFile(`${id}.bin`))) {
      for (let i = 0; i < points.length; i += 3) reach = Math.max(reach, Math.abs(points[i]), Math.abs(points[i + 2]));
    }
    locations.push([id, lat, lon, Math.ceil(reach * UNIT)]);
  }
  return Response.json(locations, {
    headers: { "Cache-Control": "public, max-age=86400, stale-while-revalidate=604800" },
  });
}
