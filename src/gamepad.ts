// Controller PlayStation (DualShock 4 / DualSense) e simili, letti con la Gamepad API del browser.
// Disposizione "standard": 0 ✕ · 1 ○ · 2 □ · 3 △ · 4 L1 · 5 R1 · 6 L2 · 7 R2 · 8 Share · 9 Options · 12-15 croce.
//
// Ogni controller riceve un NUMERO FISSO (0, 1, 2…) la prima volta che il browser lo vede, e lo tiene:
// - se si scollega (Bluetooth che si addormenta) e torna, riprende lo stesso numero (stesso nome);
// - gli altri controller non cambiano numero quando uno sparisce.
// Doppioni: su Windows con Steam o DS4Windows aperti lo stesso controller compare due volte
// (il PlayStation vero + una copia "Xbox"). Se due controller premono lo stesso tasto nello stesso istante,
// il secondo è considerato la copia del primo e i suoi tasti valgono come quelli del primo (una pressione sola).
// Se poi la "copia" preme un tasto da sola, era un controller vero: torna indipendente.
import { input, type PadState } from './input';

export type PadButton = 'cross' | 'circle' | 'square' | 'triangle' | 'l1' | 'r1' | 'options' | 'up' | 'down' | 'left' | 'right';

/** Tasto appena premuto e su quale controller (numero fisso del controller). */
export interface PadPress {
  k: PadButton;
  pad: number;
}

const BTN: Record<PadButton, number> = {
  cross: 0, circle: 1, square: 2, triangle: 3, l1: 4, r1: 5, options: 9, up: 12, down: 13, left: 14, right: 15,
};

const DEAD = 0.18; // zona morta della levetta
const TWIN_MS = 70; // due pressioni dello stesso tasto entro questo tempo = stesso controller visto due volte
const ALONE_MS = 160; // la "copia" che preme da sola per più di questo tempo è un controller vero

function dead(v: number): number {
  const a = Math.abs(v);
  if (a < DEAD) return 0;
  return (Math.sign(v) * (a - DEAD)) / (1 - DEAD);
}

/** Un controller come lo conosce il gioco (numero fisso = posizione nell'elenco). */
export interface PadSlot {
  /** Nome dato dal browser (es. "DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)"). */
  name: string;
  /** Posizione nell'elenco del browser (può cambiare se si scollega e ricollega). */
  browserIndex: number;
  connected: boolean;
  mapping: string;
  /** Se è la copia di un altro controller: il numero di quello vero. */
  twinOf: number | null;
  prev: Set<PadButton>;
  sx: number;
  sy: number;
  /** Ultima pressione di ogni tasto (ms). */
  lastPress: Partial<Record<PadButton, number>>;
}

const slots: PadSlot[] = [];

/** Pressioni della "copia" da verificare: se il controller vero non preme lo stesso tasto, non era una copia. */
const pendingAlone: { twin: number; k: PadButton; t: number }[] = [];

/** Controller scollegati di recente (il gioco li segnala): numero fisso. */
let disconnects: number[] = [];

/** Elenco dei controller conosciuti (per la pagina di prova). */
export function padSlots(): readonly PadSlot[] {
  return slots;
}

/** I numeri dei controller collegati e veri (niente copie), in ordine. */
export function livePads(): number[] {
  const out: number[] = [];
  slots.forEach((s, i) => {
    if (s.connected && s.twinOf === null) out.push(i);
  });
  return out;
}

/**
 * Il controller vero dietro a un numero: se n si è rivelato la copia di un altro, il numero di quello.
 * Va usato ogni volta che si confrontano due numeri di controller (una pressione appena arrivata
 * potrebbe portare il numero della copia, prima che il gioco si accorga del doppione).
 */
export function masterPad(n: number): number {
  let m = n;
  for (let i = 0; i < 8 && slots[m]?.twinOf != null; i++) m = slots[m].twinOf!;
  return m;
}

/** Il controller è collegato (o lo è la sua copia, che ne fa le veci)? */
export function padConnected(n: number): boolean {
  const s = slots[n];
  if (!s) return false;
  if (s.connected) return true;
  return slots.some((o) => o.twinOf === n && o.connected);
}

/** Controller che si sono scollegati dall'ultima chiamata (numeri fissi); svuota l'elenco. */
export function takeDisconnects(): number[] {
  const d = disconnects;
  disconnects = [];
  return d;
}

/** Nome breve del controller per i menu: "Controller 1 (PS5)". */
export function padLabel(n: number): string {
  const s = slots[n];
  const name = s?.name.toLowerCase() ?? '';
  const kind = name.includes('dualsense') || name.includes('0ce6') || name.includes('0df2')
    ? 'PS5'
    : name.includes('054c') || name.includes('wireless controller') || name.includes('dualshock')
      ? 'PS4'
      : name.includes('xinput') || name.includes('xbox')
        ? 'Xbox'
        : '';
  // le copie nascoste non si contano: con Steam aperto i due DualSense restano "Controller 1" e "Controller 2"
  const shown = 1 + slots.slice(0, n).filter((x) => x.twinOf === null).length;
  return `Controller ${shown}${kind ? ` (${kind})` : ''}`;
}

