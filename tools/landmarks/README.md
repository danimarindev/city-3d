# Landmarks

[LANDMARKS.md](../../LANDMARKS.md) lists every landmark and says where its shape comes from. The app loads one `.bin` file per landmark from `public/projects/landmarks`. Those files are written by the tools in this folder, never by hand.

## Choose a landmark

`bun run landmark audit` lists the ones that most need work and writes the whole list to `.tmp/landmark-audit.md`. It compares each shape with its height in Wikidata and with how well known the place is. Treat it as a hint: Wikidata has mistakes, and a plain shape is right for a plain building.

## Add or improve a model

You only need Bun and the dependencies of the project. Run these commands from the root of the repository.

1. Find the ID of the landmark in [LANDMARKS.md](../../LANDMARKS.md). If it isn't there, add the place, with its name in English and Spanish and its city in Spanish:

   ```sh
   bun run landmark add "Eiffel Tower" "Torre Eiffel" "París" 48.85826 2.2945
   ```

2. Start the model. This writes a simple house in `tools/landmarks/models/<id>.ts`. Skip this step if the landmark is already modelled by us.

   ```sh
   bun run landmark new <id>
   ```

3. Edit that file and draw it from four sides in `.tmp/<id>.png`. Faces in magenta are turned the wrong way round. Repeat until you like it.

   ```sh
   bun run landmark preview <id>
   ```

4. Write the files that the app loads, then open the link that the command prints while `bun run dev` is running.

   ```sh
   bun run landmark bake <id>
   ```

5. Run `bun test` and commit the model together with the files that changed. A test checks that each `.bin` matches its code.

### Writing a model

- Units are metres. x goes east, y goes up and z goes south, from the `lat` and `lon` of the model.
- [`model.ts`](model.ts) has the shapes, such as boxes, domes, arcades and beams. [`landmark.ts`](landmark.ts) explains the settings of a model.
- `mask` is the outline on the ground where the buildings of the map are taken away.
- A place with several buildings can have `more` pieces. Each one stands at its own height on a slope, and `long` ones, such as walls, follow the ground. See [`alhambra.ts`](models/alhambra.ts).
- Outlines taken from OpenStreetMap go in `outlines/<id>.json`, apart from the code, because they have another license. [`plan.ts`](plan.ts) helps to build on them.
- The colour `"glass"` makes panes that follow the style of the scene and shine at night.
- [`washington-monument.ts`](models/washington-monument.ts) is a short example to start from.
- A file can take up to 150 kB. Most need much less.

Use only measurements and references that you have the right to use, and write the shape yourself. Don't convert models from Google Earth, Sketchfab or other sites.

## Improve a landmark built from map data

Fix it in [OpenStreetMap](https://www.openstreetmap.org/): add its height, roof shape, colours or [building parts](https://wiki.openstreetmap.org/wiki/Simple_3D_Buildings). The change arrives here the next time a maintainer rebuilds the files.

## Rebuild everything from map data

This is a job for maintainers. It downloads data for every place and can change hundreds of files.

Use Python 3.12 with `numpy`, `pyarrow`, `requests` and `shapely`. Build into a separate directory first and compare it with the published files:

```sh
work=$(mktemp -d)
python3 tools/landmarks/fetch.py "$work"
python3 tools/landmarks/fetch.py "$work" --convert
bun tools/landmarks/bake.ts "$work/input" "$work/output"
```

Without the last argument, the build replaces `public/projects/landmarks`.

The download uses the December 16, 2026 release of Overture and takes 250 m either side of each pin. Releases expire. For a newer [available release](https://stac.overturemaps.org/catalog.json), put its ID after the directory in both Python commands. Use a fresh directory when the list of places changes. Only OpenStreetMap features are converted, and heights supplied by other datasets are discarded.

The published files of places 1–120 also used extra OpenStreetMap tags, such as Wikidata IDs, from local extracts that are not in this repository. Without them, the same commands work but some of those landmarks may lose detail.

- `places.json` is the list of places. `n` never changes, because `sites.json` points to it.
- `sites.json` maps places to selected OSM features (`w` for ways, `r` for relations). Use it where a pin is in a square or where several buildings form one monument. An empty list excludes a misleading match. Without an entry, the build uses Wikidata IDs, names and the position of the pin.
- `views.json` sets the front and the size of the square when the build guesses them wrong.

## License

The models in `models/`, the files made from them and the tools are under the [MIT License](../../LICENSE), except for the outlines that some of them take from `outlines/`.

The geometry built from map data uses © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright) and [Overture Maps Foundation](https://docs.overturemaps.org/attribution/). That landmark database, the feature selections in `sites.json` and the outlines in `outlines/` are available under the [Open Database License 1.0](https://opendatacommons.org/licenses/odbl/1-0/).
