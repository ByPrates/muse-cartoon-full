// Timeline do vídeo do Muse / Neluqo (60 s, 6 cenas de 10 s) no pipeline da ponte:
// shots de 300 f, câmaras com glides smootherstep + push-in em todos os holds, DOF nos close-ups,
// FLASH_AT depois do hook, XFADE nas mudanças de lugar. tau = tempo da cena em segundos (t local).
export const FPS = 30;
export const TOTAL = 1800;
export const D0 = 0; // chão da praça (m) — o mundo é plano, sem rio nem ponte
export type V3 = [number, number, number];

export const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
export const smooth = (x: number) => { const u = clamp01(x); return u * u * (3 - 2 * u); };
export const easeOut = (u: number) => 1 - (1 - clamp01(u)) ** 4;

export type Light = "day" | "golden";
export type ShotDef = { id: number; a: number; b: number; light: Light; tau: (t: number) => number };
export const SHOTS: ShotDef[] = [
  { id: 1, a: 0, b: 300, light: "day", tau: (t) => t },      // hook: moedas douradas a cair
  { id: 2, a: 300, b: 600, light: "day", tau: (t) => t - 10 }, // cadastro: telemóvel com o app Muse
  { id: 3, a: 600, b: 900, light: "day", tau: (t) => t - 20 }, // código: painel E9J5I6
  { id: 4, a: 900, b: 1200, light: "day", tau: (t) => t - 30 }, // o que fazer: portátil
  { id: 5, a: 1200, b: 1500, light: "golden", tau: (t) => t - 40 }, // Muse faz: confete, dourado
  { id: 6, a: 1500, b: 1800, light: "golden", tau: (t) => t - 50 }, // CTA: painel E9J5I6, dourado
];
/** crossfades (frames) nas mudanças de lugar; flash branco de 4 f depois do hook */
export const XFADE: Record<number, number> = { 2: 6, 3: 8, 4: 6, 5: 8, 6: 8 };
export const FLASH_AT = 300;

export const shotAt = (f: number) => SHOTS.find((s) => f >= s.a && f < s.b) ?? SHOTS[SHOTS.length - 1];
export const layersAt = (f: number): { id: number; alpha: number }[] => {
  for (const s of SHOTS) {
    const x = XFADE[s.id];
    if (x && f >= s.a - x / 2 && f < s.a + x / 2) return [{ id: s.id - 1, alpha: 1 }, { id: s.id, alpha: (f - (s.a - x / 2) + 1) / (x + 1) }];
  }
  return [{ id: shotAt(f).id, alpha: 1 }];
};

// ---------------- camera ----------------
export type Cam = { pos: V3; look: V3; fov: number; roll: number };
type Shot = Partial<Cam> & { pos: V3; look: V3 };
type Key = { f: number; dur?: number; cut?: boolean; s: (f: number) => Shot };
export const glide = (u: number) => { const x = clamp01(u); return x * x * x * (x * (6 * x - 15) + 10); };
const mix = (a: Cam, b: Cam, k: number): Cam => ({
  pos: a.pos.map((v, i) => v + (b.pos[i] - v) * k) as V3, look: a.look.map((v, i) => v + (b.look[i] - v) * k) as V3,
  fov: a.fov + (b.fov - a.fov) * k, roll: a.roll + (b.roll - a.roll) * k,
});
const full = (c: Shot): Cam => ({ fov: 40, roll: 0, ...c });
const run = (keys: Key[], f: number) => {
  let cur = full(keys[0].s(f));
  for (let i = 1; i < keys.length; i++) {
    const k = keys[i];
    if (f < k.f) break;
    cur = k.cut ? full(k.s(f)) : mix(cur, full(k.s(f)), glide((f - k.f) / (k.dur ?? 24)));
  }
  return cur;
};
/** push-in desde f0: o sujeito cresce ~rate por frame; `punch` sobe-o nos primeiros n frames */
const pushK = (f: number, f0: number, rate: number, punch = 0, n = 35) => {
  const x = Math.max(0, f - f0);
  let s = rate * x;
  if (punch > rate) for (let i = 0; i < Math.min(x, n); i++) s += (punch - rate) * Math.max(0, Math.min(1, (i + 0.5) / 8, (n - i - 0.5) / 8));
  return Math.exp(-s);
};
const dolly = (pos: V3, look: V3, k: number, rest: Partial<Cam> = {}): Shot =>
  ({ pos: [look[0] + (pos[0] - look[0]) * k, look[1] + (pos[1] - look[1]) * k, look[2] + (pos[2] - look[2]) * k], look, ...rest });
const zoom = (pos: V3, look: V3, fov: number, k: number, rest: Partial<Cam> = {}): Shot =>
  ({ pos, look, fov: (360 / Math.PI) * Math.atan(Math.tan((fov * Math.PI) / 360) * k), ...rest });

