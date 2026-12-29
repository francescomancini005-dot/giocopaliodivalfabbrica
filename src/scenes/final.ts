// Scontro Diretto in 3D. I due cavalieri escono insieme dagli stalli, fanno la grande curva
// nella propria metà del campo e si incrociano ai lati della staccionata centrale, dove c'è il bersaglio
// (un dischetto bianco di 7 cm per lato). Chi colpisce per primo vince la prova e il meccanismo
// nega il bersaglio all'avversario. Colpo contemporaneo o bersaglio mancato da entrambi: 0–0, si ripete.
// Vince il Palio chi arriva a 2 prove.
import * as THREE from 'three';
import { clamp, gauss } from '../ai';
import { AimFeel, drawAimFeel } from '../aimfeel';
import { CALM, drawWind, groundFactor, windDrift, type Conditions } from '../conditions';
import { diff } from '../difficulty';
import { Stamina, accelOf, horseOf, lapFactor, nervRate, type HorseStats } from '../horses';
import { EV_RIVAL_THRUST, EV_THRUST, Playback, Recorder, lerp, wantReplay, type BaseFrame } from '../replay';
import { drawReplayCard } from '../replayui';
import { Affondo, PUNTA, assesta, drawAnelloTempo, drawScrittaAffondo, secondiAlContatto } from '../contatto';
import { drawAimLens } from '../aimlens';
import { IMPACT_DUR, impactScale, impactView } from '../three/impactcam';
import { EyeBlend, EyeCam, getAimView } from '../three/eyecam';
import { DIAG, FINAL_LEN, FINAL_PATH, LANE_HALF, RAIL_HALF, finalPoint, finalProject } from '../finalpath';
import type { Game, Scene } from '../game';
import { hint, rumble } from '../gamepad';
import { drawTouchControls, input, isShotTap, readControls } from '../input';
import { RIONI, type Rione } from '../rioni';
import type { RioneId } from '../rules';
import { MOUSE_FOLLOW, MOUSE_WOBBLE, mouseTargetCm } from '../three/mouseaim';
import { acquireRider, releaseRider, type Rider } from '../three/rider';
import { acquirePerson, releasePerson, type FieldPerson } from '../three/people';
import { RING_VIS } from '../three/world';
import { COL, H, SANS, W, drawEdgeWarning, drawFlagCount, drawPenaltyPopup, hudBar, drawButton, drawShield, parchment, pressButtons, text, type Button, daTelecamera, pieno } from '../ui';
import { EndScene } from './end';
import { CagePath, cageFidget, fidgetPose, pushOutOfCages } from '../cage';

const VMAX = 14;
const VCRUISE = 10.5;
const VBRAKE = 4;
const VTURN = 12; // sopra questa velocità il tachimetro diventa rosso in curva
const GRIP = 10.6; // accelerazione laterale massima prima di allargarsi: tenuta alta (+40%)
const ACC = 4.5;
const SLOWMO = 0.34; // rallentatore più leggero dello Anelli: si sente la velocità
const SLOWMO_REACH = 0.55; // allungandosi il cavallo va quasi a velocità piena
const REACH_WINDOW = 15; // da qui parte la mira
/** Allungandosi la punta arriva più avanti: si tocca il dischetto un attimo prima (ma si trema di più). */
const ALLUNGO = 0.9;
const DISK_CM = 7;
const TIE_WINDOW = 0.08; // secondi: colpi più vicini di così sono contemporanei

interface Frame extends BaseFrame {
  t: number;
  mx: number;
  mz: number;
  mh: number;
  d: number;
  o: number;
  latV: number;
  v: number;
  tip: THREE.Vector3 | null;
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
  mouse: boolean;
  mx: number;
  my: number;
  startD: number;
  affondo: Affondo;
}

type Phase = 'prestart' | 'ready' | 'run' | 'outcome' | 'replay' | 'pause';

const COUNTDOWN = 60; // secondi per entrare in gabbia
const NERV_TIME = 26; // secondi in gabbia perché un cavallo "medio" diventi del tutto nervoso

export class FinalScene implements Scene {
  readonly racing = true;
  private readonly me: Rione;
  private readonly rival: Rione;
  private readonly wins: Record<string, number>;
  private readonly proveWinners: RioneId[] = [];
  private prova = 1;
  private phase: Phase = 'ready';
  private phaseT = 0;
  private buttons: Button[] = [];
  private clock = 0;
  private readonly meRider: Rider;
  private readonly rivalRider: Rider;

  // stato della prova
  private t = 0;
  private d = 0;
  private o = 0;
  private latV = 0;
  private v = 0;
  private flags = 0;
  private dq = '';
  private aiArrive = 0;
  private aiHits = false;
  private aiShown = false;
  private myHitAt: number | null = null;
  private myShotDone = false;
  private aim: Aim | null = null;
  private outcome: { winner: RioneId | null; text: string } | null = null;
  private dustT = 0;
  private readonly camPos = new THREE.Vector3();
  private readonly camLook = new THREE.Vector3();
  private camInit = false;
  private msg = '';
  private msgT = 0;
  private popups: { x: number; z: number; t: number }[] = [];
  private innerWarn = 0;
  private readonly horse: HorseStats;
  private readonly rivalHorse: HorseStats;
  private stamina: Stamina;
  private readonly vmax: number;
  private readonly grip: number;
  // fotofinish: replay quando i due colpi arrivano quasi insieme
  private readonly rec = new Recorder<Frame>();
  private pendingEv = 0;
  private lastGdt = 0;
  private replay: Playback<Frame> | null = null;
  private replayFrom = 0;
  private replayTo = 0;
  private replayT = 0;
  private replaySaved: { t: number; d: number; o: number; v: number; latV: number; mx: number; mz: number; mh: number } | null = null;
  private replayDisks: boolean[] = [];
  private replayed = false;
  /** Il replay si guarda da due punti: 0 alle spalle del mio cavaliere, 1 dall'alto sui dischetti. */
  private replayPass = 0;
  private replayHit = 0;
  private readonly cond: Conditions;
  // partenza a tempo
  private startHeld = false;
  private startBonus = 0;
  // ---- prima del via: fuori dalla gabbia, conto alla rovescia, nervosismo
  private countdown = COUNTDOWN;
  private pre = { x: 0, z: 0, h: 0, v: 0 }; // il mio cavallo fuori dalla gabbia
  private inCage = false;
  private enterT = -1; // −1 = non sta entrando; altrimenti secondi dall'inizio dell'ingresso
  private enterDur = 1;
  private enterFrom = { x: 0, z: 0, h: 0 };
  private nerv = 0; // 0…1
  private holdT = 0; // secondi di ritardo alla partenza (cavallo impennato o ancora fuori)
  private late = false;
  private enterPath: CagePath | null = null; // percorso di ingresso (si entra da dietro)
  private rv = { x: 0, z: 0, h: 0, in: false, enterT: -1, enterDur: 2.4, path: null as CagePath | null, nerv: 0, early: false, enterAt: 10, react: 3, sinceMe: 0 };
  private rivalDelay = 0;
  private rivalReaches = false;
  private cageButtons: Button[] = [];
  // rischio in curva e fiato
  private slip = 0;
  private stumbleT = 0;
  private snortT = 0;
  // il rivale corre davvero: posizione campionata ogni 1/60 s, con le sue frenate in curva e i suoi errori
  private aiTable: number[] = [];
  private aiStep = 1 / 60;
  private aiMistakeT = -1;
  private aiMistakeSaid = false;
  /** Il rivale perde l'appoggio e cade nella sbandata (deciso all'inizio della prova). */
  private aiFalls = false;
  private aiFallen = false;
  // primo piano del colpo (secondi dall'impatto; −1 = nessuno)
  private impactT = -1;
  private impactHit = false;
  private camCut = false;

  /** practice = allenamento: a fine sfida si torna al menu e non conta nell'albo d'oro. */
  constructor(private readonly game: Game, me: RioneId, rival: RioneId, private readonly practice = false) {
    this.me = RIONI[me];
    this.rival = RIONI[rival];
    game.focusPlayer(me); // gioco in 2: se allo Scontro ci arriva uno solo, guida solo lui
    this.horse = horseOf(me);
    this.rivalHorse = horseOf(rival);
    this.stamina = new Stamina(this.horse);
    this.cond = game.tournament?.cond ?? CALM;
    const gf = groundFactor(this.cond);
    this.vmax = VMAX * this.horse.vmax * gf.vmax;
    this.grip = GRIP * this.horse.grip * this.horse.grip * gf.grip * gf.grip;
    this.wins = { [me]: 0, [rival]: 0 };
    this.meRider = acquireRider(this.me);
    this.rivalRider = acquireRider(this.rival);
    // il bersaglio è a destra: lancia di legno a destra, senza incrociare
    this.meRider.setLanceSide(1, 'legno');
    this.rivalRider.setLanceSide(1, 'legno');
    game.world.scene.add(this.meRider.root, this.rivalRider.root);
    this.placePeople();
    this.resetProva();
    game.warmUp(); // niente scatti a metà sfida
    game.sfx.drumroll();
  }

  /** Pausa: la prova si può ripetere finché non c'è un verdetto. */
  canRestart(): boolean {
    return !this.outcome && (this.phase === 'prestart' || this.phase === 'ready' || this.phase === 'run');
  }

  restart(): void {
    this.resetProva();
  }

  dispose(): void {
    releaseRider(this.meRider);
    releaseRider(this.rivalRider);
    this.game.world.highlight(null);
    for (const p of [this.judge, ...this.crew.flat()]) if (p) releasePerson(p);
    this.judge = null;
    this.crew = [];
    this.game.world.focus = null;
  }

  private resetProva(): void {
    const skill = this.game.tournament?.skill[this.rival.id] ?? 0.82;
    const w = this.game.world;
    w.setMode('final');
    w.closeGates();
    this.t = 0;
    this.d = 0;
    this.o = 0;
    this.latV = 0;
    this.v = 0;
    this.flags = 0;
    this.popups = [];
    this.dq = '';
    // il rivale tiene una media di circa 11 m/s sul percorso (più veloce se è bravo o se ha un cavallo veloce)
    const gfr = groundFactor(this.cond);
    const avg = clamp(gauss((11.2 + (skill - 0.82) * 6) * lapFactor(this.rivalHorse) * gfr.vmax, 0.35), 10, 13);
    this.aiArrive = (FINAL_PATH.targetD - PUNTA) / avg; // istante del contatto della sua punta
    this.simulateRival(skill);
    this.startHeld = false;
    this.startBonus = 0;
    this.slip = 0;
    this.stumbleT = 0;
    this.aiHits = Math.random() < 0.55 + 0.25 * skill + (1 - this.rivalHorse.calm) * 0.3;
    if (this.aiFalls) {
      // il rivale cadrà: non arriva al bersaglio
      this.aiHits = false;
      this.aiArrive = 1e9;
    }
    this.aiFallen = false;
    this.rivalRider.resetFall();
    this.impactT = -1;
    this.game.world.fxScale = 1;
    this.stamina = new Stamina(this.horse);
    this.rec.clear();
    this.rec.on = true;
    this.replayed = false;
    this.pendingEv = 0;
    this.aiShown = false;
    this.myHitAt = null;
    this.myShotDone = false;
    this.aim = null;
    this.outcome = null;
    this.phase = 'prestart';
    this.phaseT = 0;
    this.setupPrestart();
    this.placeAtCage();
    this.camHInit = false;
    this.camInit = false;
    this.meRider.aimLanceAt(null);
    this.meRider.resetFall();
    this.meRider.setReach(false);
    this.rivalRider.setReach(false);
    this.placeRiders(0);
  }

