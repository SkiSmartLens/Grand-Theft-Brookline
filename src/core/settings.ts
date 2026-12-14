export type Quality = 'low' | 'medium' | 'high' | 'ultra';
export interface Settings {
  quality: Quality; shadows: boolean; ambientOcclusion: boolean; antialias: boolean;
  resolutionScale: number; fov: number; viewDistance: number; tileRadius: number;
  mouseSens: number; invertY: boolean; volume: number; showFps: boolean; name: string;
}
const KEY = 'gtb.settings.v2';
export const PRESETS: Record<Quality, Partial<Settings>> = {
  low: { shadows: false, ambientOcclusion: false, antialias: false, viewDistance: 900, tileRadius: 1 },
  medium: { shadows: true, ambientOcclusion: false, antialias: true, viewDistance: 1400, tileRadius: 2 },
  high: { shadows: true, ambientOcclusion: true, antialias: true, viewDistance: 2000, tileRadius: 2 },
  ultra: { shadows: true, ambientOcclusion: true, antialias: true, viewDistance: 2800, tileRadius: 3 },
};
export function defaultSettings(): Settings {
  const mobile = /Android|iPhone|iPad/i.test(navigator.userAgent);
  const q: Quality = mobile ? 'low' : 'high';
  return { quality: q, shadows: true, ambientOcclusion: true, antialias: true, resolutionScale: 1, fov: 68, viewDistance: 2000, tileRadius: 2,
    mouseSens: 1, invertY: false, volume: 0.7, showFps: false, name: '', ...PRESETS[q] };
}
export function loadSettings(): Settings {
  try { return { ...defaultSettings(), ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch { return defaultSettings(); }
}
export function saveSettings(s: Settings) { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* private mode */ } }
