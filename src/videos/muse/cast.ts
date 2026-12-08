// O elenco do vídeo do Muse: Neluqo herói + 2 amigos pequenos no mesmo estilo, como billboards
// com a luz da cena (cardShade) e sombra de contacto. Reaproveita Pool/Actor/Fx do template da ponte;
// a marcha e os 74 soldados ficaram fora — aqui os actores são estáticos com bob/blink/wave/point.
import * as THREE from "three";
import { Pen, drawNeluqo, NeluqoOpts, NeluqoExpr, fxShadow, fxContact } from "./toon";
import { FPS, D0, SHOTS, V3, clamp01 } from "./story";
import { NOINK } from "./ink";
import { cardShade, blobMaterial, CARD_K } from "./cardshade";

// ---------------- canvas pool ----------------
type Entry = { cv: HTMLCanvasElement; tex: THREE.CanvasTexture; w: number; h: number };
export type Req = { key: string; w: number; h: number; k: number; draw: (p: Pen) => void; tex?: THREE.CanvasTexture };
const makeEntry = (w: number, h: number): Entry => {
  const cv = document.createElement("canvas");
  cv.width = w; cv.height = h;
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
  return { cv, tex, w, h };
};
export class Pool {
  private live = new Map<string, Entry>();
  private free: Entry[] = [];
  private reqs: Req[] = [];
  req(key: string, w: number, h: number, k: number, draw: (p: Pen) => void) {
    const r: Req = { key: `${w}x${h}|${key}`, w, h, k, draw };
    this.reqs.push(r);
    return r;
  }
  flush() {
    const want = new Map<string, Req[]>();
    for (const r of this.reqs) { const l = want.get(r.key); if (l) l.push(r); else want.set(r.key, [r]); }
    for (const [key, e] of this.live) if (!want.has(key)) { this.live.delete(key); this.free.push(e); }
    for (const [key, rs] of want) {
      let e = this.live.get(key);
      if (!e) {
        const r = rs[0], i = this.free.findIndex((x) => x.w === r.w && x.h === r.h);
        e = i >= 0 ? this.free.splice(i, 1)[0] : makeEntry(r.w, r.h);
        const g = e.cv.getContext("2d")!;
        g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, e.w, e.h); g.setTransform(r.k, 0, 0, r.k, 0, 0);
        r.draw(new Pen(g));
        e.tex.needsUpdate = true;
        this.live.set(key, e);
      }
      for (const r of rs) r.tex = e.tex;
    }
    this.reqs = [];
  }
}

// ---------------- sprite meshes ----------------
const blank = (() => { const c = document.createElement("canvas"); c.width = c.height = 2; return new THREE.CanvasTexture(c); })();
export const SU = 0.00216; // metres per design unit: 1000 units = 2.16 m
const BODY = (() => { const g = new THREE.PlaneGeometry(600 * SU, 1000 * SU); g.translate(0, (975 - 500) * SU, 0); return g; })();
const CARD = new THREE.PlaneGeometry(1, 1);
const ROOTS = new Set<THREE.Object3D>();

export class Actor {
  mesh: THREE.Mesh; mat: THREE.MeshLambertMaterial; dmat: THREE.MeshDepthMaterial; r: Req | null = null;
  constructor(parent: THREE.Object3D, geo: THREE.BufferGeometry = BODY) {
    this.mat = cardShade(new THREE.MeshLambertMaterial({ map: blank, alphaTest: 0.5, side: THREE.DoubleSide }));
    this.mat.alphaToCoverage = false;
    this.dmat = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: blank, alphaTest: 0.5, side: THREE.DoubleSide });
    this.mesh = new THREE.Mesh(geo, this.mat);
    this.mesh.customDepthMaterial = this.dmat;
    this.mesh.onBeforeRender = (r) => { const rt = r.getRenderTarget(); CARD_K.uPx.value = (rt ? rt.height : r.domElement.height) / 1920; };
    this.mesh.castShadow = false; this.mesh.receiveShadow = true; this.mesh.visible = false;
    this.mesh.rotation.order = "YXZ"; this.mesh.renderOrder = 1; this.mesh.layers.set(NOINK);
    parent.add(this.mesh);
    ROOTS.add(parent);
  }
  bind() { const t = this.r?.tex; if (t) { this.mat.map = t; this.dmat.map = t; } }
}
export class Fx {
  mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial; soft: THREE.MeshBasicMaterial; blob: THREE.MeshBasicMaterial; r: Req | null = null;
  constructor(parent: THREE.Object3D) {
    this.mat = new THREE.MeshBasicMaterial({ map: blank, alphaTest: 0.5, side: THREE.DoubleSide });
    this.mat.alphaToCoverage = false;
    this.soft = new THREE.MeshBasicMaterial({ map: blank, transparent: true, depthWrite: false, side: THREE.DoubleSide });
    this.blob = blobMaterial(blank);
    this.mesh = new THREE.Mesh(CARD, this.mat);
    this.mesh.visible = false; this.mesh.layers.set(NOINK);
    parent.add(this.mesh);
  }
  use(soft: boolean) { this.mesh.material = soft ? this.soft : this.mat; }
  bind() {
    const t = this.r?.tex;
    if (!t) return;
    if (this.r!.key.includes("|blob|")) {
      if (t.generateMipmaps) { t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; t.needsUpdate = true; }
      this.blob.map = t; this.mesh.material = this.blob; this.mesh.renderOrder = 0.5;
    }
    else { this.mat.map = t; this.soft.map = t; this.mesh.renderOrder = 0; }
  }
}

