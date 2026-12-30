import { expect, test } from "bun:test";
import { daylight } from "../src/lib/city-maker/daylight";
import { LOOK } from "../src/lib/city-maker/looks";

test("the sun makes a full turn and the lights return to noon", () => {
  const noon = daylight(0);
  expect(noon.sky).toBe(LOOK.day.sky);
  expect(daylight(1)).toEqual({ ...noon, sun: { ...noon.sun, azimuth: noon.sun.azimuth + 360 } });
  expect(daylight(0.25).sky).toBe(LOOK.sunset.sky);
  expect(daylight(0.75).sky).toBe(LOOK.sunset.sky);
  expect(daylight(0.75).sun.azimuth - daylight(0.25).sun.azimuth).toBe(180);
  expect(daylight(0.5).lit).toBe(LOOK.night.lit);
  expect(daylight(0.3).lit).toBeGreaterThan(LOOK.sunset.lit);
});