/** Sembra una copia virtuale (Steam, DS4Windows, ViGEm)? A parità, la copia è questa. */
function looksVirtual(s: PadSlot): boolean {
  const n = s.name.toLowerCase();
  return n.includes('xinput') || n.includes('xbox') || n.includes('028e') || n.includes('vigem');
}

function rawPads(): Gamepad[] {
  if (typeof navigator === 'undefined' || !navigator.getGamepads) return [];
  const out: Gamepad[] = [];
  for (const p of navigator.getGamepads()) if (p && p.connected) out.push(p);
  return out;
}

/** Allinea l'elenco fisso con quello del browser: nuovi controller, ritorni, scollegamenti. */
function syncSlots(raw: Gamepad[]): (Gamepad | null)[] {
  const byIndex = new Map(raw.map((p) => [p.index, p]));
  // scollegati: non più presenti nel browser (o al loro posto c'è un altro controller)
  slots.forEach((s, i) => {
    if (!s.connected) return;
    const p = byIndex.get(s.browserIndex);
    if (!p || p.id !== s.name) {
      s.connected = false;
      s.prev = new Set();
      if (s.twinOf === null) disconnects.push(i);
    }
  });
  for (const p of raw) {
    if (slots.some((s) => s.connected && s.browserIndex === p.index)) continue;
    // ritorno: lo stesso tipo di controller che si era scollegato riprende il suo numero
    let s = slots.find((x) => !x.connected && x.name === p.id);
    if (!s) {
      s = { name: p.id, browserIndex: p.index, connected: true, mapping: p.mapping, twinOf: null, prev: new Set(), sx: 0, sy: 0, lastPress: {} };
      slots.push(s);
    }
    s.browserIndex = p.index;
    s.connected = true;
    s.mapping = p.mapping;
    s.prev = new Set();
  }
  return slots.map((s) => (s.connected ? byIndex.get(s.browserIndex) ?? null : null));
}

function emptyState(): PadState {
  return { connected: false, lx: 0, ly: 0, l2: 0, r2: 0, circle: false, r1: false };
}

/** Rende "copia" il controller b di a (o il contrario se a sembra virtuale e b no). */
function linkTwins(a: number, b: number): number {
  let master = a;
  let twin = b;
  if (looksVirtual(slots[a]) && !looksVirtual(slots[b])) [master, twin] = [b, a];
  // le copie di una copia puntano al controller vero
  while (slots[master].twinOf !== null) master = slots[master].twinOf!;
  if (master === twin) return master;
  slots[twin].twinOf = master;
  for (const s of slots) if (s.twinOf === twin) s.twinOf = master;
  return master;
}

/**
 * Legge i controller (una volta per fotogramma): aggiorna input.pads (uno per numero fisso), input.pad
 * (tutti insieme, per il gioco da soli) e restituisce i tasti appena premuti.
 * La levetta, se spinta a fondo, vale anche come croce direzionale nei menu.
 */