// ---------------- placements ----------------
export type Place = {
  key: string; draw: (p: Pen) => void; x: number; y: number; z: number;
  scale?: number; mirror?: boolean; yaw?: number; geo?: "body"; roll?: number; size?: [number, number, number];
};
export type FxPlace = { key: string; cw: number; ch: number; draw: (p: Pen) => void; x: number; y: number; z: number; w: number; h: number; flat?: boolean; rot?: number; soft?: boolean };
export type CamInfo = { pos: THREE.Vector3; right: THREE.Vector3; sun?: THREE.Vector3 };

const q = (v: number, n = 120) => Math.round(v * n) / n;
/** resolução do desenho por distância (igual ao template, para o final 1440x2560) */
const tier = (d: number): [number, number, number] =>
  d < 3.2 ? [1800, 3000, 3.0] : d < 6.5 ? [1080, 1800, 1.8] : d < 16 ? [480, 800, 0.8] : [240, 400, 0.4];

// ---------------- light ----------------
const SUN = new THREE.Vector3(0.5, 0.75, -0.4).normalize();
const tmp = new THREE.Vector3();
let LNAME: "day" | "golden" = "day";
const sunOf = (root: THREE.Object3D) => {
  let s: THREE.DirectionalLight | null = null;
  root.traverse((o) => { if (!s && o instanceof THREE.DirectionalLight && o.castShadow) s = o; });
  return s as THREE.DirectionalLight | null;
};
const findSun = (cam: CamInfo, out: THREE.Vector3) => {
  if (cam.sun) return out.copy(cam.sun).normalize();
  let best: THREE.DirectionalLight | null = null, err = Infinity;
  for (const r of ROOTS) {
    if (!r.parent) continue;
    const s = sunOf(r);
    if (!s) continue;
    const d = tmp.copy(s.target.position).sub(cam.pos), e = Math.abs(d.dot(cam.right)) / (d.length() || 1);
    if (e < err) { err = e; best = s; }
  }
  return best ? out.copy(best.position).sub(best.target.position).normalize() : out;
};
/** ângulo no canvas de onde vem o sol num card virado para a câmara, em passos de 45° (cache de texturas pequeno) */
const light2D = (cam: CamInfo, mirror: boolean) => {
  const sx = SUN.dot(cam.right) * (mirror ? -1 : 1), sy = -SUN.y;
  return Math.round(Math.atan2(sy, sx) / (Math.PI / 4)) * (Math.PI / 4);
};

// ---------------- life: blinks ----------------
/** pestanejo determinístico por personagem: ciclo ~1.7 s, 4 f a fechar/abrir (quantizado p/ a cache) */
const blinkAt = (t: number, i: number) => {
  const c = ((t * 0.55 + i * 0.37) % 1.7 + 1.7) % 1.7;
  if (c < 0.07) return 0.5;
  if (c < 0.14) return 1;
  if (c < 0.21) return 0.5;
  return 0;
};
const fkey = (o: object) => JSON.stringify(o, (_k, v) => (typeof v === "number" ? q(v) : v));

export type Stage = { places: Place[]; fx: FxPlace[] };

const CONTACT: Record<"day" | "golden", [number, number, number]> = { day: [0.2, 0.21, 0.33], golden: [0.24, 0.2, 0.33] };
const TAIL: [number, number, number] = [0.42, 0.44, 0.62];
const toSrgb = (v: number) => { const c = clamp01(v); return c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055; };
const hexOf = (c: [number, number, number], k: number) => "#" + c.map((v) => Math.round(255 * toSrgb(1 - (1 - v) * k)).toString(16).padStart(2, "0")).join("");
const blob = (out: Stage, x: number, y: number, z: number, sc = 1, k = 1) => {
  const hl = Math.hypot(SUN.x, SUN.z) || 1, ox = -SUN.x / hl, oz = -SUN.z / hl, rot = Math.atan2(-ox, -oz);
  if (LNAME === "day") {
    const el = Math.asin(Math.min(0.99, Math.max(0.1, SUN.y)));
    const len = Math.min(2.4, Math.max(0.5, 1.6 / Math.tan(el))) * sc, h = len + 0.55 * sc, c = 0.3 * h;
    const tc = hexOf(TAIL, k);
    out.fx.push({ key: `blob|shadow|${tc}`, cw: 128, ch: 256, draw: (p) => fxShadow(p, tc), x: x + ox * c, y: y + 0.018, z: z + oz * c,
      w: 0.72 * sc, h, flat: true, rot });
  }
  const cc = hexOf(CONTACT[LNAME], k);
  out.fx.push({ key: `blob|contact|${cc}`, cw: 128, ch: 128, draw: (p) => fxContact(p, cc), x: x + ox * 0.03 * sc, y: y + 0.022, z: z + oz * 0.03 * sc,
    w: 0.52 * sc, h: 0.4 * sc, flat: true, rot });
};

