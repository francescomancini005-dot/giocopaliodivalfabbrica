// Stato dei comandi: tastiera (WASD / frecce) e pulsanti a schermo per il telefono.
import { masterPad } from './gamepad';
import { COL, SANS, text } from './ui';

/** Stato di un controller: levetta sinistra, grilletti analogici, ○ e R1. */
export interface PadState {
  connected: boolean;
  lx: number;
  ly: number;
  l2: number;
  r2: number;
  circle: boolean;
  r1: boolean;
}

export const input = {
  keys: new Set<string>(),
  pointers: new Map<number, { x: number; y: number }>(),
  touchUI: typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches,
  mouse: { x: -1e6, y: -1e6 }, // posizione del mouse (coordinate di gioco; -1e6 = ancora sconosciuta)
  mouseAim: false, // tasto destro premuto: si mira con il mouse
  /** Joystick sul telefono: compare dove si appoggia il pollice nella metà sinistra dello schermo. */
  joy: { active: false, id: -1, ox: 0, oy: 0, x: 0, y: 0 },
  /** true quando la scena accetta il joystick (corse e sfide). */
  joyEnabled: false,
  /** Controller (PlayStation o simili): levetta sinistra, grilletti analogici, ○ e R1. */
  pad: { connected: false, lx: 0, ly: 0, l2: 0, r2: 0, circle: false, r1: false } as PadState,
  /** Ogni controller, per numero fisso (Scontro in 2: uno per giocatore); i doppioni risultano scollegati. */
  pads: [] as PadState[],
  /** true quando l'ultimo comando è arrivato dal controller (per mostrare i tasti giusti). */
  padActive: false,
  /**
   * Gioco in 2 a turno: durante la corsa conta solo il comando di chi è in sella
   * (un controller, oppure una metà della tastiera). null = tutti i comandi.
   */
  only: null as number | 'wasd' | 'arrows' | null,
};

/** Tasti della tastiera che può usare chi è in sella adesso (tutti, se nessuno è "di turno"). */
export function keyAllowed(code: string): boolean {
  const o = input.only;
  if (o === null) return true;
  if (typeof o === 'number') return false;
  const wasd = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyE', 'Space', 'ShiftLeft'];
  const arrows = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Enter', 'ShiftRight'];
  return (o === 'wasd' ? wasd : arrows).includes(code) || !wasd.includes(code) && !arrows.includes(code);
}

const JOY_R = 62; // raggio del joystick (coordinate di gioco)

/** Inizio del joystick: tocco nella metà sinistra (non sui pulsanti a destra). */
export function joyStart(id: number, x: number, y: number): boolean {
  if (!input.touchUI || !input.joyEnabled || input.joy.active || x > 430 || y < 70) return false; // (anche più a sinistra del campo, sui telefoni lunghi)
  Object.assign(input.joy, { active: true, id, ox: x, oy: y, x: 0, y: 0 });
  return true;
}

export function joyMove(id: number, x: number, y: number): void {
  const j = input.joy;
  if (!j.active || j.id !== id) return;
  let dx = (x - j.ox) / JOY_R;
  let dy = (y - j.oy) / JOY_R;
  const m = Math.hypot(dx, dy);
  if (m > 1) {
    dx /= m;
    dy /= m;
  }
  j.x = dx;
  j.y = dy;
}

export function joyEnd(id: number): void {
  if (input.joy.id === id) Object.assign(input.joy, { active: false, id: -1, x: 0, y: 0 });
}

export function key(...codes: string[]): boolean {
  return codes.some((c) => input.keys.has(c) && keyAllowed(c));
}

interface Circle {
  x: number;
  y: number;
  r: number;
}

/** Pulsanti a schermo (coordinate di gioco 960×540). */
export const TOUCH = {
  left: { x: 80, y: 455, r: 52 } as Circle,
  right: { x: 205, y: 455, r: 52 } as Circle,
  brake: { x: 745, y: 478, r: 40 } as Circle,
  go: { x: 865, y: 440, r: 68 } as Circle,
  reach: { x: 865, y: 315, r: 44 } as Circle,
  hit: { x: 735, y: 325, r: 60 } as Circle, // AFFONDO: compare solo mentre si mira
};

