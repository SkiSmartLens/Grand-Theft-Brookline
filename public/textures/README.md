# Photo textures (optional)

The game draws its ground, brick, siding and roofs in code. Real photo textures can replace any of these:

1. Put an image in this folder named after its slot: `grass`, `asphalt`, `concrete`, `brick`, `siding`, `shingles` or `wood`
   (`.jpg`, `.png` or `.webp`). A normal map is optional: `brick_normal.jpg`.
2. Run `npm run textures` (the build does this too). It writes `textures.json`.
3. Reload. A slot with no image keeps the drawn look.

Use seamless (tiling) images with a licence that allows use in a game, for example CC0 texture sites, and add a credit line below.
Sites such as Poly Haven and ambientCG could not be reached from the machine that built this version, so none are included yet.

## Credits
(none yet)
