// Controller PlayStation (DualShock 4 / DualSense) e simili, letti con la Gamepad API del browser.
// Disposizione "standard": 0 ✕ · 1 ○ · 2 □ · 3 △ · 4 L1 · 5 R1 · 6 L2 · 7 R2 · 8 Share · 9 Options · 12-15 croce.
// Si possono collegare più controller: nel gioco da soli vanno bene tutti, nello Scontro in 2 ognuno ha il suo.
import { input, type PadState } from './input';

export type PadButton = 'cross' | 'circle' | 'square' | 'triangle' | 'l1' | 'r1' | 'options' | 'up' | 'down' | 'left' | 'right';

/** Tasto appena premuto e su quale controller (0 = primo collegato, 1 = secondo…). */
export interface PadPress {
  k: PadButton;
  pad: number;
}

const BTN: Record<PadButton, number> = {
  cross: 0, circle: 1, square: 2, triangle: 3, l1: 4, r1: 5, options: 9, up: 12, down: 13, left: 14, right: 15,
};

const DEAD = 0.18; // zona morta della levetta

function dead(v: number): number {
  const a = Math.abs(v);
  if (a < DEAD) return 0;
  return (Math.sign(v) * (a - DEAD)) / (1 - DEAD);
}

interface Memory {
  prev: Set<PadButton>;
  sx: number;
  sy: number;
}
const memory = new Map<number, Memory>(); // per indice del browser

/** I controller collegati, in ordine. */
function connectedPads(): Gamepad[] {
  if (typeof navigator === 'undefined' || !navigator.getGamepads) return [];
  const out: Gamepad[] = [];
  for (const p of navigator.getGamepads()) if (p && p.connected) out.push(p);
  return out;
}

function emptyState(): PadState {
  return { connected: false, lx: 0, ly: 0, l2: 0, r2: 0, circle: false, r1: false };
}

/**
 * Legge i controller (una volta per fotogramma): aggiorna input.pads (uno per controller), input.pad
 * (tutti insieme, per il gioco da soli) e restituisce i tasti appena premuti.
 * La levetta, se spinta a fondo, vale anche come croce direzionale nei menu.
 */
export function pollPad(): PadPress[] {
  const pads = connectedPads();
  const pressed: PadPress[] = [];
  input.pads = pads.map((p, n) => {
    const val = (i: number) => {
      const b = p.buttons[i];
      return b ? (typeof b === 'object' ? b.value || (b.pressed ? 1 : 0) : Number(b)) : 0;
    };
    const s: PadState = {
      connected: true,
      lx: dead(p.axes[0] ?? 0),
      ly: dead(p.axes[1] ?? 0),
      l2: val(6),
      r2: val(7),
      circle: val(1) > 0.5,
      r1: val(5) > 0.5,
    };
    const m = memory.get(p.index) ?? { prev: new Set<PadButton>(), sx: 0, sy: 0 };
    const now = new Set<PadButton>();
    for (const k of Object.keys(BTN) as PadButton[]) if (val(BTN[k]) > 0.5) now.add(k);
    for (const k of now) if (!m.prev.has(k)) pressed.push({ k, pad: n });
    // levetta a fondo = una "freccia" (solo nel momento in cui ci arriva)
    const ax = p.axes[0] ?? 0;
    const ay = p.axes[1] ?? 0;
    if (ay < -0.7 && m.sy >= -0.7) pressed.push({ k: 'up', pad: n });
    if (ay > 0.7 && m.sy <= 0.7) pressed.push({ k: 'down', pad: n });
    if (ax < -0.7 && m.sx >= -0.7) pressed.push({ k: 'left', pad: n });
    if (ax > 0.7 && m.sx <= 0.7) pressed.push({ k: 'right', pad: n });
    memory.set(p.index, { prev: now, sx: ax, sy: ay });
    if (now.size || s.l2 > 0.3 || s.r2 > 0.3 || Math.abs(s.lx) > 0.3 || Math.abs(s.ly) > 0.3) input.padActive = true;
    return s;
  });
  // tutti i controller insieme: per il gioco da soli va bene quello che si prende in mano
  const all = emptyState();
  for (const s of input.pads) {
    all.connected = true;
    if (Math.abs(s.lx) > Math.abs(all.lx)) all.lx = s.lx;
    if (Math.abs(s.ly) > Math.abs(all.ly)) all.ly = s.ly;
    all.l2 = Math.max(all.l2, s.l2);
    all.r2 = Math.max(all.r2, s.r2);
    all.circle ||= s.circle;
    all.r1 ||= s.r1;
  }
  input.pad = all;
  return pressed;
}

/** L2 tenuto: la lancia segue la levetta (in cm sul bersaglio, entro ±lim). */
export function padAimCm(lim: number, s: PadState = input.pad): { x: number; y: number } | null {
  if (!s.connected || s.l2 < 0.3) return null;
  return { x: s.lx * lim, y: s.ly * lim };
}

/** Vibrazione (dove il browser la permette): pad = quale controller, −1 = tutti. */
export function rumble(strong: number, weak: number, ms: number, pad = -1): void {
  if (!input.padActive) return;
  connectedPads().forEach((p, n) => {
    if (pad >= 0 && n !== pad) return;
    const act = (p as Gamepad & { vibrationActuator?: { playEffect?: (t: string, o: object) => Promise<unknown> } }).vibrationActuator;
    act?.playEffect?.('dual-rumble', { duration: ms, strongMagnitude: strong, weakMagnitude: weak }).catch(() => undefined);
  });
}

/** Testo dei comandi: quello del controller se lo si sta usando, altrimenti quello della tastiera. */
export function hint(keyboard: string, pad: string): string {
  return input.padActive && input.pad.connected ? pad : keyboard;
}