  private aiD(): number {
    return this.aiDAt(this.t);
  }

  private aiDAt(t: number): number {
    t -= this.rivalDelay; // il rivale nervoso (o in ritardo) parte dopo
    const tb = this.aiTable;
    if (!tb.length) return 0;
    const i = t / this.aiStep;
    const k = Math.floor(i);
    if (k >= tb.length - 1) return tb[tb.length - 1];
    if (k < 0) return 0;
    return tb[k] + (tb[k + 1] - tb[k]) * (i - k);
  }

  /** Velocità del rivale all'istante t (per le animazioni). */
  private aiSpeedAt(t: number): number {
    return Math.max(0, (this.aiDAt(t + 0.05) - this.aiDAt(t - 0.05)) / 0.1);
  }

  /**
   * Corsa del rivale: accelera, frena prima delle curve, a volte sbanda (più spesso se è meno bravo
   * o se la sabbia è pesante). Poi il tempo viene riscalato perché arrivi al bersaglio all'istante
   * previsto (aiArrive): la difficoltà resta quella tarata, ma il movimento è credibile.
   */
  private simulateRival(skill: number): void {
    const h = this.rivalHorse;
    const gf = groundFactor(this.cond);
    const grip = GRIP * h.grip * h.grip * gf.grip * gf.grip;
    const vtop = VMAX * h.vmax * gf.vmax * (0.88 + (skill - 0.72) * 0.4);
    const acc = ACC * h.acc * 0.85;
    const dt = 1 / 60;
    const mistakeChance = (1 - skill) * 0.9 + (this.cond.heavy ? 0.15 : 0);
    let mistakeD = Math.random() < mistakeChance ? 25 + Math.random() * (FINAL_PATH.targetD - 50) : -1;
    let mistakeT = -1;
    let d = 0;
    let v = 0;
    let t = 0;
    const tb: number[] = [0];
    let arrive = -1;
    while (d < FINAL_LEN - 0.5 && t < 60) {
      // velocità giusta qui e un po' più avanti (frena prima della curva)
      let vt = vtop;
      for (const ahead of [0, 6, 12]) {
        const q = finalPoint(d + ahead, 0, true);
        if (q.turn) vt = Math.min(vt, Math.sqrt(grip * q.r) * (0.94 + skill * 0.05));
      }
      if (mistakeD >= 0 && d >= mistakeD && finalPoint(d, 0, true).turn) {
        mistakeT = t;
        mistakeD = -1;
      }
      if (mistakeT >= 0 && t - mistakeT < 1.4) vt *= 0.68;
      if (v < vt) v = Math.min(vt, v + acc * (v < 0.8 * vtop ? h.start : 1) * dt);
      else v = Math.max(vt, v - 5.5 * dt);
      d += v * dt;
      t += dt;
      if (arrive < 0 && d >= FINAL_PATH.targetD - PUNTA) arrive = t; // la punta del rivale tocca il suo dischetto
      tb.push(Math.min(FINAL_LEN - 0.5, d));
    }
    // a volte la sbandata finisce a terra: più spesso con la sabbia pesante
    this.aiFalls = mistakeT >= 0 && Math.random() < 0.3 + (this.cond.heavy ? 0.1 : 0);
    if (this.aiFalls) {
      // dal momento della caduta il cavallo scivola per pochi metri e si ferma
      const k = Math.min(tb.length - 1, Math.round(mistakeT / dt));
      let vf = k > 0 ? (tb[k] - tb[k - 1]) / dt : 0;
      for (let i = k + 1; i < tb.length; i++) {
        vf = Math.max(0, vf - 20 * dt);
        tb[i] = tb[i - 1] + vf * dt;
      }
    }
    const scale = arrive > 0 ? this.aiArrive / arrive : 1;
    this.aiTable = tb;
    this.aiStep = dt * scale;
    this.aiMistakeT = mistakeT >= 0 ? mistakeT * scale : -1;
    this.aiMistakeSaid = false;
  }

  private holdStart = 0;
  // ---- movimento libero in corsa: posizione e direzione vere (il punto sul percorso si ricava da qui)
  private mx = 0;
  private mz = 0;
  private mh = 0;
  private yawRate = 0;
  private camHeading = 0;
  private camHInit = false;

  private static angDiff(a: number, b: number): number {
    return Math.atan2(Math.sin(a - b), Math.cos(a - b));
  }

  /** Il cavallo nella gabbia, pronto a partire lungo il percorso. */
  private placeAtCage(): void {
    const c = finalPoint(0, 0, false);
    this.mx = c.x;
    this.mz = c.z;
    this.mh = c.h;
    this.yawRate = 0;
  }
  private pauseT = 0;
  private bothInT = 0; // da quanto sono in gabbia tutti e due

  // ------------------------------------------------------------------ prima del via (gabbie)

  /** Posizione di partenza nella gabbia (mirror = rivale). */
  private cagePose(mirror: boolean): { x: number; z: number; h: number } {
    const p = finalPoint(0, 0, mirror);
    return { x: p.x, z: p.z, h: p.h };
  }

  /** Dove si aspetta fuori dalla gabbia: dietro e un po' di lato. */
  private outsidePose(mirror: boolean): { x: number; z: number; h: number } {
    const c = this.cagePose(mirror);
    const fx = Math.cos(c.h);
    const fz = Math.sin(c.h);
    // di fianco alla gabbia (lato esterno), girato verso l'ingresso: davanti si vede la gabbia
    const rx = -fz;
    const rz = fx;
    const x = c.x - fx * 2 + rx * 7;
    const z = c.z - fz * 2 + rz * 7;
    const ex = c.x - fx * 3.5 - x;
    const ez = c.z - fz * 3.5 - z;
    return { x, z, h: Math.atan2(ez, ex) };
  }

  private setupPrestart(): void {
    this.countdown = COUNTDOWN;
    this.bothInT = 0;
    const o = this.outsidePose(false);
    this.pre = { ...o, v: 0 };
    this.inCage = false;
    this.enterT = -1;
    this.nerv = 0;
    this.holdT = 0;
    this.late = false;
    this.rivalDelay = 0;
    const ro = this.outsidePose(true);
    const early = Math.random() < 0.35; // a volte il rivale entra presto (e si innervosisce)
    this.rv = {
      ...ro, in: false, enterT: -1, enterDur: 2.4, path: null, nerv: 0, early,
      enterAt: early ? 34 + Math.random() * 14 : 7 + Math.random() * 6, // secondi rimasti quando entra
      react: 2 + Math.random() * 3, // se entro io, lui mi segue dopo qualche secondo
      sinceMe: 0,
    };
    this.meRider.rear = 0;
    this.rivalRider.rear = 0;
    // a destra: a sinistra c'è il joystick sul telefono
    this.cageButtons = [{ x: W - 330, y: 292, w: 270, h: 56, label: 'Entra nella gabbia', primary: true, onClick: () => this.enterCage() }];
  }

  private enterCage(): void {
    if (this.inCage || this.enterT >= 0 || this.phase !== 'prestart') return;
    this.enterFrom = { x: this.pre.x, z: this.pre.z, h: this.pre.h };
    // si gira attorno alla gabbia e si entra camminando dall'accesso posteriore
    this.enterPath = new CagePath(this.enterFrom, this.cagePose(false));
    this.enterDur = this.enterPath.length / 1.7 + 0.2;
    this.enterT = 0;
    this.game.sfx.beep(false);
  }

  private updatePrestart(dt: number): void {
    this.countdown = Math.max(0, this.countdown - dt);
    const before = Math.ceil(this.countdown + dt);
    if (this.countdown <= 10 && Math.ceil(this.countdown) !== before) this.game.sfx.beep(false);
    // il mio cavallo: libero al passo/trotto finché non entra
    if (!this.inCage && this.enterT < 0) {
      const c = readControls();
      const p = this.pre;
      if (c.spur) p.v = Math.min(3.4, p.v + 2.5 * dt);
      else if (c.brake) p.v = Math.max(0, p.v - 4 * dt);
      else p.v = Math.max(0, p.v - 1.2 * dt);
      p.h += c.steer * 1.5 * dt;
      p.x += Math.cos(p.h) * p.v * dt;
      p.z += Math.sin(p.h) * p.v * dt;
      // non si allontana troppo dalla sua gabbia
      // le gabbie non si attraversano: si entra solo da dietro con "Entra nella gabbia"
      if (pushOutOfCages(p)) p.v *= 0.3;
      const cg = this.cagePose(false);
      const dx = p.x - cg.x;
      const dz = p.z - cg.z;
      const dist = Math.hypot(dx, dz);
      if (dist > 14) {
        p.x = cg.x + (dx / dist) * 14;
        p.z = cg.z + (dz / dist) * 14;
        p.v *= 0.5;
      }
      this.stamina.update(dt, false);
    }
    if (this.enterT >= 0) {
      this.enterT += dt;
      if (this.enterT >= this.enterDur) {
        this.enterT = -1;
        this.inCage = true;
        this.say('In gabbia: il cavallo aspetta il via');
        this.game.world.stalls[0]?.closeRear(); // la sbarra si chiude dietro: non si esce più
        this.crew[0]?.[1]?.pullBar();
        this.game.sfx.thud();
      }
    }
    // in gabbia il cavallo si innervosisce (più in fretta se è nervoso di carattere)
    if (this.inCage) this.nerv = Math.min(1, this.nerv + (dt * nervRate(this.horse)) / NERV_TIME);
    // il rivale
    const r = this.rv;
    if (this.inCage) r.sinceMe += dt;
    if (!r.in && r.enterT < 0 && (this.countdown <= r.enterAt || (!r.early && this.inCage && r.sinceMe >= r.react))) {
      const from = this.rivalPrePose() ?? { x: r.x, z: r.z, h: r.h };
      r.path = new CagePath(from, this.cagePose(true));
      r.enterDur = r.path.length / 1.7 + 0.2;
      r.enterT = 0;
    }
    if (r.enterT >= 0) {
      r.enterT += dt;
      if (r.enterT >= r.enterDur) {
        r.enterT = -1;
        r.in = true;
        this.game.world.stalls[1]?.closeRear();
        this.crew[1]?.[1]?.pullBar();
        if (!this.inCage) this.say(`${this.rival.name} è entrato in gabbia`);
      }
    }
    if (r.in) r.nerv = Math.min(1, r.nerv + (dt * nervRate(this.rivalHorse)) / NERV_TIME);
    // scalpitio in gabbia quando il cavallo è nervoso
    const fidget = (n: number, ph: number) => (n > 0.45 ? Math.max(0, Math.sin(this.clock * 2.6 + ph)) ** 10 * (n - 0.45) * 1.2 : 0);
    this.meRider.rear = this.inCage ? fidget(this.nerv, 0) : 0;
    this.rivalRider.rear = r.in ? fidget(r.nerv, 2) : 0;
    // spostandosi di lato, il cavallo nervoso urta le pareti della gabbia
    if (this.inCage) this.game.world.stalls[0]?.bump(Math.min(0.6, cageFidget(this.clock, this.nerv, 0.4).bump));
    if (r.in) this.game.world.stalls[1]?.bump(Math.min(0.6, cageFidget(this.clock, r.nerv, 2.1).bump));
    // quando scalpita urta la gabbia: la struttura trema e si sente il colpo
    for (const [i, k] of [[0, this.meRider.rear], [1, this.rivalRider.rear]] as const) {
      if (k > 0.05) this.game.world.stalls[i]?.bump(Math.min(1, k * 2));
      if (k > 0.25 && this.bumpCd[i] <= 0) {
        this.bumpCd[i] = 0.9;
        if (i === 0) this.game.sfx.thud();
      }
      this.bumpCd[i] -= dt;
    }
    // il giudice alza la bandiera quando almeno uno è in gabbia
    this.judge?.raiseFlag(this.inCage || r.in);
    // i cancelli si aprono quando sono dentro tutti e due, o allo scadere del tempo
    if (this.inCage && r.in) {
      this.bothInT += dt;
      if (this.bothInT > 1.2) this.openStart();
    } else if (this.countdown <= 0) {
      this.openStart();
    }
  }

