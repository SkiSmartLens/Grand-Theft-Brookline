# Model credits

| File | What | Source | Licence |
|---|---|---|---|
| sports-coupe.glb | "Car Concept" by Eric Chadwick, © Darmstadt Graphics Group GmbH (2024) | KhronosGroup/glTF-Sample-Assets, Models/CarConcept | CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/) |

Changes made for the game: the Khronos and 3D Commerce logos, licence plate and steering-wheel emblem were removed,
the tyre-sidewall lettering was flattened, meshes were simplified to about half, textures resized to 1024 px WebP, and
the file was compressed with meshopt (`@gltf-transform`). The car is used for the "Sports Coupe" in the shop.

To add another model, put a `.glb` here (front facing +z, wheels touching y = 0, wheel nodes named) and list it in
`GLB_FILES` in `src/vehicles/glbCars.ts`. Only use models whose licence allows use in a game (CC0, or CC BY with a line here).
