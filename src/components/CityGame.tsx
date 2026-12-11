import { useEffect, useRef, useState } from "react";

const BLOCK = 420;
const ROAD = 140;
const CELL = BLOCK + ROAD;
const N = 7;
const WORLD = N * CELL + ROAD;

type Car = { x: number; y: number; a: number; v: number; color: string; ai: boolean; dir: number; t: number };
type Rect = { x: number; y: number; w: number; h: number; c: string };

function rng(seed: number) {
  let s = seed;
  return () => ((s = (s * 16807) % 2147483647) / 2147483647);
}

export function CityGame() {
  const ref = useRef<HTMLCanvasElement>(null);
  const [hud, setHud] = useState({ cash: 0, wanted: 0, inCar: false, msg: "Find a car and press E to get in" });

  useEffect(() => {
    const cv = ref.current;
    if (!cv) return;
    const ctx = cv.getContext("2d");
    if (!ctx) return;
    const r = rng(42);
    const colors = ["#2a2f45", "#3b2f4a", "#24414a", "#3a3a3a", "#45302a"];
    const buildings: Rect[] = [];
    const parks: Rect[] = [];
    for (let i = 0; i < N; i++)
      for (let j = 0; j < N; j++) {
        const x = ROAD + i * CELL, y = ROAD + j * CELL;
        if (r() < 0.15) { parks.push({ x, y, w: BLOCK, h: BLOCK, c: "#1f4a2e" }); continue; }
        const h = BLOCK / 2 - 10;
        for (let a = 0; a < 2; a++) for (let b = 0; b < 2; b++)
          buildings.push({ x: x + 5 + a * (h + 10), y: y + 5 + b * (h + 10), w: h, h, c: colors[Math.floor(r() * colors.length)] ?? "#333" });
      }
    const carColors = ["#ff3d7f", "#ffd23d", "#3dd6ff", "#9dff3d", "#ffffff", "#ff8a3d"];
    const roadPos = (k: number) => ROAD / 2 + k * CELL;
    const cars: Car[] = [];
    for (let k = 0; k < 22; k++) {
      const horiz = k % 2 === 0;
      const lane = Math.floor(r() * (N + 1));
      cars.push({
        x: horiz ? r() * WORLD : roadPos(lane) + 30,
        y: horiz ? roadPos(lane) + 30 : r() * WORLD,
        a: horiz ? 0 : Math.PI / 2, v: 0, color: carColors[k % carColors.length] ?? "#fff", ai: true, dir: 1, t: 0,
      });
    }
    const cops: Car[] = [];
    const player = { x: roadPos(0) + 20, y: roadPos(0) + 20, a: 0 };
    let car: Car | null = null;
    let cash = 0, wanted = 0, wantedT = 0, msg = "Find a car and press E to get in", msgT = 4;
    const newTarget = () => ({ x: roadPos(Math.floor(r() * (N + 1))), y: roadPos(Math.floor(r() * (N + 1))) });
    let target = newTarget();
    const keys = new Set<string>();
    const blocked = (x: number, y: number) =>
      x < 0 || y < 0 || x > WORLD || y > WORLD || buildings.some((b) => x > b.x && x < b.x + b.w && y > b.y && y < b.y + b.h);
    const say = (m: string) => { msg = m; msgT = 3; };

    const down = (e: KeyboardEvent) => {
      keys.add(e.key.toLowerCase());
      if (e.key.startsWith("Arrow") || e.key === " ") e.preventDefault();
      if (e.key.toLowerCase() === "e") {
        if (car) {
          player.x = car.x + Math.cos(car.a + Math.PI / 2) * 30;
          player.y = car.y + Math.sin(car.a + Math.PI / 2) * 30;
          car.v = 0; car = null;
        } else {
          const near = [...cars, ...cops].find((c) => Math.hypot(c.x - player.x, c.y - player.y) < 50);
          if (near) {
            if (near.ai && !cops.includes(near)) { wanted = Math.min(5, wanted + 1); wantedT = 12; say("Car stolen! The police are on to you"); }
            near.ai = false; car = near;
          }
        }
      }
    };
    const up = (e: KeyboardEvent) => keys.delete(e.key.toLowerCase());
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);

    let last = performance.now(), raf = 0, hudT = 0;
    const loop = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000); last = now;
      const k = (a: string, b: string) => keys.has(a) || keys.has(b);
      if (car) {
        const acc = k("w", "arrowup") ? 500 : k("s", "arrowdown") ? -350 : 0;
        car.v += acc * dt; car.v *= keys.has(" ") ? 0.9 : 0.985;
        car.v = Math.max(-200, Math.min(520, car.v));
        const steer = (k("a", "arrowleft") ? -1 : 0) + (k("d", "arrowright") ? 1 : 0);
        car.a += steer * dt * 2.6 * Math.min(1, Math.abs(car.v) / 150) * Math.sign(car.v || 1);
        const nx = car.x + Math.cos(car.a) * car.v * dt, ny = car.y + Math.sin(car.a) * car.v * dt;
        if (blocked(nx, ny)) car.v *= -0.3; else { car.x = nx; car.y = ny; }
        player.x = car.x; player.y = car.y; player.a = car.a;
      } else {
        const dx = (k("d", "arrowright") ? 1 : 0) - (k("a", "arrowleft") ? 1 : 0);
        const dy = (k("s", "arrowdown") ? 1 : 0) - (k("w", "arrowup") ? 1 : 0);
        if (dx || dy) {
          const s = 170 * dt / Math.hypot(dx, dy);
          const nx = player.x + dx * s, ny = player.y + dy * s;
          if (!blocked(nx, ny)) { player.x = nx; player.y = ny; }
          player.a = Math.atan2(dy, dx);
        }
      }
      for (const c of cars) {
        if (!c.ai) continue;
        c.v = 160;
        c.x += Math.cos(c.a) * c.v * dt; c.y += Math.sin(c.a) * c.v * dt;
        if (c.x > WORLD) c.x = 0; if (c.x < 0) c.x = WORLD; if (c.y > WORLD) c.y = 0; if (c.y < 0) c.y = WORLD;
        if (!car && Math.hypot(c.x - player.x, c.y - player.y) < 22) { cash = Math.max(0, cash - 50); say("Ouch! Watch the traffic"); player.x -= Math.cos(c.a) * 40; player.y -= Math.sin(c.a) * 40; }
      }
      // police
      if (wanted > 0) {
        wantedT -= dt;
        if (wantedT <= 0) { wanted--; wantedT = 10; if (wanted === 0) say("You lost the police"); }
        while (cops.length < wanted) cops.push({ x: player.x + (r() > 0.5 ? 700 : -700), y: player.y + (r() > 0.5 ? 600 : -600), a: 0, v: 0, color: "#1e3cff", ai: true, dir: 1, t: 0 });
      }
      while (cops.length > wanted) { const c = cops.pop(); if (c === car) car = null; }
      for (const c of cops) {
        if (c === car) continue;
        const want = Math.atan2(player.y - c.y, player.x - c.x);
        let d = want - c.a; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI;
        c.a += Math.max(-3 * dt, Math.min(3 * dt, d));
        c.v = Math.min(430, c.v + 300 * dt);
        const nx = c.x + Math.cos(c.a) * c.v * dt, ny = c.y + Math.sin(c.a) * c.v * dt;
        if (blocked(nx, ny)) { c.v = -80; c.a += 0.8; } else { c.x = nx; c.y = ny; }
        if (Math.hypot(c.x - player.x, c.y - player.y) < 30) {
          if (!car || Math.abs(car.v) < 60) {
            cash = Math.floor(cash / 2); wanted = 0; cops.length = 0;
            if (car) { car.v = 0; car = null; }
            say("Busted! You lost half your cash");
            break;
          }
        }
      }
      if (Math.hypot(target.x - player.x, target.y - player.y) < 50) {
        const pay = car ? 250 : 120; cash += pay; target = newTarget(); say(`Delivery done: +$${pay}`);
      }
      if (msgT > 0) msgT -= dt;

      // draw
      const W = (cv.width = cv.clientWidth), H = (cv.height = cv.clientHeight);
      const zoom = car ? Math.max(0.55, 1 - Math.abs(car.v) / 1400) : 1;
      ctx.fillStyle = "#15151b"; ctx.fillRect(0, 0, W, H);
      ctx.save();
      ctx.translate(W / 2, H / 2); ctx.scale(zoom, zoom); ctx.translate(-player.x, -player.y);
      ctx.fillStyle = "#26262e"; ctx.fillRect(0, 0, WORLD, WORLD);
      ctx.strokeStyle = "#e8c84a55"; ctx.setLineDash([24, 24]); ctx.lineWidth = 3;
      for (let i = 0; i <= N; i++) {
        const p = roadPos(i);
        ctx.beginPath(); ctx.moveTo(p, 0); ctx.lineTo(p, WORLD); ctx.moveTo(0, p); ctx.lineTo(WORLD, p); ctx.stroke();
      }
      ctx.setLineDash([]);
      for (const p of parks) { ctx.fillStyle = "#3a3a42"; ctx.fillRect(p.x - 8, p.y - 8, p.w + 16, p.h + 16); ctx.fillStyle = p.c; ctx.fillRect(p.x, p.y, p.w, p.h); }
      for (const b of buildings) {
        ctx.fillStyle = "#3a3a42"; ctx.fillRect(b.x - 8, b.y - 8, b.w + 16, b.h + 16);
        ctx.fillStyle = "#0008"; ctx.fillRect(b.x + 10, b.y + 10, b.w, b.h);
        ctx.fillStyle = b.c; ctx.fillRect(b.x, b.y, b.w, b.h);
        ctx.strokeStyle = "#ffffff14"; ctx.strokeRect(b.x + 15, b.y + 15, b.w - 30, b.h - 30);
      }
      // target
      const pulse = 30 + Math.sin(now / 200) * 6;
      ctx.fillStyle = "#3dffb455"; ctx.beginPath(); ctx.arc(target.x, target.y, pulse, 0, 7); ctx.fill();
      ctx.strokeStyle = "#3dffb4"; ctx.lineWidth = 3; ctx.stroke();
      const drawCar = (c: Car, cop: boolean) => {
        ctx.save(); ctx.translate(c.x, c.y); ctx.rotate(c.a);
        ctx.fillStyle = "#0007"; ctx.fillRect(-20, -9, 44, 24);
        ctx.fillStyle = c.color; ctx.fillRect(-22, -12, 44, 24);
        ctx.fillStyle = "#111a"; ctx.fillRect(2, -10, 10, 20); ctx.fillRect(-16, -10, 8, 20);
        if (cop) { ctx.fillStyle = Math.floor(now / 150) % 2 ? "#ff2d2d" : "#2d7bff"; ctx.fillRect(-4, -10, 6, 20); }
        ctx.fillStyle = "#fff8b0"; ctx.fillRect(20, -10, 3, 5); ctx.fillRect(20, 5, 3, 5);
        ctx.restore();
      };
      cars.forEach((c) => drawCar(c, false));
      cops.forEach((c) => drawCar(c, true));
      if (!car) {
        ctx.save(); ctx.translate(player.x, player.y); ctx.rotate(player.a);
        ctx.fillStyle = "#ff3d7f"; ctx.beginPath(); ctx.arc(0, 0, 10, 0, 7); ctx.fill();
        ctx.fillStyle = "#ffd9b0"; ctx.beginPath(); ctx.arc(4, 0, 5, 0, 7); ctx.fill();
        ctx.restore();
      }
      ctx.restore();
      // arrow to target
      const ta = Math.atan2(target.y - player.y, target.x - player.x);
      ctx.save(); ctx.translate(W / 2 + Math.cos(ta) * 70, H / 2 + Math.sin(ta) * 70); ctx.rotate(ta);
      ctx.fillStyle = "#3dffb4"; ctx.beginPath(); ctx.moveTo(12, 0); ctx.lineTo(-8, -8); ctx.lineTo(-8, 8); ctx.fill(); ctx.restore();
      // minimap
      const M = 170, s = M / WORLD, mx = W - M - 16, my = H - M - 16;
      ctx.fillStyle = "#000b"; ctx.fillRect(mx - 4, my - 4, M + 8, M + 8);
      ctx.fillStyle = "#333"; ctx.fillRect(mx, my, M, M);
      ctx.fillStyle = "#555"; buildings.forEach((b) => ctx.fillRect(mx + b.x * s, my + b.y * s, b.w * s, b.h * s));
      ctx.fillStyle = "#3dffb4"; ctx.fillRect(mx + target.x * s - 3, my + target.y * s - 3, 6, 6);
      ctx.fillStyle = "#2d7bff"; cops.forEach((c) => ctx.fillRect(mx + c.x * s - 2, my + c.y * s - 2, 4, 4));
      ctx.fillStyle = "#ff3d7f"; ctx.beginPath(); ctx.arc(mx + player.x * s, my + player.y * s, 4, 0, 7); ctx.fill();

      hudT -= dt;
      if (hudT <= 0) { hudT = 0.1; setHud({ cash, wanted, inCar: !!car, msg: msgT > 0 ? msg : "" }); }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => { cancelAnimationFrame(raf); window.removeEventListener("keydown", down); window.removeEventListener("keyup", up); };
  }, []);

  return (
    <div className="relative h-screen w-full overflow-hidden bg-black font-mono text-white">
      <canvas ref={ref} className="h-full w-full" aria-label="Neon Bay city" />
      <div className="pointer-events-none absolute left-4 top-4">
        <h1 className="text-2xl font-black italic tracking-tight text-[#ff3d7f] drop-shadow">NEON BAY</h1>
        <p className="text-3xl font-bold text-[#9dff3d] drop-shadow">${hud.cash.toLocaleString()}</p>
        <p className="mt-1 text-xl tracking-widest text-yellow-300" aria-label={`Wanted level ${hud.wanted}`}>
          {"★".repeat(hud.wanted)}<span className="text-white/25">{"★".repeat(5 - hud.wanted)}</span>
        </p>
      </div>
      {hud.msg && (
        <div className="pointer-events-none absolute left-1/2 top-6 -translate-x-1/2 rounded bg-black/70 px-4 py-2 text-sm">{hud.msg}</div>
      )}
      <div className="pointer-events-none absolute bottom-4 left-4 rounded bg-black/60 px-3 py-2 text-xs leading-5 text-white/80">
        <div>WASD / arrows: move · E: {hud.inCar ? "get out" : "get in car"} · Space: brake</div>
        <div>Reach the green marker for cash. Stealing cars raises your wanted level.</div>
      </div>
    </div>
  );
}
