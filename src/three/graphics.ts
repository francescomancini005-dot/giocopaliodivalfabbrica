// Qualità grafica: materiali PBR (texture CC0 di Poly Haven), luce dal cielo HDRI ed effetti di post-produzione.
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { SSAOPass } from 'three/examples/jsm/postprocessing/SSAOPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { BokehPass } from 'three/examples/jsm/postprocessing/BokehPass.js';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';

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
 * Luce del cielo sulle superfici opache (Lambert): la foto a 360° illumina solo i materiali "fisici", così la si
 * aggiunge a mano, un colore unico. La imposta il mondo con l'ora del Palio (giorno/sera).
 */
export const LUCE_CIELO = { value: new THREE.Color(0.3, 0.32, 0.34) };
/** Colore medio della metà alta della foto del cielo (calcolato da applySky): da qui viene LUCE_CIELO. */
export const CIELO_MEDIO = new THREE.Color(0.55, 0.62, 0.72);

/** Luce del cielo sulle superfici opache, pari a quella che la foto a 360° dà ai materiali fisici con questa intensità. */
export function impostaLuceCielo(intensita: number, colore: THREE.Color = CIELO_MEDIO): void {
  LUCE_CIELO.value.copy(colore).multiplyScalar(Math.PI * intensita);
}

function mediaCielo(hdr: THREE.DataTexture): void {
  const { data, width, height } = hdr.image as { data: ArrayLike<number>; width: number; height: number };
  if (!data || !width) return;
  const half = hdr.type === THREE.HalfFloatType;
  const v = (i: number) => (half ? THREE.DataUtils.fromHalfFloat(data[i]) : data[i]);
  const ch = data.length / (width * height);
  let r = 0, g = 0, b = 0, w = 0;
  // riga per riga della metà alta, pesata come la vede un pavimento (coseno dell'altezza del sole)
  for (let y = 0; y < height / 2; y += 2) {
    const k = Math.cos((y / height) * Math.PI) * Math.sin((y / height) * Math.PI);
    for (let x = 0; x < width; x += 4) {
      const i = (y * width + x) * ch;
      r += Math.min(v(i), 8) * k; g += Math.min(v(i + 1), 8) * k; b += Math.min(v(i + 2), 8) * k; w += k;
    }
  }
  if (w > 0) CIELO_MEDIO.setRGB(r / w, g / w, b / w);
}

/**
 * Sabbia, prato e cemento: opachi, coprono quasi tutto lo schermo e non hanno riflessi. Con il materiale "Lambert" (senza
 * calcolo dei riflessi) costano molto meno. Il cuoio resta fisico: ha una sua lucentezza.
 * repeat = quante volte la texture si ripete per unità di UV (per il terreno le UV sono in metri).
 */
export function pbr(name: 'sand' | 'grass' | 'concrete', repeat: number, opts?: PbrOpts): THREE.MeshLambertMaterial;
export function pbr(name: 'leather', repeat: number, opts?: PbrOpts): THREE.MeshStandardMaterial;
export function pbr(name: PbrName, repeat: number, opts: PbrOpts = {}): THREE.MeshLambertMaterial | THREE.MeshStandardMaterial {
  const dir = `textures/${name}/`;
  const color = opts.color ?? 0xffffff;
  if (name === 'leather') {
    if (MOBILE) return new THREE.MeshStandardMaterial({ map: tex(`${dir}diff_m.webp`, true, repeat), roughness: 0.92, metalness: 0, color });
    const m = new THREE.MeshStandardMaterial({
      map: tex(`${dir}diff.webp`, true, repeat),
      normalMap: tex(`${dir}nor.webp`, false, repeat),
      roughnessMap: tex(`${dir}rough.webp`, false, repeat),
      roughness: 1,
      metalness: 0,
      color,
    });
    const n = opts.normal ?? 1;
    m.normalScale.set(n, n);
    return m;
  }
  // telefono: solo il colore a 512 px (il rilievo su uno schermo piccolo non si nota)
  const m = MOBILE
    ? new THREE.MeshLambertMaterial({ map: tex(`${dir}diff_m.webp`, true, repeat), color })
    : new THREE.MeshLambertMaterial({ map: tex(`${dir}diff.webp`, true, repeat), normalMap: tex(`${dir}nor.webp`, false, repeat), color });
  const n = opts.normal ?? 1;
  m.normalScale.set(n, n);
  // prato e sabbia: macchie più chiare e più scure su grande scala, così la ripetizione della texture non si nota
  if (name === 'grass') addMacroVariation(m, 0.025, 0.2, [1.0, 1.04, 0.9]);
  else if (name === 'sand') addMacroVariation(m, 0.06, 0.1, [1.0, 0.97, 0.93], opts.usura);
  else addMacroVariation(m, 0, 0, [1, 1, 1]);
  return m;
}
type PbrOpts = {
  color?: THREE.ColorRepresentation;
  normal?: number;
  /** Solo sabbia: la pista (rettilinei lunghi 2·mezzo, raggio della corsia) lungo cui la sabbia è battuta e piena di impronte. */
  usura?: { mezzo: number; raggio: number; staccionata?: number };
};

