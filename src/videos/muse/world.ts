// O mundo do vídeo do Muse: uma praça de pedra no meio de uma cidade pintada (buildTown),
// céu shader + fog = horizonte, sol camera-relative congelado por shot, e os adereços de cada cena:
// moedas douradas (1), telemóvel com o app Muse (2), painel E9J5I6 (3 e 6), portátil (4), confete (5).
// Sem ponte, rio, torres ou soldados. update(id, f, camera) posa tudo para o shot `id` no frame f.
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { staticFile } from "remotion";
import { Batch, boxGeo, V, lam, buildTown, Kit, Ray } from "./build";
import { beam, ctex, cobbleHD, grassHD, cloudHD } from "./paint";
import { Pen } from "./toon";
import { LIGHTS, LOOK, LightPreset } from "./lights";
import { TONE, CHAR, twoTone, untone } from "./shade";
import { NOINK } from "./ink";
import { Pool, Actor, Fx, stage } from "./cast";
import { FPS, D0, SHOTS, camAt, V3, FOREGROUND, ShotDef } from "./story";

// ---------------- assets ----------------
const KENNEY = ["tree_oak", "tree_default", "tree_detailed", "tree_fat", "tree-high-round", "tree", "plant_bushLarge", "plant_bushDetailed",
  "plant_bush", "hedge", "flower_redA", "flower_yellowA", "flower_purpleA", "grass_large", "grass", "lily_large", "lantern", "cart", "stall-red",
  "stall-green", "stall-bench", "banner-red", "banner-green", "windmill", "canoe"];
let kitP: Promise<Kit> | null = null;
export const loadKit = () => {
  if (!kitP) {
    const loader = new GLTFLoader();
    // os GLBs Kenney NÃO existem em public/bridge/kenney — o catch devolve kit vazio e o mundo
    // usa só geometria procedural + paint.ts (as árvores/arbustos do buildTown já são procedurais)
    kitP = Promise.all(KENNEY.map((n) => loader.loadAsync(staticFile(`bridge/kenney/${n}.glb`)).then((g) => [n, g.scene] as const).catch(() => [n, null] as const)))
      .then((list) => Object.fromEntries(list.filter((e) => e[1]).map(([n, s]) => [n, s!])) as Kit);
  }
  return kitP;
};

const discTex = () => ctex("sunDisc", 128, 128, (g) => {
  const gr = g.createRadialGradient(64, 64, 58, 64, 64, 64); gr.addColorStop(0, "rgba(255,255,255,1)"); gr.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
});
const haloTex = () => ctex("sunHalo", 256, 256, (g) => {
  const im = g.createImageData(256, 256);
  for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) {
    const u = Math.hypot(x - 127.5, y - 127.5) / 128;
    const a = (0.55 * Math.exp(-((u / 0.25) ** 2)) + 0.35 * Math.exp(-((u / 0.6) ** 2))) * (1 - Math.min(1, Math.max(0, (u - 0.8) / 0.2)));
    const i = (y * 256 + x) * 4; im.data[i] = im.data[i + 1] = im.data[i + 2] = 255; im.data[i + 3] = Math.round(255 * Math.min(1, a));
  }
  g.putImageData(im, 0, 0);
});