const TOUCH_BASE = Object.fromEntries(Object.entries(TOUCH).map(([k, c]) => [k, { ...c }])) as Record<keyof typeof TOUCH, Circle>;
/** Di quanto i comandi si spostano verso i bordi sui telefoni più lunghi di 16:9 (dove sta il pollice). */
let rientro = 0;

/** Sposta pulsanti e levetta verso i bordi dello schermo (da chiamare quando cambia la misura). */
export function posizionaComandi(sicura: { x0: number; x1: number }): void {
  rientro = Math.max(0, Math.min(-sicura.x0, sicura.x1 - 960) * 0.8 - 8);
  for (const k of Object.keys(TOUCH) as (keyof typeof TOUCH)[]) {
    const b = TOUCH_BASE[k];
    TOUCH[k].x = b.x + (b.x > 480 ? rientro : -rientro);
  }
}

function inCircle(c: Circle): boolean {
  for (const p of input.pointers.values()) if (Math.hypot(p.x - c.x, p.y - c.y) <= c.r * 1.15) return true;
  return false;
}

export interface Controls {
  spur: boolean;
  brake: boolean;
  steer: number; // −1 sinistra … +1 destra
  reach: boolean; // allungarsi (Scontro Diretto)
}

export function readControls(): Controls {
  const t = input.touchUI;
  const left = key('KeyA', 'ArrowLeft') || (t && inCircle(TOUCH.left));
  const right = key('KeyD', 'ArrowRight') || (t && inCircle(TOUCH.right));
  const j = input.joy;
  // joystick: su = avanti (sprona), giù = frena/indietro, destra/sinistra = gira (in proporzione)
  const joySteer = j.active ? Math.max(-1, Math.min(1, j.x * 1.3)) : 0;
  // controller: levetta sinistra = gira (in proporzione), R2 = sprona, ○ = frena, R1 = allungati
  const p = input.pad;
  const padSteer = p.connected && p.l2 < 0.3 ? Math.max(-1, Math.min(1, p.lx * 1.2)) : 0;
  return {
    spur: key('KeyW', 'ArrowUp') || (t && inCircle(TOUCH.go)) || (j.active && j.y < -0.2) || p.r2 > 0.25,
    brake: key('KeyS', 'ArrowDown') || (t && inCircle(TOUCH.brake)) || (j.active && j.y > 0.45) || p.circle,
    steer: Math.max(-1, Math.min(1, (right ? 1 : 0) - (left ? 1 : 0) + joySteer + padSteer)),
    reach: key('KeyE', 'ShiftLeft', 'ShiftRight') || (t && inCircle(TOUCH.reach)) || p.r1,
  };
}

/**
 * Vero se il tocco (x, y) è un colpo di lancia: sul telefono solo il pulsante AFFONDO,
 * col mouse il clic sinistro ovunque, con la tastiera SPAZIO/INVIO (x = TASTO).
 */
export function isShotTap(x: number, y: number): boolean {
  if (x < -1e5 || !input.touchUI) return true;
  return Math.hypot(x - TOUCH.hit.x, y - TOUCH.hit.y) <= TOUCH.hit.r * 1.3;
}

/** Vero se il tocco (x, y) cade su uno dei pulsanti di guida (e quindi non è un "colpo"). */
export function isOnDriveButton(x: number, y: number): boolean {
  if (!input.touchUI) return false;
  // anche SPRONA/RESPIRA: durante la mira si tiene premuto per trattenere il respiro, non è un colpo
  return [TOUCH.left, TOUCH.right, TOUCH.brake, TOUCH.reach, TOUCH.go].some((c) => Math.hypot(x - c.x, y - c.y) <= c.r * 1.15);
}

