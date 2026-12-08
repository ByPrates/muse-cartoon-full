// Vídeo do Muse / Neluqo no estilo da ponte: personagens 2D flat com tinta dentro de um mundo 3D pintado.
// Um mundo three.js (world.ts) posado por frame a partir da timeline (story.ts). Post chain:
//   InkPass -> lens blur pre + main (DOF por shot, dofAt) -> [bloom + NEUTRAL tone mapping + grade], MSAA 4.
// Texto grande pt-BR em overlay Remotion (fora do canvas 3D) + narração em mp3.
import React, { useEffect, useMemo, useState } from "react";
import * as THREE from "three";
import { AbsoluteFill, Audio, continueRender, delayRender, getInputProps, interpolate, spring, staticFile, useCurrentFrame } from "remotion";
import { ThreeCanvas } from "@remotion/three";
import { useThree } from "@react-three/fiber";
import { EffectComposer } from "@react-three/postprocessing";
import { BlendFunction, BloomEffect, ToneMappingEffect, ToneMappingMode } from "postprocessing";
import { World, loadKit } from "./world";
import { InkPass, noInkFallback } from "./ink";
import { LensBlur, GrainEffect } from "./lensblur";
import { GradeEffect, GRADES, GRADE_STRENGTH, gradeFor } from "./grade";
import { Kit } from "./build";
import { TOTAL, FLASH_AT, SHOTS, layersAt, dofAt } from "./story";

export const MUSE_FRAMES = TOTAL;

type PostToggles = { ink: boolean; lens: boolean; pre: boolean; bloom: boolean; grade: boolean; grain: boolean };
const toggles = (): PostToggles => ({ ink: true, lens: true, pre: true, bloom: true, grade: true, grain: false, ...((getInputProps() as { post?: Partial<PostToggles> }).post ?? {}) });

const makeBloom = () => {
  const b = new BloomEffect({ blendFunction: BlendFunction.ADD, intensity: 0.5, luminanceThreshold: 1.0, luminanceSmoothing: 0.2, mipmapBlur: true, levels: 6, radius: 0.6 });
  const mip = b.mipmapBlurPass;
  const setSize = mip.setSize.bind(mip);
  mip.setSize = (w: number, h: number) => setSize(Math.round((1920 * w) / Math.max(h, 1)), 1920);
  return b;
};

const fwd = new THREE.Vector3(), fpt = new THREE.Vector3();

const useKit = () => {
  const [kit, setKit] = useState<Kit | null>(null);
  const [handle] = useState(() => delayRender("muse kit"));
  useEffect(() => { loadKit().then((k) => { setKit(k); continueRender(handle); }); }, [handle]);
  return kit;
};

const Inner: React.FC<{ id: number; kit: Kit }> = ({ id, kit }) => {
  const f = useCurrentFrame();
  const { camera, scene } = useThree();
  const world = useMemo(() => new World(kit), [kit]);
  const target = useMemo(() => new THREE.Vector3(), []);
  const on = useMemo(toggles, []);
  const fx = useMemo(() => ({
    ink: new InkPass(scene, camera as THREE.PerspectiveCamera),
    lens: new LensBlur({ maxCoC: 24, nearScale: 1.2 }),
    bloom: makeBloom(),
    tone: new ToneMappingEffect({ mode: ToneMappingMode.NEUTRAL }),
    grade: new GradeEffect(GRADES.day, GRADE_STRENGTH.day),
    grain: new GrainEffect({ amount: 0.025, cellPx: 1.5 }),
  }), [camera, scene]);
  useEffect(() => () => fx.ink.dispose(), [fx]);
  const post = useMemo(() => (
    <EffectComposer multisampling={4}>
      {on.ink ? <primitive object={fx.ink} dispose={null} /> : <></>}
      {on.lens && on.pre ? <primitive object={fx.lens.pre} dispose={null} /> : <></>}
      {on.lens ? <primitive object={fx.lens.main} dispose={null} /> : <></>}
      {on.bloom ? <primitive object={fx.bloom} dispose={null} /> : <></>}
      <primitive object={fx.tone} dispose={null} />
      {on.grade ? <primitive object={fx.grade} dispose={null} /> : <></>}
      {on.grain ? <primitive object={fx.grain} dispose={null} /> : <></>}
    </EffectComposer>
  ), [fx, on]);
  const cam = camera as THREE.PerspectiveCamera;
  target.copy(world.update(id, f, cam, scene));
  noInkFallback(world.root);
  const d = dofAt(f);
  cam.getWorldDirection(fwd);
  if (d.focus) fpt.set(...d.focus(f)); else fpt.copy(target);
  fx.lens.focus = Math.max(0.3, fpt.sub(cam.position).dot(fwd));
  fx.lens.cInf = d.cInf;
  gradeFor(fx.grade, SHOTS[id - 1].light);
  fx.grain.seed = f;
  return (
    <>
      <primitive object={world.root} dispose={null} />
      {post}
    </>
  );
};

