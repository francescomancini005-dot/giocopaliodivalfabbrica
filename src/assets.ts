// Caricamento dei file esterni: stemmi, modelli 3D e cielo.
// Con grafica Leggera (telefoni) i file pesanti non si scaricano: si prendono solo se si passa ad Alta o Ultra.
import type * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { HDRLoader } from 'three/examples/jsm/loaders/HDRLoader.js';
import type { RioneId } from './rules';
import { MOBILE } from './three/graphics';
import type { Figura } from './three/spettatori';

export const assets = {
  stemmi: {} as Partial<Record<RioneId, HTMLImageElement>>,
  horse: null as GLTF | null,
  rider: null as GLTF | null,
  horseReal: null as GLTF | null, // cavallo realistico (BlendSwap, CC0), usato con grafica Alta e Ultra
  horseRealLontano: null as GLTF | null, // lo stesso cavallo con meno triangoli e le stesse ossa: ombra e distanza
  riderReal: null as GLTF | null, // cavaliere realistico (MakeHuman/MPFB, CC0), usato con grafica Alta e Ultra
  sky: null as THREE.DataTexture | null, // foto a 360° del cielo (Poly Haven, CC0)
  skyHigh: false, // true quando il cielo è quello a 2k
  /** Persone vere (MPFB, versione leggera, dal Palio de Bastioli) per la gente vicina alla pista: solo sul computer. */
  figure: {} as Partial<Record<Figura, GLTF>>,
  copertine: {} as Record<string, HTMLImageElement>,
  suoni: {} as Record<string, ArrayBuffer>,
};

const FIGURE: Figura[] = ['uomo', 'uomo2', 'uomo3', 'donna', 'donna2', 'donna3'];

/** Le sei figure del pubblico vicino (circa 360 KB in tutto). Se non arrivano, resta il pubblico semplice. */
function loadFigure(): Promise<unknown> {
  return Promise.all(
    FIGURE.map((f) =>
      new GLTFLoader()
        .setMeshoptDecoder(MeshoptDecoder) // i file sono compressi (meshopt)
        .loadAsync(`${import.meta.env.BASE_URL}models/atleta-${f}-lontano.glb`)
        .then((g) => {
          assets.figure[f] = g;
        })
        .catch((e) => console.warn('figura del pubblico non caricata', f, e)),
    ),
  );
}

const BASE = import.meta.env.BASE_URL;

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

export async function loadAssets(progress: (p: number) => void, heavy: boolean): Promise<void> {
  const ids: RioneId[] = ['pedicino', 'badia', 'osteria'];
  let done = 0;
  const total = ids.length + (heavy ? 5 : 3) + 2;
  const tick = () => progress(++done / total);
  const jobs: Promise<unknown>[] = [
    ...ids.map((id) =>
      loadImage(`${BASE}stemmi/${id}.png`)
        .then((img) => {
          assets.stemmi[id] = img;
        })
        .catch(() => undefined)
        .finally(tick),
    ),
    new GLTFLoader().loadAsync(`${BASE}models/horse.glb`).then((g) => {
      assets.horse = g;
      tick();
    }),
    new GLTFLoader().loadAsync(`${BASE}models/rider.glb`).then((g) => {
      assets.rider = g;
      tick();
    }),
    loadSky(heavy).finally(tick),
  ];
  // ciò che non è indispensabile ha un tempo massimo: con una rete lentissima si entra lo stesso (senza quel pezzo)
  if (heavy) jobs.push(entro(loadHorseReal(), 25000).finally(tick), entro(loadRiderReal(), 25000).finally(tick));
  if (!MOBILE) jobs.push(entro(loadFigure(), 20000));
  jobs.push(entro(loadCopertine(), 20000).finally(tick), entro(loadSuoni(), 20000).finally(tick));
  await Promise.all(jobs);
}

/** Aspetta p, ma al massimo ms millisecondi (poi va avanti senza). */
export function entro<T>(p: Promise<T>, ms: number): Promise<T | undefined> {
  return Promise.race([p, new Promise<undefined>((r) => setTimeout(() => r(undefined), ms))]);
}

/** Le foto delle tessere del menu: il menu si apre solo con le foto già pronte. */
export const COPERTINE = ['palio', 'anelli', 'saracino', 'scontro'] as const;
function loadCopertine(): Promise<unknown> {
  return Promise.all(
    COPERTINE.map((id) =>
      loadImage(`${BASE}copertine/${id}.webp`)
        .then((img) => {
          assets.copertine[id] = img;
        })
        .catch(() => undefined),
    ),
  );
}

/** I suoni del pubblico, scaricati adesso (si decodificano al primo tocco, quando il browser lascia partire l'audio). */
function loadSuoni(): Promise<unknown> {
  return Promise.all(
    (['brusio', 'tifo', 'boato', 'ohh'] as const).map((n) =>
      fetch(`${BASE}suoni/${n}.mp3`)
        .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(String(r.status)))))
        .then((b) => {
          assets.suoni[n] = b;
        })
        .catch(() => undefined),
    ),
  );
}

function loadSky(high: boolean): Promise<void> {
  high = high && !MOBILE; // sul telefono sempre il cielo leggero
  return new HDRLoader()
    .loadAsync(`${BASE}hdri/sky_${high ? '2k' : '1k'}.hdr`)
    .then((t) => {
      assets.sky = t;
      assets.skyHigh = high;
    })
    .catch(() => undefined); // senza cielo HDRI si usa quello disegnato
}

function loadHorseReal(): Promise<void> {
  // il cavallo leggero è facoltativo: senza, si usa sempre quello completo
  const lontano = new GLTFLoader()
    .loadAsync(`${BASE}models/horse_real_lontano.glb`)
    .then((g) => {
      assets.horseRealLontano = g;
    })
    .catch(() => undefined);
  return new GLTFLoader()
    .loadAsync(`${BASE}models/horse_real${MOBILE ? '_m' : ''}.glb`)
    .then((g) => lontano.then(() => {
      assets.horseReal = g;
    }))
    .catch(() => undefined);
}

function loadRiderReal(): Promise<void> {
  return new GLTFLoader()
    .loadAsync(`${BASE}models/rider_real${MOBILE ? '_m' : ''}.glb`)
    .then((g) => {
      assets.riderReal = g;
    })
    .catch(() => undefined);
}

/** Scarica in sottofondo i file pesanti (quando si passa da Leggera ad Alta/Ultra). */
export async function loadHeavyAssets(): Promise<{ skyChanged: boolean }> {
  const needSky = !assets.skyHigh && !MOBILE;
  await Promise.all([
    assets.horseReal ? Promise.resolve() : loadHorseReal(),
    assets.riderReal ? Promise.resolve() : loadRiderReal(),
    needSky ? loadSky(true) : Promise.resolve(),
  ]);
  return { skyChanged: needSky && assets.skyHigh };
}