export function pollPad(now = performance.now()): PadPress[] {
  const live = syncSlots(rawPads());
  const raw: { slot: number; k: PadButton }[] = [];
  const states: PadState[] = slots.map(() => emptyState());
  live.forEach((p, n) => {
    if (!p) return;
    const s = slots[n];
    const val = (i: number) => {
      const b = p.buttons[i];
      return b ? (typeof b === 'object' ? b.value || (b.pressed ? 1 : 0) : Number(b)) : 0;
    };
    const st: PadState = {
      connected: true,
      lx: dead(p.axes[0] ?? 0),
      ly: dead(p.axes[1] ?? 0),
      l2: val(6),
      r2: val(7),
      circle: val(1) > 0.5,
      r1: val(5) > 0.5,
    };
    states[n] = st;
    const now_ = new Set<PadButton>();
    for (const k of Object.keys(BTN) as PadButton[]) if (val(BTN[k]) > 0.5) now_.add(k);
    for (const k of now_) if (!s.prev.has(k)) raw.push({ slot: n, k });
    // levetta a fondo = una "freccia" (solo nel momento in cui ci arriva)
    const ax = p.axes[0] ?? 0;
    const ay = p.axes[1] ?? 0;
    if (ay < -0.7 && s.sy >= -0.7) raw.push({ slot: n, k: 'up' });
    if (ay > 0.7 && s.sy <= 0.7) raw.push({ slot: n, k: 'down' });
    if (ax < -0.7 && s.sx >= -0.7) raw.push({ slot: n, k: 'left' });
    if (ax > 0.7 && s.sx <= 0.7) raw.push({ slot: n, k: 'right' });
    s.prev = now_;
    s.sx = ax;
    s.sy = ay;
    if (now_.size || st.l2 > 0.3 || st.r2 > 0.3 || Math.abs(st.lx) > 0.3 || Math.abs(st.ly) > 0.3) input.padActive = true;
  });

  // --- doppioni: stesso tasto, quasi nello stesso istante, da due controller diversi = un controller solo
  const pressed: PadPress[] = [];
  for (const { slot, k } of raw) {
    let owner = slots[slot].twinOf ?? slot;
    // la stessa pressione fisica è già arrivata dall'altra "faccia" del controller
    let seen = false;
    if (slots[slot].twinOf === null) {
      const other = slots.findIndex((o, j) => j !== slot && o.connected && now - (o.lastPress[k] ?? -1e9) < TWIN_MS && (o.twinOf ?? j) !== slot);
      if (other >= 0) {
        owner = linkTwins(other, slot);
        seen = true;
      }
    } else {
      pendingAlone.push({ twin: slot, k, t: now });
      const ml = slots[owner].lastPress[k];
      seen = ml !== undefined && now - ml < TWIN_MS;
    }
    slots[slot].lastPress[k] = now;
    // una pressione sola per controller vero (la copia arriva un attimo dopo o prima: si tiene la prima)
    const dup = seen || pressed.some((q) => masterPad(q.pad) === owner && q.k === k);
    if (!dup) pressed.push({ k, pad: owner });
  }
  // la "copia" ha premuto e il controller vero no: erano due controller diversi
  for (let i = pendingAlone.length - 1; i >= 0; i--) {
    const q = pendingAlone[i];
    const tw = slots[q.twin];
    if (tw.twinOf === null) {
      pendingAlone.splice(i, 1);
      continue;
    }
    const m = slots[tw.twinOf];
    if (Math.abs((m.lastPress[q.k] ?? -1e9) - q.t) < TWIN_MS) {
      pendingAlone.splice(i, 1);
    } else if (now - q.t > ALONE_MS) {
      tw.twinOf = null;
      pendingAlone.splice(i, 1);
    }
  }

  // stato di ogni controller vero: se è collegato solo tramite la copia, vale la copia
  slots.forEach((s, n) => {
    if (s.twinOf !== null) {
      const m = s.twinOf;
      if (!states[m].connected && states[n].connected) states[m] = states[n];
      states[n] = emptyState();
    }
  });
  input.pads = states;
  // tutti i controller insieme: per il gioco da soli va bene quello che si prende in mano
  const all = emptyState();
  for (const s of input.pads) {
    if (!s.connected) continue;
    all.connected = true;
    if (Math.abs(s.lx) > Math.abs(all.lx)) all.lx = s.lx;
    if (Math.abs(s.ly) > Math.abs(all.ly)) all.ly = s.ly;
    all.l2 = Math.max(all.l2, s.l2);
    all.r2 = Math.max(all.r2, s.r2);
    all.circle ||= s.circle;
    all.r1 ||= s.r1;
  }
  // a turno: conta solo il controller di chi è in sella (un giocatore con la tastiera: nessun controller)
  const o = input.only;
  input.pad = o === null ? all : typeof o === 'number' ? { ...(input.pads[masterPad(o)] ?? emptyState()) } : emptyState();
  return pressed;
}

/** Solo per i test: dimentica tutti i controller. */
export function resetPadsForTest(): void {
  slots.length = 0;
  pendingAlone.length = 0;
  disconnects = [];
}

/** L2 tenuto: la lancia segue la levetta (in cm sul bersaglio, entro ±lim). */
export function padAimCm(lim: number, s: PadState = input.pad): { x: number; y: number } | null {
  if (!s.connected || s.l2 < 0.3) return null;
  return { x: s.lx * lim, y: s.ly * lim };
}

/** Vibrazione (dove il browser la permette): pad = numero fisso del controller, −1 = tutti. */
export function rumble(strong: number, weak: number, ms: number, pad = -1): void {
  if (!input.padActive) return;
  const raw = rawPads();
  slots.forEach((s, n) => {
    if (!s.connected) return;
    if (pad >= 0 && n !== pad && s.twinOf !== pad) return;
    const p = raw.find((g) => g.index === s.browserIndex);
    const act = (p as (Gamepad & { vibrationActuator?: { playEffect?: (t: string, o: object) => Promise<unknown> } }) | undefined)?.vibrationActuator;
    act?.playEffect?.('dual-rumble', { duration: ms, strongMagnitude: strong, weakMagnitude: weak }).catch(() => undefined);
  });
}

/** Testo dei comandi: quello del controller se lo si sta usando, altrimenti quello della tastiera. */
export function hint(keyboard: string, pad: string): string {
  return input.padActive && input.pad.connected ? pad : keyboard;
}
