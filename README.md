# City 3D

Turn a place on the map into a 3D model in your browser. [Try the live demo](https://projects.danimarin.dev/city).

![The Eiffel Tower and the Seine in Snow mode](public/projects/city.jpg)

- Search for any city or landmark on Earth, or pick a spot on the map.
- Switch between Snow, Day, Sunset, Night and Blueprint.
- Adjust the area from 250 m to 1.6 km across.
- Save a PNG image or download the 3D model as a GLB file.
- Share a link that opens the same place, area and style.

## Run locally

Use Node.js 22 and Bun 1.3. From the repository root, run

```sh
bun install --frozen-lockfile
bun run dev
```

Open [localhost:3000/city](http://localhost:3000/city). No API keys or environment variables are required. Search uses [Photon](https://photon.komoot.io/) and map tiles come from OpenFreeMap, so you'll need an internet connection to explore new places.

Run `bun test` for offline regression tests and `bun run lint` to check the code. For a production build, run `bun run build` followed by `bun run start`.

## Deployment

The app runs under `/city`. Forward both `/city` and `/city/*` to the Next.js server on port 3000. Preserve the path and query string, including for `/city/_next/*` and `/city/projects/*`. Use `/city` for health checks. Other paths on the same host can stay with the existing site.

### Optional analytics

Leave `NEXT_PUBLIC_GTM_ID` empty to disable analytics and the consent prompt. To enable them, set your public Google Tag Manager container ID in the build environment and rebuild. For local testing, copy [.env.example](.env.example) to `.env.local` and restart the dev server.

The app loads GTM after consent and remembers the choice on this origin. Visitors can change it in the footer. The events `city_build`, `city_picture`, `city_glb` and `city_share` include the place name as `city`. Serve your cookie policy at `/cookies` on the same host when enabling analytics.

## How it works

Next.js, React and TypeScript power the app. MapLibre GL handles map selection. A worker decodes vector tiles with @mapbox/vector-tile and pbf, and Three.js renders the scene and exports GLB files. Sharp generates link previews on the server.

## Contributing

Bug reports and pull requests are welcome. Read the [contributing guide](CONTRIBUTING.md) first.

## Data and license

Map data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright) and [Overture Maps Foundation](https://docs.overturemaps.org/attribution/). Tiles use the [OpenMapTiles](https://openmaptiles.org/) schema and are served by [OpenFreeMap](https://openfreemap.org/). Missing building heights are estimated.

The code is licensed under [MIT](LICENSE). The map-derived landmark database is available under [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). Bundled fonts include their [SIL Open Font Licenses](fonts/).

By [Dani Marín](https://danimarin.dev) · [@danimarin_04](https://x.com/danimarin_04)
