// Qualità grafica: materiali PBR (texture CC0 di Poly Haven), luce dal cielo HDRI ed effetti di post-produzione.
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { SSAOPass } from 'three/examples/jsm/postprocessing/SSAOPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { BokehPass } from 'three/examples/jsm/postprocessing/BokehPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { FXAAShader } from 'three/examples/jsm/shaders/FXAAShader.js';

export type Quality = 'leggera' | 'alta' | 'ultra';

/**
 * Telefono o tablet (schermo touch). Qui la grafica Alta usa modelli e texture "da telefono":
 * stessi cavalli e cavalieri realistici, ma molta meno memoria (Safari su iPhone ne concede poca).
 */
export const MOBILE = typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches;

/** Ultra (effetti cinematografici) solo sul computer. */
export const QUALITIES: Quality[] = MOBILE ? ['leggera', 'alta'] : ['leggera', 'alta', 'ultra'];
const QUALITY_KEY = 'palio-valfabbrica-grafica';
const BOOT_KEY = 'palio-valfabbrica-avvio';
const NOTICE_KEY = 'palio-valfabbrica-avviso';

/**
 * Rete di sicurezza: se l'ultima volta il gioco si è chiuso da solo con la grafica Alta
 * (memoria finita: Safari ricarica la pagina), si riparte in Leggera e lo si dice nel menu.
 * Va chiamata all'avvio, prima di leggere la qualità.
 */
export function bootGuard(): void {
  try {
    // due chiusure improvvise di fila (non una sola: può capitare di chiudere il gioco apposta)
    if (localStorage.getItem(BOOT_KEY) === 'in-corso') {
      const strikes = Number(localStorage.getItem(BOOT_KEY + '-n') || '0') + 1;
      localStorage.setItem(BOOT_KEY + '-n', String(strikes));
      if (strikes >= 2 && loadQuality() !== 'leggera') {
        saveQuality('leggera');
        localStorage.setItem(BOOT_KEY + '-n', '0');
        localStorage.setItem(NOTICE_KEY, 'La grafica Alta era troppo pesante per questo dispositivo: torno a Leggera.');
      }
    }
  } catch {
    /* storage non disponibile */
  }
  markRisky();
}

/** Da qui a markSafe() un'eventuale chiusura improvvisa viene attribuita alla grafica. */
export function markRisky(): void {
  try {
    localStorage.setItem(BOOT_KEY, 'in-corso');
  } catch {
    /* storage non disponibile */
  }
}

export function markSafe(): void {
  try {
    localStorage.removeItem(BOOT_KEY);
    localStorage.removeItem(BOOT_KEY + '-n');
  } catch {
    /* storage non disponibile */
  }
}

/** Avviso da mostrare una volta nel menu (es. "torno a Leggera"). */
export function takeNotice(): string | null {
  try {
    const n = localStorage.getItem(NOTICE_KEY);
    if (n) localStorage.removeItem(NOTICE_KEY);
    return n;
  } catch {
    return null;
  }
}

export function setNotice(n: string): void {
  try {
    localStorage.setItem(NOTICE_KEY, n);
  } catch {
    /* storage non disponibile */
  }
}

/** Alta sul computer, leggera sui telefoni (si può cambiare dal menu). */
export function loadQuality(): Quality {
  try {
    const q = localStorage.getItem(QUALITY_KEY);
    if (q === 'ultra' && MOBILE) return 'alta';
    if (q === 'alta' || q === 'leggera' || q === 'ultra') return q;
  } catch {
    /* storage non disponibile */
  }
  // anche sui telefoni si parte in Alta (versione leggera): se non regge, la rete di sicurezza torna a Leggera
  return 'alta';
}

export function saveQuality(q: Quality): void {
  try {
    localStorage.setItem(QUALITY_KEY, q);
  } catch {
    /* storage non disponibile */
  }
}

// ------------------------------------------------------------------ materiali PBR

export type PbrName = 'sand' | 'grass' | 'concrete' | 'leather';
const BASE = import.meta.env.BASE_URL;
const loader = new THREE.TextureLoader();
const texCache = new Map<string, THREE.Texture>();