/** ecrã do telemóvel: app Muse azul #0082FB com "M" branco */
const phoneTex = () => ctex("musePhone", 512, 1024, (g) => {
  g.fillStyle = "#0082FB"; g.fillRect(0, 0, 512, 1024);
  g.fillStyle = "rgba(255,255,255,0.14)"; g.beginPath(); g.arc(256, 300, 220, 0, Math.PI * 2); g.fill();
  g.fillStyle = "#ffffff"; g.beginPath(); g.arc(256, 380, 130, 0, Math.PI * 2); g.fill();
  g.fillStyle = "#0082FB"; g.font = "900 170px Arial, sans-serif"; g.textAlign = "center"; g.textBaseline = "middle";
  g.fillText("M", 256, 392);
  g.fillStyle = "#ffffff"; g.font = "900 84px Arial, sans-serif"; g.fillText("MUSE", 256, 600);
  g.fillStyle = "#FFD500";
  const w = 340, h = 96, x = 256 - w / 2, y = 690;
  g.beginPath(); g.roundRect(x, y, w, h, 48); g.fill();
  g.fillStyle = "#111111"; g.font = "900 58px Arial, sans-serif"; g.fillText("+500M", 256, y + 52);
  g.fillStyle = "#ffffff"; g.font = "700 40px Arial, sans-serif"; g.fillText("SÓ NO CADASTRO", 256, 850);
});
/** painel do código: amarelo vivo, código preto gigante (canvas 1024x528, aspecto do plano 2.4x1.24) */
const codeTex = () => ctex("codePanel", 1024, 528, (g) => {
  g.fillStyle = "#FFD500"; g.fillRect(0, 0, 1024, 528);
  g.strokeStyle = "#111111"; g.lineWidth = 18; g.strokeRect(14, 14, 996, 500);
  g.fillStyle = "#111111"; g.font = "900 92px Arial, sans-serif"; g.textAlign = "center"; g.textBaseline = "middle";
  g.fillText("CÓDIGO", 512, 102);
  g.font = "900 185px Arial, sans-serif";
  g.fillText("E9J5I6", 512, 330);
});
/** ecrã do portátil: app Muse */
const laptopTex = () => ctex("laptopScreen", 512, 320, (g) => {
  g.fillStyle = "#0082FB"; g.fillRect(0, 0, 512, 320);
  g.fillStyle = "#ffffff"; g.beginPath(); g.arc(256, 140, 62, 0, Math.PI * 2); g.fill();
  g.fillStyle = "#0082FB"; g.font = "900 84px Arial, sans-serif"; g.textAlign = "center"; g.textBaseline = "middle";
  g.fillText("M", 256, 146);
  g.fillStyle = "#ffffff"; g.font = "900 44px Arial, sans-serif"; g.fillText("MUSE", 256, 252);
});

/** every lens position of the film looking at its subject: centre, sides and top of frame (houses there are left out) */
const sightLines = (): Ray[] => {
  const out: Ray[] = [];
  for (const s of SHOTS) for (let f = s.a - 8; f < s.b + 8; f += 2) {
    const c = camAt(s.id, Math.max(0, f)), o = V(...c.pos), look = V(...c.look);
    const fw = look.clone().sub(o), len = fw.length();
    fw.normalize();
    const rt = fw.clone().cross(V(0, 1, 0)).normalize(), up = rt.clone().cross(fw);
    const ty = Math.tan((c.fov * Math.PI) / 360), tx = ty * (9 / 16);
    for (const [sx, sy] of [[0, 0], [-0.6, 0], [0.6, 0], [0, 0.6], [0, -0.4]])
      out.push({ o, d: fw.clone().addScaledVector(rt, sx * tx).addScaledVector(up, sy * ty), len, core: sx === 0 && sy === 0 });
  }
  return out;
};

type Mats = Record<string, THREE.Material>;
const rnd01 = (i: number, k: number) => { const x = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return x - Math.floor(x); };

const N_COINS = 26;
const N_CONFETTI = 90;
const CONFETTI_COLS = ["#FFD500", "#FF5A8A", "#FFFFFF", "#7C4DFF", "#00B8FF"];

export class World {
  root = new THREE.Group();
  private pool = new Pool();
  private actors: Actor[] = [];
  private fxs: Fx[] = [];
  private hemi: THREE.HemisphereLight; private sun: THREE.DirectionalLight; private fill: THREE.DirectionalLight;
  private sky: THREE.Mesh; private skyMat: THREE.ShaderMaterial;
  private fog = new THREE.Fog("#bccbec", 25, 420);
  private sunDisc: THREE.Sprite; private sunHalo: THREE.Sprite;
  private sunCache = new Map<number, THREE.Vector3>();
  private cloudMaps: Record<"day" | "golden", THREE.Texture[]>;
  private clouds: THREE.Mesh[] = [];
  private coins: THREE.InstancedMesh; private confetti: THREE.InstancedMesh;
  private phone = new THREE.Group(); private panel = new THREE.Group(); private laptop = new THREE.Group();
  private frustum = new THREE.Frustum();
  private m4 = new THREE.Matrix4(); private v = new THREE.Vector3(); private sph = new THREE.Sphere();

