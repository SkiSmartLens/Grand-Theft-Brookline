# World data

| Source | Used for | Notes |
|---|---|---|
| Ivaan's original game (`public/classic/`) | street map, 15,588 building footprints and heights, lots, terrain height, trees | converted by `pipeline/gtb_pipeline/sources/legacy.py` |
| Overture Maps (release 2026-11-18.0, anonymous S3) | building parts and heights, addresses, places | places near Coolidge Corner give the 164 real business names and positions on the signs (`pipeline/scripts/showcase_places.py` → `public/world/showcase.json`) |
| City of Boston 3D model, tile O_7 (`data/boston3d/`) | loaded as its own region | tile O_7 is **Georges Island** in Boston Harbor, not Brookline. The Boston 3D model only covers the City of Boston, so it has no Brookline buildings. The OBJ files are used; the SketchUp `.skp` zip was not converted because no SketchUp converter runs on Linux, and the OBJ holds the same geometry. |
| willy's photos of 20 Intervale Road, 6 Bellingham Drive and 28 Conant Road | reference for the hand-built hero houses (`src/world/hero.ts`, `public/world/hero-details.json`) | the photos themselves are **not** in the repo |

The hero house first listed as "1 Bellingham Drive" is built at **6 Bellingham Drive**, as willy corrected.

Sites that could not be reached when this version was built: OpenStreetMap/Overpass/Nominatim, Poly Haven, ambientCG,
Sketchfab, Kenney, Quaternius, listing and Street View photo sites. Storefront photos therefore could not be used; store
names and kinds come from Overture instead.

Rebuild the tiles with `npm run world` (Python 3.11+, `pip install -r pipeline/requirements.txt`).
