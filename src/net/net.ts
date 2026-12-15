// Casual online multiplayer over Lovable Cloud Realtime. Each browser owns its local player and
// vehicle, broadcasts small state snapshots, and interpolates everyone else. Presence owns the
// roster so departing players disappear. No account or separately hosted WebSocket server is needed.
import type { RealtimeChannel, SupabaseClient } from '@supabase/supabase-js';
import { PROTOCOL, C2S, S2C, NetPlayer, NetVehicle, PlayerLook } from '../../shared/protocol';
import { applyPurchase, newProfile, WEAPONS, type Profile } from '../../shared/catalog';
import { lookFromEquip } from '../../shared/look';
import { cleanChatText, cleanPlayerName, finiteVec, MAX_ROOM_PLAYERS, netTickSeconds, normalizeRoom, roomTopic } from '../../shared/cloudNet';

export interface Snap { tick: number; at: number; players: Map<string, NetPlayer>; vehicles: Map<string, NetVehicle> }
type StateInput = Omit<Extract<C2S, { t: 'state' }>, 't' | 'seq'>;
type PresenceMeta = { name: string; look?: PlayerLook };
type StatePacket = { v: number; from: string; seq: number; player: NetPlayer; vehicle?: NetVehicle };

function makePlayerId(): string {
  try {
    const old = sessionStorage.getItem('gtb.playerId');
    if (old) return old;
    const id = crypto.randomUUID();
    sessionStorage.setItem('gtb.playerId', id);
    return id;
  } catch {
    return globalThis.crypto?.randomUUID?.() ?? 'player-' + Math.random().toString(36).slice(2);
  }
}

export const playerId = makePlayerId();

/** How long a join may take before we give up on it and try again, so the menu never just says "Joining…" */
export const JOIN_TIMEOUT_MS = 12000;

// The Cloud client is loaded only when someone goes online. If this copy of the game was built without the
// Cloud settings (a local build, or a host other than Lovable), the game still loads and plays offline.
let cloud: Promise<SupabaseClient | null> | null = null;
function cloudClient(): Promise<SupabaseClient | null> {
  if (!cloud) {
    const env = import.meta.env;
    cloud = !env.VITE_SUPABASE_URL || !env.VITE_SUPABASE_PUBLISHABLE_KEY
      ? Promise.resolve(null)
      : import('@/integrations/supabase/client').then((m) => m.supabase as unknown as SupabaseClient).catch((e) => { console.warn('[net] online play unavailable:', e); return null; });
  }
  return cloud;
}
const round = (n: number, places = 2) => +n.toFixed(places);
const vec3 = (v: [number, number, number]): [number, number, number] => [round(v[0]), round(v[1]), round(v[2])];

export class Net {
  online = false;
  you = playerId;
  room = '';
  isPrivate = false;
  rtt = 0;
  snaps: Snap[] = [];
  onProfile?: (p: Profile) => void;
  onMsg?: (m: S2C) => void;
  onStatus?: (s: string) => void;

  private channel: RealtimeChannel | null = null;
  private profile: Profile = newProfile(playerId, 'Player');
  private look: PlayerLook = {};
  private current: StateInput | null = null;
  private players = new Map<string, NetPlayer>();
  private vehicles = new Map<string, NetVehicle>();
  private pending = new Map<string, StatePacket>();
  private roster = new Set<string>([playerId]);
  /** players we hear moving but presence hasn't listed (yet): id -> last packet time. Presence can lag or fail; movement is proof enough */
  private heard = new Map<string, number>();
  private sequences = new Map<string, number>();
  private seq = 0;
  private tickN = 0;
  private sendT = 0;
  private lastWire = '';
  private lastSentAt = 0;
  private presenceWire = '';
  private retries = 0;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private generation = 0;
  private want: { room?: string; priv?: boolean } = {};
  private dead = false;
  private client: SupabaseClient | null = null;
  private joinTimer: ReturnType<typeof setTimeout> | null = null;
  private autoRetry = false;

  constructor(public name: string) {
    this.name = cleanPlayerName(name);
    addEventListener('pagehide', () => this.dispose(), { once: true });
  }

  setProfile(profile: Profile) {
    this.profile = profile;
    this.name = cleanPlayerName(profile.name || this.name);
    this.look = lookFromEquip(profile.equip);
    this.syncPresence();
  }

