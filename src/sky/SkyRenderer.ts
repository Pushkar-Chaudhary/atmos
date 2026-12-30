import {
  CustomBlending, Data3DTexture, DoubleSide, GLSL3, HalfFloatType, InstancedBufferAttribute, InstancedBufferGeometry, LinearFilter,
  Mesh, OneFactor, OneMinusSrcAlphaFactor, OrthographicCamera, PlaneGeometry, RawShaderMaterial, RepeatWrapping, RGFormat,
  RGBAFormat, Scene, UnsignedByteType, Vector2, Vector3, Vector4, WebGLRenderer, WebGLRenderTarget,
} from "three";
import { CLOUD, COMPOSITE, FALL_FRAG, FALL_VERT, FULLSCREEN } from "./shaders";
import { frame, HORIZON, type SkyParams } from "./params";

/** Render scale of the volumetric pass and its step count, best first. */
const TIERS = [
  { scale: 0.62, steps: 52 },
  { scale: 0.46, steps: 40 },
  { scale: 0.34, steps: 30 },
  { scale: 0.24, steps: 22 },
];
const FRAME_MS = 1000 / 30;
const DROPS = 1100;

export interface SkyOptions { reducedMotion: boolean; onReady: () => void }

export class SkyRenderer {
  private gl: WebGLRenderer;
  private camera = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private cloudScene = new Scene();
  private skyScene = new Scene();
  private fallScene = new Scene();
  private targets: [WebGLRenderTarget, WebGLRenderTarget];
  private cloud: RawShaderMaterial;
  private sky: RawShaderMaterial;
  private fall: RawShaderMaterial;
  private noise: Data3DTexture | null = null;
  private worker: Worker;

  private target: SkyParams | null = null;
  private now: SkyParams | null = null;
  private pointer = new Vector2();
  private pointerTarget = new Vector2();
  private hemisphere = 1;
  private drift = 0;
  private time = 0;
  private frameIndex = 0;
  private tier = 0;
  private raf = 0;
  private last = 0;
  private lastTick = 0;
  private slow = 0;
  private ticks = 0;
  private visible = true;
  private settle = 0;
  private ready = false;
  private w = 1;
  private h = 1;