function tex(path: string, srgb: boolean, repeat: number): THREE.Texture {
  const key = `${path}|${repeat}`;
  const hit = texCache.get(key);
  if (hit) return hit;
  const t = loader.load(`${BASE}${path}`);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeat, repeat);
  t.anisotropy = 8;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  texCache.set(key, t);
  return t;
}

/**
 * Materiale fisico con colore, rilievo (normal map) e ruvidità.
 * repeat = quante volte la texture si ripete per unità di UV (per il terreno le UV sono in metri).
 */
export function pbr(name: PbrName, repeat: number, opts: { color?: THREE.ColorRepresentation; normal?: number } = {}): THREE.MeshStandardMaterial {
  const dir = `textures/${name}/`;
  if (MOBILE) {
    // telefono: solo il colore a 512 px (rilievo e lucidità su uno schermo piccolo non si notano)
    return new THREE.MeshStandardMaterial({ map: tex(`${dir}diff_m.webp`, true, repeat), roughness: 0.92, metalness: 0, color: opts.color ?? 0xffffff });
  }
  const m = new THREE.MeshStandardMaterial({
    map: tex(`${dir}diff.webp`, true, repeat),
    normalMap: tex(`${dir}nor.webp`, false, repeat),
    roughnessMap: tex(`${dir}rough.webp`, false, repeat),
    roughness: 1,
    metalness: 0,
    color: opts.color ?? 0xffffff,
  });
  const n = opts.normal ?? 1;
  m.normalScale.set(n, n);
  // prato e sabbia: macchie più chiare e più scure su grande scala, così la ripetizione della texture non si nota
  if (name === 'grass') addMacroVariation(m, 0.025, 0.2, [1.0, 1.04, 0.9]);
  if (name === 'sand') addMacroVariation(m, 0.06, 0.1, [1.0, 0.97, 0.93]);
  return m;
}

/**
 * Variazione di colore su grande scala (rumore calcolato dalla posizione nel mondo): toglie l'effetto
 * "piastrella ripetuta" a prato e sabbia. freq in 1/metri, amp = quanto scurisce/schiarisce, tint = colore delle chiazze.
 */
function addMacroVariation(m: THREE.MeshStandardMaterial, freq: number, amp: number, tint: [number, number, number]): void {
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uMacro = { value: new THREE.Vector3(freq, amp, 0) };
    sh.uniforms.uMacroTint = { value: new THREE.Vector3(...tint) };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vMacroW;')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvMacroW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vMacroW; uniform vec3 uMacro; uniform vec3 uMacroTint;
        float mHash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float mNoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(mHash(i), mHash(i + vec2(1, 0)), f.x), mix(mHash(i + vec2(0, 1)), mHash(i + vec2(1, 1)), f.x), f.y); }`,
      )
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
        { vec2 q = vMacroW.xz * uMacro.x;
          float nz = mNoise(q) * 0.6 + mNoise(q * 2.7 + 13.0) * 0.4;
          diffuseColor.rgb *= mix(vec3(1.0), uMacroTint, nz) * (1.0 + (nz - 0.5) * 2.0 * uMacro.y); }`,
      );
  };
  m.customProgramCacheKey = () => `macro-${freq}-${amp}`;
}

// ------------------------------------------------------------------ ora del Palio

export type TimeOfDay = 'giorno' | 'sera';
const TOD_KEY = 'palio-valfabbrica-ora';

export function loadTimeOfDay(): TimeOfDay {
  try {
    return localStorage.getItem(TOD_KEY) === 'sera' ? 'sera' : 'giorno';
  } catch {
    return 'giorno';
  }
}

export function saveTimeOfDay(t: TimeOfDay): void {
  try {
    localStorage.setItem(TOD_KEY, t);
  } catch {
    /* storage non disponibile */
  }
}

// ------------------------------------------------------------------ cielo e luce ambientale

