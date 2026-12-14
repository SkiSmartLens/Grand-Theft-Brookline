# Grand Theft Brookline

A 3D open-world game set in Brookline, Massachusetts, built on the real street map.

Open the site and pick a version on the start screen:

- **Ivaan's version** – the original game, unchanged (`public/classic/`; also kept on the `ivaans-version` branch).
- **New version** – the rebuild: Three.js PBR graphics with shadows, day/night and weather, Rapier car physics,
  a shop on the I key (cars, upgrades, paint, clothes, ammo, shotgun, sniper rifle, RPG and more), multiplayer, and a
  high-detail zone around the start at Coolidge Corner with the real shops' names.

You start where Ivaan's version starts: Beacon Street at Coolidge Corner, by the S.S. Pierce Building.
The three hand-built houses (20 Intervale Road, 6 Bellingham Drive, 28 Conant Road) are under Travel in the Esc menu.

## Run it

```
npm install
npm run dev        # game at http://localhost:8080
npm run server     # optional multiplayer server on ws://localhost:8787
npm test
npm run build      # static site in dist/
```

Without a server the game runs in single-player. See `docs/ARCHITECTURE.md` and `docs/DATA.md`,
`public/models/CREDITS.md` for downloaded models, and `public/textures/README.md` to add photo textures.

play here
https://grand-theft-brookline.lovable.app