  private judge: FieldPerson | null = null;
  private crew: FieldPerson[][] = []; // per rione: [maestro d'armi, collaboratore]
  private readonly bumpCd = [0, 0];

  /** Giudice al centro (lontano dalle traiettorie), maestro d'armi e collaboratore vicino alla gabbia del proprio rione. */
  private placePeople(): void {
    const w = this.game.world;
    // il punto del campo più lontano dai due percorsi, a 8–16 m dal centro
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
    this.judge.place(best.x, best.z, Math.atan2(-best.z, -best.x)); // guarda il centro
    w.scene.add(this.judge.root);
    this.crew = [];
    for (const [mirror, id] of [[false, this.me.id], [true, this.rival.id]] as const) {
      const c = finalPoint(0, 0, mirror);
      const fx = Math.cos(c.h);
      const fz = Math.sin(c.h);
      const rx = -fz;
      const rz = fx;
      const maestro = acquirePerson('maestro', id);
      maestro.place(c.x + fx * 0.2 - rx * 2.4, c.z + fz * 0.2 - rz * 2.4, c.h + Math.PI / 2); // a fianco, guarda la gabbia
      const collab = acquirePerson('collaboratore', id);
      collab.place(c.x - fx * 2.7 + rx * 1.4, c.z - fz * 2.7 + rz * 1.4, c.h + Math.PI * 0.75); // dietro, alla sbarra
      w.scene.add(maestro.root, collab.root);
      this.crew.push([maestro, collab]);
    }
  }

  /** Si aprono i cancelli: ritardi per nervosismo (impennata) o per chi è ancora fuori. */
  private openStart(): void {
    this.judge?.raiseFlag(false);
    this.phase = 'run';
    this.phaseT = 0;
    this.t = 0;
    this.game.world.openGates();
    this.game.sfx.beep(true);
    // io
    if (this.inCage) {
      // si parte da dove il cavallo si è spostato nella gabbia
      const fp = fidgetPose(this.cagePose(false), cageFidget(this.clock, this.nerv, 0.4));
      this.mx = fp.x;
      this.mz = fp.z;
      this.mh = fp.h;
      this.late = false;
      this.holdT = this.nerv > 0.35 ? ((this.nerv - 0.35) / 0.65) * 1.3 : 0;
      if (this.holdT > 0.15) this.say('Il cavallo si impenna: partenza in ritardo!');
      else {
        this.holdT = 0;
        this.startBonus = 0.7;
        this.say(this.nerv < 0.2 ? 'Cavallo calmo e pronto: VIA!' : 'VIA!');
      }
    } else {
      // ancora fuori: entra adesso, poi parte (in ritardo)
      this.late = true;
      if (this.enterT < 0) this.enterCage_late();
      this.holdT = Math.max(0.5, this.enterDur - Math.max(0, this.enterT)) + 0.3;
      this.say('Eri fuori dalla gabbia: parti in ritardo!');
    }
    this.holdStart = this.holdT;
    this.startNerv = this.inCage ? this.nerv : 0.3;
    // rivale
    const r = this.rv;
    this.rivalDelay = r.in ? (r.nerv > 0.35 ? ((r.nerv - 0.35) / 0.65) * 1.3 : 0) : 1.5;
    this.aiArrive += this.rivalDelay;
    this.rivalReaches = Math.random() < 0.5;
    if (this.aiHits && Math.random() < Math.max(0, r.nerv - 0.5) * 0.5) this.aiHits = false; // nervoso: mira peggiore
  }

  private enterCage_late(): void {
    this.enterFrom = { x: this.pre.x, z: this.pre.z, h: this.pre.h };
    this.enterPath = new CagePath(this.enterFrom, this.cagePose(false));
    this.enterDur = this.enterPath.length / 2.8 + 0.1; // in ritardo: si entra al trotto
    this.enterT = 0;
  }

  /** Posa del mio cavallo quando non è sul percorso (fuori, mentre entra o in gabbia prima del via). */
  private myPrePose(): { x: number; z: number; h: number; v: number } | null {
    const onPath = this.phase !== 'prestart' && !(this.late && this.holdT > 0 && this.enterT >= 0);
    if (onPath) return null;
    if (this.enterT >= 0 && this.enterPath) {
      return { ...this.enterPath.at(this.enterT / this.enterDur), v: this.enterPath.length / this.enterDur };
    }
    if (this.inCage) {
      // in gabbia non sta fermo: più è nervoso più si muove
      const f = cageFidget(this.clock, this.nerv, 0.4);
      return { ...fidgetPose(this.cagePose(false), f), v: f.v };
    }
    return { x: this.pre.x, z: this.pre.z, h: this.pre.h, v: this.pre.v };
  }

  private rivalPrePose(): { x: number; z: number; h: number; v: number } | null {
    if (this.phase !== 'prestart') return null;
    const r = this.rv;
    const c = this.cagePose(true);
    if (r.enterT >= 0 && r.path) return { ...r.path.at(r.enterT / r.enterDur), v: r.path.length / r.enterDur };
    if (r.in) {
      const f = cageFidget(this.clock, r.nerv, 2.1);
      return { ...fidgetPose(c, f), v: f.v };
    }
    // fuori: gira piano su sé stesso, al passo
    const a = this.clock * 0.25;
    return { x: r.x + Math.cos(a) * 1.2, z: r.z + Math.sin(a) * 1.2, h: a + Math.PI / 2, v: 1.2 };
  }

  private startNerv = 0;

  private say(m: string): void {
    this.msg = m;
    this.msgT = 0;
  }

  update(dt: number): void {
    this.clock += dt;
    this.phaseT += dt;
    this.msgT += dt;
    this.judge?.update(dt);
    for (const pair of this.crew) for (const p of pair) p.update(dt);
    for (const p of this.popups) p.t += dt;
    this.popups = this.popups.filter((p) => p.t < 1.4);

    if (this.phase === 'prestart') {
      this.updatePrestart(dt);
      this.placeRiders(dt);
      this.updateCamera(dt);
      return;
    }
    if (this.phase === 'ready') {
      const spur = readControls().spur;
      // falsa partenza: W prima che si aprano i cancelli
      if (spur && !this.startHeld && this.phaseT > 1.5 && this.phaseT < 3) {
        this.phaseT = 0;
        this.say('Falsa partenza! Aspetta che si aprano i cancelli');
        this.game.sfx.miss();
      }
      this.startHeld = spur;
      if (Math.floor(this.phaseT) !== Math.floor(this.phaseT - dt) && this.phaseT < 3) this.game.sfx.beep(false);
      if (this.phaseT >= 3) {
        this.phase = 'run';
        this.phaseT = 0;
        this.startBonus = 0.7;
        this.game.world.openGates();
        this.game.sfx.beep(true);
      }
      this.placeRiders(dt);
      this.updateCamera(dt);
      return;
    }
    if (this.phase === 'replay') {
      this.updateReplay(dt);
      return;
    }
    if (this.phase === 'run' && this.holdT > 0) {
      this.holdT = Math.max(0, this.holdT - dt);
      if (this.late && this.enterT >= 0) {
        // era ancora fuori: entra adesso, poi parte
        this.enterT += dt;
        if (this.enterT >= this.enterDur) {
          this.enterT = -1;
          this.inCage = true;
        }
      }
      this.v = 0;
      this.meRider.rear = this.late ? 0 : Math.max(0, Math.sin((this.holdT / Math.max(0.2, this.holdStart)) * Math.PI)) * 0.9;
      if (this.holdT === 0) {
        this.meRider.rear = 0;
        this.startBonus = 0.7;
        this.startHeld = false;
      }
    }
    if (this.startBonus > 0 && this.phase === 'run') {
      const spur = readControls().spur;
      if (spur && !this.startHeld) {
        const good = 0.7 - this.startBonus < 0.25;
        this.v = good ? 6 : 4.5;
        this.say(good ? 'Sgabbiata perfetta!' : 'Buona sgabbiata');
        rumble(good ? 0.8 : 0.5, 0.4, 220);
        this.startBonus = 0;
      } else {
        this.startBonus = Math.max(0, this.startBonus - dt);
      }
      this.startHeld = spur;
    }
    if (this.phase === 'run' && !this.aiMistakeSaid && this.aiMistakeT >= 0 && this.t - this.rivalDelay >= this.aiMistakeT) {
      this.aiMistakeSaid = true;
      if (this.aiFalls) {
        this.aiFallen = true;
        // le curve dello Scontro girano a destra: il cavallo scivola verso l'interno (la sua destra)
        this.rivalRider.fall(-1, this.aiSpeedAt(this.t - 0.1));
        this.game.sfx.thud();
        this.game.sfx.gasp(0.5);
        this.say(`${this.rival.name} è caduto! Colpisci il bersaglio per prendere il punto`);
      } else {
        this.say(`${this.rival.name} sbanda in curva!`);
      }
    }
    if (this.phase === 'run' || this.phase === 'outcome') {
      if (this.impactT >= 0 && this.impactT < IMPACT_DUR) this.impactT += dt;
      const gdt = (this.aim ? dt * (this.aim.reach && !this.aim.resolved ? SLOWMO_REACH : SLOWMO) : dt) * impactScale(this.impactT);
      this.game.world.fxScale = gdt / Math.max(1e-4, dt);
      this.game.world.highlight(this.aim && !this.aim.resolved ? this.game.world.finalDisks[0] : null);
      this.game.world.speedFx = this.phase === 'run' && !this.aim ? Math.max(0, Math.min(1, (this.v - 11) / 3)) : 0;
      this.lastGdt = gdt;
      this.t += gdt;
      this.movePlayer(gdt, this.phase === 'run' && !this.aim && this.holdT === 0);
      if (this.aim) {
        const a = this.aim;
        a.t += dt;
        if (!a.resolved) {
          // allungandosi il braccio è teso: il mirino trema molto di più
          const c = readControls();
          a.reach = c.reach;
          this.meRider.setReach(c.reach);
          a.wobble += ((a.reach ? 1.3 : 1) - a.wobble) * Math.min(1, dt * 6); // allungati si trema solo un po' di più
          // ritmo del galoppo e respiro trattenuto (W), come nelle altre prove
          a.feel.update(dt, c.spur, this.meRider.stridePhase, this.meRider.calmPhase);
          a.affondo.update(dt);
          this.lastTs = gdt / Math.max(1e-4, dt);
          // negli ultimi metri il braccio si assesta; l'affondo al momento giusto lo irrigidisce
          const m0 = a.feel.mul * this.horse.calm * diff().wobble * (1 + 0.5 * this.stamina.tired) * (1 + 0.5 * this.startNerv) * assesta(this.contatto(a) - this.d) * a.affondo.tremolio;
          const shake = a.reach ? 0.45 * Math.sin(a.t * 13) : 0;
          const oscX = 3.6 * a.wobble * m0 * Math.sin(a.w1 * a.t + a.p1) + 0.4 * a.feel.env * Math.sin(a.t * 5.3) + shake;
          const oscY = 2.7 * a.wobble * m0 * Math.sin(a.w2 * a.t + a.p2) + 1.2 * a.feel.bob * (1 - 0.5 * a.feel.focus) + shake * 0.7;
          a.kx = Math.max(-5, Math.min(5, a.kx + c.steer * dt * 4));
          const wind = windDrift(this.cond, this.clock, true);
          const m = mouseTargetCm(
            this.game.world.camera,
            this.game.world.finalDisks[0].getWorldPosition(new THREE.Vector3()),
            new THREE.Vector3(-Math.sin(DIAG), 0, Math.cos(DIAG)),
            RING_VIS / 100,
          );
          if (m) {
            // tasto destro: la lancia segue il mouse (allungati trema di più)
            if (!a.mouse) {
              a.mx = a.tipX - a.cx;
              a.my = a.tipY;
              a.mouse = true;
            }
            const k = Math.min(1, dt * MOUSE_FOLLOW);
            a.mx += (Math.max(-5, Math.min(5, m.x)) - a.mx) * k;
            a.my += (Math.max(-5, Math.min(5, m.y)) - a.my) * k;
            a.tipX = a.mx + a.cx + oscX * MOUSE_WOBBLE + wind;
            a.tipY = a.my + oscY * MOUSE_WOBBLE;
          } else {
            a.mouse = false;
            a.tipX = a.cx + a.kx + oscX + wind;
            a.tipY = oscY;
          }
          // la punta tocca il dischetto: il tempo scade e conta l'istante esatto del contatto
          if (!a.resolved && this.d >= this.contatto(a)) this.shoot(false);
        } else {
          a.resultT += dt;
          if (a.resultT > 1.1) {
            this.aim = null;
            this.meRider.aimLanceAt(null);
          }
        }
      }
      if (this.phase === 'run' && !this.aim && !this.myShotDone && !this.dq && this.d >= FINAL_PATH.targetD - REACH_WINDOW) this.startAim();
      if (!this.aiShown && this.t >= this.aiArrive) {
        this.aiShown = true;
        this.rivalRider.thrust();
        this.pendingEv |= EV_RIVAL_THRUST;
        if (!this.aiHits) {
          this.say(`${this.rival.name} manca il bersaglio!`);
          this.game.sfx.miss();
        }
      }
      this.checkOutcome();
      this.placeRiders(gdt);
      this.record();
      if (this.phase === 'outcome' && this.phaseT > 2.5 && !this.aim) {
        if (!this.replayed && this.wantsReplay()) this.startReplay();
        else if (this.phaseT > 2.7) this.toPause();
      }
    }
    this.updateCamera(dt);
  }

