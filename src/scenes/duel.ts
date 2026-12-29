// Scontro Diretto in 2, a schermo diviso: a sinistra il Giocatore 1, a destra il Giocatore 2.
// Ognuno guida il suo cavallo con il suo controller (o con metà tastiera). Le regole sono quelle dello
// Scontro contro il computer: esce dalla gabbia, fa la grande curva senza bandierine e colpisce il dischetto.
// Chi colpisce per primo prende la prova; colpi insieme o bersaglio mancato da entrambi: 0–0, si ripete.
//
// Il tempo di gara è di ciascun giocatore: mentre uno mira (al rallentatore) il suo tempo scorre più piano,
// come nella sfida da soli. Il verdetto confronta i tempi di gara dei due colpi, quindi resta giusto.
// Il Giocatore 2 corre sul percorso speculare: i conti si fanno "come se" fosse il Giocatore 1 e poi
// posizione e telecamera si ribaltano rispetto al centro del campo.
import * as THREE from 'three';
import { AimFeel, drawAimFeel } from '../aimfeel';
import { drawAimLens } from '../aimlens';
import { CALM, groundFactor, windDrift, type Conditions } from '../conditions';
import { diff } from '../difficulty';
import { DIAG, FINAL_LEN, FINAL_PATH, LANE_HALF, RAIL_HALF, finalPoint, finalProject } from '../finalpath';
import type { Game, Scene, SplitView } from '../game';
import { livePads, masterPad, padLabel, type PadButton } from '../gamepad';
import { Stamina, accelOf, horseOf, nervRate, type HorseStats } from '../horses';
import { actionKeyFor, controlsFor, key, sameSource, type ControlSource } from '../input';
import { RIONI, type Rione } from '../rioni';
import type { RioneId } from '../rules';
import { IMPACT_DUR, impactScale, impactView } from '../three/impactcam';
import { EyeBlend, EyeCam, getAimView } from '../three/eyecam';
import { acquirePerson, releasePerson, type FieldPerson } from '../three/people';
import { acquireRider, releaseRider, type Rider } from '../three/rider';
import { RING_VIS } from '../three/world';
import { COL, H, SANS, W, drawButton, drawFlagCount, drawPenaltyPopup, drawShield, parchment, pressButtons, text, type Button, fascia, pieno, daTastiera } from '../ui';
import { EndScene } from './end';
import { CagePath, cageFidget, fidgetPose, pushOutOfCages } from '../cage';
import { EV_RIVAL_THRUST, EV_THRUST, Playback, Recorder, lerp, wantReplay, type BaseFrame } from '../replay';
import { drawReplayCard } from '../replayui';
import { Affondo, PUNTA, assesta, drawAnelloTempo, drawScrittaAffondo, secondiAlContatto } from '../contatto';

/** Un fotogramma del replay: i due cavalieri (x, z, direzione, metri fatti, velocità) e le punte delle lance. */
interface DuoFrame extends BaseFrame {
  s: [number, number, number, number, number, number, number, number, number, number];
  tip: [THREE.Vector3 | null, THREE.Vector3 | null];
}

const VMAX = 14;
const VCRUISE = 10.5;
const VBRAKE = 4;
const VTURN = 12;
const GRIP = 10.6;
const ACC = 4.5;
const SLOWMO = 0.34;
const SLOWMO_REACH = 0.55;
const REACH_WINDOW = 15; // da qui parte la mira
/** Allungandosi la punta arriva più avanti: si tocca il dischetto un attimo prima (ma si trema di più). */
const ALLUNGO = 0.9;
const DISK_CM = 7;
const TIE_WINDOW = 0.08;
const COUNTDOWN = 60;
const NERV_TIME = 26;
const HW = W / 2; // larghezza di una metà dello schermo (coordinate dell'interfaccia)
const FOV_K = 1.18; // metà schermo è stretta: si allarga un po' l'inquadratura

function angDiff(a: number, b: number): number {
  return Math.atan2(Math.sin(a - b), Math.cos(a - b));
}

interface Aim {
  t: number;
  feel: AimFeel;
  kx: number;
  w1: number;
  w2: number;
  p1: number;
  p2: number;
  cx: number;
  tipX: number;
  tipY: number;
  resolved: boolean;
  hit: boolean;
  resultText: string;
  resultT: number;
  reach: boolean;
  wobble: number;
  stick: boolean;
  mx: number;
  my: number;
  startD: number;
  affondo: Affondo;
}

/** Un giocatore: cavallo, cavaliere, telecamera e tutto lo stato della sua prova (nel suo sistema di riferimento). */
class Pilot {
  readonly rione: Rione;
  readonly horse: HorseStats;
  readonly rider: Rider;
  readonly cam = new THREE.PerspectiveCamera(62, 1, 0.1, 1500);
  readonly vmax: number;
  readonly grip: number;
  src: ControlSource = 'wasd';
  stamina: Stamina;

  t = 0;
  d = 0;
  o = 0;
  v = 0;
  mx = 0;
  mz = 0;
  mh = 0;
  yawRate = 0;
  flags = 0;
  dq = '';
  hitAt: number | null = null;
  shotDone = false;
  aim: Aim | null = null;
  slip = 0;
  stumbleT = 0;
  snortT = 0;
  innerWarn = 0;
  popups: { x: number; z: number; t: number }[] = [];
  queuedShot = 0;
  // prima del via
  pre = { x: 0, z: 0, h: 0, v: 0 };
  inCage = false;
  enterT = -1;
  enterDur = 1;
  enterFrom = { x: 0, z: 0, h: 0 };
  enterPath: CagePath | null = null;
  nerv = 0;
  holdT = 0;
  holdStart = 0;
  late = false;
  startNerv = 0;
  startBonus = 0;
  startHeld = false;
  // primo piano del colpo e telecamera
  impactT = -1;
  impactHit = false;
  camCut = false;
  readonly camPos = new THREE.Vector3();
  readonly camLook = new THREE.Vector3();
  readonly eyeCam = new EyeCam();
  readonly eyeBlend = new EyeBlend();
  camInit = false;
  camHeading = 0;
  camHInit = false;
  // messaggi nella propria metà
  msg = '';
  msgT = 9;
  fallSaid = false;
  actionHeld = false;

  constructor(
    readonly side: 0 | 1,
    id: RioneId,
    cond: Conditions,
  ) {
    this.rione = RIONI[id];
    this.horse = horseOf(id);
    this.stamina = new Stamina(this.horse);
    const gf = groundFactor(cond);
    this.vmax = VMAX * this.horse.vmax * gf.vmax;
    this.grip = GRIP * this.horse.grip * this.horse.grip * gf.grip * gf.grip;
    this.rider = acquireRider(this.rione);
    this.rider.setLanceSide(1, 'legno');
  }

  /** Dal proprio sistema di riferimento al campo vero (il Giocatore 2 è ribaltato rispetto al centro). */
  toWorld(x: number, z: number): { x: number; z: number } {
    return this.side ? { x: -x, z: -z } : { x, z };
  }
  headingWorld(h: number): number {
    return this.side ? h + Math.PI : h;
  }
  vecToWorld(v: THREE.Vector3): THREE.Vector3 {
    if (this.side) {
      v.x = -v.x;
      v.z = -v.z;
    }
    return v;
  }

  say(m: string): void {
    this.msg = m;
    this.msgT = 0;
  }

  get done(): boolean {
    return this.shotDone || !!this.dq;
  }
}

type Phase = 'prestart' | 'run' | 'outcome' | 'replay' | 'pause';

export class DuelScene implements Scene {
  readonly racing = true;
  private readonly pilots: [Pilot, Pilot];
  private readonly wins: Record<string, number>;
  private readonly proveWinners: RioneId[] = [];
  private readonly cond: Conditions;
  private prova = 1;
  private phase: Phase = 'prestart';
  private phaseT = 0;
  private clock = 0;
  private countdown = COUNTDOWN;
  private bothInT = 0;
  private outcome: { winner: RioneId | null; text: string } | null = null;
  private buttons: Button[] = [];
  private pauseT = 0;
  private judge: FieldPerson | null = null;
  private crew: FieldPerson[][] = [];
  private readonly bumpCd = [0, 0];
  private dustT = 0;
  // replay della prova (a tutto schermo): prima alle spalle di chi ha colpito, poi dall'alto
  private readonly rec = new Recorder<DuoFrame>();
  private readonly pendingEv = [0, 0];
  private readonly lastTip: [THREE.Vector3 | null, THREE.Vector3 | null] = [null, null];
  private replay: Playback<DuoFrame> | null = null;
  private replayed = false;
  private replayT = 0;
  private replayPass = 0;
  private replayHit = 0;
  private replayFrom = 0;
  private replayTo = 0;
  private replayHero = 0;
  private replaySaved: { mx: number; mz: number; mh: number; d: number; v: number }[] = [];
  private replayDisks: boolean[] = [];
  private readonly rCamPos = new THREE.Vector3();
  private readonly rCamLook = new THREE.Vector3();
  private rCamInit = false;

  /** a = Giocatore 1 (percorso normale), b = Giocatore 2 (percorso speculare). */
  constructor(private readonly game: Game, a: RioneId, b: RioneId, private readonly practice = false) {
    this.cond = game.tournament?.cond ?? CALM;
    game.focusPlayer(null); // ognuno ha i suoi comandi (vedi "Chi usa cosa")
    this.pilots = [new Pilot(0, a, this.cond), new Pilot(1, b, this.cond)];
    this.wins = { [a]: 0, [b]: 0 };
    for (const p of this.pilots) game.world.scene.add(p.rider.root);
    // la scena si disegna due volte: tribune un po' meno piene (dal campo non si nota)
    game.world.setCrowdDensity(0.6);
    this.placePeople();
    this.resetProva();
    // comandi già scelti nella schermata dei giocatori: niente "Chi usa cosa?"
    const [ca, cb] = game.controls;
    if (ca !== null && cb !== null && !sameSource(ca, cb)) {
      this.claimed[0] = ca;
      this.claimed[1] = cb;
      this.setReady();
      this.readyT = 0.5;
    }
    game.warmUp();
    game.sfx.drumroll();
  }

  canRestart(): boolean {
    return !this.outcome && (this.phase === 'prestart' || this.phase === 'run');
  }

  restart(): void {
    this.resetProva();
  }