/** Usa la foto a 360° del cielo come sfondo e come luce ambientale (riflessi realistici). */
export function applySky(renderer: THREE.WebGLRenderer, scene: THREE.Scene, hdr: THREE.DataTexture | null): void {
  if (!hdr) return;
  hdr.mapping = THREE.EquirectangularReflectionMapping;
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromEquirectangular(hdr).texture;
  scene.environmentIntensity = 0.85;
  scene.background = hdr;
  scene.backgroundIntensity = 1;
  const sky = scene.getObjectByName('sky');
  if (sky) sky.visible = false;
  pmrem.dispose();
}

// ------------------------------------------------------------------ post-produzione

/**
 * Correzione colore "da film" (pomeriggio di settembre): curva a S morbida, luci calde e ombre appena
 * più fredde, un filo di saturazione in più, vignettatura e una grana finissima che toglie l'effetto plastica.
 */
const GradeShader = {
  uniforms: {
    tDiffuse: { value: null },
    vignette: { value: 0.34 },
    warmth: { value: 0.03 },
    contrast: { value: 1.07 },
    saturation: { value: 1.1 },
    grain: { value: 0.018 },
    time: { value: 0 },
    texel: { value: new THREE.Vector2(1 / 1280, 1 / 720) },
    sharpen: { value: 0.35 },
  },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `
    uniform sampler2D tDiffuse; uniform float vignette; uniform float warmth; uniform float contrast;
    uniform float saturation; uniform float grain; uniform float time; uniform vec2 texel; uniform float sharpen; varying vec2 vUv;
    float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233)) + time) * 43758.5453); }
    void main(){
      vec4 c = texture2D(tDiffuse, vUv);
      // nitidezza: recupera i dettagli fini che l'antiscalettatura ammorbidisce
      vec3 nb = texture2D(tDiffuse, vUv + vec2(texel.x, 0.0)).rgb + texture2D(tDiffuse, vUv - vec2(texel.x, 0.0)).rgb
              + texture2D(tDiffuse, vUv + vec2(0.0, texel.y)).rgb + texture2D(tDiffuse, vUv - vec2(0.0, texel.y)).rgb;
      c.rgb = max(vec3(0.0), c.rgb + (c.rgb - nb * 0.25) * sharpen);
      // curva a S morbida attorno al grigio medio
      vec3 x = clamp(c.rgb, 0.0, 1.0);
      vec3 s = x * x * (3.0 - 2.0 * x);
      c.rgb = mix(x, s, contrast - 1.0) * 1.0;
      c.rgb = (c.rgb - 0.5) * (1.0 + (contrast - 1.0) * 0.5) + 0.5;
      // saturazione
      float l = dot(c.rgb, vec3(0.2126, 0.7152, 0.0722));
      c.rgb = mix(vec3(l), c.rgb, saturation);
      // toni divisi: luci calde, ombre leggermente fredde
      c.rgb += vec3(warmth, warmth * 0.35, -warmth * 0.8) * smoothstep(0.35, 0.95, l);
      c.rgb += vec3(-0.012, 0.0, 0.022) * (1.0 - smoothstep(0.0, 0.4, l));
      // vignettatura
      float d = distance(vUv, vec2(0.5));
      c.rgb *= 1.0 - vignette * smoothstep(0.35, 0.85, d);
      // grana
      c.rgb += (hash(vUv * 1000.0) - 0.5) * grain;
      gl_FragColor = c;
    }`,
};

