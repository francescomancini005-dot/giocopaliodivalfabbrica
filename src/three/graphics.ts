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
  return m;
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

/** Vignettatura leggera e un tocco di calore/contrasto ("pomeriggio di settembre"). */
const GradeShader = {
  uniforms: { tDiffuse: { value: null }, vignette: { value: 0.32 }, warmth: { value: 0.035 }, contrast: { value: 1.06 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `
    uniform sampler2D tDiffuse; uniform float vignette; uniform float warmth; uniform float contrast; varying vec2 vUv;
    void main(){
      vec4 c = texture2D(tDiffuse, vUv);
      c.rgb = (c.rgb - 0.5) * contrast + 0.5;
      c.r += warmth; c.b -= warmth * 0.8;
      float d = distance(vUv, vec2(0.5));
      c.rgb *= 1.0 - vignette * smoothstep(0.35, 0.85, d);
      gl_FragColor = c;
    }`,
};

export class PostFX {
  readonly composer: EffectComposer;
  private readonly ao: SSAOPass | null = null;
  private readonly bokeh: BokehPass;
  private readonly fxaa: ShaderPass;
  private focus: number | null = null;

  /** ssao = ombre di contatto (pesanti: solo con grafica Ultra). */
  constructor(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera, w: number, h: number, ssao: boolean) {
    const c = new EffectComposer(renderer);
    c.addPass(new RenderPass(scene, camera));
    // ombre nei punti di contatto (tribune, staccionate, cavallo sulla sabbia)
    if (ssao) {
      this.ao = new SSAOPass(scene, camera, w, h);
      this.ao.kernelRadius = 0.6;
      this.ao.minDistance = 0.0004;
      this.ao.maxDistance = 0.02;
      c.addPass(this.ao);
    }
    // bagliore leggero solo sulle parti molto luminose (cielo, metallo)
    c.addPass(new UnrealBloomPass(new THREE.Vector2(w, h), 0.12, 0.4, 0.97));
    // sfocatura dello sfondo: solo nel rallentatore al bersaglio
    this.bokeh = new BokehPass(scene, camera, { focus: 10, aperture: 0.0025, maxblur: 0.004 });
    this.bokeh.enabled = false;
    c.addPass(this.bokeh);
    c.addPass(new OutputPass());
    c.addPass(new ShaderPass(GradeShader));
    this.fxaa = new ShaderPass(FXAAShader);
    c.addPass(this.fxaa);
    this.composer = c;
    this.setSize(w, h, renderer.getPixelRatio());
  }

  setSize(w: number, h: number, pixelRatio: number): void {
    this.composer.setPixelRatio(pixelRatio);
    this.composer.setSize(w, h);
    this.ao?.setSize(w * pixelRatio, h * pixelRatio);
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
    this.render();
  }

  dispose(): void {
    this.composer.dispose();
  }

  render(): void {
    this.bokeh.enabled = this.focus !== null;
    if (this.focus !== null) (this.bokeh.uniforms as Record<string, THREE.IUniform>)['focus'].value = this.focus;
    this.composer.render();
  }
}