  connect(room?: string, priv = false) {
    if (!this.autoRetry) this.retries = 0; // someone pressed Join: give it a fresh set of tries
    this.autoRetry = false;
    const generation = ++this.generation;
    if (this.retryTimer) clearTimeout(this.retryTimer);
    this.retryTimer = null;
    this.want = { room, priv };
    const destination = normalizeRoom(room, priv);
    this.online = false;
    this.room = destination.code;
    this.isPrivate = destination.priv;
    this.players.clear(); this.vehicles.clear(); this.pending.clear(); this.sequences.clear(); this.snaps = [];
    this.roster = new Set([this.you]); this.heard.clear();
    this.lastWire = ''; this.lastSentAt = 0; this.sendT = 1;
    this.dropChannel();
    this.onStatus?.(destination.priv ? `Joining room ${destination.code}…` : 'Joining the public city…');
    if (this.joinTimer) clearTimeout(this.joinTimer);
    this.joinTimer = setTimeout(() => {
      this.joinTimer = null;
      if (generation !== this.generation || this.online) return;
      console.warn('[net] join timed out');
      this.generation++; this.dropChannel();
      this.onStatus?.('Could not reach the online city — retrying…');
      this.scheduleReconnect();
    }, JOIN_TIMEOUT_MS);
    void cloudClient().then((client) => {
      if (generation !== this.generation) return;
      if (!client) {
        if (this.joinTimer) clearTimeout(this.joinTimer);
        this.joinTimer = null;
        this.onStatus?.('Offline · online play is not set up on this copy of the game');
        this.onMsg?.({ t: 'error', text: 'Online play is not set up on this copy of the game. Play it at the Lovable link to join friends.' });
        return;
      }
      this.client = client;
      this.join(client, generation, destination);
    });
  }

  private dropChannel() {
    const old = this.channel;
    this.channel = null;
    if (old && this.client) void this.client.removeChannel(old).catch(() => {});
  }

