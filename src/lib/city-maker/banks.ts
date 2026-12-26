import { WATER, waterAt } from "./buildings";
import { landRuns } from "./ground";
import { mesher } from "./mesh";
import type { CityData } from "./tiles";

/** Where the earth starts, under a crust of the colour of the land. */
const CRUST = -0.9;

/** The banks of the water, and the cut through the earth around the model. */
export function banksOf(city: CityData) {
  const earth = mesher(), crust = mesher(), half = city.size / 2;
  const bank = (a: number[], b: number[], inward = false) => {
    crust.wall(a, b, CRUST, 0, 0, inward);
    earth.wall(a, b, WATER, CRUST, 0, inward);
  };
  const wet = waterAt(city);
  for (const rings of city.water) {
    for (const { pts, rim } of rings) {
      pts.forEach((a, i) => {
        if (rim[i]) return;
        // A river can overlap the sea. Their shared edge must not rise out of the water.
        const b = pts[(i + 1) % pts.length], dx = b[0] - a[0], dz = b[1] - a[1];
        const step = 0.02 / (Math.hypot(dx, dz) || 1);
        const inside = (t: number) => {
          const x = a[0] + dx * t, z = a[1] + dz * t;
          return wet([x + dz * step, z - dx * step]) && wet([x - dz * step, z + dx * step]);
        };
        if (!inside(0.1) || !inside(0.9)) bank(a, b, true);
      });
    }
  }
  for (const { side, from, to } of landRuns(city)) {
    if (side === "n") bank([from, -half], [to, -half]);
    if (side === "s") bank([to, half], [from, half]);
    if (side === "w") bank([-half, to], [-half, from]);
    if (side === "e") bank([half, from], [half, to]);
  }
  return { earth: earth.data(), crust: crust.data() };
}