  private movePlayer(gdt: number, control: boolean): void {
    const c = control && !this.dq ? readControls() : { spur: false, brake: false, steer: 0 };
    this.stamina.update(gdt, control && c.spur && this.v > VCRUISE - 0.5);
    const vmax = this.vmax * (1 - 0.07 * this.stamina.tired) * (this.stumbleT > 0 ? 0.8 : 1);
    if (control && c.spur && this.stamina.tired > 0.3) {
      this.snortT -= gdt;
      if (this.snortT <= 0) {
        this.snortT = 2.4;
        this.game.sfx.snort();
      }
    }
    if (this.dq) {
      this.v = Math.max(0, this.v - (this.meRider.fallen ? 7 : 6) * gdt);
    } else if (control) {
      if (c.spur) this.v = Math.min(vmax, this.v + ACC * accelOf(this.horse, this.v, this.vmax) * (1 - 0.3 * this.stamina.tired) * gdt);
      else if (this.v > vmax) this.v = Math.max(vmax, this.v - 2.6 * gdt);
      else if (c.brake) this.v = Math.max(VBRAKE, this.v - 5 * gdt);
      else if (this.v > VCRUISE) this.v = Math.max(VCRUISE, this.v - 2.6 * gdt);
      else this.v = Math.min(VCRUISE, this.v + 2.2 * gdt);
      // il cavallo esperto si regola da solo prima delle curve strette: non entra più forte di quanto tenga
      let vSafe = Infinity;
      for (const ahead of [0, 5, 10]) {
        const q = finalPoint(this.d + ahead, 0, false);
        if (q.turn) vSafe = Math.min(vSafe, Math.sqrt(this.grip * 1.15 * Math.max(4, q.r)));
      }
      if (this.v > vSafe) this.v = Math.max(vSafe, this.v - 7 * gdt);
    } else if (this.myShotDone && !this.aim && this.d > FINAL_PATH.targetD) {
      // dopo il colpo si continua al galoppo fino al bersaglio, poi si rallenta
      this.v = Math.max(3, this.v - 4 * gdt);
    }
    // ---- sterzo libero: A/D (o il joystick) girano il cavallo; senza comandi segue da solo il percorso
    const here = finalProject(this.mx, this.mz, this.d);
    const speed = Math.max(0.5, Math.abs(this.v));
    const steer = Math.abs(c.steer) > 0.15 ? c.steer : 0; // zona morta
    const steering = steer !== 0;
    const maxYaw = Math.min(1.9, 0.6 + 8 / (Math.abs(this.v) + 2));
    let demand: number;
    let ff = 0;
    if (Math.abs(FinalScene.angDiff(here.h, this.mh)) < 1.2) {
      // le curve dello Scontro girano a destra (direzione che cresce); lo sterzo si somma all'aiuto
      ff = here.turn ? this.v / Math.max(4, here.r - here.off) : 0;
      // più un piccolo richiamo verso il centro della corsia (lì si arriva giusti al bersaglio)
      const center = steering ? 0 : Math.max(-0.25, Math.min(0.25, -here.off * 0.12));
      demand = ff + FinalScene.angDiff(here.h, this.mh) * (steering ? 1.2 : 2.2) + center + steer * maxYaw;
    } else {
      demand = steer * maxYaw;
    }
    if (this.dq && this.meRider.fallen) demand = 0;
    const needDemand = Math.abs(demand) * speed;
    const limit = this.grip * 1.05;
    let yaw = demand;
    if (needDemand > limit && this.v > 3) yaw = (Math.sign(demand) * limit) / speed; // si allarga
    this.yawRate += (yaw - this.yawRate) * Math.min(1, gdt * 8);
    this.mh += this.yawRate * gdt;
    this.mx += Math.cos(this.mh) * this.v * gdt;
    this.mz += Math.sin(this.mh) * this.v * gdt;
    let pr = finalProject(this.mx, this.mz, this.d);
    this.o = pr.off;
    this.latV = 0;
    const p = { turn: pr.turn, r: pr.r };
    const gapIn = LANE_HALF + 0.1 - this.o;
    this.innerWarn = p.turn && gapIn < 0.9 && gapIn > -1.5 ? Math.min(1, (0.9 - gapIn) / 0.5) : 0;
    if (!this.dq && this.v > 6) {
      const over = (steering ? needDemand : Math.abs(ff) * speed) / this.grip - 1.3;
      if (over > 0 && this.v > 10) this.slip += over * gdt * 2.5;
    }
    this.slip = Math.max(0, this.slip - gdt * 1.0);
    this.stumbleT = Math.max(0, this.stumbleT - gdt);
    if (this.slip > 1 && !this.dq) {
      this.slip = 0;
      if (this.stumbleT > 0) {
        this.dq = 'Caduta del cavaliere';
        this.game.sfx.thud();
        this.game.sfx.gasp(0.3);
        this.say('CADUTA! Il cavaliere è a terra');
        // il cavallo scivola verso l'interno della curva
        this.meRider.fall(this.yawRate >= 0 ? -1 : 1, this.v);
      } else {
        this.stumbleT = 3;
        this.v *= 0.72;
        this.say("Il cavallo perde l'appoggio! Rallenta");
        this.game.sfx.thud();
      }
    }
    // staccionata centrale (a destra) lungo la diagonale: non si attraversa
    const nearRail = Math.abs(pr.d - FINAL_PATH.targetD) < RAIL_HALF;
    if (nearRail && this.o > 1.1) {
      const q = finalPoint(pr.d, 1.1, false);
      this.mx = q.x;
      this.mz = q.z;
      this.mh += FinalScene.angDiff(pr.h, this.mh) * Math.min(1, gdt * 4);
      this.v = Math.max(Math.min(this.v, 5), this.v - 5 * gdt);
      pr = finalProject(this.mx, this.mz, this.d);
      this.o = pr.off;
    }
    if (!this.dq && this.phase === 'run') {
      const fc = this.game.world.flagContact('final', pr.d, this.mx, this.mz, Math.cos(this.mh), Math.sin(this.mh));
      if (fc?.kind === 'knock') {
        this.flags++;
        this.popups.push({ x: fc.x, z: fc.z, t: 0 });
        this.game.sfx.thud();
        this.game.world.kickDust(fc.x, fc.z, this.mh, 8);
        this.say(this.flags >= 2 ? 'Seconda bandierina: squalificato!' : 'Bandierina! Attento: un\'altra e sei squalificato');
        if (this.flags >= 2) this.dq = 'Due bandierine abbattute';
      } else if (fc?.kind === 'brush') {
        this.say('Sfiorata!');
      }
      if (Math.abs(this.o) > LANE_HALF + 0.5) this.dq = 'Zampe fuori corsia';
    }
    // avanzamento lungo il percorso (solo seguendolo: niente scorciatoie)
    if (Math.abs(pr.d - this.d) < 6) this.d = Math.min(FINAL_LEN - 0.5, pr.d);
  }

