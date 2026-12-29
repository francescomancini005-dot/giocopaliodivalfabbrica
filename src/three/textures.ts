// Texture disegnate dal codice (sabbia, prato, casacche, striscioni, disco del Saracino…).
import * as THREE from 'three';
import { assets } from '../assets';
import type { Rione } from '../rioni';
import { SARACINO_BANDS } from '../rules';
import { seeded } from '../ui';

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')!];
}

function toTexture(c: HTMLCanvasElement, repeat?: [number, number]): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  if (repeat) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(repeat[0], repeat[1]);
  }
  return t;
}

export function sandTexture(): THREE.CanvasTexture {
  const [c, g] = makeCanvas(512, 512);
  g.fillStyle = '#dcc8a0';
  g.fillRect(0, 0, 512, 512);
  const rnd = seeded(3);
  for (let i = 0; i < 9000; i++) {
    const v = rnd();
    g.fillStyle = v > 0.6 ? 'rgba(255,250,235,0.35)' : v > 0.3 ? 'rgba(150,120,80,0.22)' : 'rgba(120,95,60,0.18)';
    const s = 1 + rnd() * 2.5;
    g.fillRect(rnd() * 512, rnd() * 512, s, s);
  }
  // solchi degli zoccoli
  g.strokeStyle = 'rgba(140,110,70,0.18)';
  for (let i = 0; i < 40; i++) {
    g.lineWidth = 1 + rnd() * 2;
    g.beginPath();
    const y = rnd() * 512;
    g.moveTo(0, y);
    g.bezierCurveTo(170, y + (rnd() - 0.5) * 30, 340, y + (rnd() - 0.5) * 30, 512, y);
    g.stroke();
  }
  return toTexture(c, [1, 1]);
}

export function grassTexture(): THREE.CanvasTexture {
  const [c, g] = makeCanvas(256, 256);
  g.fillStyle = '#5d8c3e';
  g.fillRect(0, 0, 256, 256);
  g.fillStyle = 'rgba(255,255,255,0.05)';
  g.fillRect(0, 0, 256, 128);
  const rnd = seeded(8);
  for (let i = 0; i < 4000; i++) {
    g.fillStyle = rnd() > 0.5 ? 'rgba(30,70,20,0.25)' : 'rgba(150,190,90,0.2)';
    g.fillRect(rnd() * 256, rnd() * 256, 1.5, 3);
  }
  return toTexture(c, [1, 1]);
}

export function stripeTexture(): THREE.CanvasTexture {
  const [c, g] = makeCanvas(16, 128);
  for (let i = 0; i < 8; i++) {
    g.fillStyle = i % 2 ? '#ffffff' : '#c8141f';
    g.fillRect(0, i * 16, 16, 16);
  }
  return toTexture(c);
}

export function scalesTexture(): THREE.CanvasTexture {
  const [c, g] = makeCanvas(256, 256);
  g.fillStyle = '#3d3934';
  g.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 270; y += 14) {
    for (let x = 0; x < 270; x += 16) {
      const ox = ((y / 14) % 2) * 8;
      g.fillStyle = '#4a453f';
      g.beginPath();
      g.arc(x + ox, y, 8, 0, Math.PI);
      g.fill();
      g.strokeStyle = 'rgba(0,0,0,0.5)';
      g.lineWidth = 1.5;
      g.stroke();
    }
  }
  return toTexture(c, [2, 2]);
}

export function stoneTexture(): THREE.CanvasTexture {
  const [c, g] = makeCanvas(256, 256);
  g.fillStyle = '#c9bb9a';
  g.fillRect(0, 0, 256, 256);
  const rnd = seeded(12);
  for (let i = 0; i < 3000; i++) {
    g.fillStyle = rnd() > 0.5 ? 'rgba(90,80,60,0.15)' : 'rgba(255,255,255,0.15)';
    g.fillRect(rnd() * 256, rnd() * 256, 2, 2);
  }
  return toTexture(c);
}