  /** Throws when WebGL2 is unavailable; the caller shows the drawn fallback. */
  constructor(private canvas: HTMLCanvasElement, private opts: SkyOptions) {
    const context = canvas.getContext("webgl2", { alpha: true, premultipliedAlpha: true, antialias: false, powerPreference: "low-power" });
    if (!context) throw new Error("WebGL2 unavailable");
    this.gl = new WebGLRenderer({ canvas, context, alpha: true, premultipliedAlpha: true });
    this.gl.autoClear = false;
    this.gl.setClearColor(0x000000, 0);

    const info = context.getExtension("WEBGL_debug_renderer_info");
    const name = info ? String(context.getParameter(info.UNMASKED_RENDERER_WEBGL)) : "";
    if (/swiftshader|llvmpipe|software|basic render/i.test(name)) {
      this.tier = TIERS.length - 1;
      this.opts.reducedMotion = true; // CPU rasteriser: compose one still image, then stop
    } else if (window.matchMedia("(pointer: coarse)").matches || (navigator.hardwareConcurrency ?? 8) <= 4) this.tier = 1;

    const rt = () => new WebGLRenderTarget(4, 4, { type: HalfFloatType, format: RGBAFormat, minFilter: LinearFilter, magFilter: LinearFilter, depthBuffer: false });
    this.targets = [rt(), rt()];
    const shared = { uRes: { value: new Vector2() }, uFrame: { value: new Vector3() }, uPointer: { value: this.pointer }, uNoise: { value: null } };
    const base = { glslVersion: GLSL3, side: DoubleSide, depthTest: false, depthWrite: false } as const;

    this.cloud = new RawShaderMaterial({
      ...base, vertexShader: "in vec3 position;" + FULLSCREEN, fragmentShader: CLOUD,
      uniforms: {
        ...shared, uHistory: { value: null }, uCover: { value: new Vector3() }, uMood: { value: new Vector4() }, uDrift: { value: new Vector2() },
        uLight: { value: new Vector3(0, 1, 0) }, uFlash: { value: 0 }, uFrameIndex: { value: 0 }, uBlend: { value: 1 }, uSteps: { value: 40 },
      },
    });
    const blending = { transparent: true, blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor } as const;
    this.sky = new RawShaderMaterial({
      ...base, ...blending, vertexShader: "in vec3 position;" + FULLSCREEN, fragmentShader: COMPOSITE,
      uniforms: {
        ...shared, uCloud: { value: null }, uSun: { value: new Vector2() }, uMoon: { value: new Vector2() }, uPhase: { value: 0 },
        uNight: { value: 0 }, uGolden: { value: 0 }, uVeil: { value: 0 }, uHemisphere: { value: 1 },
      },
    });
    this.fall = new RawShaderMaterial({
      ...base, ...blending, vertexShader: "precision highp float;" + FALL_VERT, fragmentShader: FALL_FRAG,
      uniforms: { ...shared, uTime: { value: 0 }, uAmount: { value: 0 }, uSlant: { value: 0 }, uSnow: { value: 0 }, uInk: { value: new Vector3() } },
    });

    const quad = new PlaneGeometry(2, 2);
    for (const [scene, mat] of [[this.cloudScene, this.cloud], [this.skyScene, this.sky]] as const) {
      const mesh = new Mesh(quad, mat);
      mesh.frustumCulled = false;
      scene.add(mesh);
    }
    const drops = new InstancedBufferGeometry();
    const unit = new PlaneGeometry(1, 1);
    drops.index = unit.index;
    drops.setAttribute("position", unit.getAttribute("position"));
    const seed = new Float32Array(DROPS * 4).map(() => Math.random());
    drops.setAttribute("aSeed", new InstancedBufferAttribute(seed, 4));
    drops.instanceCount = DROPS;
    const rain = new Mesh(drops, this.fall);
    rain.frustumCulled = false;
    this.fallScene.add(rain);

    this.worker = new Worker(new URL("./noise.worker.ts", import.meta.url), { type: "module" });
    this.worker.onmessage = (e: MessageEvent<{ size: number; data: Uint8Array<ArrayBuffer> }>) => {
      const { size, data } = e.data;
      const tex = new Data3DTexture(data, size, size, size);
      tex.format = RGFormat;
      tex.type = UnsignedByteType;
      tex.minFilter = tex.magFilter = LinearFilter;
      tex.wrapS = tex.wrapT = tex.wrapR = RepeatWrapping;
      tex.unpackAlignment = 1;
      tex.needsUpdate = true;
      this.noise = tex;
      for (const m of [this.cloud, this.sky]) m.uniforms.uNoise.value = tex;
      this.worker.terminate();
      this.wake();
    };
  }

  resize(w: number, h: number) {
    this.w = Math.max(1, w);
    this.h = Math.max(1, h);
    this.gl.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.gl.setSize(this.w, this.h, false);
    const { scale } = TIERS[this.tier];
    for (const t of this.targets) t.setSize(Math.ceil(this.w * scale), Math.ceil(this.h * scale));
    const f = frame(this.w, this.h);
    this.cloud.uniforms.uRes.value.set(this.w, this.h);
    this.cloud.uniforms.uFrame.value.set(f.cx, this.h - f.horizon, f.unit);
    this.frameIndex = 0;
    this.wake();
  }

  set(p: SkyParams, lat: number, immediate = false) {
    this.target = p;
    this.hemisphere = lat >= 0 ? 1 : -1;
    if (!this.now || immediate || this.opts.reducedMotion) {
      this.now = { ...p };
      this.frameIndex = 0;
    }
    this.wake();
  }

  point(x: number, y: number) {
    if (!this.opts.reducedMotion) this.pointerTarget.set(x, y);
  }

  setVisible(v: boolean) {
    this.visible = v;
    if (v) this.wake();
    else { cancelAnimationFrame(this.raf); this.raf = 0; }
  }

  private wake() {
    this.settle = 40; // enough accumulation frames for a clean still image
    if (!this.raf && this.visible) { this.lastTick = 0; this.raf = requestAnimationFrame(this.tick); }
  }