  private placeRiders(gdt: number): void {
    const mp = this.myPrePose();
    const rp = this.rivalPrePose();
    if (mp || rp) {
      if (mp) {
        this.meRider.setBank(0);
        this.meRider.setPose(mp.x, mp.z, mp.h);
        this.meRider.setLanceLower(0);
        this.meRider.update(gdt, mp.v);
      }
      if (rp) {
        this.rivalRider.setBank(0);
        this.rivalRider.setPose(rp.x, rp.z, rp.h);
        this.rivalRider.setLanceLower(0);
        this.rivalRider.update(gdt, rp.v);
      }
      // al passo, prima del via: zoccoli piano (e niente accumulo per dopo)
      for (let n = this.meRider.takeFootfalls(); n > 0; n--) this.game.sfx.hoof(0.05);
      this.rivalRider.takeFootfalls();
      if (mp && rp) return;
    }
    if (mp) {
      // io ancora fuori (in ritardo), il rivale già in corsa
      const q = finalPoint(this.aiD(), 0, true);
      const aiV = this.aiSpeedAt(this.t);
      this.rivalRider.setPose(q.x, q.z, q.h);
      this.rivalRider.update(gdt, aiV);
      this.rivalRider.takeFootfalls();
      return;
    }
    const p = { x: this.mx, z: this.mz, h: this.mh };
    // girando ci si inclina verso l'interno
    const wobble = this.stumbleT > 2 ? Math.sin(this.clock * 22) * 0.12 * (this.stumbleT - 2) : 0;
    this.meRider.setBank(Math.atan((this.yawRate * Math.abs(this.v)) / 9.81) * 0.7 + wobble);
    this.meRider.setPose(p.x, p.z, p.h);
    this.meRider.update(gdt, this.phase === 'ready' || this.holdT > 0 ? 0 : this.v);
    for (let n = this.meRider.takeFootfalls(); n > 0; n--) {
      this.game.sfx.hoof(0.08 + Math.min(1, this.v / 14) * 0.22);
      if (this.v > 1.5 && this.phase !== 'replay') this.game.world.hoofPrint(p.x, p.z, p.h);
    }
    // lance: alte in giro, giù negli ultimi 26 m prima del bersaglio
    const toT = FINAL_PATH.targetD - this.d;
    this.meRider.setLanceLower(!this.myShotDone && toT < 26 && toT > -1 ? 1 : 0);
    const rvTo = FINAL_PATH.targetD - this.aiD();
    this.rivalRider.setLanceLower(rvTo < 26 && rvTo > -1 ? 1 : 0);
    const aiV = this.phase === 'ready' ? 0 : this.aiSpeedAt(this.t);
    const q = finalPoint(this.aiD(), 0, true);
    // il rivale bravo a volte si allunga negli ultimi metri prima del bersaglio
    this.rivalRider.setReach(this.rivalReaches && rvTo < 9 && rvTo > -0.5);
    // il rivale nervoso si impenna prima di partire
    this.rivalRider.rear = this.t < this.rivalDelay ? Math.sin((this.t / Math.max(0.2, this.rivalDelay)) * Math.PI) * 0.9 : 0;
    this.rivalRider.setBank(q.turn && !this.aiFallen ? Math.atan((aiV * aiV) / Math.max(4, q.r) / 9.81) * 0.7 : 0);
    this.rivalRider.setPose(q.x, q.z, q.h);
    this.rivalRider.update(gdt, aiV);
    // zoccoli del rivale: più piano, e solo quando è vicino
    const near = Math.max(0, 1 - Math.hypot(q.x - p.x, q.z - p.z) / 40);
    for (let n = this.rivalRider.takeFootfalls(); n > 0; n--) {
      if (near > 0.05) this.game.sfx.hoof(0.18 * near);
      if (aiV > 1.5) this.game.world.hoofPrint(q.x, q.z, q.h);
    }
    this.dustT += gdt;
    if (this.dustT > 0.12 && this.phase !== 'ready') {
      this.dustT = 0;
      if (this.v > 7) this.game.world.kickDust(p.x, p.z, p.h, this.v);
      this.game.world.kickDust(q.x, q.z, q.h, aiV);
    }
  }

  private startAim(): void {
    const w1 = (2.0 * (this.v / 12) + 0.5) * 0.8;
    const shift = Math.sign(this.o) * Math.min(10, Math.max(0, Math.abs(this.o) - 0.4) * 6);
    this.aim = {
      t: 0, feel: new AimFeel(), kx: 0, w1, w2: w1 * 1.41, p1: Math.random() * 6.28, p2: Math.random() * 6.28, cx: shift,
      tipX: 0, tipY: 0, resolved: false, hit: false, resultText: '', resultT: 0, reach: false, wobble: 1, mouse: false, mx: 0, my: 0,
      startD: this.d, affondo: new Affondo(),
    };
    if (Math.abs(this.o) > 0.8) this.say(this.o > 0 ? 'Troppo stretto!' : 'Troppo largo!'); // la staccionata è a destra
  }

  /** Metri di corsa a cui la punta tocca il dischetto (allungandosi un po' prima). */
  private contatto(a: Aim): number {
    return FINAL_PATH.targetD - PUNTA - (a.reach ? ALLUNGO : 0);
  }

  private lastTs = 1;

  private mancano(a: Aim): number {
    return secondiAlContatto(this.contatto(a) - this.d, this.v, this.lastTs);
  }

  private nellaFinestra(a: Aim): boolean {
    return this.mancano(a) <= Affondo.finestra(a.reach ? 0.85 : 1);
  }

  private shoot(timeout: boolean): void {
    const a = this.aim!;
    const far = a.reach;
    a.resolved = true;
    this.myShotDone = true;
    // allungati la presa è più incerta
    const tol = DISK_CM / 2 - (a.reach ? 0.45 : 0.2) + diff().tol;
    a.hit = !timeout && Math.hypot(a.tipX, a.tipY) <= tol;
    const rr = Math.hypot(a.tipX, a.tipY) / (DISK_CM / 2);
    const how = rr < 0.3 ? 'CENTRO PERFETTO!' : rr < 0.75 ? 'COLPITO!' : 'COLPITO DI STRISCIO!';
    a.resultText = timeout ? 'Troppo tardi!' : a.hit ? (far ? 'COLPITO DI ALLUNGO!' : how) : rr < 1.35 ? 'Per un soffio!' : 'Mancato!';
    this.meRider.setReach(false);
    if (!timeout) {
      this.impactT = 0;
      this.impactHit = a.hit;
      this.camCut = true;
      this.meRider.thrust();
      this.pendingEv |= EV_THRUST;
    }
    if (a.hit) {
      // l'istante del contatto, non quello del fotogramma (che può averlo appena superato)
      this.myHitAt = this.t - Math.max(0, this.d - this.contatto(a)) / Math.max(1, this.v);
      this.game.sfx.hit();
      this.game.world.splinters(this.tipWorld(a), Math.cos(this.mh), Math.sin(this.mh), 10);
    } else {
      this.game.sfx.miss();
    }
  }

  private checkOutcome(): void {
    if (this.outcome) return;
    // dopo una caduta si aspetta che il cavallo si sia rialzato prima del verdetto
    if (this.meRider.fallen && this.meRider.fallTime < 4.5) return;
    const me = this.me.id;
    const rv = this.rival.id;
    const aiHitAt = this.aiHits ? this.aiArrive : null;
    let winner: RioneId | null | undefined;
    let msg = '';
    if (this.myHitAt !== null && aiHitAt !== null && Math.abs(this.myHitAt - aiHitAt) <= TIE_WINDOW) {
      winner = null;
      msg = 'Colpo contemporaneo: 0 a 0, la prova si ripete';
    } else if (this.myHitAt !== null && (aiHitAt === null || this.myHitAt < aiHitAt)) {
      winner = me;
      msg = `${this.me.name} colpisce per primo!`;
    } else if (aiHitAt !== null && this.t >= aiHitAt + TIE_WINDOW) {
      winner = rv;
      msg = this.dq ? `${this.dq}: prova a ${this.rival.name}` : `${this.rival.name} colpisce per primo!`;
    } else if (this.aiFallen && (this.myShotDone || this.dq)) {
      // il rivale è a terra, ma il punto va guadagnato colpendo: niente colpo, niente punto
      winner = null;
      msg = this.dq ? `${this.dq} e ${this.rival.name} a terra: 0 a 0, si ripete` : `${this.rival.name} a terra ma bersaglio mancato: 0 a 0, si ripete`;
    } else if (this.dq && aiHitAt === null && this.t >= this.aiArrive + 0.3) {
      // io fuori gara: il rivale deve comunque centrare il bersaglio per prendersi il punto
      winner = null;
      msg = `${this.dq}, ma ${this.rival.name} manca il bersaglio: 0 a 0, si ripete`;
    } else if (this.myShotDone && this.t >= this.aiArrive && aiHitAt === null) {
      winner = null;
      msg = 'Bersaglio mancato da entrambi: 0 a 0, si ripete';
    }
    if (winner === undefined) return;
    this.outcome = { winner, text: msg };
    const w = this.game.world;
    if (this.aim && !this.aim.resolved) {
      this.aim.resolved = true;
      this.aim.hit = false;
      this.aim.resultText = winner === rv ? 'Bersaglio negato!' : 'Pari!';
      this.myShotDone = true;
    }
    if (winner) {
      this.wins[winner]++;
      this.proveWinners.push(winner);
      // il meccanismo gira e ripiega il bersaglio dell'avversario
      w.spinMechanism(winner === me ? 1 : -1);
      w.finalDisks[winner === me ? 1 : 0].visible = false;
      (winner === me ? this.meRider : this.rivalRider).cheer();
      if (winner === me) {
        this.game.sfx.fanfare();
        w.cheerCrowd(1);
      } else {
        this.game.sfx.drumroll();
      }
    } else {
      w.spinMechanism(1);
    }
    this.phase = 'outcome';
    this.phaseT = 0;
  }

  /** Replay della prova: quando qualcuno ha preso il dischetto (o al fotofinish). */
  private wantsReplay(): boolean {
    if (!this.outcome || this.dq) return false;
    const decided = this.outcome.winner !== null;
    if (!decided && !this.isPhotoFinish()) return false;
    const decisive = decided && (this.wins[this.outcome.winner!] ?? 0) >= 2;
    return wantReplay(this.isPhotoFinish() || decisive);
  }

  /** Fotofinish: i due colpi a meno di 0,35 s l'uno dall'altro. */
  private isPhotoFinish(): boolean {
    return this.myHitAt !== null && this.aiHits && Math.abs(this.myHitAt - this.aiArrive) < 0.35;
  }

  private record(): void {
    if (!this.rec.on) return;
    const a = this.aim;
    // nel replay il mio colpo si vede quando la lancia arriva davvero al dischetto
    if (a && !a.resolved) this.lastTip = this.tipWorld(a);
    const mine = this.pendingEv & EV_THRUST;
    // il colpo ora avviene proprio al contatto: nel replay si vede subito, senza aspettare
    const held = mine !== 0 && false;
    this.rec.push({
      dt: this.lastGdt,
      ev: held ? this.pendingEv & ~EV_THRUST : this.pendingEv,
      t: this.t,
      mx: this.mx,
      mz: this.mz,
      mh: this.mh,
      d: this.d,
      o: this.o,
      latV: this.latV,
      v: this.v,
      tip: (a && !a.resolved) || held ? this.lastTip : null,
    });
    this.pendingEv = held ? EV_THRUST : 0;
    if (this.phase === 'outcome' && this.phaseT > 2.4) this.rec.on = false;
  }