  dispose(): void {
    for (const p of this.pilots) releaseRider(p.rider);
    this.game.world.setCrowdDensity(1);
    for (const p of [this.judge, ...this.crew.flat()]) if (p) releasePerson(p);
    this.judge = null;
    this.crew = [];
    this.game.world.highlight(null);
    this.game.world.focus = null;
  }

  views(): SplitView[] | null {
    if (this.phase === 'replay') return null; // il replay è a tutto schermo, con la telecamera del mondo
    return this.pilots.map((p, i) => ({ camera: p.cam, x: i * 0.5, y: 0, w: 0.5, h: 1 }));
  }

  /**
   * "Chi usa cosa": prima del primo via ognuno preme il suo tasto (✕ sul proprio controller, Spazio o Invio):
   * il primo che preme è il Giocatore 1 (a sinistra), il secondo il Giocatore 2. Resta valido per tutto lo Scontro.
   */
  private readonly claimed: (ControlSource | null)[] = [null, null];
  private ready = false;
  private readonly keyHeld = { wasd: false, arrows: false };
  private readonly autoBtn: Button = {
    x: W / 2 - 130, y: 390, w: 260, h: 38, label: 'Assegna in automatico',
    onClick: () => this.claimAuto(),
  };

  private claim(src: ControlSource): void {
    if (typeof src === 'number') src = masterPad(src);
    if (this.ready || this.claimed.some((c) => c !== null && sameSource(c, src))) return;
    const i = this.claimed.indexOf(null);
    this.claimed[i] = src;
    this.game.sfx.beep(false);
    if (this.claimed.every((c) => c !== null)) this.setReady();
  }

  private claimAuto(): void {
    this.autoControls();
    this.pilots.forEach((p, i) => (this.claimed[i] = p.src));
    this.setReady();
  }

  private setReady(): void {
    this.ready = true;
    this.readyT = 0;
    this.countdown = COUNTDOWN;
    // il tasto premuto per farsi riconoscere non vale anche come "entra in gabbia": serve una nuova pressione
    this.pilots.forEach((p, i) => {
      p.src = this.claimed[i]!;
      p.actionHeld = typeof p.src === 'number' ? false : key(actionKeyFor(p.src));
    });
    this.game.sfx.beep(true);
  }

  /** Secondi da quando si è deciso chi usa cosa (subito dopo non si entra in gabbia). */
  private readyT = 0;

  private srcName(s: ControlSource | null): string {
    if (s === null) return '';
    if (typeof s === 'number') return padLabel(s);
    return s === 'wasd' ? 'Tastiera W A S D · Spazio' : 'Tastiera frecce · Invio';
  }

  /** Chi usa cosa: quello scelto all'inizio; prima, in automatico. */
  private assignControls(): void {
    if (this.ready) {
      this.pilots.forEach((p, i) => (p.src = this.claimed[i]!));
      return;
    }
    this.autoControls();
  }

  /** In automatico: due controller, oppure un controller e la tastiera, oppure la tastiera divisa a metà. */
  private autoControls(): void {
    const live = livePads();
    const n = live.length;
    const [a, b] = this.pilots;
    if (n >= 2) {
      a.src = live[0];
      b.src = live[1];
    } else if (n === 1) {
      a.src = 'wasd';
      b.src = live[0];
    } else {
      a.src = 'wasd';
      b.src = 'arrows';
    }
  }

  private resetProva(): void {
    const w = this.game.world;
    w.setMode('final');
    w.closeGates();
    w.followShadow(null); // le ombre coprono tutto il campo: i due cavalieri sono lontani
    w.fxScale = 1;
    this.outcome = null;
    this.rec.clear();
    this.replayed = false;
    this.pendingEv[0] = this.pendingEv[1] = 0;
    this.phase = 'prestart';
    this.phaseT = 0;
    this.countdown = COUNTDOWN;
    this.bothInT = 0;
    for (const p of this.pilots) {
      Object.assign(p, {
        t: 0, d: 0, o: 0, v: 0, yawRate: 0, flags: 0, dq: '', hitAt: null, shotDone: false, aim: null, slip: 0, stumbleT: 0,
        innerWarn: 0, popups: [], queuedShot: 0, inCage: false, enterT: -1, nerv: 0, holdT: 0, late: false, startNerv: 0,
        startBonus: 0, startHeld: false, impactT: -1, camInit: false, camHInit: false, msg: '', msgT: 9, fallSaid: false,
      });
      p.stamina = new Stamina(p.horse);
      const c = finalPoint(0, 0, false);
      p.mx = c.x;
      p.mz = c.z;
      p.mh = c.h;
      p.pre = { ...this.outsidePose(), v: 0 };
      p.rider.resetFall();
      p.rider.rear = 0;
      p.rider.aimLanceAt(null);
      p.rider.setReach(false);
    }
    this.placeRiders(0);
  }

  // ------------------------------------------------------------------ persone in campo

  private placePeople(): void {
    const w = this.game.world;
    let best = { x: 0, z: 12, d: -1 };
    for (let r = 8; r <= 16; r += 2) {
      for (let a = 0; a < Math.PI * 2; a += Math.PI / 12) {
        const x = Math.cos(a) * r;
        const z = Math.sin(a) * r;
        let d = Infinity;
        for (const p of FINAL_PATH.pts) d = Math.min(d, Math.hypot(p.x - x, p.z - z), Math.hypot(p.x + x, p.z + z));
        if (d > best.d) best = { x, z, d };
      }
    }
    this.judge = acquirePerson('giudice', null);
    this.judge.place(best.x, best.z, Math.atan2(-best.z, -best.x));
    w.scene.add(this.judge.root);
    this.crew = [];
    for (const p of this.pilots) {
      const c = finalPoint(0, 0, p.side === 1);
      const fx = Math.cos(c.h);
      const fz = Math.sin(c.h);
      const rx = -fz;
      const rz = fx;
      const maestro = acquirePerson('maestro', p.rione.id);
      maestro.place(c.x + fx * 0.2 - rx * 2.4, c.z + fz * 0.2 - rz * 2.4, c.h + Math.PI / 2);
      const collab = acquirePerson('collaboratore', p.rione.id);
      collab.place(c.x - fx * 2.7 + rx * 1.4, c.z - fz * 2.7 + rz * 1.4, c.h + Math.PI * 0.75);
      w.scene.add(maestro.root, collab.root);
      this.crew.push([maestro, collab]);
    }
  }

  // ------------------------------------------------------------------ prima del via

  /** Posa (nel proprio sistema) dove si aspetta fuori dalla gabbia. */
  private outsidePose(): { x: number; z: number; h: number } {
    const c = finalPoint(0, 0, false);
    const fx = Math.cos(c.h);
    const fz = Math.sin(c.h);
    const rx = -fz;
    const rz = fx;
    const x = c.x - fx * 2 + rx * 7;
    const z = c.z - fz * 2 + rz * 7;
    return { x, z, h: Math.atan2(c.z - fz * 3.5 - z, c.x - fx * 3.5 - x) };
  }

  private enterCage(p: Pilot, late = false): void {
    if (p.inCage || p.enterT >= 0) return;
    if (!late && this.phase !== 'prestart') return;
    p.enterFrom = { x: p.pre.x, z: p.pre.z, h: p.pre.h };
    // si gira attorno alla gabbia e si entra camminando da dietro (in ritardo: al trotto)
    const c = finalPoint(0, 0, false);
    p.enterPath = new CagePath(p.enterFrom, { x: c.x, z: c.z, h: c.h });
    p.enterDur = p.enterPath.length / (late ? 2.8 : 1.7) + 0.2;
    p.enterT = 0;
    this.game.sfx.beep(false);
  }

  private updatePrestart(dt: number): void {
    this.countdown = Math.max(0, this.countdown - dt);
    const before = Math.ceil(this.countdown + dt);
    if (this.countdown <= 10 && Math.ceil(this.countdown) !== before) this.game.sfx.beep(false);
    const fidget = (n: number, ph: number) => (n > 0.45 ? Math.max(0, Math.sin(this.clock * 2.6 + ph)) ** 10 * (n - 0.45) * 1.2 : 0);
    for (const p of this.pilots) {
      if (!p.inCage && p.enterT < 0) {
        const c = controlsFor(p.src);
        const q = p.pre;
        if (c.spur) q.v = Math.min(3.4, q.v + 2.5 * dt);
        else if (c.brake) q.v = Math.max(0, q.v - 4 * dt);
        else q.v = Math.max(0, q.v - 1.2 * dt);
        q.h += c.steer * 1.5 * dt;
        q.x += Math.cos(q.h) * q.v * dt;
        q.z += Math.sin(q.h) * q.v * dt;
        // le gabbie non si attraversano (calcolo nel proprio sistema: le due gabbie sono simmetriche)
        if (pushOutOfCages(q)) q.v *= 0.3;
        const cg = finalPoint(0, 0, false);
        const dx = q.x - cg.x;
        const dz = q.z - cg.z;
        const dist = Math.hypot(dx, dz);
        if (dist > 14) {
          q.x = cg.x + (dx / dist) * 14;
          q.z = cg.z + (dz / dist) * 14;
          q.v *= 0.5;
        }
        p.stamina.update(dt, false);
      }
      if (p.enterT >= 0) {
        p.enterT += dt;
        if (p.enterT >= p.enterDur) {
          p.enterT = -1;
          p.inCage = true;
          p.say('In gabbia: il cavallo aspetta il via');
          this.game.world.stalls[p.side]?.closeRear();
          this.crew[p.side]?.[1]?.pullBar();
          this.game.sfx.thud();
          const other = this.pilots[1 - p.side];
          if (!other.inCage) other.say(`${p.rione.name} è entrato in gabbia`);
        }
      }
      if (p.inCage) p.nerv = Math.min(1, p.nerv + (dt * nervRate(p.horse)) / NERV_TIME);
      p.rider.rear = p.inCage ? fidget(p.nerv, p.side * 2) : 0;
      if (p.inCage) this.game.world.stalls[p.side]?.bump(Math.min(0.6, cageFidget(this.clock, p.nerv, 0.4 + p.side * 1.7).bump));
      const k = p.rider.rear;
      if (k > 0.05) this.game.world.stalls[p.side]?.bump(Math.min(1, k * 2));
      if (k > 0.25 && this.bumpCd[p.side] <= 0) {
        this.bumpCd[p.side] = 0.9;
        this.game.sfx.thud();
      }
      this.bumpCd[p.side] -= dt;
    }
    const [a, b] = this.pilots;
    this.judge?.raiseFlag(a.inCage || b.inCage);
    if (a.inCage && b.inCage) {
      this.bothInT += dt;
      if (this.bothInT > 1.2) this.openStart();
    } else if (this.countdown <= 0) {
      this.openStart();
    }
  }