  constructor(kit: Kit) {
    const R = this.root, M: Mats = {};
    // ---- sky + light ----
    this.skyMat = new THREE.ShaderMaterial({
      uniforms: { c0: { value: new THREE.Color() }, c1: { value: new THREE.Color() }, c2: { value: new THREE.Color() },
        c3: { value: new THREE.Color() }, c4: { value: new THREE.Color() }, e: { value: new THREE.Vector4() } },
      vertexShader: "varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
      fragmentShader: `uniform vec3 c0, c1, c2, c3, c4; uniform vec4 e; varying vec3 vP;
        void main(){ float el = asin(clamp(normalize(vP).y, -1.0, 1.0));
          vec3 c = mix(c0, c1, smoothstep(0.0, e.x, el));
          c = mix(c, c2, smoothstep(e.x, e.y, el));
          c = mix(c, c3, smoothstep(e.y, e.z, el));
          c = mix(c, c4, smoothstep(e.z, e.w, el));
          gl_FragColor = vec4(c, 1.0); }`,
      side: THREE.BackSide, depthWrite: false, fog: false,
    });
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(1100, 48, 24), this.skyMat);
    this.sky.renderOrder = -1; this.sky.frustumCulled = false; this.sky.layers.set(NOINK);
    R.add(this.sky);
    this.sunDisc = new THREE.Sprite(new THREE.SpriteMaterial({ map: discTex(), color: new THREE.Color(6.0, 4.4, 2.4), fog: false, depthWrite: false }));
    this.sunHalo = new THREE.Sprite(new THREE.SpriteMaterial({ map: haloTex(), color: new THREE.Color(1, 1, 1), fog: false, depthWrite: false, depthTest: true,
      transparent: true, blending: THREE.AdditiveBlending }));
    this.sunDisc.renderOrder = -0.5; this.sunHalo.renderOrder = 5;
    for (const m of [this.sunDisc, this.sunHalo]) { m.frustumCulled = false; m.layers.set(NOINK); R.add(m); }
    this.hemi = new THREE.HemisphereLight("#cfe6ff", "#6c5c8c", 1.1);
    this.sun = new THREE.DirectionalLight("#fff0d6", 2.6);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(4096, 4096);
    this.fill = new THREE.DirectionalLight("#9fb8ff", 0.35);
    R.add(this.hemi, this.sun, this.sun.target, this.fill, this.fill.target);
    this.cloudMaps = { day: [0, 1, 2, 3].map((k) => cloudHD(k, LOOK.day.cloud)), golden: [0, 1, 2, 3].map((k) => cloudHD(k, LOOK.golden.cloud)) };
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2 + 0.3, d = 620 + (i % 3) * 60;
      const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: this.cloudMaps.day[i % 4], color: new THREE.Color(1.1, 1.1, 1.1), transparent: true, depthWrite: false, fog: false }));
      const w = 130 + (i % 4) * 30;
      m.position.set(Math.cos(a) * d, 120 + (i % 4) * 38, Math.sin(a) * d); m.scale.set(w, w / 2, 1);
      m.layers.set(NOINK);
      this.clouds.push(m); R.add(m);
    }

    // ---- ground: relva pintada em todo o lado + praça de pedra no centro ----
    const b = new Batch();
    M.grass = lam("grassHD", () => ({ map: grassHD() }));
    M.cobble = lam("cobbleHD", () => ({ map: cobbleHD() }));
    M.wood = lam("wood", () => ({ map: beam() }));
    M.dark = lam("dark", () => ({ color: "#1b1e26" }));
    M.gold = twoTone(new THREE.MeshPhongMaterial({ color: "#f2b705", specular: "#fff2b0", shininess: 80 }), 0.15);
    b.add(quadUp(-900, 900, -900, 900, 225, 225), M.grass);
    b.add(quadUp(-160, 160, -36.5, -30, 80, 1.625, 0.012), M.cobble);
    b.add(quadUp(-160, 160, 30, 36.5, 80, 1.625, 0.012), M.cobble);
    b.build(R);
    // praça circular de pedra (raio 13 m)
    const plaza = new THREE.Mesh(new THREE.CircleGeometry(13, 48).rotateX(-Math.PI / 2), M.cobble);
    plaza.position.y = D0 + 0.02; plaza.receiveShadow = true;
    R.add(plaza);
    buildTown(R, kit, sightLines());

    // ---- moedas douradas (cena 1) ----
    const coinGeo = new THREE.CylinderGeometry(0.26, 0.26, 0.05, 24);
    coinGeo.rotateX(Math.PI / 2);
    this.coins = new THREE.InstancedMesh(coinGeo, M.gold, N_COINS);
    this.coins.castShadow = true; this.coins.frustumCulled = false;
    R.add(this.coins);
    // ---- confete (cena 5) ----
    const confGeo = new THREE.PlaneGeometry(0.14, 0.2);
    const confMat = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
    this.confetti = new THREE.InstancedMesh(confGeo, confMat, N_CONFETTI);
    this.confetti.frustumCulled = false;
    for (let i = 0; i < N_CONFETTI; i++) this.confetti.setColorAt(i, new THREE.Color(CONFETTI_COLS[i % CONFETTI_COLS.length]));
    R.add(this.confetti);

    // ---- telemóvel grande com o app Muse (cena 2) ----
    // rodado PI em Y: o ecrã (plano +z local) fica virado para a câmara (-z)
    {
      const body = new THREE.Mesh(new THREE.BoxGeometry(1.1, 2.2, 0.16), M.dark);
      body.castShadow = true;
      const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.97, 1.98),
        new THREE.MeshBasicMaterial({ map: phoneTex() }));
      screen.position.z = 0.09; screen.layers.set(NOINK);
      this.phone.add(body, screen);
      this.phone.position.set(1.15, 1.45, -0.5);
      this.phone.rotation.set(-0.06, Math.PI + 0.35, 0.03);
      this.phone.traverse((o) => { o.castShadow = true; });
      R.add(this.phone);
    }
    // ---- painel do código E9J5I6 (cenas 3 e 6) ----
    // atrás do herói visto da câmara (z +), rodado PI em Y para a face ficar virada para a câmara
    {
      const frame = new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.4, 0.14), M.wood);
      frame.castShadow = true;
      const face = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 1.24),
        new THREE.MeshBasicMaterial({ map: codeTex() }));
      face.position.z = 0.08; face.layers.set(NOINK);
      this.panel.add(frame, face);
      this.panel.position.set(0, 3.15, 2.8);
      this.panel.rotation.y = Math.PI;
      for (const s of [-1, 1]) {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.16, 3.0, 0.16), M.wood);
        leg.position.set(s * 1.1, -1.6, 0); leg.castShadow = true;
        this.panel.add(leg);
      }
      R.add(this.panel);
    }
    // ---- mesa + portátil (cena 4) ----
    {
      const top = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.08, 0.9), M.wood);
      top.position.y = 0.78; top.castShadow = true; top.receiveShadow = true;
      this.laptop.add(top);
      for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.78, 0.08), M.dark);
        leg.position.set(sx * 0.57, 0.39, sz * 0.37);
        this.laptop.add(leg);
      }
      const base = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.05, 0.6), M.dark);
      base.position.set(0, 0.85, 0); base.castShadow = true;
      // tampa: caixa com o ecrã na face -z (virada para a câmara), inclinada para trás
      const lidMats = [M.dark, M.dark, M.dark, M.dark, M.dark,
        new THREE.MeshBasicMaterial({ map: laptopTex() })];
      const lid = new THREE.Mesh(new THREE.BoxGeometry(0.87, 0.57, 0.03), lidMats);
      lid.position.set(0, 1.12, -0.28); lid.rotation.x = 0.35; lid.castShadow = true;
      lid.layers.set(NOINK);
      this.laptop.add(base, lid);
      this.laptop.position.set(1.0, 0, 0.3);
      R.add(this.laptop);
    }
    // FOREGROUND vazio neste vídeo, mas o loop em update() tolera a lista
    void FOREGROUND;
  }

  /** camera-relative sun, frozen per shot: a direcção média da vista do shot rodada de az para a direita do ecrã, levantada de el */
  private shotSun(id: number, s: ShotDef, L: LightPreset) {
    let v = this.sunCache.get(id);
    if (v) return v;
    let fx = 0, fz = 0;
    for (let f = s.a; f < s.b; f += 3) {
      const c = camAt(id, f), x = c.look[0] - c.pos[0], z = c.look[2] - c.pos[2], n = Math.hypot(x, z) || 1;
      fx += x / n; fz += z / n;
    }
    const n = Math.hypot(fx, fz) || 1; fx /= n; fz /= n;
    const az = THREE.MathUtils.degToRad(L.az), el = THREE.MathUtils.degToRad(L.el);
    const hx = fx * Math.cos(az) - fz * Math.sin(az), hz = fz * Math.cos(az) + fx * Math.sin(az);
    v = new THREE.Vector3(hx * Math.cos(el), Math.sin(el), hz * Math.cos(el)).normalize();
    this.sunCache.set(id, v);
    return v;
  }

  private actor(i: number) { while (this.actors.length <= i) this.actors.push(new Actor(this.root)); return this.actors[i]; }
  private fx(i: number) { while (this.fxs.length <= i) this.fxs.push(new Fx(this.root)); return this.fxs[i]; }

  update(id: number, f: number, cam: THREE.PerspectiveCamera, scene: THREE.Scene) {
    const t = f / FPS, s = SHOTS[id - 1], L = LIGHTS[s.light];
    // ---- camera ----
    const c = camAt(id, f);
    cam.position.set(...c.pos); cam.up.set(0, 1, 0); cam.lookAt(...c.look); cam.rotateZ(c.roll);
    cam.fov = c.fov; cam.near = 0.2; cam.far = 1500; cam.updateProjectionMatrix(); cam.updateMatrixWorld();
    const focus = V(...c.look), dist = cam.position.distanceTo(focus);
    cam.layers.enable(NOINK);
    // ---- light rig: sol camera-relative congelado por shot, uniforms two-tone, sombras ----
    const K = LOOK[s.light], sunDir = this.shotSun(id, s, L);
    this.hemi.color.set(L.sky); this.hemi.groundColor.set(L.ground); this.hemi.intensity = L.hemiI;
    this.sun.color.set(L.sunCol); this.sun.intensity = L.sunI;
    let Rr = THREE.MathUtils.clamp(dist * 1.15 + 7, 12, 95);
    if (s.light === "golden") Rr = Math.max(Rr, 30);
    this.sun.position.copy(focus).addScaledVector(sunDir, 220); this.sun.target.position.copy(focus);
    const sc = this.sun.shadow.camera;
    sc.left = -Rr; sc.right = Rr; sc.top = Rr; sc.bottom = -Rr; sc.near = 20; sc.far = 480; sc.updateProjectionMatrix();
    this.sun.shadow.bias = L.bias; this.sun.shadow.normalBias = L.normalBias * (Rr / 12);
    this.fill.intensity = 0;
    TONE.uLitCol.value.set(...L.lit); TONE.uShadeCol.value.set(...L.shade); TONE.uShadeLift.value.set(...L.lift);
    TONE.uLambert.value = L.lambert; TONE.uSideK.value = L.sideK; TONE.uTerm.value = L.term; TONE.uBounce.value.set(...LOOK[s.light].bounce); TONE.uSat.value = LOOK[s.light].sat;
    CHAR.uCharTint.value.set(...L.charTint); CHAR.uCharShade.value = L.charShade; CHAR.uGrad.value = L.charGrad;
    CHAR.uBodyGrad.value = L.bodyGrad; CHAR.uSideTint.value.set(...L.sideTint);
    // ---- sky, fog (cor = horizonte), sol, nuvens ----
    const su = this.skyMat.uniforms;
    K.sky.c.forEach((h, i) => untone(h, su["c" + i].value));
    const e = K.sky.e.map((deg) => THREE.MathUtils.degToRad(deg));
    su.e.value.set(e[1], e[2], e[3], e[4]);
    this.sky.position.copy(cam.position);
    untone(L.fog, this.fog.color); this.fog.near = L.fogNear; this.fog.far = L.fogFar;
    scene.fog = this.fog; scene.background = null;
    const showSun = s.light === "golden";
    this.sunDisc.visible = this.sunHalo.visible = showSun;
    if (showSun) {
      this.sunDisc.position.copy(cam.position).addScaledVector(sunDir, 900);
      this.sunDisc.scale.setScalar(2 * 900 * Math.tan(THREE.MathUtils.degToRad(1.7)));
      this.sunHalo.position.copy(this.sunDisc.position); this.sunHalo.scale.setScalar(2 * 900 * Math.tan(THREE.MathUtils.degToRad(24)));
      (this.sunHalo.material as THREE.SpriteMaterial).color.set(L.sunDisc).multiplyScalar(1.3);
    }
    for (let i = 0; i < this.clouds.length; i++) {
      const m = this.clouds[i], mat = m.material as THREE.MeshBasicMaterial;
      m.lookAt(cam.position.x, m.position.y, cam.position.z);
      mat.map = this.cloudMaps[s.light][i % 4];
    }
    // ---- adereços por cena ----
    this.coins.visible = id === 1;
    if (this.coins.visible) {
      const q = new THREE.Quaternion(), eu = new THREE.Euler(), one = V(1, 1, 1);
      for (let i = 0; i < N_COINS; i++) {
        const a = rnd01(i, 1) * Math.PI * 2, rr = 2 + rnd01(i, 2) * 3.5;
        const x = Math.cos(a) * rr, z = Math.max(-2, Math.sin(a) * rr * 0.5 - 0.5); // nunca junto à lente
        // caem de 7 m até ao chão e recomeçam; umas flutuam a baloiçar
        const fall = rnd01(i, 3) > 0.35;
        const y = fall ? 7 - ((t * 1.6 + rnd01(i, 4) * 7) % 7) : 2.2 + 0.5 * Math.sin(t * 1.4 + i);
        eu.set(t * (1 + rnd01(i, 5)) + i, t * 0.7 + i * 1.3, 0.3 * Math.sin(t + i));
        q.setFromEuler(eu);
        this.coins.setMatrixAt(i, this.m4.compose(this.v.set(x, Math.max(0.35, y), z), q, one));
      }
      this.coins.instanceMatrix.needsUpdate = true;
    }
    this.confetti.visible = id === 5;
    if (this.confetti.visible) {
      const q = new THREE.Quaternion(), eu = new THREE.Euler(), one = V(1, 1, 1);
      for (let i = 0; i < N_CONFETTI; i++) {
        const a = rnd01(i, 11) * Math.PI * 2, rr = rnd01(i, 12) * 7;
        const x = Math.cos(a) * rr, z = Math.sin(a) * rr * 0.7;
        const y = 6 - ((t * 1.1 + rnd01(i, 13) * 6) % 6);
        eu.set(t * 2 + i, t * 3 + i * 0.7, t + i);
        q.setFromEuler(eu);
        this.confetti.setMatrixAt(i, this.m4.compose(this.v.set(x, Math.max(0.1, y), z), q, one));
      }
      this.confetti.instanceMatrix.needsUpdate = true;
    }
    this.phone.visible = id === 2;
    if (this.phone.visible) this.phone.position.y = 1.45 + 0.06 * Math.sin(t * 1.6);
    this.panel.visible = id === 3 || id === 6;
    this.laptop.visible = id === 4;
    // ---- cast ----
    const right = V(0, 0, 0).setFromMatrixColumn(cam.matrixWorld, 0);
    const st = stage(id, t, { pos: cam.position, right });
    this.frustum.setFromProjectionMatrix(this.m4.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
    const tint = s.light === "golden" ? "#ffcf9e" : "#ffffff";
    let ai = 0;
    const used: Actor[] = [];
    for (const p of st.places) {
      const sc2 = p.scale ?? 1;
      if (!this.frustum.intersectsSphere(this.sph.set(this.v.set(p.x, p.y + 1.1 * sc2, p.z), 3.5))) continue;
      const a = this.actor(ai++);
      const [w, h, k] = p.size ?? [300, 500, 0.5];
      a.r = this.pool.req(p.key, w, h, k, p.draw);
      a.mesh.visible = true;
      a.mesh.position.set(p.x, p.y, p.z);
      a.mesh.rotation.set(0, p.yaw ?? Math.atan2(cam.position.x - p.x, cam.position.z - p.z), p.roll ?? 0);
      a.mesh.scale.set(p.mirror ? -sc2 : sc2, sc2, sc2);
      if (a.mat.emissiveMap) a.mat.emissive.set(tint);
      a.mesh.castShadow = L.actorShadow;
      used.push(a);
    }
    for (let i = ai; i < this.actors.length; i++) this.actors[i].mesh.visible = false;
    let fi = 0;
    const fused: Fx[] = [];
    for (const p of st.fx) {
      if (!this.frustum.intersectsSphere(this.sph.set(this.v.set(p.x, p.y, p.z), Math.max(p.w, p.h)))) continue;
      const e = this.fx(fi++);
      e.r = this.pool.req(p.key, p.cw, p.ch, 1, p.draw);
      e.use(!!p.soft);
      e.mesh.visible = true;
      e.mesh.position.set(p.x, p.y, p.z);
      if (p.flat) e.mesh.rotation.set(-Math.PI / 2, 0, p.rot ?? 0);
      else { e.mesh.quaternion.copy(cam.quaternion); e.mesh.rotateZ(p.rot ?? 0); }
      e.mesh.scale.set(p.w, p.h, 1);
      fused.push(e);
    }
    for (let i = fi; i < this.fxs.length; i++) this.fxs[i].mesh.visible = false;
    this.pool.flush();
    for (const a of used) a.bind();
    for (const e of fused) e.bind();
    return focus;
  }
}

/** horizontal quad facing up at height D0 + dy covering x0..x1, z0..z1 (z0 < z1) */
function quadUp(x0: number, x1: number, z0: number, z1: number, u: number, v: number, dy = 0) {
  const y = D0 + dy, g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute([x0, y, z1, x1, y, z1, x1, y, z0, x0, y, z1, x1, y, z0, x0, y, z0], 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute([0, 0, u, 0, u, v, 0, 0, u, v, 0, v], 2));
  return g;
}