  private lastTip: THREE.Vector3 | null = null;

  private startReplay(): void {
    this.replayed = true;
    const pb = new Playback(this.rec.frames);
    // i due colpi: il replay si stringe attorno a loro
    const tMe = pb.timeOf(EV_THRUST);
    const tRv = pb.timeOf(EV_RIVAL_THRUST);
    const times = [tMe, tRv].filter((x) => x >= 0);
    const first = times.length ? Math.min(...times) : pb.total - 0.6;
    const last = times.length ? Math.max(...times) : pb.total;
    this.replayHit = first;
    this.replayFrom = Math.max(0, first - 2.4);
    this.replayTo = Math.min(pb.total, last + 0.5);
    this.replayPass = 0;
    this.fermoT = 0;
    pb.seek(this.replayFrom);
    this.replay = pb;
    this.replayT = 0;
    this.replaySaved = { t: this.t, d: this.d, o: this.o, v: this.v, latV: this.latV, mx: this.mx, mz: this.mz, mh: this.mh };
    this.replayDisks = this.game.world.finalDisks.map((d) => d.visible);
    this.game.world.finalDisks.forEach((d) => (d.visible = true));
    this.phase = 'replay';
    this.camInit = false;
  }

  private fermoT = 0;

  /** Velocità: normale nella rincorsa, rallentatore spinto attorno ai colpi. */
  private replaySpeed(t: number): number {
    if (this.replayPass === 1) return 0.12;
    if (t < this.replayHit - 0.35) return 1;
    return 0.14;
  }

  private updateReplay(dt: number): void {
    const pb = this.replay!;
    this.replayT += dt;
    // finito il primo passaggio si rivede il colpo dall'alto
    if (this.replayPass === 0 && pb.t >= this.replayTo) {
      this.replayPass = 1;
      pb.seek(Math.max(this.replayFrom, this.replayHit - 0.45));
      this.game.world.finalDisks.forEach((d) => (d.visible = true));
      this.camInit = false;
    }
    // dall'alto, sul primo contatto il replay si ferma un attimo (fotofinish)
    if (this.replayPass === 1 && pb.t >= this.replayHit && this.fermoT < 0.9) this.fermoT += dt;
    const fermo = this.replayPass === 1 && pb.t >= this.replayHit && this.fermoT < 0.9;
    const hold = this.replayT < 0.4 || fermo;
    const step = hold ? 0 : dt * this.replaySpeed(pb.t);
    const ev = pb.advance(step);
    const { a, b, f } = pb.sample();
    this.t = lerp(a.t, b.t, f);
    this.mx = lerp(a.mx, b.mx, f);
    this.mz = lerp(a.mz, b.mz, f);
    this.mh = a.mh + FinalScene.angDiff(b.mh, a.mh) * f;
    this.yawRate = 0;
    this.d = lerp(a.d, b.d, f);
    this.o = lerp(a.o, b.o, f);
    this.v = lerp(a.v, b.v, f);
    this.latV = lerp(a.latV, b.latV, f);
    if (ev & EV_THRUST) {
      this.meRider.thrust();
      this.game.sfx.hit();
    }
    if (ev & EV_RIVAL_THRUST) this.rivalRider.thrust();
    const tip = a.tip && b.tip ? a.tip.clone().lerp(b.tip, f) : b.tip;
    this.meRider.aimLanceAt(tip);
    this.placeRiders(step);
    const cam = this.game.world.camera;
    const pos = new THREE.Vector3();
    const look = new THREE.Vector3();
    let fov = 46;
    if (this.replayPass === 0) {
      // alle spalle di chi ha preso il dischetto (io, oppure il rivale), un po' alta e di lato
      const rivalWon = this.outcome?.winner === this.rival.id;
      const q = rivalWon ? finalPoint(this.aiD(), 0, true) : { x: this.mx, z: this.mz, h: this.mh };
      const fx = Math.cos(q.h);
      const fz = Math.sin(q.h);
      const side = rivalWon ? -1 : 1;
      pos.set(q.x - fx * 5.5 + fz * 1.6 * side, 3.0, q.z - fz * 5.5 - fx * 1.6 * side);
      look.set(q.x + fx * 6, 1.4, q.z + fz * 6);
      fov = 50;
    } else {
      // dall'alto sulla staccionata centrale, dove ci sono i due dischetti: i due cavalieri ai due lati
      const nx = -Math.sin(DIAG);
      const nz = Math.cos(DIAG);
      pos.set(Math.cos(DIAG) * 7 + nx * 2.2, 6.5, Math.sin(DIAG) * 7 + nz * 2.2);
      look.set(-Math.cos(DIAG) * 1.5, 1.2, -Math.sin(DIAG) * 1.5);
    }
    const k = this.camInit ? 1 - Math.exp(-dt * 6) : 1;
    this.camInit = true;
    this.camPos.lerp(pos, k);
    this.camLook.lerp(look, k);
    cam.position.copy(this.camPos);
    cam.lookAt(this.camLook);
    cam.fov = fov;
    cam.updateProjectionMatrix();
    this.game.world.followShadow(this.replayPass === 0 ? this.mx : 0, this.replayPass === 0 ? this.mz : 0);
    this.game.world.focus = null;
    if (this.replayPass === 1 && (pb.t >= this.replayTo || pb.done)) this.endReplay();
  }