  private openStart(): void {
    this.judge?.raiseFlag(false);
    this.phase = 'run';
    this.phaseT = 0;
    this.game.world.openGates();
    this.game.sfx.beep(true);
    for (const p of this.pilots) {
      p.t = 0;
      if (p.inCage) {
        const c = finalPoint(0, 0, false);
        const fp = fidgetPose({ x: c.x, z: c.z, h: c.h }, cageFidget(this.clock, p.nerv, 0.4 + p.side * 1.7));
        p.mx = fp.x;
        p.mz = fp.z;
        p.mh = fp.h;
        p.late = false;
        p.holdT = p.nerv > 0.35 ? ((p.nerv - 0.35) / 0.65) * 1.3 : 0;
        if (p.holdT > 0.15) p.say('Il cavallo si impenna: partenza in ritardo!');
        else {
          p.holdT = 0;
          p.startBonus = 0.7;
          p.say(p.nerv < 0.2 ? 'Cavallo calmo e pronto: VIA!' : 'VIA!');
        }
      } else {
        p.late = true;
        if (p.enterT < 0) this.enterCage(p, true);
        p.holdT = Math.max(0.5, p.enterDur - Math.max(0, p.enterT)) + 0.3;
        p.say('Eri fuori dalla gabbia: parti in ritardo!');
      }
      p.holdStart = p.holdT;
      p.startNerv = p.inCage ? p.nerv : 0.3;
    }
  }

  /** Posa (nel proprio sistema) quando il cavallo non è sul percorso: fuori, mentre entra, in gabbia prima del via. */
  private prePose(p: Pilot): { x: number; z: number; h: number; v: number } | null {
    const onPath = this.phase !== 'prestart' && !(p.late && p.holdT > 0 && p.enterT >= 0);
    if (onPath) return null;
    const c = finalPoint(0, 0, false);
    if (p.enterT >= 0 && p.enterPath) return { ...p.enterPath.at(p.enterT / p.enterDur), v: p.enterPath.length / p.enterDur };
    if (p.inCage) {
      const f = cageFidget(this.clock, p.nerv, 0.4 + p.side * 1.7);
      return { ...fidgetPose({ x: c.x, z: c.z, h: c.h }, f), v: f.v };
    }
    return { x: p.pre.x, z: p.pre.z, h: p.pre.h, v: p.pre.v };
  }

  // ------------------------------------------------------------------ comandi

  /** Tasto "azione" di un giocatore: entra in gabbia prima del via, colpisce al bersaglio. */
  private action(p: Pilot): void {
    if (this.phase === 'prestart') {
      if (this.readyT >= 0.5) this.enterCage(p);
    }
    else if ((this.phase === 'run' || this.phase === 'outcome') && p.aim && !p.aim.resolved) {
      // il tasto è l'AFFONDO: conta solo nell'ultimo attimo prima del contatto
      const ok = p.aim.affondo.premi(this.mancano(p, p.aim), p.aim.reach ? 0.85 : 1);
      if (ok === 'AFFONDO!') this.game.sfx.beep(true);
    }
  }

  padPress(k: PadButton, pad: number): boolean {
    if (this.phase === 'pause') return false;
    if (this.phase === 'replay') {
      if (k === 'cross' || k === 'square') this.endReplay();
      return k === 'cross' || k === 'square';
    }
    if (!this.ready) {
      if (k === 'cross') this.claim(pad);
      return k === 'cross' || k === 'square';
    }
    const p = this.pilots.find((q) => typeof q.src === 'number' && masterPad(q.src) === masterPad(pad));
    if (!p) return k === 'cross' || k === 'square';
    if (k === 'cross' && this.phase === 'prestart') this.action(p);
    else if (k === 'square') this.action(p);
    return k === 'cross' || k === 'square';
  }

  /** Spazio (giocatore con W A S D) e Invio (giocatore con le frecce): si guardano qui, una volta per pressione. */
  private keyboardActions(): void {
    if (!this.ready) {
      for (const s of ['wasd', 'arrows'] as const) {
        const held = key(actionKeyFor(s));
        if (held && !this.keyHeld[s]) this.claim(s);
        this.keyHeld[s] = held;
      }
      // chi ha appena premuto non deve anche entrare in gabbia
      for (const p of this.pilots) if (typeof p.src !== 'number') p.actionHeld = true;
      return;
    }
    for (const p of this.pilots) {
      if (typeof p.src === 'number') continue;
      const held = key(actionKeyFor(p.src));
      if (held && !p.actionHeld && this.phase === 'replay') this.endReplay();
      else if (held && !p.actionHeld) this.action(p);
      p.actionHeld = held;
    }
  }

  // ------------------------------------------------------------------ aggiornamento

  update(dt: number): void {
    this.clock += dt;
    this.phaseT += dt;
    if (this.ready) this.readyT += dt;
    this.assignControls();
    this.judge?.update(dt);
    for (const pair of this.crew) for (const q of pair) q.update(dt);
    for (const p of this.pilots) {
      p.msgT += dt;
      for (const q of p.popups) q.t += dt;
      p.popups = p.popups.filter((q) => q.t < 1.4);
    }
    if (this.phase !== 'pause') this.keyboardActions();
    this.game.world.fxScale = 1;
    if (this.phase === 'prestart') {
      // finché non si è deciso chi usa cosa il tempo è fermo
      if (this.ready) this.updatePrestart(dt);
    } else if (this.phase === 'run' || this.phase === 'outcome') {
      this.tempoComune = this.calcolaTempoComune();
      for (const p of this.pilots) this.updatePilot(p, dt);
      this.checkFalls();
      this.checkOutcome();
      this.record(dt);
      if (this.phase === 'outcome' && this.phaseT > 2.7 && this.pilots.every((p) => !p.aim)) {
        if (!this.replayed && this.wantsReplay()) this.startReplay();
        else this.toPause();
      }
    } else if (this.phase === 'replay') {
      this.updateReplay(dt);
      return;
    }
    this.placeRiders(dt);
    for (const p of this.pilots) this.updateCamera(p, dt);
  }

  /** Velocità del tempo di gara per entrambi i giocatori (1 = normale). */
  private tempoComune = 1;

  private calcolaTempoComune(): number {
    let ts = 1;
    for (const p of this.pilots) {
      if (p.aim && !p.aim.resolved) ts = Math.min(ts, p.aim.reach ? SLOWMO_REACH : SLOWMO);
      ts = Math.min(ts, impactScale(p.impactT));
    }
    return ts;
  }

  /** Metri di corsa a cui la punta tocca il dischetto (allungandosi un po' prima). */
  private contatto(a: Aim): number {
    return FINAL_PATH.targetD - PUNTA - (a.reach ? ALLUNGO : 0);
  }

  private mancano(p: Pilot, a: Aim): number {
    return secondiAlContatto(this.contatto(a) - p.d, p.v, this.tempoComune);
  }

  private nellaFinestra(p: Pilot, a: Aim): boolean {
    return this.mancano(p, a) <= Affondo.finestra(a.reach ? 0.85 : 1);
  }

  private updatePilot(p: Pilot, dt: number): void {
    if (this.phase === 'run' && p.holdT > 0) {
      p.holdT = Math.max(0, p.holdT - dt);
      if (p.late && p.enterT >= 0) {
        p.enterT += dt;
        if (p.enterT >= p.enterDur) {
          p.enterT = -1;
          p.inCage = true;
        }
      }
      p.v = 0;
      p.rider.rear = p.late ? 0 : Math.max(0, Math.sin((p.holdT / Math.max(0.2, p.holdStart)) * Math.PI)) * 0.9;
      if (p.holdT === 0) {
        p.rider.rear = 0;
        p.startBonus = 0.7;
        p.startHeld = false;
      }
    }
    if (p.startBonus > 0 && this.phase === 'run') {
      const spur = controlsFor(p.src).spur;
      if (spur && !p.startHeld) {
        const good = 0.7 - p.startBonus < 0.25;
        p.v = good ? 6 : 4.5;
        p.say(good ? 'Sgabbiata perfetta!' : 'Buona sgabbiata');
        p.startBonus = 0;
      } else {
        p.startBonus = Math.max(0, p.startBonus - dt);
      }
      p.startHeld = spur;
    }
    if (p.impactT >= 0 && p.impactT < IMPACT_DUR) p.impactT += dt;
    // ognuno ha il suo tempo di gara: mirando scorre al rallentatore (solo per lui)
    // rallentatore condiviso: quando uno dei due mira rallentano tutti e due, così chi arriva primo sullo schermo
    // è chi arriva primo davvero (e il replay mostra lo stesso ordine del verdetto)
    const gdt = dt * this.tempoComune;
    p.t += gdt;
    this.movePilot(p, gdt, this.phase === 'run' && !p.aim && p.holdT === 0);
    if (p.aim) this.updateAim(p, dt);
    if (this.phase === 'run' && !p.aim && !p.shotDone && !p.dq && p.d >= FINAL_PATH.targetD - REACH_WINDOW) this.startAim(p);
  }