/**
 * Variazione di colore su grande scala (rumore calcolato dalla posizione nel mondo): toglie l'effetto
 * "piastrella ripetuta" a prato e sabbia. freq in 1/metri, amp = quanto scurisce/schiarisce, tint = colore delle chiazze.
 */
function addMacroVariation(m: THREE.Material, freq: number, amp: number, tint: [number, number, number], usura?: { mezzo: number; raggio: number; staccionata?: number }): void {
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uMacro = { value: new THREE.Vector3(freq, amp, 0) };
    sh.uniforms.uMacroTint = { value: new THREE.Vector3(...tint) };
    sh.uniforms.uCielo = LUCE_CIELO;
    sh.uniforms.uPista = { value: new THREE.Vector3(usura?.mezzo ?? 0, usura?.raggio ?? 0, usura ? 1 : 0) };
    sh.uniforms.uStacc = { value: (usura?.staccionata ?? 0) - (usura?.raggio ?? 0) };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vMacroW;')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvMacroW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vMacroW; uniform vec3 uMacro; uniform vec3 uMacroTint; uniform vec3 uCielo; uniform vec3 uPista; uniform float uStacc; float vPiede = 0.0;
        float mHash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float mNoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(mHash(i), mHash(i + vec2(1, 0)), f.x), mix(mHash(i + vec2(0, 1)), mHash(i + vec2(1, 1)), f.x), f.y); }`,
      )
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
        { vec2 q = vMacroW.xz * uMacro.x;
          float nz = mNoise(q) * 0.6 + mNoise(q * 2.7 + 13.0) * 0.4;
          diffuseColor.rgb *= mix(vec3(1.0), uMacroTint, nz) * (1.0 + (nz - 0.5) * 2.0 * uMacro.y);
          if (uPista.z > 0.5) {
            // la corsia battuta: dove passano i cavalli (poco dentro il centro della pista) la sabbia è più scura e
            // compatta, piena di impronte di zoccoli; fuori resta chiara e smossa
            float qx = max(abs(vMacroW.x) - uPista.x, 0.0);
            float d = length(vec2(qx, vMacroW.z)) - uPista.y; // metri dal centro della corsia (+ = verso fuori)
            float lungo = atan(vMacroW.z, qx + 0.001) * uPista.y + vMacroW.x; // coordinata lungo la pista
            float solco = exp(-pow((d + 1.3) / 1.5, 2.0)) * (0.75 + 0.25 * mNoise(vec2(lungo * 0.15, 3.0)));
            // impronte: piccole conche ovali sparse, più fitte nella corsia
            vec2 c = vec2(lungo * 2.2, d * 3.0);
            vec2 ci = floor(c); vec2 cf = fract(c) - 0.5;
            float caso = mHash(ci);
            vec2 off = vec2(mHash(ci + 7.1), mHash(ci + 3.3)) - 0.5;
            float impronta = step(1.0 - solco * 0.85, caso) * smoothstep(0.3, 0.12, length((cf - off * 0.5) * vec2(1.0, 1.35)));
            diffuseColor.rgb *= 1.0 - solco * 0.13 - impronta * 0.16;
            diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.0, 0.95, 0.9), solco * 0.5); // un filo più umida
            // ai piedi della staccionata esterna la sabbia è in ombra e un po' ammucchiata (più scura)
            if (uStacc > 0.0) vPiede = exp(-pow((uStacc - d) / 0.9, 2.0));
          } }`,
      )
      .replace(
        '#include <lights_fragment_end>',
        `#include <lights_fragment_end>
        reflectedLight.indirectDiffuse += uCielo * BRDF_Lambert(diffuseColor.rgb);
        reflectedLight.indirectDiffuse *= 1.0 - vPiede * 0.45;
        reflectedLight.directDiffuse *= 1.0 - vPiede * 0.12;`,
      );
  };
  m.customProgramCacheKey = () => `macro-${freq}-${amp}-${usura ? 'pista' : ''}`;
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
  mediaCielo(hdr);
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
 * L'ultimo passaggio, tutto in uno: esposizione da film, bordi levigati (FXAA), nitidezza e colore (curva a S morbida, luci
 * calde e ombre appena più fredde, un filo di saturazione, vignettatura, grana finissima). Erano tre passaggi a schermo
 * intero: riuniti, l'immagine si legge e si scrive una volta sola.
 */