/** Disco del Saracino: bianco, con le mezzelune che partono dal bordo destro (esterno). */
export function saracinoDiskTexture(): THREE.CanvasTexture {
  const S = 512;
  const [c, g] = makeCanvas(S, S);
  const R = S / 2 - 4;
  const px = R / 15;
  g.fillStyle = '#ffffff';
  g.beginPath();
  g.arc(S / 2, S / 2, R, 0, Math.PI * 2);
  g.fill();
  g.save();
  g.clip();
  // la mezzaluna del 60 in rosso tenue: si vede subito dove mirare
  g.fillStyle = 'rgba(200,20,31,0.28)';
  g.beginPath();
  g.arc(S / 2 + R, S / 2, SARACINO_BANDS[0].radiusCm * px, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = '#3a3a3a';
  g.lineWidth = 4;
  for (const b of SARACINO_BANDS) {
    g.beginPath();
    g.arc(S / 2 + R, S / 2, b.radiusCm * px, 0, Math.PI * 2);
    g.stroke();
  }
  g.restore();
  g.strokeStyle = '#8a8a8a';
  g.lineWidth = 6;
  g.beginPath();
  g.arc(S / 2, S / 2, R, 0, Math.PI * 2);
  g.stroke();
  g.fillStyle = 'rgba(70,70,70,0.6)';
  g.font = 'bold 34px sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const lab = (s: string, cm: number) => g.fillText(s, S / 2 + R - cm * px, S / 2);
  g.save();
  g.fillStyle = '#9a0d16';
  g.font = 'bold 52px sans-serif';
  lab('60', 2);
  g.restore();
  lab('20', 6);
  lab('10', 10);
  lab('2', 21);
  return toTexture(c);
}

export function whiteDiskTexture(): THREE.CanvasTexture {
  const [c, g] = makeCanvas(128, 128);
  g.fillStyle = '#ffffff';
  g.beginPath();
  g.arc(64, 64, 62, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = '#777';
  g.lineWidth = 4;
  g.stroke();
  return toTexture(c);
}

function drawStemma(g: CanvasRenderingContext2D, r: Rione, cx: number, cy: number, h: number): void {
  const img = assets.stemmi[r.id];
  if (!img) return;
  const w = (img.width / img.height) * h;
  g.drawImage(img, cx - w / 2, cy - h / 2, w, h);
}

/** Casacca del cavaliere nei colori del rione, con lo stemma sul petto. */
export function casaccaTexture(r: Rione): THREE.CanvasTexture {
  const [c, g] = makeCanvas(256, 256);
  if (r.id === 'pedicino') {
    g.fillStyle = '#c8141f';
    g.fillRect(0, 0, 256, 256);
    g.strokeStyle = '#ffffff';
    g.lineWidth = 7;
    for (const off of [-60, 60, 180]) {
      g.beginPath();
      g.moveTo(off, 256);
      g.lineTo(off + 200, 0);
      g.stroke();
    }
  } else if (r.id === 'badia') {
    g.fillStyle = '#f2c40c';
    g.fillRect(0, 0, 256, 256);
    g.fillStyle = '#141414';
    g.fillRect(0, 0, 256, 26);
    g.fillRect(0, 230, 256, 26);
  } else {
    g.fillStyle = '#161616';
    g.fillRect(0, 0, 256, 256);
    g.fillStyle = '#d0141f';
    g.fillRect(0, 0, 256, 18);
  }
  drawStemma(g, r, 128, 110, 92);
  return toTexture(c);
}

export function bannerTexture(label: string, bg: string, fg: string, r?: Rione): THREE.CanvasTexture {
  const [c, g] = makeCanvas(1024, 160);
  g.fillStyle = bg;
  g.fillRect(0, 0, 1024, 160);
  g.strokeStyle = fg;
  g.lineWidth = 6;
  g.strokeRect(10, 10, 1004, 140);
  g.fillStyle = fg;
  g.font = 'bold 92px "Palatino Linotype", Georgia, serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  if (r && assets.stemmi[r.id]) {
    // una parola per metà, rimpicciolita se serve: lo stemma al centro non deve coprire nessuna lettera
    // (prima la P di PEDICINO finiva sotto lo stemma)
    const parts = label.split(' ');
    const scrivi = (t: string, cx: number) => {
      let size = 92;
      g.font = `bold ${size}px "Palatino Linotype", Georgia, serif`;
      const max = 512 - 90 - 40; // metà striscione, meno lo stemma e il bordo
      while (g.measureText(t).width > max && size > 40) {
        size -= 2;
        g.font = `bold ${size}px "Palatino Linotype", Georgia, serif`;
      }
      g.fillText(t, cx, 84);
    };
    scrivi(parts[0], 512 - 90 - 191 + 20);
    scrivi(parts.slice(1).join(' '), 512 + 90 + 191 - 20);
    drawStemma(g, r, 512, 80, 130);
  } else {
    g.fillText(label, 512, 84);
  }
  return toTexture(c);
}

export function softDotTexture(): THREE.CanvasTexture {
  const [c, g] = makeCanvas(64, 64);
  const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,1)');
  gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr;
  g.fillRect(0, 0, 64, 64);
  return toTexture(c);
}

/** Lancia di legno dipinta a spirale con i colori del rione e filetti dorati. */
export function lanceTexture(r: Rione): THREE.CanvasTexture {
  const [c, g] = makeCanvas(128, 512);
  g.fillStyle = r.secondary;
  g.fillRect(0, 0, 128, 512);
  g.save();
  g.translate(64, 256);
  g.rotate(-0.5);
  for (let y = -600; y < 600; y += 64) {
    g.fillStyle = r.primary;
    g.fillRect(-400, y, 800, 30);
    g.fillStyle = '#d4a92a';
    g.fillRect(-400, y + 30, 800, 5);
  }
  g.restore();
  return toTexture(c, [1, 3]);
}