  private movePilot(p: Pilot, gdt: number, control: boolean): void {
    const c = control && !p.dq ? controlsFor(p.src) : { spur: false, brake: false, steer: 0, reach: false, aim: null };
    p.stamina.update(gdt, control && c.spur && p.v > VCRUISE - 0.5);
    const vmax = p.vmax * (1 - 0.07 * p.stamina.tired) * (p.stumbleT > 0 ? 0.8 : 1);
    if (control && c.spur && p.stamina.tired > 0.3) {
      p.snortT -= gdt;
      if (p.snortT <= 0) {
        p.snortT = 2.4;
        this.game.sfx.snort();
      }
    }
    if (p.dq) {
      p.v = Math.max(0, p.v - (p.rider.fallen ? 7 : 6) * gdt);
    } else if (control) {
      if (c.spur) p.v = Math.min(vmax, p.v + ACC * accelOf(p.horse, p.v, p.vmax) * (1 - 0.3 * p.stamina.tired) * gdt);
      else if (p.v > vmax) p.v = Math.max(vmax, p.v - 2.6 * gdt);
      else if (c.brake) p.v = Math.max(VBRAKE, p.v - 5 * gdt);
      else if (p.v > VCRUISE) p.v = Math.max(VCRUISE, p.v - 2.6 * gdt);
      else p.v = Math.min(VCRUISE, p.v + 2.2 * gdt);
      let vSafe = Infinity;
      for (const ahead of [0, 5, 10]) {
        const q = finalPoint(p.d + ahead, 0, false);
        if (q.turn) vSafe = Math.min(vSafe, Math.sqrt(p.grip * 1.15 * Math.max(4, q.r)));
      }
      if (p.v > vSafe) p.v = Math.max(vSafe, p.v - 7 * gdt);
    } else if (p.shotDone && !p.aim && p.d > FINAL_PATH.targetD) {
      p.v = Math.max(3, p.v - 4 * gdt);
    }
    // sterzo libero con l'aiuto che riporta sul percorso
    const here = finalProject(p.mx, p.mz, p.d);
    const speed = Math.max(0.5, Math.abs(p.v));
    const steer = Math.abs(c.steer) > 0.15 ? c.steer : 0;
    const steering = steer !== 0;
    const maxYaw = Math.min(1.9, 0.6 + 8 / (Math.abs(p.v) + 2));
    let demand: number;
    let ff = 0;
    if (Math.abs(angDiff(here.h, p.mh)) < 1.2) {
      ff = here.turn ? p.v / Math.max(4, here.r - here.off) : 0;
      const center = steering ? 0 : Math.max(-0.25, Math.min(0.25, -here.off * 0.12));
      demand = ff + angDiff(here.h, p.mh) * (steering ? 1.2 : 2.2) + center + steer * maxYaw;
    } else {
      demand = steer * maxYaw;
    }
    if (p.dq && p.rider.fallen) demand = 0;
    const needDemand = Math.abs(demand) * speed;
    const limit = p.grip * 1.05;
    let yaw = demand;
    if (needDemand > limit && p.v > 3) yaw = (Math.sign(demand) * limit) / speed;
    p.yawRate += (yaw - p.yawRate) * Math.min(1, gdt * 8);
    p.mh += p.yawRate * gdt;
    p.mx += Math.cos(p.mh) * p.v * gdt;
    p.mz += Math.sin(p.mh) * p.v * gdt;
    let pr = finalProject(p.mx, p.mz, p.d);
    p.o = pr.off;
    const gapIn = LANE_HALF + 0.1 - p.o;
    p.innerWarn = pr.turn && gapIn < 0.9 && gapIn > -1.5 ? Math.min(1, (0.9 - gapIn) / 0.5) : 0;
    if (!p.dq && p.v > 6) {
      const over = (steering ? needDemand : Math.abs(ff) * speed) / p.grip - 1.3;
      if (over > 0 && p.v > 10) p.slip += over * gdt * 2.5;
    }
    p.slip = Math.max(0, p.slip - gdt);
    p.stumbleT = Math.max(0, p.stumbleT - gdt);
    if (p.slip > 1 && !p.dq) {
      p.slip = 0;
      if (p.stumbleT > 0) {
        p.dq = 'Caduta del cavaliere';
        this.game.sfx.thud();
        this.game.sfx.gasp(0.3);
        p.say('CADUTA! Il cavaliere è a terra');
        p.rider.fall(p.yawRate >= 0 ? -1 : 1, p.v);
      } else {
        p.stumbleT = 3;
        p.v *= 0.72;
        p.say("Il cavallo perde l'appoggio! Rallenta");
        this.game.sfx.thud();
      }
    }
    const nearRail = Math.abs(pr.d - FINAL_PATH.targetD) < RAIL_HALF;
    if (nearRail && p.o > 1.1) {
      const q = finalPoint(pr.d, 1.1, false);
      p.mx = q.x;
      p.mz = q.z;
      p.mh += angDiff(pr.h, p.mh) * Math.min(1, gdt * 4);
      p.v = Math.max(Math.min(p.v, 5), p.v - 5 * gdt);
      pr = finalProject(p.mx, p.mz, p.d);
      p.o = pr.off;
    }
    if (!p.dq && this.phase === 'run') {
      const wp = p.toWorld(p.mx, p.mz);
      const wh = p.headingWorld(p.mh);
      const fc = this.game.world.flagContact('final', pr.d, wp.x, wp.z, Math.cos(wh), Math.sin(wh), p.side === 1);
      if (fc?.kind === 'knock') {
        p.flags++;
        p.popups.push({ x: fc.x, z: fc.z, t: 0 });
        this.game.sfx.thud();
        this.game.world.kickDust(fc.x, fc.z, wh, 8);
        p.say(p.flags >= 2 ? 'Seconda bandierina: squalificato!' : "Bandierina! Un'altra e sei squalificato");
        if (p.flags >= 2) p.dq = 'Due bandierine abbattute';
      } else if (fc?.kind === 'brush') {
        p.say('Sfiorata!');
      }
      if (Math.abs(p.o) > LANE_HALF + 0.5) p.dq = 'Zampe fuori corsia';
    }
    if (Math.abs(pr.d - p.d) < 6) p.d = Math.min(FINAL_LEN - 0.5, pr.d);
  }

  /** Centro del proprio dischetto, nel proprio sistema di riferimento. */
  private diskOwn(p: Pilot): THREE.Vector3 {
    return p.vecToWorld(this.game.world.finalDisks[p.side].getWorldPosition(new THREE.Vector3()));
  }

  /** Punta della lancia nel mondo (tip in cm sul dischetto). */
  private tipWorld(p: Pilot, a: Aim): THREE.Vector3 {
    const cm = RING_VIS / 100;
    const right = new THREE.Vector3(-Math.sin(DIAG), 0, Math.cos(DIAG));
    const fwd = new THREE.Vector3(Math.cos(DIAG), 0, Math.sin(DIAG));
    const own = this.diskOwn(p).addScaledVector(right, a.tipX * cm).add(new THREE.Vector3(0, -a.tipY * cm, 0)).addScaledVector(fwd, -0.05);
    return p.vecToWorld(own);
  }

  private startAim(p: Pilot): void {
    const w1 = (2.0 * (p.v / 12) + 0.5) * 0.8;
    const shift = Math.sign(p.o) * Math.min(10, Math.max(0, Math.abs(p.o) - 0.4) * 6);
    p.aim = {
      t: 0, feel: new AimFeel(), kx: 0, w1, w2: w1 * 1.41, p1: Math.random() * 6.28, p2: Math.random() * 6.28, cx: shift,
      tipX: 0, tipY: 0, resolved: false, hit: false, resultText: '', resultT: 0, reach: false, wobble: 1, stick: false, mx: 0, my: 0,
      startD: p.d, affondo: new Affondo(),
    };
    if (Math.abs(p.o) > 0.8) p.say(p.o > 0 ? 'Troppo stretto!' : 'Troppo largo!');
  }

  private updateAim(p: Pilot, dt: number): void {
    const a = p.aim!;
    a.t += dt;
    if (a.resolved) {
      a.resultT += dt;
      if (a.resultT > 1.1) {
        p.aim = null;
        p.rider.aimLanceAt(null);
      }
      return;
    }
    const c = controlsFor(p.src);
    // il controller non ha "trattieni il respiro" con R2 quando si mira con L2: si usa R2 comunque
    a.reach = c.reach;
    p.rider.setReach(c.reach);
    a.wobble += ((a.reach ? 1.3 : 1) - a.wobble) * Math.min(1, dt * 6);
    a.feel.update(dt, c.spur, p.rider.stridePhase, p.rider.calmPhase);
    a.affondo.update(dt);
    // negli ultimi metri il braccio si assesta; l'affondo al momento giusto lo irrigidisce
    const m0 = a.feel.mul * p.horse.calm * diff().wobble * (1 + 0.5 * p.stamina.tired) * (1 + 0.5 * p.startNerv) * assesta(this.contatto(a) - p.d) * a.affondo.tremolio;
    const shake = a.reach ? 0.45 * Math.sin(a.t * 13) : 0;
    const oscX = 3.6 * a.wobble * m0 * Math.sin(a.w1 * a.t + a.p1) + 0.4 * a.feel.env * Math.sin(a.t * 5.3) + shake;
    const oscY = 2.7 * a.wobble * m0 * Math.sin(a.w2 * a.t + a.p2) + 1.2 * a.feel.bob * (1 - 0.5 * a.feel.focus) + shake * 0.7;
    a.kx = Math.max(-5, Math.min(5, a.kx + c.steer * dt * 4));
    const wind = windDrift(this.cond, this.clock, true);
    if (c.aim) {
      // L2 tenuto: la lancia segue la levetta, con un po' di ritardo e metà del tremolio
      if (!a.stick) {
        a.mx = a.tipX - a.cx;
        a.my = a.tipY;
        a.stick = true;
      }
      const k = Math.min(1, dt * 9);
      a.mx += (c.aim.x * 5 - a.mx) * k;
      a.my += (c.aim.y * 5 - a.my) * k;
      a.tipX = a.mx + a.cx + oscX * 0.5 + wind;
      a.tipY = a.my + oscY * 0.5;
    } else {
      a.stick = false;
      a.tipX = a.cx + a.kx + oscX + wind;
      a.tipY = oscY;
    }
    // la punta tocca il dischetto: il tempo scade e conta l'istante esatto del contatto
    if (!a.resolved && p.d >= this.contatto(a)) this.shoot(p, false);
  }

  private shoot(p: Pilot, timeout: boolean): void {
    const a = p.aim;
    if (!a || a.resolved) return;
    const far = a.reach;
    a.resolved = true;
    p.shotDone = true;
    const tol = DISK_CM / 2 - (a.reach ? 0.45 : 0.2) + diff().tol;
    a.hit = !timeout && Math.hypot(a.tipX, a.tipY) <= tol;
    const rr = Math.hypot(a.tipX, a.tipY) / (DISK_CM / 2);
    const how = rr < 0.3 ? 'CENTRO PERFETTO!' : rr < 0.75 ? 'COLPITO!' : 'DI STRISCIO!';
    a.resultText = timeout ? 'Troppo tardi!' : a.hit ? (far ? 'DI ALLUNGO!' : how) : rr < 1.35 ? 'Per un soffio!' : 'Mancato!';
    p.rider.setReach(false);
    if (!timeout) {
      p.impactT = 0;
      p.impactHit = a.hit;
      p.camCut = true;
      p.rider.thrust();
      this.lastTip[p.side] = this.tipWorld(p, a);
      this.pendingEv[p.side] = p.side === 0 ? EV_THRUST : EV_RIVAL_THRUST;
    }
    if (a.hit) {
      p.hitAt = p.t - Math.max(0, p.d - this.contatto(a)) / Math.max(1, p.v); // l'istante del contatto
      this.game.sfx.hit();
      const wh = p.headingWorld(p.mh);
      this.game.world.splinters(this.tipWorld(p, a), Math.cos(wh), Math.sin(wh), 10);
    } else {
      this.game.sfx.miss();
    }
  }

