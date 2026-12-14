// HUD: money, health/armor, weapon and ammo, speed, minimap (from the overview map), full map,
// location name, messages, crosshair, sniper scope, chat and the settings menu.
import { Settings, PRESETS, Quality, saveSettings } from '../core/settings';

export interface Blip { x: number; z: number; color: string; label?: string; size?: number }

export class Hud {
  el: HTMLElement; mini: HTMLCanvasElement; big: HTMLCanvasElement; mapImg: HTMLImageElement | null = null;
  private toasts: HTMLElement; private chatLog: HTMLElement; private chatIn: HTMLInputElement; chatting = false;
  menuOpen = false; bigMap = false; onChat?: (t: string) => void; onSettings?: (s: Settings) => void; onTeleport?: (x: number, z: number) => void; onMenuAction?: (a: string) => void;
  constructor(public W: number, public H: number, overviewUrl: string) {
    this.el = document.createElement('div'); this.el.id = 'hud';
    this.el.innerHTML = `
      <div id="hud-tl"><div id="hud-loc"></div><div id="hud-clock"></div></div>
      <div id="hud-tr"><div id="hud-money">$0</div><div id="hud-lvl"></div><div id="hud-wep"><span id="hud-wname"></span><span id="hud-ammo"></span></div>
        <div class="hud-bar hp"><b id="hud-hp"></b></div><div class="hud-bar ar"><b id="hud-ar"></b></div></div>
      <canvas id="hud-mini" width="220" height="220"></canvas>
      <div id="hud-speed"><b id="hud-kmh">0</b><span>mph</span><div id="hud-nitro"><b></b></div></div>
      <div id="hud-cross"></div><div id="hud-scope"></div><div id="hud-hit"></div>
      <div id="hud-toasts"></div><div id="hud-help"></div>
      <div id="hud-chat"><div id="hud-chatlog"></div><input id="hud-chatin" maxlength="160" placeholder="Say something (Enter to send, Esc to cancel)"></div>
      <div id="hud-net"></div><div id="hud-fps"></div>
      <canvas id="hud-big" width="900" height="900" class="hidden"></canvas>
      <div id="hud-dead" class="hidden"><h1>WASTED</h1><p>Respawning…</p></div>
      <div id="hud-menu" class="hidden"></div>`;
    document.body.appendChild(this.el);
    this.mini = this.el.querySelector('#hud-mini')!; this.big = this.el.querySelector('#hud-big')!;
    this.toasts = this.el.querySelector('#hud-toasts')!; this.chatLog = this.el.querySelector('#hud-chatlog')!; this.chatIn = this.el.querySelector('#hud-chatin')!;
    const img = new Image(); img.src = overviewUrl; img.onload = () => (this.mapImg = img);
    this.chatIn.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.code === 'Enter') { const t = this.chatIn.value.trim(); if (t) this.onChat?.(t); this.closeChat(); } if (e.code === 'Escape') this.closeChat(); });
    this.big.addEventListener('click', (e) => { const r = this.big.getBoundingClientRect(); const x = ((e.clientX - r.left) / r.width) * this.W, z = ((e.clientY - r.top) / r.height) * this.H; if (e.shiftKey) this.onTeleport?.(x, z); });
  }
  openChat() { this.chatting = true; this.el.querySelector('#hud-chat')!.classList.add('open'); this.chatIn.value = ''; document.exitPointerLock?.(); setTimeout(() => this.chatIn.focus(), 0); }
  closeChat() { this.chatting = false; this.el.querySelector('#hud-chat')!.classList.remove('open'); this.chatIn.blur(); }
  chat(from: string, text: string) { const d = document.createElement('div'); d.innerHTML = `<b></b> <span></span>`; d.querySelector('b')!.textContent = from + ':'; d.querySelector('span')!.textContent = text; this.chatLog.appendChild(d); while (this.chatLog.children.length > 8) this.chatLog.firstChild!.remove(); setTimeout(() => d.classList.add('old'), 12000); }
  toast(t: string, kind = '') { const d = document.createElement('div'); d.className = 'toast ' + kind; d.textContent = t; this.toasts.appendChild(d); setTimeout(() => d.classList.add('out'), 3800); setTimeout(() => d.remove(), 4400); while (this.toasts.children.length > 5) this.toasts.firstChild!.remove(); }
  help(t: string) { (this.el.querySelector('#hud-help') as HTMLElement).textContent = t; }
  hitMarker() { const h = this.el.querySelector('#hud-hit') as HTMLElement; h.classList.remove('on'); void h.offsetWidth; h.classList.add('on'); }
  dead(v: boolean) { this.el.querySelector('#hud-dead')!.classList.toggle('hidden', !v); }
  net(t: string) { (this.el.querySelector('#hud-net') as HTMLElement).textContent = t; }

  set(s: { money: number; level: number; hp: number; ar: number; weapon: string; ammo: string; loc: string; clock: string; speed: number | null; nitro: number | null; aiming: boolean; scoped: boolean; fps?: number }) {
    const q = (id: string) => this.el.querySelector('#' + id) as HTMLElement;
    q('hud-money').textContent = '$' + Math.floor(s.money).toLocaleString('en-US'); q('hud-lvl').textContent = 'Level ' + s.level;
    q('hud-hp').style.width = s.hp + '%'; q('hud-ar').style.width = s.ar + '%'; q('hud-wname').textContent = s.weapon; q('hud-ammo').textContent = s.ammo;
    q('hud-loc').textContent = s.loc; q('hud-clock').textContent = s.clock;
    q('hud-speed').style.display = s.speed === null ? 'none' : ''; if (s.speed !== null) q('hud-kmh').textContent = String(Math.round(Math.abs(s.speed) * 2.237));
    const nb = q('hud-nitro'); nb.style.display = s.nitro === null ? 'none' : ''; if (s.nitro !== null) (nb.firstChild as HTMLElement).style.width = s.nitro * 100 + '%';
    q('hud-cross').style.opacity = s.aiming && !s.scoped ? '1' : '0.35'; q('hud-scope').style.display = s.scoped ? 'block' : 'none';
    q('hud-fps').textContent = s.fps ? s.fps + ' fps' : '';
  }

  drawMap(px: number, pz: number, heading: number, blips: Blip[]) {
    const c = this.mini.getContext('2d')!; const S = this.mini.width; const R = 260; // metres shown from centre
    c.save(); c.clearRect(0, 0, S, S); c.beginPath(); c.arc(S / 2, S / 2, S / 2 - 2, 0, Math.PI * 2); c.clip();
    c.fillStyle = '#29352a'; c.fillRect(0, 0, S, S);
    c.translate(S / 2, S / 2); c.rotate(-heading); const k = S / 2 / R; c.scale(k, k); c.translate(-px, -pz);
    if (this.mapImg) c.drawImage(this.mapImg, 0, 0, this.W, this.H);
    for (const b of blips) { c.fillStyle = b.color; c.beginPath(); c.arc(b.x, b.z, (b.size ?? 5) / k, 0, Math.PI * 2); c.fill(); }
    c.restore();
    c.save(); c.translate(S / 2, S / 2); c.fillStyle = '#fff'; c.strokeStyle = '#000'; c.lineWidth = 1.5; c.beginPath(); c.moveTo(0, -9); c.lineTo(6, 7); c.lineTo(0, 3); c.lineTo(-6, 7); c.closePath(); c.fill(); c.stroke(); c.restore();
    c.save(); c.translate(S / 2, S / 2); c.rotate(-heading); c.fillStyle = '#fff'; c.font = 'bold 13px system-ui'; c.textAlign = 'center'; c.fillText('N', 0, -S / 2 + 16); c.restore();
    c.strokeStyle = 'rgba(255,255,255,.6)'; c.lineWidth = 3; c.beginPath(); c.arc(S / 2, S / 2, S / 2 - 2, 0, Math.PI * 2); c.stroke();
    if (this.bigMap) this.drawBig(px, pz, heading, blips);
  }
  toggleBig(v = !this.bigMap) { this.bigMap = v; this.big.classList.toggle('hidden', !v); if (v) document.exitPointerLock?.(); }
  private drawBig(px: number, pz: number, heading: number, blips: Blip[]) {
    const c = this.big.getContext('2d')!; const k = this.big.width / Math.max(this.W, this.H);
    c.fillStyle = '#223'; c.fillRect(0, 0, this.big.width, this.big.height);
    c.save(); c.scale(k, k); if (this.mapImg) c.drawImage(this.mapImg, 0, 0, this.W, this.H);
    for (const b of blips) { c.fillStyle = b.color; c.beginPath(); c.arc(b.x, b.z, (b.size ?? 5) * 2.5, 0, Math.PI * 2); c.fill(); if (b.label) { c.font = '60px system-ui'; c.fillStyle = '#fff'; c.strokeStyle = '#000'; c.lineWidth = 8; c.strokeText(b.label, b.x + 30, b.z + 18); c.fillText(b.label, b.x + 30, b.z + 18); } }
    c.translate(px, pz); c.rotate(heading); c.fillStyle = '#ff3'; c.beginPath(); c.moveTo(0, -60); c.lineTo(40, 45); c.lineTo(-40, 45); c.closePath(); c.fill(); c.restore();
    c.fillStyle = '#fff'; c.font = '16px system-ui'; c.fillText('M to close · Shift-click to travel there', 14, this.big.height - 14);
  }

  menu(open: boolean, s?: Settings, extra?: { room: string; players: number; online: boolean }) {
    this.menuOpen = open; const m = this.el.querySelector('#hud-menu') as HTMLElement; m.classList.toggle('hidden', !open);
    if (!open || !s) return; document.exitPointerLock?.();
    const opt = (k: string, label: string, html: string) => `<label><span>${label}</span>${html}</label>`;
    m.innerHTML = `<div class="menu-panel"><h2>Paused menu <small>(the world keeps running)</small></h2>
      <div class="menu-cols"><section><h3>Graphics</h3>
      ${opt('quality', 'Preset', `<select data-k="quality">${(['low', 'medium', 'high', 'ultra'] as Quality[]).map((q) => `<option ${s.quality === q ? 'selected' : ''}>${q}</option>`).join('')}</select>`)}
      ${opt('shadows', 'Shadows', `<input type="checkbox" data-k="shadows" ${s.shadows ? 'checked' : ''}>`)}
      ${opt('ambientOcclusion', 'Ambient occlusion', `<input type="checkbox" data-k="ambientOcclusion" ${s.ambientOcclusion ? 'checked' : ''}>`)}
      ${opt('antialias', 'Anti-aliasing', `<input type="checkbox" data-k="antialias" ${s.antialias ? 'checked' : ''}>`)}
      ${opt('resolutionScale', 'Resolution', `<input type="range" min="0.5" max="1.5" step="0.05" data-k="resolutionScale" value="${s.resolutionScale}">`)}
      ${opt('viewDistance', 'View distance', `<input type="range" min="600" max="4000" step="100" data-k="viewDistance" value="${s.viewDistance}">`)}
      ${opt('tileRadius', 'Detail radius', `<input type="range" min="1" max="4" step="1" data-k="tileRadius" value="${s.tileRadius}">`)}
      ${opt('fov', 'Field of view', `<input type="range" min="55" max="100" step="1" data-k="fov" value="${s.fov}">`)}
      ${opt('showFps', 'Show FPS', `<input type="checkbox" data-k="showFps" ${s.showFps ? 'checked' : ''}>`)}
      </section><section><h3>Controls and sound</h3>
      ${opt('mouseSens', 'Mouse sensitivity', `<input type="range" min="0.2" max="3" step="0.05" data-k="mouseSens" value="${s.mouseSens}">`)}
      ${opt('invertY', 'Invert mouse Y', `<input type="checkbox" data-k="invertY" ${s.invertY ? 'checked' : ''}>`)}
      ${opt('volume', 'Volume', `<input type="range" min="0" max="1" step="0.05" data-k="volume" value="${s.volume}">`)}
      ${opt('name', 'Your name', `<input type="text" maxlength="16" data-k="name" value="${s.name.replace(/"/g, '')}">`)}
      <h3>Multiplayer</h3><p class="menu-net">${extra?.online ? `Online in session <b>${extra.room}</b> with ${extra.players} player${extra.players === 1 ? '' : 's'}.` : 'Playing offline. Start the server (npm run server) to play together.'}</p>
      <div class="menu-btns"><button data-a="public">Join public session</button><button data-a="private">New private session</button><button data-a="join">Join by code…</button></div>
      <h3>Travel</h3><div class="menu-btns"><button data-a="tp:conant28">28 Conant Road</button><button data-a="tp:intervale20">20 Intervale Road</button><button data-a="tp:bellingham6">6 Bellingham Drive</button><button data-a="tp:coolidge">Coolidge Corner</button><button data-a="tp:o_7">Georges Island</button></div>
      </section></div>
      <div class="menu-foot"><button data-a="resume" class="primary">Resume</button><a href="./">Back to the start screen</a><a href="./classic/">Play Ivaan's version</a></div>
      <details><summary>Controls</summary><p>WASD move · Shift sprint · Space jump · C crouch · mouse look · left click shoot · right click aim · R reload · 1–7 or wheel weapons · F enter/leave or take a parked car · V deliver your car · H lights / siren · Tab camera view · Shift nitro (driving) · Space handbrake · I shop · M map · T chat · Esc menu</p></details></div>`;
    m.querySelectorAll('[data-k]').forEach((el) => el.addEventListener('change', () => {
      const i = el as HTMLInputElement; const k = i.dataset.k as keyof Settings; const v = i.type === 'checkbox' ? i.checked : i.type === 'range' ? +i.value : i.value;
      let ns: Settings = { ...s, [k]: v } as Settings; if (k === 'quality') ns = { ...ns, ...PRESETS[v as Quality] };
      Object.assign(s, ns); saveSettings(s); this.onSettings?.(s); if (k === 'quality') this.menu(true, s, extra);
    }));
    m.querySelectorAll('[data-a]').forEach((b) => b.addEventListener('click', () => this.onMenuAction?.((b as HTMLElement).dataset.a!)));
  }
}