// ---------------- Neluqo + amigos ----------------
export const FRIEND_TINTS = ["#e8f4ff", "#ffe9f2"];
type NeluqoSpot = { x: number; z: number; scale: number; expr: NeluqoExpr; wave: number; point: number; tint: string; jump?: boolean; bob?: boolean };
const neluqoPlace = (cam: CamInfo, i: number, s: NeluqoSpot, t: number, tau: number): Place => {
  const jumpY = s.jump ? Math.max(0, Math.sin(tau * Math.PI * 1.1)) * 0.4 : 0;
  const bobY = s.bob ? Math.abs(Math.sin(tau * Math.PI * 0.9)) * 0.05 : 0;
  const y = D0 + jumpY + bobY;
  const d = cam.pos.distanceTo(tmp.set(s.x, y + 1.2, s.z)) / s.scale;
  const [w, h, k] = tier(d);
  const light = light2D(cam, false);
  const opts: NeluqoOpts = {
    expr: s.expr, blink: blinkAt(t, i), wave: q(s.wave, 20), point: q(s.point, 20), tint: s.tint, light,
  };
  return {
    key: `neluqo|${fkey(opts)}`, x: s.x, y, z: s.z, scale: s.scale, size: [w, h, k],
    draw: (p) => drawNeluqo(p, opts),
  };
};

/** tudo o que tem cara no shot `id` no tempo t (t = tempo global em s, tau = tempo da cena) */
export const stage = (id: number, t: number, cam: CamInfo): Stage => {
  const out: Stage = { places: [], fx: [] };
  const s = SHOTS[id - 1];
  const tau = s.tau(t);
  LNAME = s.light;
  findSun(cam, SUN);
  const H = "#ffffff";
  let spots: NeluqoSpot[] = [];
  switch (id) {
    case 1: // hook: herói a acenar no meio das moedas, amigos ao lado (perto do centro: o 9:16 é estreito)
      spots = [
        { x: 0, z: 0, scale: 1, expr: "grin", wave: 1, point: 0, tint: H, bob: true },
        { x: -1.05, z: -0.4, scale: 0.72, expr: "smile", wave: 0, point: 0, tint: FRIEND_TINTS[0], bob: true },
        { x: 1.05, z: -0.4, scale: 0.72, expr: "laugh", wave: 0.6, point: 0, tint: FRIEND_TINTS[1], bob: true },
      ];
      break;
    case 2: // cadastro: herói aponta para o telemóvel grande (só ele: o telemóvel ocupa a direita)
      spots = [
        { x: -1.0, z: 0.6, scale: 1, expr: "grin", wave: 0, point: 0.9, tint: H },
      ];
      break;
    case 3: // código: herói aponta para o painel E9J5I6 (close-up: só o herói)
      spots = [
        { x: 0, z: -0.3, scale: 1, expr: "laugh", wave: 0, point: 1, tint: H },
      ];
      break;
    case 4: // o que fazer: herói ao portátil, 1 amigo ao lado (o 2º ficava fora do 9:16)
      spots = [
        { x: 0, z: 0.9, scale: 1, expr: "smile", wave: 0, point: 0, tint: H },
        { x: -1.15, z: -0.2, scale: 0.72, expr: "smile", wave: 0, point: 0, tint: FRIEND_TINTS[0] },
      ];
      break;
    case 5: // Muse faz: celebração dourada, todos a saltar
      spots = [
        { x: 0, z: 0, scale: 1, expr: "laugh", wave: 1, point: 0, tint: H, jump: true },
        { x: -1.05, z: -0.4, scale: 0.72, expr: "laugh", wave: 0.7, point: 0, tint: FRIEND_TINTS[0], jump: true },
        { x: 1.05, z: -0.4, scale: 0.72, expr: "laugh", wave: 0.7, point: 0, tint: FRIEND_TINTS[1], jump: true },
      ];
      break;
    default: // 6 CTA: herói a acenar/apontar para a câmara (close-up: só o herói)
      spots = [
        { x: 0, z: 0, scale: 1, expr: "grin", wave: 1, point: 0, tint: H },
      ];
  }
  spots.forEach((sp, i) => {
    out.places.push(neluqoPlace(cam, i, sp, t, tau));
    blob(out, sp.x, D0, sp.z, sp.scale);
  });
  return out;
};
export { FPS };