  /** Avvisa l'altro quando uno cade. */
  private checkFalls(): void {
    for (const p of this.pilots) {
      if (p.dq && !p.fallSaid) {
        p.fallSaid = true;
        const other = this.pilots[1 - p.side];
        if (!other.done) other.say(p.rider.fallen ? `${p.rione.name} è caduto! Colpisci per prendere il punto` : `${p.rione.name}: ${p.dq}. Colpisci per prendere il punto`);
      }
    }
  }

  private checkOutcome(): void {
    if (this.outcome) return;
    if (this.pilots.some((p) => p.rider.fallen && p.rider.fallTime < 4.5)) return;
    const [a, b] = this.pilots;
    // "è già oltre" l'istante T: ha già tirato (o è fuori gara), oppure il suo tempo di gara l'ha superato
    const past = (p: Pilot, t: number) => p.done || p.t >= t;
    let winner: Pilot | null | undefined;
    let msg = '';
    if (a.hitAt !== null && b.hitAt !== null && Math.abs(a.hitAt - b.hitAt) <= TIE_WINDOW) {
      winner = null;
      msg = 'Colpo contemporaneo: 0 a 0, la prova si ripete';
    } else {
      const hits = this.pilots.filter((p) => p.hitAt !== null).sort((x, y) => x.hitAt! - y.hitAt!);
      if (hits.length) {
        const first = hits[0];
        const other = this.pilots[1 - first.side];
        if (past(other, first.hitAt! + TIE_WINDOW)) {
          winner = first;
          msg = other.dq ? `${first.rione.name} colpisce! (${other.rione.name}: ${other.dq})` : `${first.rione.name} colpisce per primo!`;
        }
      } else if (a.done && b.done) {
        winner = null;
        if (a.dq && b.dq) msg = 'Tutti e due fuori gara: 0 a 0, si ripete';
        else if (a.dq || b.dq) {
          const out = a.dq ? a : b;
          msg = `${out.rione.name}: ${out.dq}, ma l'altro manca il bersaglio: 0 a 0`;
        } else msg = 'Bersaglio mancato da entrambi: 0 a 0, si ripete';
      }
    }
    if (winner === undefined) return;
    this.outcome = { winner: winner ? winner.rione.id : null, text: msg };
    for (const p of this.pilots) {
      if (p.aim && !p.aim.resolved) {
        p.aim.resolved = true;
        p.aim.hit = false;
        p.aim.resultText = winner && winner !== p ? 'Bersaglio negato!' : 'Pari!';
        p.shotDone = true;
      }
    }
    const w = this.game.world;
    if (winner) {
      this.wins[winner.rione.id]++;
      this.proveWinners.push(winner.rione.id);
      w.spinMechanism(winner.side === 0 ? 1 : -1);
      w.finalDisks[1 - winner.side].visible = false;
      winner.rider.cheer();
      this.game.sfx.fanfare();
      w.cheerCrowd(1);
    } else {
      w.spinMechanism(1);
    }
    this.phase = 'outcome';
    this.phaseT = 0;
  }

  // ------------------------------------------------------------------ replay

  private record(dt: number): void {
    if (this.rec.frames.length === 0) this.rec.on = true;
    if (this.phase === 'outcome' && this.phaseT > 2.4) this.rec.on = false;
    if (!this.rec.on) return;
    let ev = 0;
    const tip: [THREE.Vector3 | null, THREE.Vector3 | null] = [null, null];
    for (const p of this.pilots) {
      const i = p.side;
      if (p.aim && !p.aim.resolved) this.lastTip[i] = this.tipWorld(p, p.aim);
      // il colpo si vede quando la lancia arriva davvero al dischetto
      const held = false; // il colpo avviene proprio al contatto: nel replay si vede subito
      if (!held) {
        ev |= this.pendingEv[i];
        this.pendingEv[i] = 0;
      }
      tip[i] = (p.aim && !p.aim.resolved) || held ? this.lastTip[i]?.clone() ?? null : null;
    }
    const [a, b] = this.pilots;
    const wa = a.toWorld(a.mx, a.mz);
    const wb = b.toWorld(b.mx, b.mz);
    this.rec.push({ dt, ev, tip, s: [wa.x, wa.z, a.headingWorld(a.mh), a.d, a.v, wb.x, wb.z, b.headingWorld(b.mh), b.d, b.v] });
  }

  private wantsReplay(): boolean {
    if (!this.outcome || this.rec.frames.length < 10) return false;
    const [a, b] = this.pilots;
    const photo = a.hitAt !== null && b.hitAt !== null && Math.abs(a.hitAt - b.hitAt) < 0.35;
    const w = this.outcome.winner;
    if (!w && !photo) return false;
    return wantReplay(photo || (!!w && this.wins[w] >= 2));
  }

  private startReplay(): void {
    this.replayed = true;
    const pb = new Playback(this.rec.frames);
    const w = this.outcome?.winner;
    this.replayHero = w ? this.pilots.findIndex((p) => p.rione.id === w) : 0;
    const times = [pb.timeOf(EV_THRUST), pb.timeOf(EV_RIVAL_THRUST)].filter((x) => x >= 0);
    const heroT = pb.timeOf(this.replayHero === 0 ? EV_THRUST : EV_RIVAL_THRUST);
    this.replayHit = heroT >= 0 ? heroT : times.length ? Math.min(...times) : pb.total - 0.6;
    this.replayFrom = Math.max(0, this.replayHit - 2.4);
    this.replayTo = Math.min(pb.total, (times.length ? Math.max(...times) : this.replayHit) + 0.5);
    this.replayPass = 0;
    pb.seek(this.replayFrom);
    this.replay = pb;
    this.replayT = 0;
    this.replaySaved = this.pilots.map((p) => ({ mx: p.mx, mz: p.mz, mh: p.mh, d: p.d, v: p.v }));
    this.replayDisks = this.game.world.finalDisks.map((d) => d.visible);
    this.game.world.finalDisks.forEach((d) => (d.visible = true));
    for (const p of this.pilots) p.eyeBlend.stop();
    this.phase = 'replay';
    this.rCamInit = false;
  }

  private replaySpeed(t: number): number {
    if (this.replayPass === 1) return 0.12;
    return t < this.replayHit - 0.35 ? 1 : 0.14;
  }

  private updateReplay(dt: number): void {
    const pb = this.replay!;
    this.replayT += dt;
    if (this.replayPass === 0 && pb.t >= this.replayTo) {
      this.replayPass = 1;
      pb.seek(Math.max(this.replayFrom, this.replayHit - 0.45));
      this.rCamInit = false;
    }
    const step = this.replayT < 0.4 ? 0 : dt * this.replaySpeed(pb.t);
    const ev = pb.advance(step);
    const { a, b, f } = pb.sample();
    this.pilots.forEach((p, i) => {
      const o = i * 5;
      const x = lerp(a.s[o], b.s[o], f);
      const z = lerp(a.s[o + 1], b.s[o + 1], f);
      const h = a.s[o + 2] + angDiff(b.s[o + 2], a.s[o + 2]) * f;
      const d = lerp(a.s[o + 3], b.s[o + 3], f);
      const v = lerp(a.s[o + 4], b.s[o + 4], f);
      p.rider.setBank(0);
      p.rider.setPose(x, z, h);
      const toT = FINAL_PATH.targetD - d;
      p.rider.setLanceLower(toT < 26 && toT > -1 ? 1 : 0);
      const ta = a.tip[i];
      const tb = b.tip[i];
      p.rider.aimLanceAt(ta && tb ? ta.clone().lerp(tb, f) : tb);
      if (ev & (i === 0 ? EV_THRUST : EV_RIVAL_THRUST)) {
        p.rider.thrust();
        if (i === this.replayHero) this.game.sfx.hit();
      }
      p.rider.update(step, v);
      for (let n = p.rider.takeFootfalls(); n > 0; n--) this.game.sfx.hoof(0.05 + Math.min(1, v / 14) * 0.12);
    });
    // telecamera
    const cam = this.game.world.camera;
    const pos = new THREE.Vector3();
    const look = new THREE.Vector3();
    let fov = 46;
    if (this.replayPass === 0) {
      const o = this.replayHero * 5;
      const x = lerp(a.s[o], b.s[o], f);
      const z = lerp(a.s[o + 1], b.s[o + 1], f);
      const h = a.s[o + 2];
      const fx = Math.cos(h);
      const fz = Math.sin(h);
      pos.set(x - fx * 5.5 + fz * 1.6, 3.0, z - fz * 5.5 - fx * 1.6);
      look.set(x + fx * 6, 1.4, z + fz * 6);
      fov = 50;
    } else {
      const nx = -Math.sin(DIAG);
      const nz = Math.cos(DIAG);
      pos.set(Math.cos(DIAG) * 7 + nx * 2.2, 6.5, Math.sin(DIAG) * 7 + nz * 2.2);
      look.set(-Math.cos(DIAG) * 1.5, 1.2, -Math.sin(DIAG) * 1.5);
    }
    const k = this.rCamInit ? 1 - Math.exp(-dt * 6) : 1;
    this.rCamInit = true;
    this.rCamPos.lerp(pos, k);
    this.rCamLook.lerp(look, k);
    cam.position.copy(this.rCamPos);
    cam.lookAt(this.rCamLook);
    cam.fov = fov;
    cam.updateProjectionMatrix();
    this.game.world.focus = null;
    if (this.replayPass === 1 && (pb.t >= this.replayTo || pb.done)) this.endReplay();
  }