// praça centrada na origem; herói em (0, 0, 0). Todas as câmaras olham para a praça a partir de -z.
// shot 1 (hook): wide 3/4 -> MS do herói a acenar
const S1a = (f: number) => dolly([6.5, 3.6, -11], [0, 1.3, 0], pushK(f, 0, 0.0022), { fov: 44 });
const S1b = (f: number) => dolly([3.2, 2.2, -7.5], [0, 1.5, 0], pushK(f, 120, 0.002, 0.006, 35), { fov: 40, roll: -0.03 });
// shot 2 (cadastro): MS do herói + telemóvel grande à direita (câmaras recuadas: o telemóvel tapava o herói)
const S2a = (f: number) => dolly([5.5, 2.6, -10.5], [0.2, 1.3, 0], pushK(f, 300, 0.0022), { fov: 44 });
const S2b = (f: number) => dolly([3.5, 2.1, -8], [0.3, 1.4, 0], pushK(f, 420, 0.002), { fov: 40 });
// shot 3 (código): close-up do herói a apontar, painel E9J5I6 atrás (push-in suave p/ o painel caber até ao fim)
const S3a = (f: number) => dolly([0.9, 2.0, -6.8], [0, 1.7, 0.5], pushK(f, 600, 0.0012), { fov: 38 });
const S3b = (f: number) => dolly([0.5, 1.85, -5.8], [0, 1.7, 0.3], pushK(f, 750, 0.0012), { fov: 36, roll: 0.03 });
// shot 4 (o que fazer): MS do herói ao portátil -> mais perto (câmaras recuadas: o 9:16 é estreito)
const S4a = (f: number) => dolly([6.5, 2.6, -10.5], [0, 1.1, 0.3], pushK(f, 900, 0.0022), { fov: 44 });
const S4b = (f: number) => dolly([4.2, 2.1, -7.6], [0, 1.2, 0.3], pushK(f, 1050, 0.002), { fov: 40, roll: -0.03 });
// shot 5 (Muse faz, golden): wide da celebração com confete
const S5a = (f: number) => dolly([7.5, 4.2, -12], [0, 1.3, 0], pushK(f, 1200, 0.002), { fov: 44 });
const S5b = (f: number) => dolly([4.5, 2.6, -8.5], [0, 1.5, 0], pushK(f, 1330, 0.002, 0.005, 35), { fov: 40, roll: 0.03 });
// shot 6 (CTA, golden): close-up do herói a acenar/apontar, painel E9J5I6 atrás (push-in suave)
const S6a = (f: number) => dolly([0.9, 2.0, -6.8], [0, 1.7, 0.5], pushK(f, 1500, 0.0012), { fov: 38 });
const S6b = (f: number) => dolly([0.5, 1.85, -5.8], [0, 1.7, 0.3], pushK(f, 1650, 0.0012), { fov: 36, roll: -0.03 });

const CAMS: Record<number, Key[]> = {
  1: [
    { f: 0, s: S1a },
    { f: 120, dur: 30, s: S1b },
  ],
  2: [
    { f: 300, s: S2a },
    { f: 420, dur: 28, s: S2b },
  ],
  3: [
    { f: 600, s: S3a },
    { f: 750, dur: 28, s: S3b },
  ],
  4: [
    { f: 900, s: S4a },
    { f: 1050, dur: 28, s: S4b },
  ],
  5: [
    { f: 1200, s: S5a },
    { f: 1330, dur: 30, s: S5b },
  ],
  6: [
    { f: 1500, s: S6a },
    { f: 1650, dur: 28, s: S6b },
  ],
};

export const kickAt = (_t: number) => 0; // sem impactos neste vídeo (sem snap/quedas)
export const camAt = (id: number, f: number): Cam => run(CAMS[id], f);
export const keyEnd = (id: number, f: number) => {
  let e = 0;
  for (const k of CAMS[id]) if (f >= k.f) e = k.f + (k.cut ? 0 : k.dur ?? 24);
  return Math.max(f, e);
};

// ---------------- lens: depth of field ----------------
export type Dof = { f: number; dur?: number; cInf: number; focus?: (f: number) => V3 };
const heroEyes = (): V3 => [0, 1.55, 0];
export const DOF: Dof[] = [
  { f: 0, cInf: 0 },                 // hook wide: tudo nítido, moedas + cidade legíveis
  { f: 300, cInf: 10, focus: heroEyes }, // cadastro MS
  { f: 600, cInf: 14, focus: heroEyes }, // código CU
  { f: 900, cInf: 0 },               // o que fazer: plano médio nítido
  { f: 1200, cInf: 0 },              // celebração wide dourada
  { f: 1500, cInf: 16, focus: heroEyes }, // CTA CU
];
export const dofAt = (f: number) => {
  let i = 0; while (i + 1 < DOF.length && f >= DOF[i + 1].f) i++;
  const d = DOF[i], p = DOF[Math.max(0, i - 1)];
  const k = d.dur ? Math.min(1, (f - d.f) / d.dur) : 1;
  return { cInf: p.cInf + (d.cInf - p.cInf) * k, focus: d.focus };
};
export const focusAt = (id: number, f: number): V3 => {
  const d = dofAt(f);
  return d.focus ? d.focus(f) : camAt(id, f).look;
};

/** near framing objects — nenhum neste vídeo (as câmaras da praça não precisam de foreground) */
export type Fg = { a: number; b: number; kit: string; pos: V3; s?: number; yaw?: number };
export const FOREGROUND: Fg[] = [];