  private join(client: SupabaseClient, generation: number, destination: { code: string; priv: boolean }) {
    const channel = client.channel(roomTopic(destination.code, destination.priv), {
      config: { broadcast: { self: false }, presence: { key: this.you } },
    });
    this.channel = channel;

    channel
      .on('broadcast', { event: 'state' }, ({ payload }) => this.receiveState(payload as StatePacket))
      .on('broadcast', { event: 'chat' }, ({ payload }) => {
        if (!payload || typeof payload !== 'object') return;
        const p = payload as { from?: string; name?: string; text?: string };
        if (!p.from || !this.known(p.from)) return;
        const text = cleanChatText(p.text);
        if (text) this.onMsg?.({ t: 'chat', from: cleanPlayerName(p.name), text });
      })
      .on('broadcast', { event: 'shot' }, ({ payload }) => this.receiveShot(payload))
      .on('broadcast', { event: 'boom' }, ({ payload }) => {
        if (!payload || typeof payload !== 'object') return;
        const p = payload as Extract<S2C, { t: 'boom' }>;
        if (p.by === this.you || !this.known(p.by) || !finiteVec(p.at, 3)) return;
        this.onMsg?.({ t: 'boom', by: p.by, at: p.at as [number, number, number], w: String(p.w ?? '').slice(0, 12) });
      })
      .on('broadcast', { event: 'demolish' }, ({ payload }) => {
        if (!payload || typeof payload !== 'object') return;
        const p = payload as Extract<S2C, { t: 'demolish' }>;
        if (!this.known(p.by) || !Array.isArray(p.ids)) return;
        const ids = p.ids.filter((id) => typeof id === 'string' && /^\d+_\d+:\d+$/.test(id)).slice(0, 500);
        if (ids.length) this.onMsg?.({ t: 'demolish', by: p.by, ids, d: finiteVec(p.d, 3) ? p.d as [number, number, number] : undefined });
      })
      .on('broadcast', { event: 'died' }, ({ payload }) => {
        if (!payload || typeof payload !== 'object') return;
        const p = payload as Extract<S2C, { t: 'died' }>;
        if (p.by && !this.known(p.by)) return;
        if (typeof p.who === 'string' && this.known(p.who)) this.onMsg?.({ t: 'died', who: p.who, by: p.by, w: p.w });
      })
      .on('presence', { event: 'sync' }, () => this.syncRoster())
      .subscribe(async (status, err) => {
        if (generation !== this.generation || channel !== this.channel) return;
        console.log('[net] channel:', status, destination.code);
        if (status === 'SUBSCRIBED') {
          const others = Object.keys(channel.presenceState<PresenceMeta>()).filter((id) => id !== this.you);
          if (others.length >= MAX_ROOM_PLAYERS) {
            this.onStatus?.('The public city is full (8 players). Try again in a minute.');
            this.onMsg?.({ t: 'error', text: 'The public city is full right now (8 players). Try again in a minute.' });
            this.generation++;
            if (this.joinTimer) clearTimeout(this.joinTimer);
            this.joinTimer = null;
            this.dropChannel();
            return;
          }
          const tracked = await channel.track({ name: this.name, look: this.look });
          if (generation !== this.generation) return;
          if (tracked !== 'ok') {
            console.warn('[net] presence track failed:', tracked);
            this.generation++; this.dropChannel();
            this.onStatus?.('Could not join the online city — retrying…');
            this.scheduleReconnect();
            return;
          }
          if (this.joinTimer) clearTimeout(this.joinTimer);
          this.joinTimer = null;
          this.online = true;
          this.retries = 0;
          this.presenceWire = JSON.stringify({ name: this.name, look: this.look });
          this.syncRoster();
          this.onMsg?.({ t: 'welcome', v: PROTOCOL, you: this.you, token: '', room: destination.code, private: destination.priv, profile: this.profile, tick: 0 });
          return;
        }
        if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
          console.warn('[net] channel', status, err?.message ?? '');
          this.online = false;
          this.onStatus?.('Connection lost — retrying…');
          this.scheduleReconnect();
        }
      });
  }

  private scheduleReconnect() {
    if (this.retryTimer || this.retries >= 5) {
      if (this.retries >= 5) this.onStatus?.('Offline — choose Join public city to retry');
      return;
    }
    this.retries++;
    this.retryTimer = setTimeout(() => {
      this.retryTimer = null;
      this.autoRetry = true;
      this.connect(this.want.room, this.want.priv);
    }, 3000);
  }

  dispose() {
    this.generation++;
    this.online = false;
    if (this.retryTimer) clearTimeout(this.retryTimer);
    this.retryTimer = null;
    if (this.joinTimer) clearTimeout(this.joinTimer);
    this.joinTimer = null;
    this.dropChannel();
  }

  private syncPresence() {
    if (!this.online || !this.channel) return;
    const wire = JSON.stringify({ name: this.name, look: this.look });
    if (wire === this.presenceWire) return;
    this.presenceWire = wire;
    void this.channel.track({ name: this.name, look: this.look });
  }

  private known(id: string) { return this.roster.has(id) || this.heard.has(id); }
  private count() { let n = this.roster.size; for (const id of this.heard.keys()) if (!this.roster.has(id)) n++; return n; }
  /** forget players heard only through movement once they go quiet */
  private pruneHeard() {
    const now = performance.now(); let gone = false;
    for (const [id, t] of this.heard) {
      if (this.roster.has(id)) { this.heard.delete(id); continue; }
      if (now - t < 6000) continue;
      this.heard.delete(id); gone = true;
      this.players.delete(id); this.sequences.delete(id);
      for (const [key, vehicle] of this.vehicles) if (vehicle.owner === id) this.vehicles.delete(key);
    }
    if (gone) { this.pushSnap(); this.status(); }
  }
  private status() {
    if (!this.online) return;
    const count = this.count();
    this.onStatus?.(`Online · ${this.isPrivate ? 'Room ' + this.room : 'Public city'} · ${count}/${MAX_ROOM_PLAYERS} player${count === 1 ? '' : 's'}`);
  }
  private syncRoster() {
    const channel = this.channel;
    if (!channel) return;
    const state = channel.presenceState<PresenceMeta>();
    const previous = this.roster;
    const next = new Set(Object.keys(state));
    next.add(this.you);
    this.roster = next;
    for (const id of next) {
      if (id === this.you || previous.has(id)) continue;
      const name = cleanPlayerName(state[id]?.[0]?.name);
      this.onMsg?.({ t: 'event', text: `${name} joined.` });
      const early = this.pending.get(id);
      if (early) { this.pending.delete(id); this.applyState(early); }
    }
    for (const id of previous) {
      if (id === this.you || next.has(id)) continue;
      this.onMsg?.({ t: 'event', text: `${this.players.get(id)?.n ?? 'A player'} left.` });
      this.players.delete(id); this.pending.delete(id); this.sequences.delete(id);
      for (const [key, vehicle] of this.vehicles) if (vehicle.owner === id) this.vehicles.delete(key);
    }
    this.pushSnap();
    this.status();
  }

  private broadcast(event: string, payload: Record<string, unknown>) {
    if (!this.online || !this.channel || document.hidden) return;
    void this.channel.send({ type: 'broadcast', event, payload }).catch(() => {
      this.online = false;
      this.onStatus?.('Connection lost — retrying…');
      this.scheduleReconnect();
    });
  }

  send(m: C2S) {
    if (!this.online) return;
    switch (m.t) {
      case 'chat': {
        const text = cleanChatText(m.text);
        if (!text) return;
        this.onMsg?.({ t: 'chat', from: this.name, text });
        this.broadcast('chat', { from: this.you, name: this.name, text });
        return;
      }
      case 'shot': this.broadcast('shot', { ...m, by: this.you }); return;
      case 'boom': this.broadcast('boom', { ...m, by: this.you }); return;
      case 'demolish': this.broadcast('demolish', { t: 'demolish', by: this.you, ids: [m.id], d: m.d }); return;
      case 'respawn':
        this.dead = false;
        if (this.current) this.current = { ...this.current, hp: 100, ar: 0 };
        this.lastWire = '';
        return;
      case 'exitVeh': this.lastWire = ''; return;
      default: return; // purchases, equipment and earnings stay in the local profile store
    }
  }

  private receiveShot(payload: unknown) {
    if (!payload || typeof payload !== 'object') return;
    const p = payload as Extract<C2S, { t: 'shot' }> & { by?: string };
    const by = String(p.by ?? '');
    if (!by || by === this.you || !this.known(by) || !finiteVec(p.o, 3) || !finiteVec(p.d, 3)) return;
    const def = WEAPONS[p.w];
    if (!def) return;
    const shot: S2C = { t: 'shot', by, w: p.w, o: p.o, d: p.d };
    this.onMsg?.(shot);
    if (p.hit !== this.you || this.dead || def.projectile) return;
    const pellets = Math.max(1, Math.min(def.pellets, Math.floor(Number(p.n) || 1)));
    let damage = def.dmg * pellets;
    let hp = Math.max(0, Math.min(100, this.current?.hp ?? 100));
    let ar = Math.max(0, Math.min(100, this.current?.ar ?? 0));
    const absorbed = Math.min(ar, damage * 0.7);
    ar -= absorbed; damage -= absorbed; hp = Math.max(0, hp - damage);
    if (this.current) this.current = { ...this.current, hp, ar };
    this.lastWire = '';
    this.onMsg?.({ t: 'hit', by, dmg: Math.round(damage), hp, ar, w: p.w });
    if (hp <= 0) {
      this.dead = true;
      const died: S2C = { t: 'died', who: this.you, by, w: p.w };
      this.onMsg?.(died);
      this.broadcast('died', died);
    }
  }

  private receiveState(packet: StatePacket) {
    if (!packet || packet.v !== PROTOCOL || typeof packet.from !== 'string' || packet.from === this.you || !Number.isFinite(packet.seq)) return;
    const p = packet.player;
    if (!p || !finiteVec(p.p, 3) || !Number.isFinite(p.r) || (p.v !== undefined && !finiteVec(p.v, 3))) return;
    if (packet.vehicle && (!finiteVec(packet.vehicle.p, 3) || !finiteVec(packet.vehicle.q, 4))) return;
    if (!this.roster.has(packet.from)) { const fresh = !this.heard.has(packet.from); this.heard.set(packet.from, performance.now()); if (fresh) this.status(); }
    this.applyState(packet);
  }

  private applyState(packet: StatePacket) {
    if ((this.sequences.get(packet.from) ?? -1) >= packet.seq) return;
    this.sequences.set(packet.from, packet.seq);
    const p = packet.player;
    const player: NetPlayer = {
      ...p,
      id: packet.from,
      n: cleanPlayerName(p.n),
      p: [...p.p] as [number, number, number],
      v: p.v ? [...p.v] as [number, number, number] : [0, 0, 0],
      hp: Math.max(0, Math.min(100, Number(p.hp) || 0)),
      ar: Math.max(0, Math.min(100, Number(p.ar) || 0)),
      look: p.look && typeof p.look === 'object' ? p.look : {},
    };
    this.players.set(packet.from, player);
    const nextVehicleId = packet.vehicle ? packet.from + '/' + String(packet.vehicle.id).split('/').pop()!.slice(0, 60) : undefined;
    for (const [key, vehicle] of this.vehicles) if (vehicle.owner === packet.from && vehicle.id !== nextVehicleId) this.vehicles.delete(key);
    if (packet.vehicle) {
      const v = packet.vehicle;
      const id = packet.from + '/' + String(v.id).split('/').pop()!.slice(0, 60);
      this.vehicles.set(id, {
        ...v, id, model: String(v.model).slice(0, 20), owner: packet.from, drv: player.m === 1 ? packet.from : undefined,
        hp: Math.max(0, Math.min(100, Number(v.hp) || 0)), paint: Number(v.paint) >>> 0,
      });
    }
    this.pushSnap();
  }

  private pushSnap() {
    this.snaps.push({ tick: ++this.tickN, at: performance.now(), players: new Map(this.players), vehicles: new Map(this.vehicles) });
    if (this.snaps.length > 30) this.snaps.shift();
  }

  /** Quantized state upload, on change plus a one-second keepalive for late joiners. */
  tick(dt: number, state: StateInput) {
    this.current = state;
    if (!this.online || document.hidden) return;
    this.syncPresence();
    this.sendT += dt;
    this.pruneHeard();
    const interval = netTickSeconds(this.count());
    if (this.sendT < interval) return;
    this.sendT = 0;

    const player: NetPlayer = {
      id: this.you, n: cleanPlayerName(this.name), p: vec3(state.p), r: round(state.r, 3), v: vec3(state.v), m: state.m === 1 ? 1 : 0,
      veh: state.veh ? this.you + '/' + state.veh : undefined,
      hp: Math.max(0, Math.min(100, Math.round(state.hp ?? 100))), ar: Math.max(0, Math.min(100, Math.round(state.ar ?? 0))),
      w: state.w, look: this.look, a: state.a ?? 0,
    };
    let vehicle: NetVehicle | undefined;
    if (state.m === 1 && state.veh && state.vq && state.vm) {
      vehicle = {
        id: this.you + '/' + state.veh, model: state.vm.slice(0, 20), paint: (state.vc ?? 0x888888) >>> 0,
        p: vec3(state.p), q: [round(state.vq[0], 4), round(state.vq[1], 4), round(state.vq[2], 4), round(state.vq[3], 4)],
        v: vec3(state.v), d: -1, drv: this.you, hp: 100, owner: this.you,
      };
    }
    const wire = JSON.stringify({ player, vehicle });
    const now = performance.now();
    if (wire === this.lastWire && now - this.lastSentAt < 1000) return;
    this.lastWire = wire; this.lastSentAt = now;
    this.broadcast('state', { v: PROTOCOL, from: this.you, seq: ++this.seq, player, vehicle });
  }

  /** Interpolated remote view about 110 ms in the past; never extrapolates beyond a packet. */
  sample(): { a: Snap; b: Snap; k: number } | null {
    if (this.snaps.length < 2) return this.snaps.length ? { a: this.snaps[0], b: this.snaps[0], k: 0 } : null;
    const t = performance.now() - 110;
    for (let i = this.snaps.length - 1; i > 0; i--) {
      const a = this.snaps[i - 1], b = this.snaps[i];
      if (a.at <= t) return { a, b, k: Math.min(1, Math.max(0, (t - a.at) / Math.max(1, b.at - a.at))) };
    }
    return { a: this.snaps[0], b: this.snaps[0], k: 0 };
  }

  /** Kept for the shop's existing async interface; Cloud play uses the same local purchase rules. */
  async buy(item: string) {
    const result = applyPurchase(this.profile, item);
    if (!result.ok) return { ok: false, reason: result.reason };
    this.setProfile(result.profile);
    this.onProfile?.(result.profile);
    return { ok: true };
  }
}