  private endReplay(): void {
    if (this.replaySaved) {
      Object.assign(this, this.replaySaved);
      this.replaySaved = null;
    }
    this.game.world.finalDisks.forEach((d, i) => (d.visible = this.replayDisks[i] ?? true));
    this.meRider.aimLanceAt(null);
    this.camInit = false;
    this.toPause();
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
          this.game.go(new EndScene(this.game, this.proveWinners, [this.me.id, this.rival.id], this.practice));
          return;
        }
        if (this.outcome?.winner) this.prova++;
        this.resetProva();
      },
    }];
  }

  private readonly eyeCam = new EyeCam();
  private readonly eyeBlend = new EyeBlend();

  /** Mira in soggettiva: la telecamera negli occhi del cavaliere. true = telecamera già sistemata. */
  private eyeCamera(dt: number): boolean {
    if (!this.aim || (this.phase !== 'run' && this.phase !== 'outcome') || getAimView() !== 'occhi') {
      this.eyeBlend.stop();
      return false;
    }
    const cam = this.game.world.camera;
    const pos = new THREE.Vector3();
    const look = new THREE.Vector3();
    const shake = this.impactHit && this.impactT >= 0 && this.impactT < 0.3 ? (0.3 - this.impactT) / 0.3 : 0;
    if (this.eyeBlend.t < 0) this.eyeCam.reset();
    const target = this.game.world.finalDisks[0].getWorldPosition(new THREE.Vector3());
    const e = this.eyeBlend.step(dt, this.camPos, this.camLook, cam.fov);
    const fov = this.eyeBlend.apply(e, pos, look, this.eyeCam.view(this.meRider, target, dt, pos, look, shake));
    this.camPos.copy(pos);
    this.camLook.copy(look);
    cam.position.copy(pos);
    cam.lookAt(look);
    cam.fov = fov;
    cam.updateProjectionMatrix();
    this.camInit = true;
    this.camCut = false;
    if (this.impactT >= IMPACT_DUR) this.impactT += dt;
    this.camHeading = this.mh;
    this.game.world.followShadow(this.mx, this.mz);
    this.game.world.focus = !this.aim.resolved ? pos.distanceTo(look) : null;
    return true;
  }

  private updateCamera(dt: number): void {
    const cam = this.game.world.camera;
    if (this.eyeCamera(dt)) return;
    if (!this.camHInit) {
      this.camHeading = this.mh;
      this.camHInit = true;
    }
    this.camHeading += FinalScene.angDiff(this.mh, this.camHeading) * Math.min(1, dt * 5);
    const p = { x: this.mx, z: this.mz, h: this.camHeading };
    const fx = Math.cos(p.h);
    const fz = Math.sin(p.h);
    const pos = new THREE.Vector3();
    const look = new THREE.Vector3();
    let fov = 58 + Math.max(0, this.v - 10) * 1.3;
    const mp = this.myPrePose();
    if (mp && !this.inCage) {
      // fuori dalla gabbia: alle spalle del cavallo, un po' alta per vedere la gabbia
      const hx = Math.cos(mp.h);
      const hz = Math.sin(mp.h);
      pos.set(mp.x - hx * 6, 3.6, mp.z - hz * 6);
      look.set(mp.x + hx * 4, 1.2, mp.z + hz * 4);
      fov = 55;
    } else if (this.phase === 'ready' || (this.phase === 'prestart' && this.inCage) || (this.phase === 'run' && this.holdT > 0)) {
      // dall'alto, dietro lo stallo: si vede il cavallo pronto e l'angolo verso cui sgabbierà
      pos.set(p.x - fx * 6, 4.6, p.z - fz * 6);
      look.set(p.x + fx * 7, 1.0, p.z + fz * 7);
      fov = 55;
    } else if (this.phase === 'pause' || (this.phase === 'outcome' && !this.aim)) {
      const a = this.clock * 0.15;
      pos.set(Math.cos(a) * 16, 6.5, Math.sin(a) * 16);
      look.set(0, 1.8, 0);
      fov = 50;
    } else if (this.aim && this.impactT >= 0 && this.impactT < IMPACT_DUR) {
      fov = impactView(this.game.world.finalDisks[0].getWorldPosition(new THREE.Vector3()), p, fx, fz, this.impactT, this.impactHit, pos, look);
    } else if (this.aim) {
      const target = this.game.world.finalDisks[0].getWorldPosition(new THREE.Vector3());
      // lancia a destra: telecamera sopra la spalla sinistra, zoom sul dischetto a destra; ci si avvicina man mano
      const prog = Math.max(0, Math.min(1, 1 - (FINAL_PATH.targetD - this.d) / REACH_WINDOW));
      const back = 3.2 - prog * 0.9;
      pos.set(p.x - fx * back + fz * 1.2, 3.35 - prog * 0.25, p.z - fz * back - fx * 1.2);
      look.copy(target);
      fov = 34 - prog * 5;
    } else {
      pos.set(p.x - fx * 5.2, 2.9, p.z - fz * 5.2);
      look.set(p.x + fx * 8, 1.6, p.z + fz * 8);
    }
    const back = this.impactT >= IMPACT_DUR && this.impactT < IMPACT_DUR + 1.2;
    const k = this.camInit && !this.camCut ? 1 - Math.exp(-dt * (back ? 2.6 : this.aim ? 6 : 4.5)) : 1;
    this.camInit = true;
    this.camCut = false;
    if (this.impactT >= IMPACT_DUR) this.impactT += dt;
    this.camPos.lerp(pos, k);
    this.camLook.lerp(look, k);
    cam.position.copy(this.camPos);
    cam.lookAt(this.camLook);
    cam.fov += (fov - cam.fov) * k;
    cam.updateProjectionMatrix();
    this.game.world.followShadow(p.x, p.z);
    // al rallentatore si mette a fuoco il bersaglio e lo sfondo si sfoca
    this.game.world.focus = this.aim && !this.aim.resolved ? cam.position.distanceTo(look) : null;
  }

  private tipWorld(a: Aim): THREE.Vector3 {
    const c = this.game.world.finalDisks[0].getWorldPosition(new THREE.Vector3());
    const cm = RING_VIS / 100;
    // il giocatore arriva lungo la diagonale: destra e avanti rispetto alla sua direzione
    const right = new THREE.Vector3(-Math.sin(DIAG), 0, Math.cos(DIAG));
    const fwd = new THREE.Vector3(Math.cos(DIAG), 0, Math.sin(DIAG));
    return c.addScaledVector(right, a.tipX * cm).add(new THREE.Vector3(0, -a.tipY * cm, 0)).addScaledVector(fwd, -0.05);
  }

  down(x: number, y: number): void {
    if (this.phase === 'prestart') {
      if (!this.inCage && this.enterT < 0) pressButtons(this.cageButtons, x, y);
      return;
    }
    if (this.phase === 'replay') {
      this.endReplay();
      return;
    }
    if (this.phase === 'pause') {
      pressButtons(this.buttons, x, y);
      return;
    }
    // il tasto è l'AFFONDO: conta solo nell'ultimo attimo prima del contatto
    if (this.aim && !this.aim.resolved && isShotTap(x, y)) {
      const ok = this.aim.affondo.premi(this.mancano(this.aim), this.aim.reach ? 0.85 : 1);
      if (ok === 'AFFONDO!') this.game.sfx.beep(true);
    }
  }

  up(): void {}

  get aiming(): boolean {
    return this.phase !== 'prestart' && !!this.aim && !this.aim.resolved;
  }

  // ---------------------------------------------------------------- disegno

  draw(g: CanvasRenderingContext2D): void {
    if (this.phase === 'run') drawEdgeWarning(g, 1, this.innerWarn, this.clock);
    {
      const cam = this.game.world.camera;
      const v = new THREE.Vector3();
      for (const p of this.popups) {
        v.set(p.x, 1.5, p.z).project(cam);
        if (v.z < 1) { const q = daTelecamera(v); drawPenaltyPopup(g, q.x, q.y, p.t); }
      }
    }
    if (this.phase === 'replay') {
      this.drawReplay(g);
      return;
    }
    if (this.aim) {
      if (!this.aim.resolved) this.meRider.aimLanceAt(this.tipWorld(this.aim));
      this.drawAim(g, this.aim);
    }
    this.drawHud(g);
    if (this.phase === 'prestart') this.drawPrestart(g);
    if (this.phase === 'run' && this.holdT > 0) {
      text(g, this.late ? 'In ritardo: stai entrando adesso!' : 'Il cavallo si impenna!', W / 2, 200, 30, { color: '#ff8a5b', align: 'center', weight: '700', shadow: true, font: SANS });
    }
    if (this.phase === 'ready') {
      const n = 3 - Math.floor(this.phaseT);
      text(g, `Scontro Diretto · Prova ${this.prova}`, W / 2, 170, 38, { color: COL.parchment, align: 'center', weight: 'bold', shadow: true });
      text(g, 'Fai la curva senza toccare le bandierine, poi colpisci il bersaglio prima di lui', W / 2, 204, 17, { color: '#fff', align: 'center', shadow: true, font: SANS });
      text(g, n > 0 ? String(n) : 'VIA!', W / 2, 300, 90, { color: COL.gold, align: 'center', baseline: 'middle', weight: 'bold', shadow: true });
    }
    if (this.msg && this.msgT < 2) {
      g.globalAlpha = Math.min(1, 2 - this.msgT);
      text(g, this.msg, W / 2, 150, 26, { color: '#ffd27a', align: 'center', weight: 'bold', shadow: true, font: SANS });
      g.globalAlpha = 1;
    }
    if (this.outcome && this.phase === 'outcome' && !this.aim) {
      const col = this.outcome.winner === this.me.id ? '#7dff8a' : this.outcome.winner ? '#ff8a8a' : '#ffffff';
      text(g, this.outcome.text, W / 2, 110, 30, { color: col, align: 'center', weight: 'bold', shadow: true, font: SANS });
    }
    if (this.phase === 'run') drawTouchControls(g, !!this.aim && !this.aim.resolved, true, !!this.aim && !this.aim.resolved && this.nellaFinestra(this.aim));
    // prima del via: joystick per muoversi fuori dalla gabbia
    if (this.phase === 'prestart' && !this.inCage && this.enterT < 0) drawTouchControls(g, false, false);
    if (this.phase === 'pause') {
      // si va avanti da soli dopo qualche secondo (tranne alla proclamazione)
      const over = Object.values(this.wins).some((v) => v >= 2);
      if (!this.game.paused) this.pauseT += 1 / 60;
      const b = this.buttons[0];
      if (b && !over) {
        const base = this.outcome?.winner === null ? 'Ripeti la prova' : 'Prossima prova';
        const left = Math.ceil(6 - this.pauseT);
        b.label = left > 0 ? `${base} (${left})` : base;
        if (this.pauseT >= 6) {
          this.pauseT = -999;
          b.onClick();
          return;
        }
      }
      this.drawPause(g);
    }
  }

  private drawReplay(g: CanvasRenderingContext2D): void {
    const pb = this.replay!;
    let footer: string | undefined;
    if (pb.t >= this.replayHit) {
      if (this.myHitAt !== null && this.aiHits) {
        const gap = Math.abs(this.myHitAt - this.aiArrive);
        const first = this.myHitAt < this.aiArrive ? this.me : this.rival;
        footer = gap <= TIE_WINDOW ? `Colpi insieme (${gap.toFixed(2).replace('.', ',')} s): 0 a 0` : `${first.name} prima di ${gap.toFixed(2).replace('.', ',')} s`;
      } else if (this.outcome?.winner) footer = `Prova a ${RIONI[this.outcome.winner].name}`;
    }
    // cronometro: l'istante del contatto di ciascuno, al centesimo
    if (pb.t >= this.replayHit) {
      const t = (x: number | null) => (x === null ? '—' : `${x.toFixed(2).replace('.', ',')} s`);
      const mio = this.myHitAt;
      const suo = this.aiHits ? this.aiArrive : null;
      footer = `${this.me.name} ${t(mio)}  ·  ${this.rival.name} ${t(suo)}`;
      // "PRIMO" sopra chi ha toccato per primo
      const w = this.outcome?.winner;
      if (w) {
        const rider = w === this.me.id ? this.meRider : this.rivalRider;
        const v = rider.root.getWorldPosition(new THREE.Vector3()).setY(3.2).project(this.game.world.camera);
        if (v.z < 1) {
          const q = daTelecamera(v);
          g.save();
          g.font = `800 ${Math.round(18 * 1.12)}px ${SANS}`;
          const tw = g.measureText('PRIMO').width + 24;
          g.fillStyle = 'rgba(14,13,12,0.9)';
          g.beginPath();
          g.roundRect(q.x - tw / 2, q.y - 16, tw, 28, 14);
          g.fill();
          g.strokeStyle = COL.gold;
          g.lineWidth = 1.5;
          g.stroke();
          g.restore();
          text(g, 'PRIMO', q.x, q.y - 1, 18, { color: COL.gold, align: 'center', baseline: 'middle', weight: '800', font: SANS, spacing: 2 });
        }
      }
    }
    const span = Math.max(0.01, this.replayTo - this.replayFrom);
    drawReplayCard(g, {
      title: this.isPhotoFinish() ? 'Fotofinish' : `Scontro Diretto · prova ${this.prova}`,
      view: this.replayPass === 0 ? `alle spalle di ${this.outcome?.winner === this.rival.id ? this.rival.name : this.me.name}` : "dall'alto",
      footer,
      progress: this.replayPass === 0 ? Math.min(1, (pb.t - this.replayFrom) / span) * 0.6 : 0.6 + 0.4 * Math.min(1, (pb.t - (this.replayHit - 0.45)) / Math.max(0.01, this.replayTo - this.replayHit + 0.45)),
      slow: this.replaySpeed(pb.t) < 0.2,
      t: this.replayT,
    });
  }

  private drawAim(g: CanvasRenderingContext2D, a: Aim): void {
    const gr = g.createRadialGradient(W / 2, H / 2, H * 0.35, W / 2, H / 2, H * 0.9);
    gr.addColorStop(0, 'rgba(0,0,0,0)');
    gr.addColorStop(1, 'rgba(0,0,0,0.45)');
    g.fillStyle = gr;
    pieno(g);
    const left = Math.max(0, FINAL_PATH.targetD - this.aiD());
    g.fillStyle = 'rgba(10,9,8,0.8)';
    g.beginPath();
    g.roundRect(W / 2 - 230, 54, 460, 34, 10);
    g.fill();
    text(g, this.aiShown ? 'Il bersaglio!' : `Il bersaglio! ${this.rival.name} a ${left.toFixed(0)} m`, W / 2, 72, 18, {
      color: COL.parchment, align: 'center', baseline: 'middle', weight: 'bold',
    });
    if (!a.resolved) {
      this.drawDistance(g);
      const p = this.tipWorld(a).project(this.game.world.camera);
      const { x, y } = daTelecamera(p);
      const calm = this.nellaFinestra(a);
      const resta = (this.contatto(a) - this.d) / Math.max(0.1, this.contatto(a) - a.startD);
      drawAnelloTempo(g, x, y, 30, resta, calm, a.affondo);
      drawScrittaAffondo(g, x, y, a.affondo);
      g.strokeStyle = '#fff';
      g.lineWidth = 2.5;
      g.beginPath();
      g.arc(x, y, 8 + 6 * a.feel.env * (1 - 0.4 * a.feel.focus), 0, Math.PI * 2);
      g.moveTo(x - 18, y);
      g.lineTo(x - 6, y);
      g.moveTo(x + 6, y);
      g.lineTo(x + 18, y);
      g.moveTo(x, y - 18);
      g.lineTo(x, y - 6);
      g.moveTo(x, y + 6);
      g.lineTo(x, y + 18);
      g.stroke();
      g.fillStyle = '#ff3b3b';
      g.beginPath();
      g.arc(x, y, 3, 0, Math.PI * 2);
      g.fill();
      drawAimLens(g, { kind: 'disk', sizeCm: DISK_CM, tipX: a.tipX, tipY: a.tipY, calm }, W - 92, 262, 70);
      g.globalAlpha = 0.75 + 0.25 * Math.sin(a.t * 9);
      text(g, input.touchUI ? 'Al contatto si colpisce da solo · AFFONDO all’ultimo · ALLUNGA: tocchi prima' : hint(a.mouse ? 'CLIC SINISTRO = affondo, all’ultimo attimo · E = allunga' : 'Al contatto si colpisce da solo · SPAZIO = affondo · E = allunga (tocchi prima, tremi di più)', '□ = affondo all’ultimo · R1 = allunga · L2 + levetta per mirare'), W / 2, H - 120, 20, { color: '#fff', align: 'center', baseline: 'middle', weight: 'bold', shadow: true, font: SANS });
      g.globalAlpha = 1;
      drawAimFeel(g, a.feel, W / 2, H - 154, input.touchUI, SANS);
    } else {
      text(g, a.resultText, W / 2, H / 2 + 80, 44, { color: a.hit ? '#7dff8a' : '#ff6b6b', align: 'center', baseline: 'middle', weight: 'bold', shadow: true, font: SANS });
    }
  }

  /** Chi è avanti: le due strade verso il bersaglio, con i due scudi. */
  private drawRaceBar(g: CanvasRenderingContext2D): void {
    const x0 = W / 2 - 150;
    const y0 = 62;
    const w = 300;
    g.save();
    g.fillStyle = 'rgba(10,9,8,0.7)';
    g.beginPath();
    g.roundRect(x0 - 8, y0 - 10, w + 16, 30, 8);
    g.fill();
    g.fillStyle = 'rgba(255,255,255,0.25)';
    g.fillRect(x0, y0 + 4, w, 3);
    g.fillStyle = COL.gold;
    g.fillRect(x0 + w - 2, y0 - 4, 4, 18);
    g.restore();
    const me = Math.min(1, this.d / FINAL_PATH.targetD);
    const rv = Math.min(1, this.aiD() / FINAL_PATH.targetD);
    drawShield(g, x0 + w * rv, y0 + 5, 18, this.rival);
    drawShield(g, x0 + w * me, y0 + 5, 18, this.me);
    const lead = (this.d - this.aiD()) / Math.max(1, this.v);
    const ahead = Math.abs(lead) < 0.15 ? 'Appaiati' : lead > 0 ? `${this.me.name} avanti` : `${this.rival.name} avanti`;
    text(g, ahead, W / 2, y0 + 34, 13, { color: '#fff', align: 'center', weight: 'bold', font: SANS, shadow: true });
  }

  /** Distanza dal bersaglio: gialla = solo allungandosi, verde = con la lancia normale. */
  private drawDistance(g: CanvasRenderingContext2D): void {
    const a = this.aim;
    if (!a) return;
    const x0 = W / 2 - 160;
    const y0 = 96;
    const w = 320;
    // quanto manca al contatto della punta; oro = l'ultimo attimo, quello dell'affondo
    const span = Math.max(1, this.contatto(a) - a.startD);
    const left = Math.max(0, this.contatto(a) - this.d);
    const px = (m: number) => x0 + w * (1 - Math.min(span, m) / span);
    const zona = Affondo.finestra(a.reach ? 0.85 : 1) * Math.max(1, this.v) * this.lastTs;
    const dentro = left <= zona;
    g.save();
    g.fillStyle = 'rgba(10,9,8,0.75)';
    g.beginPath();
    g.roundRect(x0 - 6, y0 - 6, w + 12, 24, 8);
    g.fill();
    g.fillStyle = 'rgba(255,255,255,0.18)';
    g.fillRect(x0, y0, w, 12);
    g.fillStyle = dentro ? COL.gold : 'rgba(226,184,74,0.5)';
    g.fillRect(px(zona), y0, x0 + w - px(zona), 12);
    const mx = px(left);
    g.fillStyle = '#fff';
    g.fillRect(mx - 1.5, y0 - 2, 3, 16);
    g.beginPath();
    g.moveTo(mx, y0 + 14);
    g.lineTo(mx - 6, y0 + 22);
    g.lineTo(mx + 6, y0 + 22);
    g.fill();
    g.restore();
    const label = dentro ? 'AFFONDO!' : a.reach ? 'ALLUNGATO' : `${left.toFixed(1)} m`;
    text(g, label, x0 + w + 14, y0 + 11, 14, { color: dentro ? COL.gold : a.reach ? '#ffd27a' : '#fff', weight: 'bold', font: SANS, shadow: true });
  }

  /** Conto alla rovescia, stato delle gabbie e nervosismo. */
  private drawPrestart(g: CanvasRenderingContext2D): void {
    const secs = Math.ceil(this.countdown);
    const urgent = this.countdown <= 10;
    g.save();
    g.fillStyle = 'rgba(8,7,6,0.75)';
    g.beginPath();
    g.roundRect(W / 2 - 110, 54, 220, 64, 10);
    g.fill();
    g.strokeStyle = urgent ? '#ff6b6b' : 'rgba(226,184,74,0.8)';
    g.lineWidth = 1.5;
    g.stroke();
    g.restore();
    text(g, `0:${String(secs).padStart(2, '0')}`, W / 2, 98, 40, { color: urgent ? '#ff7676' : COL.gold, align: 'center', weight: '700', font: SANS });
    text(g, `SCONTRO DIRETTO · PROVA ${this.prova}`, W / 2, 140, 15, { color: COL.parchment, align: 'center', weight: '700', font: SANS, spacing: 2, shadow: true });
    const me = this.inCage ? 'In gabbia' : this.enterT >= 0 ? 'Sta entrando…' : 'Fuori dalla gabbia';
    const rv = this.rv.in ? 'in gabbia' : this.rv.enterT >= 0 ? 'sta entrando' : 'fuori';
    text(g, `${this.me.name}: ${me}  ·  ${this.rival.name}: ${rv}`, W / 2, 166, 17, { color: '#fff', align: 'center', weight: '600', font: SANS, shadow: true });
    // barre del nervosismo
    const bar = (x: number, label: string, n: number, show: boolean) => {
      if (!show) return;
      g.fillStyle = 'rgba(8,7,6,0.7)';
      g.fillRect(x, 182, 200, 22);
      g.fillStyle = n > 0.6 ? '#e53935' : n > 0.35 ? '#f2c40c' : '#4caf50';
      g.fillRect(x + 4, 186, 192 * n, 14);
      text(g, `${label} · nervosismo`, x + 100, 198, 11, { color: '#fff', align: 'center', weight: '700', font: SANS, shadow: true });
    };
    bar(W / 2 - 210, this.me.name, this.nerv, this.inCage);
    bar(W / 2 + 10, this.rival.name, this.rv.nerv, this.rv.in);
    if (!this.inCage && this.enterT < 0) {
      for (const b of this.cageButtons) drawButton(g, b);
      text(g, 'Entra all\'ultimo: il cavallo resta calmo · si parte quando siete dentro tutti e due', W / 2, 488, 14, { color: '#fff', align: 'center', font: SANS, shadow: true });
      if (!input.touchUI) text(g, hint('W/A/D per muoverti · SPAZIO per entrare', 'Levetta e R2 per muoverti · ✕ per entrare nella gabbia'), W / 2, 508, 13, { color: COL.dim, align: 'center', font: SANS, shadow: true });
    }
  }

  private drawHud(g: CanvasRenderingContext2D): void {
    hudBar(g);
    text(g, `${this.practice ? 'Allenamento · ' : ''}Scontro Diretto · Prova ${this.prova}`, W / 2, 30, 18, { color: COL.gold, align: 'center', weight: 'bold' });
    drawShield(g, 24, 23, 26, this.me);
    text(g, `${this.me.name}  ${this.wins[this.me.id]}`, 46, 31, 22, { color: '#fff', weight: 'bold' });
    drawShield(g, W - 24, 23, 26, this.rival);
    text(g, `${this.wins[this.rival.id]}  ${this.rival.name}`, W - 46, 31, 22, { color: '#fff', weight: 'bold', align: 'right' });
    drawFlagCount(g, this.flags, 66, 76, `${this.flags}/2`);
    drawWind(g, this.cond, W - 150, 56, SANS);
    if (this.phase === 'run' && !this.aim) this.drawRaceBar(g);
    if (this.phase !== 'run') return;
    const gx = input.touchUI ? 380 : 20;
    g.fillStyle = 'rgba(10,9,8,0.75)';
    g.beginPath();
    g.roundRect(gx, 500, 200, 26, 8);
    g.fill();
    const turning = finalPoint(this.d, 0, false).turn;
    g.fillStyle = this.v > VTURN && turning ? '#e53935' : '#4caf50';
    g.fillRect(gx + 6, 506, 188 * Math.min(1, this.v / (VMAX * 1.06)), 14);
    text(g, `${Math.round(this.v * 3.6)} km/h`, gx + 100, 518, 12, { color: '#fff', align: 'center', weight: 'bold', font: SANS });
    const st = this.stamina.value;
    g.fillStyle = 'rgba(10,9,8,0.75)';
    g.beginPath();
    g.roundRect(gx, 476, 200, 20, 6);
    g.fill();
    g.fillStyle = st < 0.35 ? '#e53935' : st < 0.6 ? '#f2c40c' : '#4caf50';
    g.fillRect(gx + 6, 481, 188 * st, 10);
    text(g, st < 0.35 ? 'Fiato · STANCO' : `Fiato · ${this.horse.name}`, gx + 100, 490, 10, { color: '#fff', align: 'center', weight: 'bold', font: SANS, shadow: true });
    if (!input.touchUI) text(g, this.aim ? hint('Tasto destro mira · sinistro o SPAZIO colpisce · E per allungarti', 'L2 + levetta mira · □ colpisce · R1 per allungarti') : hint('W sprona · S frena · A/D sterza · al bersaglio: tasto destro mira, sinistro colpisce · E allunga', 'R2 sprona · ○ frena · levetta sterza · al bersaglio: L2 mira, □ colpisce · R1 allunga'), W / 2, 520, 15, { color: '#fff', align: 'center', weight: 'bold', shadow: true, font: SANS });
    if (this.dq && !this.outcome) text(g, this.dq + '!', W / 2, 230, 28, { color: '#ff6b6b', align: 'center', weight: 'bold', shadow: true, font: SANS });
    if (!this.aim && this.v > VTURN + 0.3 && finalPoint(this.d + 8, 0, false).turn) {
      g.globalAlpha = 0.65 + 0.35 * Math.sin(this.clock * 12);
      text(g, 'CURVA! Rallenta', W / 2, 120, 28, { color: '#ff4b4b', align: 'center', weight: 'bold', shadow: true, font: SANS });
      g.globalAlpha = 1;
    }
  }

  private drawPause(g: CanvasRenderingContext2D): void {
    parchment(g, 260, 120, 440, 340);
    const over = Object.values(this.wins).some((v) => v >= 2);
    text(g, over ? 'Lo Scontro Diretto è deciso!' : 'Breve pausa', W / 2, 168, 28, { align: 'center', weight: 'bold' });
    text(g, this.outcome?.text ?? '', W / 2, 200, 16, { align: 'center', font: SANS, color: COL.goldDark, maxWidth: 400 });
    drawShield(g, 360, 280, 70, this.me);
    drawShield(g, 600, 280, 70, this.rival);
    text(g, `${this.wins[this.me.id]} – ${this.wins[this.rival.id]}`, W / 2, 296, 54, { align: 'center', weight: 'bold' });
    text(g, this.me.name, 360, 348, 18, { align: 'center', weight: 'bold' });
    text(g, this.rival.name, 600, 348, 18, { align: 'center', weight: 'bold' });
    for (const b of this.buttons) drawButton(g, b);
  }
}