/** Scia di velocità: sfocatura radiale verso il centro, più forte ai bordi (solo a galoppo pieno). */
const SpeedShader = {
  uniforms: { tDiffuse: { value: null }, amount: { value: 0 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `
    uniform sampler2D tDiffuse; uniform float amount; varying vec2 vUv;
    void main(){
      vec2 dir = vUv - vec2(0.5, 0.45);
      float edge = smoothstep(0.12, 0.6, length(dir));
      vec4 acc = vec4(0.0);
      for (int i = 0; i < 6; i++) {
        float k = float(i) / 5.0;
        acc += texture2D(tDiffuse, vUv - dir * k * amount * edge);
      }
      gl_FragColor = acc / 6.0;
    }`,
};

export interface PostFXOptions {
  ssao: boolean; // ombre di contatto (le più pesanti)
  bloom: number; // forza del bagliore
  speed: boolean; // scia di velocità
}

export class PostFX {
  readonly composer: EffectComposer;
  private readonly ao: SSAOPass | null = null;
  private readonly bokeh: BokehPass;
  private readonly fxaa: ShaderPass;
  private readonly grade: ShaderPass;
  private readonly speedPass: ShaderPass | null = null;
  private focus: number | null = null;
  private speed = 0;

  constructor(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera, w: number, h: number, opts: PostFXOptions) {
    const c = new EffectComposer(renderer);
    c.addPass(new RenderPass(scene, camera));
    // ombre nei punti di contatto (tribune, staccionate, cavallo sulla sabbia)
    if (opts.ssao) {
      this.ao = new SSAOPass(scene, camera, w, h);
      this.ao.kernelRadius = 0.6;
      this.ao.minDistance = 0.0004;
      this.ao.maxDistance = 0.02;
      c.addPass(this.ao);
    }
    // bagliore solo sulle parti molto luminose (cielo, metallo, sabbia al sole)
    c.addPass(new UnrealBloomPass(new THREE.Vector2(w, h), opts.bloom, 0.4, 0.96));
    // sfocatura dello sfondo: solo nel rallentatore al bersaglio
    this.bokeh = new BokehPass(scene, camera, { focus: 10, aperture: 0.0025, maxblur: 0.004 });
    this.bokeh.enabled = false;
    c.addPass(this.bokeh);
    c.addPass(new OutputPass());
    if (opts.speed) {
      this.speedPass = new ShaderPass(SpeedShader);
      this.speedPass.enabled = false;
      c.addPass(this.speedPass);
    }
    // prima l'antiscalettatura, poi colore e nitidezza (così la nitidezza non viene di nuovo ammorbidita)
    this.fxaa = new ShaderPass(FXAAShader);
    c.addPass(this.fxaa);
    this.grade = new ShaderPass(GradeShader);
    c.addPass(this.grade);
    this.composer = c;
    this.setSize(w, h, renderer.getPixelRatio());
  }

  /** Intensità della scia di velocità (0 = nessuna). */
  setSpeed(k: number): void {
    this.speed = k;
  }

  setSize(w: number, h: number, pixelRatio: number): void {
    this.composer.setPixelRatio(pixelRatio);
    this.composer.setSize(w, h);
    this.ao?.setSize(w * pixelRatio, h * pixelRatio);
    (this.grade.uniforms as Record<string, THREE.IUniform>)['texel'].value.set(1 / (w * pixelRatio), 1 / (h * pixelRatio));
    const res = this.fxaa.material.uniforms['resolution'];
    if (res) res.value.set(1 / (w * pixelRatio), 1 / (h * pixelRatio));
  }

  /** Distanza a cui mettere a fuoco (metri), o null per nessuna sfocatura. */
  setFocus(d: number | null): void {
    this.focus = d;
  }

  /** Prepara subito tutti gli effetti (anche la sfocatura), così non ci sono scatti la prima volta che servono. */
  warmUp(): void {
    this.setFocus(10);
    this.render();
    this.setFocus(null);
    this.setSpeed(1);
    this.render();
    this.setSpeed(0);
    this.setFocus(null);
    this.render();
  }

  dispose(): void {
    this.composer.dispose();
  }

  render(): void {
    this.bokeh.enabled = this.focus !== null;
    if (this.speedPass) {
      this.speedPass.enabled = this.speed > 0.01 && this.focus === null;
      (this.speedPass.uniforms as Record<string, THREE.IUniform>)['amount'].value = this.speed * 0.035;
    }
    const gu = this.grade.uniforms as Record<string, THREE.IUniform>;
    gu['time'].value = (performance.now() % 10000) / 1000;
    // mentre si mira niente grana: il bersaglio deve essere pulito
    gu['grain'].value = this.focus !== null ? 0 : 0.018;
    if (this.focus !== null) (this.bokeh.uniforms as Record<string, THREE.IUniform>)['focus'].value = this.focus;
    this.composer.render();
  }
}