  private endReplay(): void {
    if (this.phase !== 'replay') return;
    this.pilots.forEach((p, i) => Object.assign(p, this.replaySaved[i]));
    this.game.world.finalDisks.forEach((d, i) => (d.visible = this.replayDisks[i] ?? true));
    for (const p of this.pilots) {
      p.rider.aimLanceAt(null);
      p.camInit = false;
    }
    this.toPause();
  }

  private drawReplay(g: CanvasRenderingContext2D): void {
    const pb = this.replay!;
    const [a, b] = this.pilots;
    let footer: string | undefined;
    if (pb.t >= this.replayHit) {
      if (a.hitAt !== null && b.hitAt !== null) {
        const gap = Math.abs(a.hitAt - b.hitAt);
        const first = a.hitAt < b.hitAt ? a : b;
        footer = gap <= TIE_WINDOW ? `Colpi insieme (${gap.toFixed(2).replace('.', ',')} s): 0 a 0` : `${first.rione.name} prima di ${gap.toFixed(2).replace('.', ',')} s`;
      } else if (this.outcome?.winner) footer = `Prova a ${RIONI[this.outcome.winner].name}`;
    }
    const span = Math.max(0.01, this.replayTo - this.replayFrom);
    drawReplayCard(g, {
      title: `Scontro Diretto · prova ${this.prova}`,
      view: this.replayPass === 0 ? `alle spalle di ${this.pilots[this.replayHero].rione.name}` : "dall'alto",
      footer,
      progress: this.replayPass === 0 ? 0.6 * Math.min(1, (pb.t - this.replayFrom) / span) : 0.6 + 0.4 * Math.min(1, (pb.t - this.replayHit + 0.45) / Math.max(0.01, this.replayTo - this.replayHit + 0.45)),
      slow: this.replaySpeed(pb.t) < 0.2,
      t: this.replayT,
    });
  }

  private toPause(): void {
    this.pauseT = 0;
    this.phase = 'pause';
    this.phaseT = 0;
    const over = Object.values(this.wins).some((v) => v >= 2);
    this.buttons = [{
      x: W / 2 - 150, y: 384, w: 300, h: 54, primary: true,
      label: over ? 'Proclamazione' : this.outcome?.winner === null ? 'Ripeti la prova' : 'Prossima prova',
      onClick: () => {
        if (over) {
          this.dispose();
          const [a, b] = this.pilots;
          this.game.go(new EndScene(this.game, this.proveWinners, [a.rione.id, b.rione.id], this.practice));
          return;
        }
        if (this.outcome?.winner) this.prova++;
        this.resetProva();
      },
    }];
  }

  // ------------------------------------------------------------------ cavalieri e telecamere

  private placeRiders(gdt: number): void {
    for (const p of this.pilots) {
      const pp = this.prePose(p);
      const pose = pp ?? { x: p.mx, z: p.mz, h: p.mh, v: p.holdT > 0 ? 0 : p.v };
      const wp = p.toWorld(pose.x, pose.z);
      const wh = p.headingWorld(pose.h);
      const wobble = p.stumbleT > 2 ? Math.sin(this.clock * 22) * 0.12 * (p.stumbleT - 2) : 0;
      p.rider.setBank(pp ? 0 : Math.atan((p.yawRate * Math.abs(p.v)) / 9.81) * 0.7 + wobble);
      p.rider.setPose(wp.x, wp.z, wh);
      const toT = FINAL_PATH.targetD - p.d;
      p.rider.setLanceLower(!pp && !p.shotDone && toT < 26 && toT > -1 ? 1 : 0);
      if (p.aim && !p.aim.resolved) p.rider.aimLanceAt(this.tipWorld(p, p.aim));
      p.rider.update(gdt, pose.v);
      for (let n = p.rider.takeFootfalls(); n > 0; n--) {
        this.game.sfx.hoof(pp ? 0.05 : 0.06 + Math.min(1, p.v / 14) * 0.16);
        if (!pp && p.v > 1.5) this.game.world.hoofPrint(wp.x, wp.z, wh);
      }
    }
    this.dustT += gdt;
    if (this.dustT > 0.12 && this.phase !== 'prestart') {
      this.dustT = 0;
      for (const p of this.pilots) {
        if (p.v > 7) {
          const wp = p.toWorld(p.mx, p.mz);
          this.game.world.kickDust(wp.x, wp.z, p.headingWorld(p.mh), p.v);
        }
      }
    }
  }

  /** Telecamera di un giocatore (calcolata nel suo sistema, poi portata nel campo). */
  /** Mira in soggettiva per un giocatore. true = telecamera già sistemata. */
  private eyeCamera(p: Pilot, dt: number): boolean {
    if (!p.aim || (this.phase !== 'run' && this.phase !== 'outcome') || getAimView() !== 'occhi') {
      p.eyeBlend.stop();
      return false;
    }
    const pos = new THREE.Vector3();
    const look = new THREE.Vector3();
    const shake = p.impactHit && p.impactT >= 0 && p.impactT < 0.3 ? (0.3 - p.impactT) / 0.3 : 0;
    if (p.eyeBlend.t < 0) p.eyeCam.reset();
    const target = this.game.world.finalDisks[p.side].getWorldPosition(new THREE.Vector3());
    // camPos/camLook sono già nel campo vero (come la telecamera)
    const e = p.eyeBlend.step(dt, p.camPos, p.camLook, p.cam.fov);
    const fov = p.eyeBlend.apply(e, pos, look, p.eyeCam.view(p.rider, target, dt, pos, look, shake) * 1.1);
    p.camPos.copy(pos);
    p.camLook.copy(look);
    p.cam.position.copy(pos);
    p.cam.lookAt(look);
    p.cam.fov = fov;
    p.cam.updateProjectionMatrix();
    p.camInit = true;
    p.camCut = false;
    if (p.impactT >= IMPACT_DUR) p.impactT += dt;
    p.camHeading = p.mh;
    return true;
  }

  private updateCamera(p: Pilot, dt: number): void {
    if (this.eyeCamera(p, dt)) return;
    if (!p.camHInit) {
      p.camHeading = p.mh;
      p.camHInit = true;
    }
    p.camHeading += angDiff(p.mh, p.camHeading) * Math.min(1, dt * 5);
    const fx = Math.cos(p.camHeading);
    const fz = Math.sin(p.camHeading);
    const pos = new THREE.Vector3();
    const look = new THREE.Vector3();
    let fov = 58 + Math.max(0, p.v - 10) * 1.3;
    const pp = this.prePose(p);
    let own = true; // pos/look sono nel sistema del giocatore
    if (pp && !p.inCage) {
      const hx = Math.cos(pp.h);
      const hz = Math.sin(pp.h);
      pos.set(pp.x - hx * 6.5, 3.8, pp.z - hz * 6.5);
      look.set(pp.x + hx * 4, 1.2, pp.z + hz * 4);
      fov = 55;
    } else if ((this.phase === 'prestart' && p.inCage) || (this.phase === 'run' && p.holdT > 0)) {
      pos.set(p.mx - fx * 6.5, 4.8, p.mz - fz * 6.5);
      look.set(p.mx + fx * 7, 1.0, p.mz + fz * 7);
      fov = 55;
    } else if (this.phase === 'pause' || (this.phase === 'outcome' && !p.aim)) {
      // giro lento sopra il centro (uguale per tutti e due, già nel campo)
      const a = this.clock * 0.15 + p.side * Math.PI;
      pos.set(Math.cos(a) * 17, 7, Math.sin(a) * 17);
      look.set(0, 1.8, 0);
      fov = 50;
      own = false;
    } else if (p.aim && p.impactT >= 0 && p.impactT < IMPACT_DUR) {
      fov = impactView(this.diskOwn(p), { x: p.mx, z: p.mz }, fx, fz, p.impactT, p.impactHit, pos, look);
    } else if (p.aim) {
      const target = this.diskOwn(p);
      const prog = Math.max(0, Math.min(1, 1 - (FINAL_PATH.targetD - p.d) / REACH_WINDOW));
      const back = 3.2 - prog * 0.9;
      pos.set(p.mx - fx * back + fz * 1.2, 3.35 - prog * 0.25, p.mz - fz * back - fx * 1.2);
      look.copy(target);
      fov = 36 - prog * 5;
    } else {
      pos.set(p.mx - fx * 5.8, 3.1, p.mz - fz * 5.8);
      look.set(p.mx + fx * 8, 1.6, p.mz + fz * 8);
    }
    if (own) {
      p.vecToWorld(pos);
      p.vecToWorld(look);
    }
    fov *= FOV_K;
    const back = p.impactT >= IMPACT_DUR && p.impactT < IMPACT_DUR + 1.2;
    const k = p.camInit && !p.camCut ? 1 - Math.exp(-dt * (back ? 2.6 : p.aim ? 6 : 4.5)) : 1;
    p.camInit = true;
    p.camCut = false;
    if (p.impactT >= IMPACT_DUR) p.impactT += dt;
    p.camPos.lerp(pos, k);
    p.camLook.lerp(look, k);
    p.cam.position.copy(p.camPos);
    p.cam.lookAt(p.camLook);
    p.cam.fov += (fov - p.cam.fov) * k;
    p.cam.updateProjectionMatrix();
  }

  // ------------------------------------------------------------------ comandi da mouse / tastiera

  down(x: number, y: number): void {
    if (this.phase === 'replay') this.endReplay();
    else if (this.phase === 'pause') pressButtons(this.buttons, x, y);
    else if (!this.ready && !daTastiera(x)) pressButtons([this.autoBtn], x, y);
    // in gara Spazio e Invio sono i tasti dei due giocatori: li legge keyboardActions
  }

  up(): void {}

  // ------------------------------------------------------------------ disegno

  draw(g: CanvasRenderingContext2D): void {
    if (this.phase === 'replay') {
      this.drawReplay(g);
      return;
    }
    for (const p of this.pilots) {
      const x0 = p.side * HW;
      g.save();
      g.beginPath();
      g.rect(x0, 0, HW, H);
      g.clip();
      g.translate(x0, 0);
      this.drawHalf(g, p);
      g.restore();
    }
    // linea che divide le due metà
    g.fillStyle = 'rgba(8,7,6,0.9)';
    g.fillRect(HW - 2, 0, 4, H);
    g.fillStyle = 'rgba(226,184,74,0.6)';
    g.fillRect(HW - 0.5, 0, 1, H);
    this.drawCenter(g);
    if (!this.ready) this.drawClaim(g);
  }