  private tick = (t: number) => {
    this.raf = requestAnimationFrame(this.tick);
    if (!this.noise || !this.now || !this.target) return;

    // Quality governor: watch the browser's own frame pacing and step down if it slips.
    const gap = t - this.lastTick;
    this.lastTick = t;
    if (gap < 250) {
      this.ticks++;
      if (gap > 27) this.slow++;
      if (this.ticks >= 90) {
        if (this.slow > 45 && this.tier < TIERS.length - 1) { this.tier++; this.resize(this.w, this.h); }
        this.ticks = this.slow = 0;
      }
    }
    // Clouds move slowly. 30 fps is indistinguishable here and halves the GPU work.
    if (t - this.last < FRAME_MS - 3) return;
    const dt = Math.min(0.1, (t - this.last) / 1000);
    this.last = t;
    this.render(dt);

    if (this.opts.reducedMotion && --this.settle <= 0) { cancelAnimationFrame(this.raf); this.raf = 0; }
  };

  private render(dt: number) {
    const n = this.now!, g = this.target!;
    const still = this.opts.reducedMotion;
    const k = 1 - Math.exp(-dt * 3.2);
    for (const key of Object.keys(g) as (keyof SkyParams)[]) n[key] += (g[key] - n[key]) * k;
    n.moonPhase = g.moonPhase;
    this.pointer.lerp(this.pointerTarget, 1 - Math.exp(-dt * 2.4));
    if (!still) { this.time += dt; this.drift += n.drift * dt; }

    const c = this.cloud.uniforms;
    c.uCover.value.set(n.low, n.mid, n.high);
    c.uMood.value.set(n.storm, n.fog, n.night, n.golden);
    c.uDrift.value.set(this.drift, this.time * 0.006);
    // Lit by the sun by day, the moon by night. Height is floored so cloud keeps its form in twilight.
    const lx = n.sunX * (1 - n.night) + (n.moonY > HORIZON ? n.moonX : -0.8) * n.night;
    const ly = Math.max(0.55, (n.night > 0.5 ? Math.max(n.moonY, 0) : n.sunY) + 1);
    c.uLight.value.set(lx * 0.8, ly, 0.45).normalize();
    // One soft pulse inside the cloud every ~9 s. Never a strobe.
    const pulse = (this.time % 9.3) - 6;
    c.uFlash.value = !still && n.storm > 0.9 && pulse > 0 ? Math.exp(-pulse * 5) * Math.min(1, pulse * 14) * 1.5 : 0;
    c.uFrameIndex.value = this.frameIndex % 64;
    c.uBlend.value = this.frameIndex < 12 ? 1 / (this.frameIndex + 1) : 0.1;
    c.uSteps.value = TIERS[this.tier].steps;
    c.uHistory.value = this.targets[0].texture;
    this.gl.setRenderTarget(this.targets[1]);
    this.gl.render(this.cloudScene, this.camera);
    this.targets.reverse();

    const s = this.sky.uniforms;
    s.uCloud.value = this.targets[0].texture;
    s.uSun.value.set(n.sunX, n.sunY);
    s.uMoon.value.set(n.moonX, n.moonY);
    s.uPhase.value = n.moonPhase;
    s.uNight.value = n.night; s.uGolden.value = n.golden; s.uVeil.value = n.veil; s.uHemisphere.value = this.hemisphere;
    this.gl.setRenderTarget(null);
    this.gl.clear();
    this.gl.render(this.skyScene, this.camera);

    const amount = Math.max(n.rain, n.snow);
    if (amount > 0.02) {
      const f = this.fall.uniforms;
      f.uTime.value = this.time; f.uAmount.value = n.snow > n.rain ? amount * 0.7 : amount;
      f.uSnow.value = n.snow > n.rain ? 1 : 0;
      f.uSlant.value = Math.max(-0.5, Math.min(0.5, n.drift * 6));
      const d = 1 - n.night;
      f.uInk.value.set(0.62 - 0.32 * d, 0.70 - 0.27 * d, 0.76 - 0.22 * d);
      this.gl.render(this.fallScene, this.camera);
    }
    this.frameIndex++;
    if (!this.ready && this.frameIndex > 2) { this.ready = true; performance.mark("atmos:sky"); this.opts.onReady(); }
  }

  dispose() {
    cancelAnimationFrame(this.raf);
    this.raf = 0;
    this.visible = false;
    this.worker.terminate();
    this.noise?.dispose();
    this.targets.forEach((t) => t.dispose());
    [this.cloud, this.sky, this.fall].forEach((m) => m.dispose());
    this.gl.dispose();
  }
}