/** ready = ultimo attimo prima del contatto (il pulsante AFFONDO diventa verde). */
/** Il joystick: base trasparente dove si è appoggiato il pollice e pomello che segue il dito. */
function drawJoystick(g: CanvasRenderingContext2D): void {
  const j = input.joy;
  const ox = j.active ? j.ox : 140 - rientro;
  const oy = j.active ? j.oy : 430;
  g.save();
  g.globalAlpha = j.active ? 0.85 : 0.45;
  g.fillStyle = 'rgba(8,7,6,0.55)';
  g.beginPath();
  g.arc(ox, oy, JOY_R, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = 'rgba(226,184,74,0.8)';
  g.lineWidth = 2;
  g.stroke();
  // frecce attorno: avanti, indietro, sinistra, destra
  g.fillStyle = 'rgba(244,233,210,0.75)';
  for (const [ax, ay] of [[0, -1], [0, 1], [-1, 0], [1, 0]]) {
    const cx = ox + ax * (JOY_R - 14);
    const cy = oy + ay * (JOY_R - 14);
    g.beginPath();
    g.moveTo(cx + ax * 8, cy + ay * 8);
    g.lineTo(cx - ay * 7 - ax * 4, cy + ax * 7 - ay * 4);
    g.lineTo(cx + ay * 7 - ax * 4, cy - ax * 7 - ay * 4);
    g.closePath();
    g.fill();
  }
  g.fillStyle = j.active ? COL.gold : 'rgba(244,233,210,0.8)';
  g.beginPath();
  g.arc(ox + j.x * JOY_R, oy + j.y * JOY_R, 26, 0, Math.PI * 2);
  g.fill();
  g.restore();
  if (!j.active) text(g, 'MUOVI', ox, oy + JOY_R + 16, 13, { color: '#fff', align: 'center', weight: '700', font: SANS, shadow: true });
}

export function drawTouchControls(g: CanvasRenderingContext2D, aiming: boolean, withReach = false, ready = false): void {
  if (!input.touchUI) return;
  const c = readControls();
  // a sinistra il joystick (muoversi in ogni direzione), a destra i pulsanti
  drawJoystick(g);
  // a destra: SPRONA sempre (mentre si mira diventa RESPIRA)
  btn_(g, TOUCH.go, aiming ? 'RESPIRA' : 'SPRONA', c.spur);
  if (withReach) btn_(g, TOUCH.reach, 'ALLUNGA', c.reach);
  if (aiming) drawHitButton(g, inCircle(TOUCH.hit), ready);
}

function btn_(g: CanvasRenderingContext2D, b: Circle, label: string, on: boolean): void {
  g.save();
  g.globalAlpha = on ? 0.85 : 0.5;
  g.fillStyle = on ? COL.gold : 'rgba(8,7,6,0.7)';
  g.beginPath();
  g.arc(b.x, b.y, b.r, 0, Math.PI * 2);
  g.fill();
  g.lineWidth = 3;
  g.strokeStyle = COL.parchment;
  g.stroke();
  g.globalAlpha = 1;
  text(g, label, b.x, b.y + 1, 20, { color: '#fff', align: 'center', baseline: 'middle', weight: 'bold', font: SANS, shadow: true });
  g.restore();
}

/** Vecchi comandi a pulsanti (non più usati: ora c'è il joystick). */
export function drawTouchButtonsLegacy(g: CanvasRenderingContext2D, aiming: boolean, withReach = false, ready = false): void {
  if (!input.touchUI) return;
  const c = readControls();
  const btn = (b: Circle, label: string, on: boolean, big = false) => {
    g.save();
    g.globalAlpha = on ? 0.85 : 0.5;
    g.fillStyle = on ? COL.gold : 'rgba(8,7,6,0.7)';
    g.beginPath();
    g.arc(b.x, b.y, b.r, 0, Math.PI * 2);
    g.fill();
    g.lineWidth = 3;
    g.strokeStyle = COL.parchment;
    g.stroke();
    g.globalAlpha = 1;
    text(g, label, b.x, b.y + 1, big ? 20 : 26, { color: '#fff', align: 'center', baseline: 'middle', weight: 'bold', font: SANS, shadow: true });
    g.restore();
  };
  btn(TOUCH.left, '◀', c.steer < 0);
  btn(TOUCH.right, '▶', c.steer > 0);
  btn(TOUCH.brake, '■', c.brake);
  btn(TOUCH.go, aiming ? 'RESPIRA' : 'SPRONA', c.spur, true);
  if (withReach) btn(TOUCH.reach, 'ALLUNGA', c.reach, true);
  if (aiming) drawHitButton(g, inCircle(TOUCH.hit), ready);
}

/** Il grande pulsante AFFONDO: oro, verde nell'attimo in cui l'affondo vale, con una punta di lancia disegnata. */
function drawHitButton(g: CanvasRenderingContext2D, pressed: boolean, ready: boolean): void {
  const b = TOUCH.hit;
  const t = performance.now() / 1000;
  const r = b.r * (pressed ? 0.92 : 1 + (ready ? 0.05 * Math.sin(t * 12) : 0));
  g.save();
  // alone che pulsa
  g.globalAlpha = ready ? 0.55 : 0.25;
  g.fillStyle = ready ? '#6dff7a' : COL.gold;
  g.beginPath();
  g.arc(b.x, b.y, r + 10 + Math.sin(t * 6) * 3, 0, Math.PI * 2);
  g.fill();
  g.globalAlpha = 0.92;
  const gr = g.createRadialGradient(b.x - r * 0.3, b.y - r * 0.4, 4, b.x, b.y, r);
  gr.addColorStop(0, ready ? '#c8ffcf' : '#ffe9a3');
  gr.addColorStop(0.6, ready ? '#3fbf52' : '#d9a93a');
  gr.addColorStop(1, ready ? '#1f7a2e' : '#8a5f12');
  g.fillStyle = gr;
  g.beginPath();
  g.arc(b.x, b.y, r, 0, Math.PI * 2);
  g.fill();
  g.globalAlpha = 1;
  g.lineWidth = 3;
  g.strokeStyle = '#fff4d6';
  g.stroke();
  // punta di lancia
  g.fillStyle = 'rgba(40,24,8,0.85)';
  g.beginPath();
  g.moveTo(b.x - 26, b.y - 6);
  g.lineTo(b.x + 18, b.y - 6);
  g.lineTo(b.x + 30, b.y - 12);
  g.lineTo(b.x + 18, b.y - 18);
  g.lineTo(b.x - 26, b.y - 18);
  g.closePath();
  g.fill();
  text(g, 'AFFONDO', b.x, b.y + 18, 17, { color: '#2a1a08', align: 'center', baseline: 'middle', weight: '700', font: SANS, spacing: 1 });
  g.restore();
}

/**
 * Da dove arrivano i comandi di un giocatore nello Scontro in 2:
 * un controller (indice), oppure metà tastiera ('wasd' = W A S D · Spazio · E, 'arrows' = frecce · Invio · Shift destro).
 */
export type ControlSource = number | 'wasd' | 'arrows';

export interface PlayerControls extends Controls {
  /** Mira con la levetta (L2 tenuto), in −1…1; null = non si mira con la levetta. */
  aim: { x: number; y: number } | null;
}

export function controlsFor(src: ControlSource): PlayerControls {
  if (typeof src === 'number') {
    const p = input.pads[masterPad(src)];
    if (!p) return { spur: false, brake: false, steer: 0, reach: false, aim: null };
    const aiming = p.l2 >= 0.3;
    return {
      spur: p.r2 > 0.25,
      brake: p.circle,
      steer: aiming ? 0 : Math.max(-1, Math.min(1, p.lx * 1.2)),
      reach: p.r1,
      aim: aiming ? { x: p.lx, y: p.ly } : null,
    };
  }
  const [up, down, left, right, reach] = src === 'wasd' ? ['KeyW', 'KeyS', 'KeyA', 'KeyD', 'KeyE'] : ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ShiftRight'];
  return {
    spur: key(up),
    brake: key(down),
    steer: (key(right) ? 1 : 0) - (key(left) ? 1 : 0),
    reach: key(reach),
    aim: null,
  };
}

/** Due comandi sono lo stesso? (un controller e la sua copia contano come uno) */
export function sameSource(a: ControlSource, b: ControlSource): boolean {
  if (typeof a === 'number' && typeof b === 'number') return masterPad(a) === masterPad(b);
  return a === b;
}

/** Il tasto "azione" (entra in gabbia, colpisci) della metà tastiera. */
export function actionKeyFor(src: 'wasd' | 'arrows'): string {
  return src === 'wasd' ? 'Space' : 'Enter';
}