  /** Riquadro "Chi usa cosa?" prima del primo via. */
  private drawClaim(g: CanvasRenderingContext2D): void {
    g.fillStyle = 'rgba(8,7,6,0.55)';
    pieno(g);
    parchment(g, 150, 110, 660, 330);
    text(g, 'Chi usa cosa?', W / 2, 152, 28, { align: 'center', weight: 'bold' });
    text(g, 'Premete il vostro tasto: ✕ sul vostro controller, oppure Spazio (W A S D) o Invio (frecce)', W / 2, 180, 13, { align: 'center', font: SANS, color: COL.ink });
    const next = this.claimed.indexOf(null);
    this.pilots.forEach((p, i) => {
      const x = i === 0 ? 180 : 490;
      const y = 202;
      const got = this.claimed[i];
      g.fillStyle = got !== null ? 'rgba(111,220,132,0.18)' : i === next ? 'rgba(226,184,74,0.25)' : 'rgba(255,255,255,0.05)';
      g.beginPath();
      g.roundRect(x, y, 290, 150, 10);
      g.fill();
      g.fillStyle = i === 0 ? '#e2b84a' : '#7fd0ff';
      g.beginPath();
      g.roundRect(x + 14, y + 12, 96, 20, 10);
      g.fill();
      text(g, `GIOCATORE ${i + 1}`, x + 62, y + 23, 10.5, { color: '#1c1208', align: 'center', baseline: 'middle', font: SANS, weight: '800' });
      text(g, i === 0 ? '◀ metà sinistra' : 'metà destra ▶', x + 276, y + 26, 12, { align: 'right', font: SANS, color: COL.goldDark, weight: '700' });
      drawShield(g, x + 40, y + 76, 40, p.rione);
      text(g, p.rione.name, x + 76, y + 82, 22, { weight: 'bold' });
      const line = got !== null ? `✓ ${this.srcName(got)}` : i === next ? 'Premi ora il tuo tasto!' : 'Aspetta il tuo turno…';
      text(g, line, x + 145, y + 128, 15, { align: 'center', font: SANS, weight: '700', color: got !== null ? COL.good : i === next ? COL.goldDark : COL.dim });
    });
    text(g, 'Il primo che preme è il Giocatore 1, il secondo il Giocatore 2', W / 2, 372, 12, { align: 'center', font: SANS, color: COL.goldDark });
    drawButton(g, this.autoBtn);
  }

  /** In alto al centro: punteggio, prova, conto alla rovescia; il verdetto; la pausa tra le prove. */
  private drawCenter(g: CanvasRenderingContext2D): void {
    const [a, b] = this.pilots;
    g.save();
    g.fillStyle = 'rgba(8,7,6,0.85)';
    g.beginPath();
    g.roundRect(W / 2 - 92, 4, 184, this.phase === 'prestart' ? 84 : 50, 10);
    g.fill();
    g.strokeStyle = 'rgba(226,184,74,0.8)';
    g.lineWidth = 1.5;
    g.stroke();
    g.restore();
    text(g, `${this.wins[a.rione.id]} – ${this.wins[b.rione.id]}`, W / 2, 44, 24, { color: '#fff', align: 'center', weight: 'bold' });
    text(g, `${this.practice ? 'ALLENAMENTO · ' : ''}PROVA ${this.prova}`, W / 2, 17, 10, { color: COL.gold, align: 'center', font: SANS, weight: '700', spacing: 1.5, baseline: 'middle' });
    if (this.phase === 'prestart') {
      const secs = Math.ceil(this.countdown);
      text(g, `0:${String(secs).padStart(2, '0')}`, W / 2, 78, 24, { color: this.countdown <= 10 ? '#ff7676' : COL.gold, align: 'center', weight: '700', font: SANS });
    }
    if (this.outcome && this.phase === 'outcome' && this.pilots.every((p) => !p.aim)) {
      g.fillStyle = 'rgba(8,7,6,0.75)';
      fascia(g, 96, 44);
      text(g, this.outcome.text, W / 2, 126, 24, { color: '#ffe27a', align: 'center', weight: 'bold', shadow: true, font: SANS });
    }
    if (this.phase === 'pause') {
      const over = Object.values(this.wins).some((v) => v >= 2);
      if (!this.game.paused) this.pauseT += 1 / 60;
      const bt = this.buttons[0];
      if (bt && !over) {
        const base = this.outcome?.winner === null ? 'Ripeti la prova' : 'Prossima prova';
        const left = Math.ceil(6 - this.pauseT);
        bt.label = left > 0 ? `${base} (${left})` : base;
        if (this.pauseT >= 6) {
          this.pauseT = -999;
          bt.onClick();
          return;
        }
      }
      parchment(g, 260, 120, 440, 340);
      text(g, over ? 'Lo Scontro Diretto è deciso!' : 'Breve pausa', W / 2, 168, 28, { align: 'center', weight: 'bold' });
      text(g, this.outcome?.text ?? '', W / 2, 200, 16, { align: 'center', font: SANS, color: COL.goldDark, maxWidth: 400 });
      drawShield(g, 360, 280, 70, a.rione);
      drawShield(g, 600, 280, 70, b.rione);
      text(g, `${this.wins[a.rione.id]} – ${this.wins[b.rione.id]}`, W / 2, 296, 54, { align: 'center', weight: 'bold' });
      text(g, `${a.rione.name} (G1)`, 360, 348, 18, { align: 'center', weight: 'bold' });
      text(g, `${b.rione.name} (G2)`, 600, 348, 18, { align: 'center', weight: 'bold' });
      for (const bb of this.buttons) drawButton(g, bb);
    }
  }

  /** Comandi del giocatore, scritti in breve. */
  private controlsLabel(p: Pilot, aiming: boolean): string {
    if (typeof p.src === 'number') return aiming ? 'L2 + levetta mira · □ affondo all’ultimo · R1 allunga' : 'R2 sprona · ○ frena · levetta gira';
    if (p.src === 'wasd') return aiming ? 'A/D mira · SPAZIO affondo all’ultimo · E allunga' : 'W sprona · S frena · A/D gira';
    return aiming ? '←/→ mira · INVIO affondo all’ultimo · SHIFT DX allunga' : '↑ sprona · ↓ frena · ←/→ gira';
  }

  private sourceLabel(p: Pilot): string {
    if (typeof p.src === 'number') return `${padLabel(p.src)} · ✕ entra in gabbia`;
    return p.src === 'wasd' ? 'Tastiera W A S D · SPAZIO entra in gabbia' : 'Tastiera frecce · INVIO entra in gabbia';
  }

