import { cp, mkdir } from 'node:fs/promises';

const assets = [
  'world.json',
  'height.json',
  'lots.json',
  'gtb.json',
  'grid.png',
  'overview.webp',
  'chunks',
];

await mkdir('dist', { recursive: true });
await Promise.all(
  assets.map((asset) => cp(asset, `dist/${asset}`, { recursive: true })),
);
