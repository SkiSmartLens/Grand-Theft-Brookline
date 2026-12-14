# How the game is put together

- `index.html` – start screen: choose **Ivaan's version** (`public/classic/`, unchanged) or **New version** (`play.html`).
- `src/game.ts` – the game loop: player, cars, weapons, shop (I key; the game keeps running), HUD, travel menu (Esc).
- `src/world/streamer.ts` + `meshWorker.ts` – streams 2 km² tiles of buildings, ground, roads, fences and trees,
  building meshes in web workers with LOD. The area within 260 m of Coolidge Corner also gets modelled window
  surrounds, sills, lintels, belt courses and storefront frames.
- `src/world/showcase.ts` – the detail zone (300 m around Coolidge Corner): real business signs, the Coolidge Corner
  Theatre marquee, street trees, lamps, benches, meters, bins, bike racks and hydrants, lights at night.
- `src/world/hero.ts` – hand-built houses: 20 Intervale Road, 6 Bellingham Drive, 28 Conant Road (walk all round them).
- `src/render/` – renderer (Three.js, PBR, sun shadows, AgX tone mapping, SSAO, bloom, SMAA), the facade and ground
  shaders, day/night, weather, photo-texture drop-in (`public/textures/`).
- `src/vehicles/` – Rapier ray-cast vehicle physics, damage, lights; procedural bodies plus downloaded glTF models (`glbCars.ts`).
- `server/` – multiplayer server (Node + WebSocket): server-authoritative shop, money and damage, persistent players,
  public and private sessions. `npm run server`. It is not hosted anywhere yet; hosting it needs a server (and may cost money).
- Testing: `npm test` (server), `npm run typecheck`. `play.html?offline&capture` gives a scripted mode for screenshots.