  /** Metà schermo di un giocatore (coordinate locali: 0…HW). */
  private drawHalf(g: CanvasRenderingContext2D, p: Pilot): void {
    const r = p.rione;
    const right = p.side === 1;
    // intestazione
    g.fillStyle = 'rgba(8,7,6,0.72)';
    g.fillRect(0, 0, HW, 44);
    const sx = right ? HW - 24 : 24;
    drawShield(g, sx, 22, 26, r);
    text(g, `${r.name}`, right ? HW - 46 : 46, 28, 20, { color: '#fff', weight: 'bold', align: right ? 'right' : 'left' });
    text(g, `GIOCATORE ${p.side + 1}`, right ? HW - 46 : 46, 40, 9, { color: p.side ? '#7fd0ff' : COL.gold, weight: '800', font: SANS, spacing: 1.5, align: right ? 'right' : 'left' });
    drawFlagCount(g, p.flags, right ? HW - 150 : 150, 26, `${p.flags}/2`);
    // bandierine abbattute: −10 sopra il punto
    const v = new THREE.Vector3();
    for (const q of p.popups) {
      v.set(q.x, 1.5, q.z).project(p.cam);
      if (v.z < 1) drawPenaltyPopup(g, ((v.x + 1) / 2) * HW, ((1 - v.y) / 2) * H, q.t);
    }
    const other = this.pilots[1 - p.side];
    if (this.phase === 'prestart') {
      const st = p.inCage ? 'In gabbia' : p.enterT >= 0 ? 'Sta entrando…' : 'Fuori dalla gabbia';
      text(g, st, HW / 2, 120, 22, { color: '#fff', align: 'center', weight: 'bold', shadow: true, font: SANS });
      // dove si trova l'avversario
      const os = other.inCage ? 'in gabbia' : other.enterT >= 0 ? 'sta entrando' : 'fuori';
      text(g, `${other.rione.name}: ${os}`, HW / 2, 98, 14, { color: other.inCage ? '#ffd27a' : '#cbb994', align: 'center', weight: '700', shadow: true, font: SANS });
      if (p.inCage && !other.inCage) text(g, `Aspetta ${other.rione.name}…`, HW / 2, 176, 14, { color: '#fff', align: 'center', shadow: true, font: SANS });
      if (p.inCage) {
        g.fillStyle = 'rgba(8,7,6,0.7)';
        g.fillRect(HW / 2 - 100, 134, 200, 20);
        g.fillStyle = p.nerv > 0.6 ? '#e53935' : p.nerv > 0.35 ? '#f2c40c' : '#4caf50';
        g.fillRect(HW / 2 - 96, 138, 192 * p.nerv, 12);
        text(g, 'nervosismo', HW / 2, 148, 10, { color: '#fff', align: 'center', weight: '700', font: SANS, shadow: true });
      } else if (p.enterT < 0) {
        g.fillStyle = 'rgba(8,7,6,0.78)';
        g.beginPath();
        g.roundRect(HW / 2 - 215, 424, 430, 98, 10);
        g.fill();
        text(g, this.sourceLabel(p), HW / 2, 448, 15, { color: COL.gold, align: 'center', weight: '700', font: SANS });
        text(g, `Per muoverti: ${this.controlsLabel(p, false)}`, HW / 2, 471, 13, { color: '#fff', align: 'center', weight: '600', font: SANS });
        text(g, "Entra all'ultimo: il cavallo resta calmo", HW / 2, 492, 12, { color: '#cbb994', align: 'center', font: SANS });
        text(g, 'Si parte quando siete dentro tutti e due', HW / 2, 511, 12, { color: '#cbb994', align: 'center', font: SANS });
      }
    }
    if (this.phase === 'run' && p.holdT > 0) {
      text(g, p.late ? 'In ritardo: entri adesso!' : 'Il cavallo si impenna!', HW / 2, 200, 24, { color: '#ff8a5b', align: 'center', weight: '700', shadow: true, font: SANS });
    } else if (this.phase === 'run' && p.t < 1.6 && !p.aim) {
      // il via: grande, poi l'obiettivo
      g.globalAlpha = Math.min(1, (1.6 - p.t) * 2);
      text(g, 'VIA!', HW / 2, 230, 64, { color: COL.gold, align: 'center', baseline: 'middle', weight: 'bold', shadow: true });
      text(g, 'Curva senza bandierine, poi colpisci il bersaglio prima di lui', HW / 2, 280, 13, { color: '#fff', align: 'center', weight: '600', shadow: true, font: SANS, maxWidth: HW - 30 });
      g.globalAlpha = 1;
    }
    // il verdetto della prova, per ciascuno
    if (this.outcome && this.phase === 'outcome' && !p.aim) {
      const mine = this.outcome.winner === r.id;
      const none = this.outcome.winner === null;
      const msg = mine ? 'PUNTO PER TE!' : none ? 'Nessun punto' : `Punto a ${other.rione.name}`;
      text(g, msg, HW / 2, 190, 30, { color: mine ? '#7dff8a' : none ? '#ffffff' : '#ff8a8a', align: 'center', weight: 'bold', shadow: true, font: SANS });
    }
    if (p.aim) this.drawAim(g, p, p.aim);
    if (this.phase === 'run' && !p.aim) {
      // tachimetro e fiato
      g.fillStyle = 'rgba(10,9,8,0.75)';
      g.beginPath();
      g.roundRect(14, 492, 180, 24, 8);
      g.fill();
      const turning = finalPoint(p.d, 0, false).turn;
      g.fillStyle = p.v > VTURN && turning ? '#e53935' : '#4caf50';
      g.fillRect(20, 497, 168 * Math.min(1, p.v / (VMAX * 1.06)), 14);
      text(g, `${Math.round(p.v * 3.6)} km/h`, 104, 509, 12, { color: '#fff', align: 'center', weight: 'bold', font: SANS });
      const st = p.stamina.value;
      g.fillStyle = 'rgba(10,9,8,0.75)';
      g.beginPath();
      g.roundRect(14, 468, 180, 20, 6);
      g.fill();
      g.fillStyle = st < 0.35 ? '#e53935' : st < 0.6 ? '#f2c40c' : '#4caf50';
      g.fillRect(20, 473, 168 * st, 10);
      text(g, st < 0.35 ? 'Fiato · STANCO' : `Fiato · ${p.horse.name}`, 104, 482, 10, { color: '#fff', align: 'center', weight: 'bold', font: SANS, shadow: true });
      // dove si trova l'avversario: le due strade verso il bersaglio, con i due scudi
      this.drawRaceBar(g, p, other);
      text(g, this.controlsLabel(p, false), HW / 2, 532, 12, { color: '#fff', align: 'center', weight: 'bold', shadow: true, font: SANS });
      if (p.innerWarn > 0.3 || (p.v > VTURN + 0.3 && finalPoint(p.d + 8, 0, false).turn)) {
        g.globalAlpha = 0.65 + 0.35 * Math.sin(this.clock * 12);
        text(g, p.innerWarn > 0.3 ? 'Bandierine! Allarga' : 'CURVA! Rallenta', HW / 2, 92, 24, { color: '#ff4b4b', align: 'center', weight: 'bold', shadow: true, font: SANS });
        g.globalAlpha = 1;
      }
    }
    if (p.dq && !this.outcome) text(g, p.dq + '!', HW / 2, 230, 24, { color: '#ff6b6b', align: 'center', weight: 'bold', shadow: true, font: SANS });
    if (p.msg && p.msgT < 2) {
      g.globalAlpha = Math.min(1, 2 - p.msgT);
      text(g, p.msg, HW / 2, 172, 20, { color: '#ffd27a', align: 'center', weight: 'bold', shadow: true, font: SANS, maxWidth: HW - 30 });
      g.globalAlpha = 1;
    }
  }

  /** Chi è avanti: barra con i due scudi verso il bersaglio e la scritta. */
  private drawRaceBar(g: CanvasRenderingContext2D, p: Pilot, other: Pilot): void {
    const w = 220;
    const x0 = HW / 2 - w / 2;
    const y0 = 62;
    g.save();
    g.fillStyle = 'rgba(10,9,8,0.7)';
    g.beginPath();
    g.roundRect(x0 - 8, y0 - 10, w + 16, 46, 8);
    g.fill();
    g.fillStyle = 'rgba(255,255,255,0.25)';
    g.fillRect(x0, y0 + 4, w, 3);
    g.fillStyle = COL.gold;
    g.fillRect(x0 + w - 2, y0 - 4, 4, 18);
    g.restore();
    const me = Math.min(1, p.d / FINAL_PATH.targetD);
    const ov = Math.min(1, other.d / FINAL_PATH.targetD);
    drawShield(g, x0 + w * ov, y0 + 5, 16, other.rione);
    drawShield(g, x0 + w * me, y0 + 5, 16, p.rione);
    const lead = (p.d - other.d) / Math.max(1, p.v);
    const ahead = other.dq ? `${other.rione.name} fuori gara` : Math.abs(lead) < 0.15 ? 'Appaiati' : lead > 0 ? 'Sei avanti' : `${other.rione.name} avanti`;
    text(g, ahead, HW / 2, y0 + 30, 12, { color: lead > 0.15 ? '#7dff8a' : '#fff', align: 'center', weight: 'bold', font: SANS, shadow: true });
  }

  /** Tasto per allungarsi, per la scritta della barra della distanza. */
  private reachKey(p: Pilot): string {
    return typeof p.src === 'number' ? 'R1' : p.src === 'wasd' ? 'E' : 'SHIFT DX';
  }

  private drawAim(g: CanvasRenderingContext2D, p: Pilot, a: Aim): void {
    const gr = g.createRadialGradient(HW / 2, H / 2, H * 0.3, HW / 2, H / 2, H * 0.8);
    gr.addColorStop(0, 'rgba(0,0,0,0)');
    gr.addColorStop(1, 'rgba(0,0,0,0.45)');
    g.fillStyle = gr;
    g.fillRect(0, 0, HW, H);
    if (a.resolved) {
      text(g, a.resultText, HW / 2, H / 2 + 80, 34, { color: a.hit ? '#7dff8a' : '#ff6b6b', align: 'center', baseline: 'middle', weight: 'bold', shadow: true, font: SANS });
      return;
    }
    // distanza dal bersaglio: gialla = solo allungandosi, verde = con la lancia normale
    const x0 = HW / 2 - 165;
    const y0 = 60;
    const w = 220; // a destra resta posto per "ALLUNGO (tasto)"
    // quanto manca al contatto della punta; oro = l'ultimo attimo, quello dell'affondo
    const span = Math.max(1, this.contatto(a) - a.startD);
    const left = Math.max(0, this.contatto(a) - p.d);
    const px = (m: number) => x0 + w * (1 - Math.min(span, m) / span);
    const zone = Affondo.finestra(a.reach ? 0.85 : 1) * Math.max(1, p.v) * this.tempoComune;
    g.fillStyle = 'rgba(10,9,8,0.75)';
    g.beginPath();
    g.roundRect(x0 - 6, y0 - 6, w + 12, 24, 8);
    g.fill();
    g.fillStyle = 'rgba(255,255,255,0.18)';
    g.fillRect(x0, y0, w, 12);
    g.fillStyle = left <= zone ? COL.gold : 'rgba(226,184,74,0.5)';
    g.fillRect(px(zone), y0, x0 + w - px(zone), 12);
    g.fillStyle = '#fff';
    g.fillRect(px(left) - 1.5, y0 - 2, 3, 16);
    text(g, left <= zone ? 'AFFONDO!' : a.reach ? 'ALLUNGATO' : `ALLUNGA (${this.reachKey(p)})`, x0 + w + 12, y0 + 11, 13, { color: left <= zone ? COL.gold : '#ffd27a', weight: 'bold', font: SANS, shadow: true });
    // il bersaglio e l'avversario
    const oth = this.pilots[1 - p.side];
    const oLeft = Math.max(0, FINAL_PATH.targetD - oth.d);
    text(g, oth.shotDone ? `IL BERSAGLIO! · ${oth.rione.name} ha già colpito` : `IL BERSAGLIO! · ${oth.rione.name} a ${oLeft.toFixed(0)} m`, HW / 2, y0 + 34, 13, { color: COL.parchment, align: 'center', weight: 'bold', font: SANS, shadow: true });
    // mirino sul dischetto
    const q = this.tipWorld(p, a).project(p.cam);
    const x = ((q.x + 1) / 2) * HW;
    const y = ((1 - q.y) / 2) * H;
    const calm = this.nellaFinestra(p, a);
    drawAnelloTempo(g, x, y, 26, (this.contatto(a) - p.d) / Math.max(0.1, this.contatto(a) - a.startD), calm, a.affondo);
    drawScrittaAffondo(g, x, y, a.affondo);
    g.strokeStyle = '#fff';
    g.lineWidth = 2.2;
    g.beginPath();
    g.arc(x, y, 7 + 5 * a.feel.env * (1 - 0.4 * a.feel.focus), 0, Math.PI * 2);
    g.moveTo(x - 15, y);
    g.lineTo(x - 5, y);
    g.moveTo(x + 5, y);
    g.lineTo(x + 15, y);
    g.moveTo(x, y - 15);
    g.lineTo(x, y - 5);
    g.moveTo(x, y + 5);
    g.lineTo(x, y + 15);
    g.stroke();
    g.fillStyle = '#ff3b3b';
    g.beginPath();
    g.arc(x, y, 2.5, 0, Math.PI * 2);
    g.fill();
    drawAimLens(g, { kind: 'disk', sizeCm: DISK_CM, tipX: a.tipX, tipY: a.tipY, calm }, p.side ? 70 : HW - 70, 250, 56);
    g.globalAlpha = 0.75 + 0.25 * Math.sin(a.t * 9);
    text(g, this.controlsLabel(p, true), HW / 2, H - 70, 16, { color: '#fff', align: 'center', baseline: 'middle', weight: 'bold', shadow: true, font: SANS });
    g.globalAlpha = 1;
    drawAimFeel(g, a.feel, HW / 2, H - 104, false, SANS);
  }
}
