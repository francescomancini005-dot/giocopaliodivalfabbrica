// Caricamento dei file esterni: stemmi, modelli 3D e cielo.
// Con grafica Leggera (telefoni) i file pesanti non si scaricano: si prendono solo se si passa ad Alta o Ultra.
import type * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { HDRLoader } from 'three/examples/jsm/loaders/HDRLoader.js';
import type { RioneId } from './rules';
import { MOBILE } from './three/graphics';

export const assets = {
  stemmi: {} as Partial<Record<RioneId, HTMLImageElement>>,
  horse: null as GLTF | null,
  rider: null as GLTF | null,
  horseReal: null as GLTF | null, // cavallo realistico (BlendSwap, CC0), usato con grafica Alta e Ultra
  riderReal: null as GLTF | null, // cavaliere realistico (MakeHuman/MPFB, CC0), usato con grafica Alta e Ultra
  sky: null as THREE.DataTexture | null, // foto a 360° del cielo (Poly Haven, CC0)
  skyHigh: false, // true quando il cielo è quello a 2k
};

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
  const total = ids.length + (heavy ? 5 : 3);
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
  if (heavy) jobs.push(loadHorseReal().finally(tick), loadRiderReal().finally(tick));
  await Promise.all(jobs);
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
  return new GLTFLoader()
    .loadAsync(`${BASE}models/horse_real${MOBILE ? '_m' : ''}.glb`)
    .then((g) => {
      assets.horseReal = g;
    })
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