const finale = () =>
  new THREE.RawShaderMaterial({
    uniforms: {
      tDiffuse: { value: null },
      toneMappingExposure: { value: 1 },
      texel: { value: new THREE.Vector2(1 / 1280, 1 / 720) },
      grain: { value: 0.018 },
      time: { value: 0 },
    },
    depthTest: false,
    depthWrite: false,
    vertexShader: `precision highp float;
    uniform mat4 modelViewMatrix; uniform mat4 projectionMatrix; attribute vec3 position; attribute vec2 uv; varying vec2 vUv;
    void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `precision highp float;
    uniform sampler2D tDiffuse; uniform vec2 texel; uniform float grain; uniform float time; varying vec2 vUv;
    #include <tonemapping_pars_fragment>
    #include <colorspace_pars_fragment>
    const vec3 LUMA = vec3(0.2126, 0.7152, 0.0722);
    ${SANO}
    float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233)) + time) * 43758.5453); }
    vec3 leggi(vec2 p){ return sRGBTransferOETF(vec4(ACESFilmicToneMapping(sano(texture2D(tDiffuse, p).rgb)), 1.0)).rgb; }
    void main(){
      vec3 m = leggi(vUv);
      vec3 no = leggi(vUv + vec2(-0.5, 0.5) * texel * 1.5), ne = leggi(vUv + vec2(0.5, 0.5) * texel * 1.5);
      vec3 so = leggi(vUv + vec2(-0.5, -0.5) * texel * 1.5), se = leggi(vUv + vec2(0.5, -0.5) * texel * 1.5);
      float lm = dot(m, LUMA), lno = dot(no, LUMA), lne = dot(ne, LUMA), lso = dot(so, LUMA), lse = dot(se, LUMA);
      float lmin = min(lm, min(min(lno, lne), min(lso, lse))), lmax = max(lm, max(max(lno, lne), max(lso, lse)));
      vec3 c = m;
      if (lmax - lmin > max(0.04, lmax * 0.125)) {
        // un bordo: si sfuma lungo la sua direzione
        vec2 dir = vec2((lno + lne) - (lso + lse), (lno + lso) - (lne + lse));
        float corto = 1.0 / (min(abs(dir.x), abs(dir.y)) + max((lno + lne + lso + lse) * 0.03125, 0.0078));
        dir = clamp(dir * corto, -8.0, 8.0) * texel;
        vec3 a = 0.5 * (leggi(vUv - dir / 6.0) + leggi(vUv + dir / 6.0));
        vec3 b = a * 0.5 + 0.25 * (leggi(vUv - dir * 0.5) + leggi(vUv + dir * 0.5));
        float lb = dot(b, LUMA);
        c = lb < lmin || lb > lmax ? a : b;
      } else c = max(vec3(0.0), m + (m - (no + ne + so + se) * 0.25) * 0.45); // dove non ci sono bordi, più dettaglio
      c = clamp(c, 0.0, 1.0);
      c = mix(c, c * c * (3.0 - 2.0 * c), 0.07);
      c = (c - 0.5) * 1.035 + 0.5;
      float l = dot(c, LUMA);
      c = mix(vec3(l), c, 1.1);
      c += vec3(0.03, 0.0105, -0.024) * smoothstep(0.35, 0.95, l);
      c += vec3(-0.012, 0.0, 0.022) * (1.0 - smoothstep(0.0, 0.4, l));
      c *= 1.0 - 0.34 * smoothstep(0.35, 0.85, distance(vUv, vec2(0.5)));
      c += (hash(vUv * 1000.0) - 0.5) * grain;
      gl_FragColor = vec4(c, 1.0);
    }`,
  });

/**
 * Preso dal Palio de Bastioli. Un punto calcolato male (non un numero, o infinito) su certe schede video si allarga:
 * bagliore e scia lo mescolano ai vicini e lo schermo diventa nero per un attimo. Ogni effetto legge i colori passando
 * di qui. Il confronto è scritto così apposta: con un valore che non è un numero è sempre falso.
 */
const SANO = `
    float sano(float x){ return x > 0.0 ? min(x, 64.0) : 0.0; }
    vec3 sano(vec3 c){ return vec3(sano(c.r), sano(c.g), sano(c.b)); }`;

/** Scia di velocità: sfocatura radiale verso il centro, più forte ai bordi (solo a galoppo pieno). */
const SpeedShader = {
  uniforms: { tDiffuse: { value: null }, amount: { value: 0 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `
    uniform sampler2D tDiffuse; uniform float amount; varying vec2 vUv;
    ${SANO}
    void main(){
      vec2 dir = vUv - vec2(0.5, 0.45);
      float edge = smoothstep(0.12, 0.6, length(dir));
      vec4 acc = vec4(0.0);
      for (int i = 0; i < 6; i++) {
        float k = float(i) / 5.0;
        acc += vec4(sano(texture2D(tDiffuse, vUv - dir * k * amount * edge).rgb), 1.0);
      }
      gl_FragColor = acc / 6.0;
    }`,
};

export interface PostFXOptions {
  ssao: boolean; // ombre di contatto (le più pesanti)
  bloom: number; // forza del bagliore (0 = niente)
  speed: boolean; // scia di velocità
}

export class PostFX {
  readonly composer: EffectComposer;
  private readonly ao: SSAOPass | null = null;
  private readonly bagliore: UnrealBloomPass | null = null;
  private readonly bokeh: BokehPass;
  private readonly finale = finale();
  private readonly schermo = new FullScreenQuad(this.finale);
  private readonly speedPass: ShaderPass | null = null;
  private focus: number | null = null;
  private speed = 0;

  constructor(private readonly renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera, w: number, h: number, opts: PostFXOptions) {
    const c = new EffectComposer(renderer);
    c.addPass(new RenderPass(scene, camera));
    // ombre nei punti di contatto (oggetti e persone sul pavimento)
    if (opts.ssao) {
      this.ao = new SSAOPass(scene, camera, w, h);
      this.ao.kernelRadius = 0.6;
      this.ao.minDistance = 0.0004;
      this.ao.maxDistance = 0.02;
      c.addPass(this.ao);
    }
    // bagliore solo sulle parti molto luminose (fari, metallo)
    if (opts.bloom > 0) {
      this.bagliore = new UnrealBloomPass(new THREE.Vector2(w, h), opts.bloom, 0.4, 0.96);
      const luci = this.bagliore.materialHighPassFilter;
      const prima = luci.fragmentShader;
      luci.fragmentShader = luci.fragmentShader
        .replace('void main() {', `${SANO}\nvoid main() {`)
        .replace('vec4 texel = texture2D( tDiffuse, vUv );', 'vec4 texel = vec4( sano( texture2D( tDiffuse, vUv ).rgb ), 1.0 );');
      // se una versione nuova di Three.js cambia questo shader, la protezione non entra: meglio saperlo
      if (import.meta.env.DEV && (luci.fragmentShader === prima || !luci.fragmentShader.includes('sano( texture2D'))) console.warn('Protezione del bagliore non applicata');
      c.addPass(this.bagliore);
    }
    // sfocatura dello sfondo: solo nel rallentatore
    this.bokeh = new BokehPass(scene, camera, { focus: 10, aperture: 0.0025, maxblur: 0.004 });
    this.bokeh.enabled = false;
    c.addPass(this.bokeh);
    if (opts.speed) {
      this.speedPass = new ShaderPass(SpeedShader);
      this.speedPass.enabled = false;
      c.addPass(this.speedPass);
    }
    c.addPass(new ShaderPass(this.finale));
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
    // il bagliore è sfocato per natura: a metà risoluzione è identico e costa un quarto
    this.bagliore?.setSize((w * pixelRatio) / 2, (h * pixelRatio) / 2);
    this.ao?.setSize(w * pixelRatio, h * pixelRatio);
    this.finale.uniforms.texel.value.set(1 / (w * pixelRatio), 1 / (h * pixelRatio));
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
    this.prepara();
    if (this.focus !== null) (this.bokeh.uniforms as Record<string, THREE.IUniform>)['focus'].value = this.focus;
    this.composer.render();
  }

  /**
   * Più inquadrature nella stessa immagine (schermo diviso), con il solo passaggio finale: niente bagliore né sfocature.
   * I riquadri sono in frazioni dello schermo, dall'alto a sinistra.
   */
  renderRiquadri(riquadri: { x: number; y: number; w: number; h: number }[], disegna: (i: number) => void): void {
    const r = this.renderer;
    const t = this.composer.readBuffer;
    r.setRenderTarget(t);
    r.clear(); // fuori dai riquadri: nero
    t.scissorTest = true;
    riquadri.forEach((q, i) => {
      const x = Math.round(q.x * t.width);
      const w = Math.round((q.x + q.w) * t.width) - x;
      const h = Math.round(q.h * t.height);
      const y = Math.round((1 - q.y - q.h) * t.height); // WebGL conta dal basso
      t.viewport.set(x, y, w, h);
      t.scissor.set(x, y, w, h);
      r.setRenderTarget(t);
      disegna(i);
    });
    t.scissorTest = false;
    t.viewport.set(0, 0, t.width, t.height);
    t.scissor.set(0, 0, t.width, t.height);
    this.prepara();
    this.finale.uniforms.tDiffuse.value = t.texture;
    r.setRenderTarget(null);
    this.schermo.render(r);
  }

  private prepara(): void {
    const u = this.finale.uniforms;
    u.toneMappingExposure.value = this.renderer.toneMappingExposure;
    u.time.value = (performance.now() % 10000) / 1000;
    // al rallentatore niente grana: l'immagine deve essere pulita
    u.grain.value = this.focus !== null ? 0 : 0.018;
  }
}