const dprOverride = () => (getInputProps() as { post?: { dpr?: number } }).post?.dpr;
const ShotView: React.FC<{ id: number; kit: Kit; alpha: number }> = ({ id, kit, alpha }) => (
  <AbsoluteFill style={{ opacity: alpha }}>
    <ThreeCanvas width={1080} height={1920} {...(dprOverride() ? { dpr: dprOverride() } : {})} shadows gl={{ antialias: false, stencil: false, powerPreference: "high-performance", toneMappingExposure: 1.0 }}
      camera={{ fov: 40, near: 0.2, far: 1500 }}>
      <Inner id={id} kit={kit} />
    </ThreeCanvas>
  </AbsoluteFill>
);

// ---------------- overlay: texto grande pt-BR (fora do canvas 3D) ----------------
const FPS = 30;
const SCENE_FRAMES = 300;
type Line = { t: string; color?: string };
const SCENES: { lines: Line[]; code?: boolean }[] = [
  { lines: [{ t: "A META TÁ DANDO" }, { t: "1.5B DE TOKENS", color: "#FFD500" }, { t: "GRÁTIS!" }] },
  { lines: [{ t: "500M", color: "#FFD500" }, { t: "SÓ NO CADASTRO" }] },
  { lines: [{ t: "+1B COM O" }, { t: "CÓDIGO" }], code: true },
  { lines: [{ t: "CRIA VÍDEO," }, { t: "AGENDA POST," }, { t: "PESQUISA" }] },
  { lines: [{ t: "O MUSE FAZ" }, { t: "TUDO PRA VOCÊ", color: "#FFD500" }] },
  { lines: [{ t: "USA O CÓDIGO" }, { t: "BAIXA O MUSE" }], code: true },
];
const textShadow = "0 5px 0 rgba(0,0,0,0.20), 0 12px 32px rgba(0,0,0,0.35)";

const Overlay: React.FC = () => {
  const frame = useCurrentFrame();
  const sceneIndex = Math.min(Math.floor(frame / SCENE_FRAMES), SCENES.length - 1);
  const scene = SCENES[sceneIndex];
  const sf = frame - sceneIndex * SCENE_FRAMES;
  const enter = spring({ frame: sf, fps: FPS, config: { damping: 13, stiffness: 120 } });
  const textUp = interpolate(enter, [0, 1], [60, 0]);
  const textOpacity = interpolate(enter, [0, 0.6], [0, 1]);
  return (
    <AbsoluteFill style={{ fontFamily: "'Arial Black', Arial, Helvetica, sans-serif", pointerEvents: "none" }}>
      <div style={{ position: "absolute", top: 64, left: 0, right: 0, display: "flex", justifyContent: "center" }}>
        <div style={{ background: "rgba(0,0,0,0.85)", color: "#fff", fontSize: 44, fontWeight: 900, letterSpacing: 6, padding: "14px 34px", borderRadius: 999 }}>
          MUSE
        </div>
      </div>
      <div style={{ position: "absolute", left: 0, right: 0, bottom: 170, textAlign: "center", opacity: textOpacity, transform: `translateY(${textUp}px)`, padding: "0 48px" }}>
        {scene.lines.map((line, i) => (
          <div key={i} style={{ color: line.color ?? "#FFFFFF", fontSize: scene.lines.length > 2 ? 96 : 112, lineHeight: 1.08, fontWeight: 900, textShadow, letterSpacing: 1 }}>
            {line.t}
          </div>
        ))}
        {scene.code && (
          <div style={{ display: "inline-block", marginTop: 44, background: "#FFD500", color: "#111", fontSize: 132, fontWeight: 900, letterSpacing: 10, padding: "18px 48px", borderRadius: 28, transform: "rotate(-2deg)", boxShadow: "0 16px 40px rgba(0,0,0,0.32)" }}>
            E9J5I6
          </div>
        )}
      </div>
      <div style={{ position: "absolute", bottom: 0, left: 0, height: 14, width: `${(frame / TOTAL) * 100}%`, background: "#FFD500" }} />
    </AbsoluteFill>
  );
};

export const MuseShort: React.FC = () => {
  const f = useCurrentFrame();
  const kit = useKit();
  if (!kit) return null;
  const flash = f >= FLASH_AT && f < FLASH_AT + 4 ? [1, 0.75, 0.45, 0.2][f - FLASH_AT] : 0;
  return (
    <AbsoluteFill style={{ background: "#cfe3f2" }}>
      <Audio src={staticFile("narracao.mp3")} />
      {layersAt(f).map((l, i) => <ShotView key={i ? "over" : "base"} id={l.id} kit={kit} alpha={l.alpha} />)}
      <Overlay />
      {flash > 0 && <AbsoluteFill style={{ background: "#ffffff", opacity: flash }} />}
    </AbsoluteFill>
  );
};
