// Controller PlayStation (DualShock 4 / DualSense) e simili, letti con la Gamepad API del browser.
// Disposizione "standard": 0 ✕ · 1 ○ · 2 □ · 3 △ · 4 L1 · 5 R1 · 6 L2 · 7 R2 · 8 Share · 9 Options · 12-15 croce.
import { input } from './input';

export type PadButton = 'cross' | 'circle' | 'square' | 'triangle' | 'l1' | 'r1' | 'options' | 'up' | 'down' | 'left' | 'right';

const BTN: Record<PadButton, number> = {
  cross: 0, circle: 1, square: 2, triangle: 3, l1: 4, r1: 5, options: 9, up: 12, down: 13, left: 14, right: 15,
};

const DEAD = 0.18; // zona morta della levetta

function dead(v: number): number {
  const a = Math.abs(v);
  if (a < DEAD) return 0;
  return (Math.sign(v) * (a - DEAD)) / (1 - DEAD);
}

let prev = new Set<PadButton>();
let stickPrevY = 0;
let stickPrevX = 0;

/** Il primo controller collegato (o null). */
function activePad(): Gamepad | null {
  if (typeof navigator === 'undefined' || !navigator.getGamepads) return null;
  for (const p of navigator.getGamepads()) if (p && p.connected) return p;
  return null;
}

/**
 * Legge il controller (una volta per fotogramma): aggiorna input.pad e restituisce i tasti appena premuti.
 * La levetta, se spinta a fondo, vale anche come croce direzionale nei menu.
 */
export function pollPad(): PadButton[] {
  const p = activePad();
  const s = input.pad;
  s.connected = !!p;
  if (!p) {
    s.lx = s.ly = s.l2 = s.r2 = 0;
    s.circle = s.r1 = false;
    prev = new Set();
    return [];
  }
  const val = (i: number) => {
    const b = p.buttons[i];
    return b ? (typeof b === 'object' ? b.value || (b.pressed ? 1 : 0) : Number(b)) : 0;
  };
  s.lx = dead(p.axes[0] ?? 0);
  s.ly = dead(p.axes[1] ?? 0);
  s.l2 = val(6);
  s.r2 = val(7);
  s.circle = val(1) > 0.5;
  s.r1 = val(5) > 0.5;
  const now = new Set<PadButton>();
  for (const k of Object.keys(BTN) as PadButton[]) if (val(BTN[k]) > 0.5) now.add(k);
  const pressed: PadButton[] = [];
  for (const k of now) if (!prev.has(k)) pressed.push(k);
  // levetta a fondo = una "freccia" (solo nel momento in cui ci arriva)
  const ax = p.axes[0] ?? 0;
  const ay = p.axes[1] ?? 0;
  if (ay < -0.7 && stickPrevY >= -0.7) pressed.push('up');
  if (ay > 0.7 && stickPrevY <= 0.7) pressed.push('down');
  if (ax < -0.7 && stickPrevX >= -0.7) pressed.push('left');
  if (ax > 0.7 && stickPrevX <= 0.7) pressed.push('right');
  stickPrevX = ax;
  stickPrevY = ay;
  prev = now;
  if (pressed.length || s.l2 > 0.3 || s.r2 > 0.3 || Math.abs(s.lx) > 0.3 || Math.abs(s.ly) > 0.3) input.padActive = true;
  return pressed;
}

/** L2 tenuto: la lancia segue la levetta (in cm sul bersaglio, entro ±lim). */
export function padAimCm(lim: number): { x: number; y: number } | null {
  const s = input.pad;
  if (!s.connected || s.l2 < 0.3) return null;
  return { x: s.lx * lim, y: s.ly * lim };
}

/** Vibrazione (dove il browser la permette). */
export function rumble(strong: number, weak: number, ms: number): void {
  if (!input.padActive) return;
  const p = activePad() as (Gamepad & { vibrationActuator?: { playEffect?: (t: string, o: object) => Promise<unknown> } }) | null;
  p?.vibrationActuator?.playEffect?.('dual-rumble', { duration: ms, strongMagnitude: strong, weakMagnitude: weak }).catch(() => undefined);
}

/** Testo dei comandi: quello del controller se lo si sta usando, altrimenti quello della tastiera. */
export function hint(keyboard: string, pad: string): string {
  return input.padActive && input.pad.connected ? pad : keyboard;
}
