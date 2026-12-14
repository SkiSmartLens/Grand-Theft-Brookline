// Multiplayer client. Connects to the game server over WebSocket, sends our state at 20 Hz and
// keeps a short snapshot buffer of everyone else for smooth interpolation. With no server the
// game runs offline.
import { PROTOCOL, TICK_HZ, C2S, S2C, NetPlayer, NetVehicle } from '../../shared/protocol';
import type { Profile } from '../../shared/catalog';

export interface Snap { tick: number; at: number; players: Map<string, NetPlayer>; vehicles: Map<string, NetVehicle> }

export function serverUrl() {
  const q = new URLSearchParams(location.search).get('server');
  if (q) return q;
  const env = (import.meta as any).env?.VITE_GTB_SERVER as string | undefined;
  if (env) return env;
  const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${proto}//${location.hostname || 'localhost'}:8787`;
}

export class Net {
  ws: WebSocket | null = null; online = false; you = ''; room = ''; isPrivate = false; rtt = 0; private seq = 0; private reqN = 0;
  snaps: Snap[] = []; private offset = 0; private pending = new Map<number, (r: { ok: boolean; reason?: string }) => void>();
  onProfile?: (p: Profile) => void; onMsg?: (m: S2C) => void; onStatus?: (s: string) => void;
  private token = localStorage.getItem('gtb.token') || ''; private sendT = 0; private retry = 0; private want: { room?: string; priv?: boolean } = {};
  constructor(public name: string) {}

  connect(room?: string, priv?: boolean) {
    this.want = { room, priv };
    try { this.ws?.close(); } catch { /* */ }
    const url = serverUrl(); this.onStatus?.('Connecting to ' + url.replace(/^wss?:\/\//, '') + '…');
    let ws: WebSocket; try { ws = new WebSocket(url); } catch { this.onStatus?.('Offline'); return; }
    this.ws = ws;
    const timeout = setTimeout(() => { if (!this.online) { ws.close(); } }, 4000);
    ws.onopen = () => { this.send({ t: 'hello', v: PROTOCOL, token: this.token || undefined, name: this.name, room, private: priv }); };
    ws.onmessage = (e) => this.handle(JSON.parse(e.data) as S2C);
    ws.onclose = () => { clearTimeout(timeout); const was = this.online; this.online = false; this.onStatus?.(was ? 'Disconnected, playing offline' : 'Offline (no server found)'); if (was && this.retry++ < 5) setTimeout(() => this.connect(this.want.room, this.want.priv), 3000); };
    ws.onerror = () => { /* close follows */ };
  }
  send(m: C2S) { if (this.ws?.readyState === 1) this.ws.send(JSON.stringify(m)); }

  private handle(m: S2C) {
    switch (m.t) {
      case 'welcome': this.online = true; this.retry = 0; this.you = m.you; this.room = m.room; this.isPrivate = m.private; this.token = m.token; localStorage.setItem('gtb.token', m.token);
        this.onStatus?.(`Online · ${m.private ? 'private session ' + m.room : 'public session'}`); this.onProfile?.(m.profile); break;
      case 'snap': {
        const now = performance.now(); this.offset = this.offset ? this.offset * 0.95 + (now - m.ts) * 0.05 : now - m.ts;
        this.snaps.push({ tick: m.tick, at: m.ts + this.offset, players: new Map(m.players.map((p) => [p.id, p])), vehicles: new Map(m.vehicles.map((v) => [v.id, v])) });
        if (this.snaps.length > 30) this.snaps.shift(); break;
      }
      case 'profile': this.onProfile?.(m.profile); if (m.req !== undefined) { this.pending.get(m.req)?.({ ok: !!m.ok, reason: m.reason }); this.pending.delete(m.req); } break;
      case 'pong': this.rtt = performance.now() - m.ts; break;
    }
    this.onMsg?.(m);
  }

  buy(item: string) { return new Promise<{ ok: boolean; reason?: string }>((res) => { const req = ++this.reqN; this.pending.set(req, res); this.send({ t: 'buy', item, req }); setTimeout(() => { if (this.pending.has(req)) { this.pending.delete(req); res({ ok: false, reason: 'Server did not answer' }); } }, 5000); }); }

  /** throttled state upload */
  tick(dt: number, s: Omit<Extract<C2S, { t: 'state' }>, 't' | 'seq'>) {
    if (!this.online) return; this.sendT += dt; if (this.sendT < 1 / TICK_HZ) return; this.sendT = 0;
    this.send({ t: 'state', seq: ++this.seq, ...s });
    if (this.seq % 40 === 0) this.send({ t: 'ping', ts: performance.now() });
  }

  /** interpolated view of the world ~100 ms in the past */
  sample(): { a: Snap; b: Snap; k: number } | null {
    if (this.snaps.length < 2) return this.snaps.length ? { a: this.snaps[0], b: this.snaps[0], k: 0 } : null;
    const t = performance.now() - 110;
    for (let i = this.snaps.length - 1; i > 0; i--) { const a = this.snaps[i - 1], b = this.snaps[i]; if (a.at <= t) return { a, b, k: Math.min(1.5, (t - a.at) / Math.max(1, b.at - a.at)) }; }
    return { a: this.snaps[0], b: this.snaps[0], k: 0 };
  }
}
