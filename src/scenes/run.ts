// Una tornata in 3D con la telecamera alle spalle del cavaliere:
// Corsa degli Anelli (2 giri) o Corsa del Saracino (1 giro).
import * as THREE from 'three';
import { AimFeel, drawAimFeel } from '../aimfeel';
import { CALM, drawWind, groundFactor, windDrift, type Conditions } from '../conditions';
import { diff } from '../difficulty';
import { drawSaracinoDisk } from '../diskdraw';
import type { Game, Scene } from '../game';
import { Stamina, accelOf, horseBars, horseOf, type HorseStats } from '../horses';
import { EV_CHEER, EV_HIT, EV_RING, EV_THRUST, Playback, Recorder, lerp, wantReplay, type BaseFrame } from '../replay';
import { drawReplayCard } from '../replayui';
import { Affondo, PUNTA, assesta, drawAnelloTempo, drawScrittaAffondo, secondiAlContatto } from '../contatto';
import { hint } from '../gamepad';
import { drawTouchControls, input, isShotTap, readControls } from '../input';
import { RIONI, type Rione } from '../rioni';
import {
  ANELLI_DQ_TIME,
  ANELLI_STD_TIME,
  RING_SPECS,
  SARACINO_DQ_TIME,
  SARACINO_STD_TIME,
  saracinoPoints,
  scoreRun,
  type RioneId,
  type RunResult,
} from '../rules';
import { L, LANE_IN, R, RAIL_OUT, S_LINE, S_MOSSA, S_RINGS, S_SAR, distToCurve, stadiumPath, trackProject } from '../track';
import { MOUSE_FOLLOW, MOUSE_WOBBLE, mouseTargetCm } from '../three/mouseaim';
import { acquireRider, releaseRider, type Rider } from '../three/rider';
import { acquirePerson, releasePerson, type FieldPerson } from '../three/people';
import { drawAimLens } from '../aimlens';
import { IMPACT_DUR, impactScale, impactView } from '../three/impactcam';
import { EyeBlend, EyeCam, getAimView } from '../three/eyecam';
import { RING_OFFSET, RING_VIS, SAR_DISK_OFFSET, SAR_DISK_VIS, trackPos } from '../three/world';
import { COL, H, SANS, W, drawEdgeWarning, drawFlagCount, drawPenaltyPopup, hudBar, drawButton, drawShield, parchment, pressButtons, text, type Button, daTelecamera, pieno } from '../ui';

// valori del cavallo "medio": ogni rione li moltiplica per le caratteristiche del suo cavallo
const VMAX = 13.4; // due giri perfetti a tutto gas ≈ 34,5 s; una buona corsa vera 35–36 s (al Palio di solito 37)
const VCRUISE = 11; // senza spronare il cavallo galoppa comunque vivace
const VBRAKE = 5;
const VCURVE = 15; // velocità di riferimento per la curva: tenuta alta, a galoppo pieno la curva si prende
const ACC = 3.4;
const SHOT_ZONE = { ring: 7, saracino: 8 }; // metri prima del bersaglio da cui la lancia ci arriva
/**
 * Anelli sempre più difficili: le misure restano quelle del regolamento (7, 6, 5 cm), ma il primo
 * ha il mirino più fermo, una zona di colpo più lunga e un filo di tolleranza in più; il terzo il contrario.
 */
const RING_FEEL = [
  { wobble: 0.75, zone: 1.3, tol: 0.25 },
  { wobble: 1, zone: 1, tol: 0 },
  { wobble: 1.22, zone: 0.82, tol: -0.1 },
];
const ringFeel = (t: Target) => (t.kind === 'ring' ? RING_FEEL[t.ring] : RING_FEEL[1]);
const PRE_TIME = 30; // secondi per superare la linea della mossa: poi il cavallo è libero e il tempo parte comunque
const VTROT = 4.2; // prima della mossa: al massimo al trotto
/** Metri dalla linea della mossa alla linea del Saracino (la rincorsa). */
const RUNUP = ((((S_LINE - S_MOSSA) % L) + L) % L);
const DEC = 2.6;
const BRAKE = 5.5;
const REACH = 1.0; // quanto la lancia arriva di lato
const AIM_WINDOW = 15; // il rallentatore parte 15 m prima del bersaglio
const SLOWMO = 0.28;
const FLAG_O = LANE_IN - R; // le bandierine stanno sulla corda interna
const OUT_LIMIT = LANE_IN - R - 2.2; // quattro zampe fuori: squalifica
const RAIL_LIMIT = RAIL_OUT - R - 0.7;

interface Target {
  d: number;
  kind: 'ring' | 'saracino';
  ring: number;
  resolved: boolean;
}

interface Aim {
  target: Target;
  t: number;
  feel: AimFeel;
  kx: number; // spostamento della mira con A/D (cm)
  zone: number; // metri prima del bersaglio da cui si può colpire
  w1: number;
  w2: number;
  p1: number;
  p2: number;
  amp: number;
  cx: number;
  shift: number; // spostamento dovuto alla traiettoria
  mouse: boolean; // si sta mirando con il mouse (tasto destro)
  mx: number;
  my: number;
  tipX: number;
  tipY: number;
  resolved: boolean;
  hit: boolean;
  resultText: string;
  resultT: number;
  label: string;
  /** Metri di corsa a cui la punta tocca il bersaglio (lì il tempo scade) e quelli a cui è iniziata la mira. */
  contactD: number;
  startD: number;
  affondo: Affondo;
}

interface Frame extends BaseFrame {
  flags?: [number, number, number][]; // bandierine abbattute in questo fotogramma (indice, direzione)
  px: number;
  pz: number;
  hd: number;
  d: number;
  o: number;
  latV: number;
  v: number;
  tip: THREE.Vector3 | null;
  /** Anello toccato in questo fotogramma: indice, 0 preso / 1 caduto / 2 dondola, ampiezza, direzione. */
  ring?: [number, number, number, number, number];
}

/** Un momento da rivedere: il colpo e il tratto attorno (tempi di gioco della registrazione). */
interface Clip {
  kind: 'ring' | 'saracino';
  ring: number;
  hit: number;
  from: number;
  to: number;
  /** Quante angolazioni: 2 o 3. */
  passes: number;
}

interface Msg {
  text: string;
  color: string;
  t: number;
}

export class RunScene implements Scene {
  readonly racing = true;
  private phase: 'intro' | 'run' | 'aim' | 'done' | 'replay' | 'disk' = 'intro';
  private introT = 0;
  private d = -(RUNUP + 14); // si parte dietro la linea della mossa, in fondo al rettilineo
  // ---- movimento libero: posizione e direzione vere nel campo (la posizione sulla pista si ricava da qui)
  private px = 0;
  private pz = 0;
  private hd = 0;
  private yawRate = 0;
  private lineCrossed = false; // superata la linea del Saracino: da qui conta il percorso
  private mossaCrossed = false; // superata la linea della mossa (in curva): si può galoppare
  private prevRelM = -1; // posizione rispetto alla mossa al fotogramma prima
  private mossaWarnT = 0;
  private offCourseT = 0;
  private preT = 0; // secondi passati prima del via (partenza libera)
  private timeForced = false; // scaduti i 30 secondi: il tempo corre anche dietro la linea
  /** Prima del via: il cavallo è libero dietro la linea, il tempo non corre ancora. */
  private get preStart(): boolean {
    return this.d < 0 && !this.timeForced && this.phase !== 'done';
  }
  private o = 0; // spostamento laterale (+ verso l'esterno)
  private latV = 0;
  private v = 0;
  private time = 0;
  private finishTime: number | null = null;
  private flagsHit = 0;
  private readonly flagLog: string[] = []; // dove sono cadute ("1ª curva"…)
  private popups: { x: number; z: number; t: number }[] = [];
  private pendingFlags: [number, number, number][] = [];
  private curveNo = 0;
  private wasCurve = false;
  private innerWarn = 0; // 0…1: quanto si è vicini alle bandierine in curva
  private dq = '';
  private readonly targets: Target[];
  private readonly totalDist: number;
  private aim: Aim | null = null;
  private readonly rings = [false, false, false];
  private sarPoints = 0;
  private msgs: Msg[] = [];
  private result: RunResult | null = null;
  private buttons: Button[] = [];
  private readonly rione: Rione;
  private readonly rider: Rider;
  private clock = 0;
  private railT = 0;
  private dustT = 0;
  private readonly camPos = new THREE.Vector3();
  private readonly camLook = new THREE.Vector3();
  private camInit = false;
  private readonly horse: HorseStats;
  private readonly stamina: Stamina;
  private readonly vmax: number;
  private readonly vcurve: number;
  private readonly grip: number;
  // replay del colpo al Saracino
  private readonly rec = new Recorder<Frame>();
  private pendingEv = 0;
  private sarHit: { x: number; y: number } | null = null;
  private sarHitWorld: THREE.Vector3 | null = null;
  private replay: Playback<Frame> | null = null;
  private replayT = 0;
  /** Il colpo si rivede da più angolazioni: 0 dalla tribuna, 1 dal bersaglio, 2 dall'alto. */
  private replayPass = 0;
  private replayHit = 0;
  private clips: Clip[] = [];
  private clipIdx = 0;
  private clipT = 0; // secondi passati nel momento attuale (grafica)
  /** Dopo il traguardo c'è un replay da mostrare. */
  private replayWanted = false;
  private pendingRing: Frame['ring'] | null = null;
  private pendingReach = 0; // il colpo si vede nel replay quando la lancia arriva qui (metri di corsa)
  private replaySaved: { d: number; o: number; v: number; latV: number; px: number; pz: number; hd: number } | null = null;
  private doneT = 0;
  private replayed = false;
  // partenza a tempo
  private startHeld = false; // W era già premuto: per lo scatto serve una nuova pressione
  private startBonus = 0; // secondi dopo il VIA in cui la pressione vale ancora
  // rischio in curva
  private slip = 0;
  private stumbleT = 0;
  private fallen = false;
  private fallHeading = 0;
  // fiato e volata
  private snortT = 0;
  private tiredSaid = false;
  private sprint = false;
  private readonly cond: Conditions;

  constructor(
    private readonly game: Game,
    private readonly kind: 'anelli' | 'saracino',
    private readonly rioneId: RioneId,
    private readonly provaLabel: string,
    private readonly onDone: (r: RunResult) => void,
  ) {
    this.rione = RIONI[rioneId];
    game.focusPlayer(rioneId); // gioco in 2 a turno: guida solo chi è in sella
    this.horse = horseOf(rioneId);
    this.stamina = new Stamina(this.horse);
    this.cond = game.tournament?.cond ?? CALM;
    const gf = groundFactor(this.cond);
    this.vmax = VMAX * this.horse.vmax * gf.vmax;
    this.vcurve = VCURVE * this.horse.grip * gf.grip;
    this.grip = (this.vcurve * this.vcurve) / R; // oltre questa accelerazione laterale il cavallo si allarga
    const rel = (s: number) => (((s - S_LINE) % L) + L) % L;
    if (kind === 'anelli') {
      // Tutti e tre gli anelli al 1° giro: il 7 cm da solo, la curva, poi subito 6 e 5 cm.
      // Il 2° giro conta solo per il tempo.
      this.targets = [
        { d: rel(S_RINGS[0]), kind: 'ring', ring: 0, resolved: false },
        { d: rel(S_RINGS[1]), kind: 'ring', ring: 1, resolved: false },
        { d: rel(S_RINGS[2]), kind: 'ring', ring: 2, resolved: false },
      ];
      this.totalDist = 2 * L;
    } else {
      this.targets = [{ d: rel(S_SAR), kind: 'saracino', ring: -1, resolved: false }];
      this.totalDist = L;
    }
    const w = game.world;
    w.setMode('track');
    w.ringGroup.visible = kind === 'anelli';
    this.rider = acquireRider(this.rione);
    this.rider.setLanceSide(kind === 'anelli' ? 1 : -1);
    w.scene.add(this.rider.root);
    // in campo: giudice (nero), maestro d'armi e collaboratore del rione in gara, dentro la pista dopo la linea
    const spots: [FieldPerson, number, number][] = [
      [acquirePerson('giudice', null), S_LINE + 3, LANE_IN - R - 3.5],
      [acquirePerson('maestro', rioneId), S_LINE + 7, LANE_IN - R - 5],
      [acquirePerson('collaboratore', rioneId), S_LINE + 9, LANE_IN - R - 5.5],
    ];
    for (const [p, s, o] of spots) {
      const tp = trackPos(s, o);
      p.place(tp.x, tp.z, tp.h + Math.PI / 2); // guardano la pista
      w.scene.add(p.root);
      this.people.push(p);
    }
    w.markSaracino(null);
    w.resetSaracino();
    this.setFromTrack(this.d, 0);
    this.placeRider(0);
    game.warmUp(); // niente scatti a metà corsa
  }

  /** Pausa: si può ricominciare finché la tornata non è conclusa. */
  canRestart(): boolean {
    return this.phase === 'intro' || this.phase === 'run' || this.phase === 'aim';
  }

  restart(): void {
    this.dispose();
    this.game.go(new RunScene(this.game, this.kind, this.rioneId, this.provaLabel, this.onDone));
  }

  private readonly people: FieldPerson[] = [];

  dispose(): void {
    const w = this.game.world;
    for (const p of this.people) releasePerson(p);
    this.people.length = 0;
    releaseRider(this.rider);
    w.highlight(null);
    w.setGuide(null);
    w.focus = null;
  }

  /** Solo per le prove: parte già avanti nella tornata (es. ?prova=saracino&da=200). */
  skipTo(d: number): void {
    this.d = d;
    this.setFromTrack(d, 0);
    if (d >= 0) this.lineCrossed = true;
    this.mossaCrossed = true;
    for (const t of this.targets) if (t.d < d) t.resolved = true;
    this.placeRider(0);
  }

  private get std(): number {
    return this.kind === 'anelli' ? ANELLI_STD_TIME : SARACINO_STD_TIME;
  }

  private sAt(d: number): number {
    return S_LINE + d;
  }

  private nextTarget(): Target | undefined {
    return this.targets.find((t) => !t.resolved);
  }

  /** Mette il cavallo sulla pista a distanza d dalla linea, spostato di o, rivolto nel senso di marcia. */
  private setFromTrack(d: number, o: number): void {
    const p = trackPos(this.sAt(d), o);
    this.px = p.x;
    this.pz = p.z;
    this.hd = p.h;
    this.o = o;
  }

  /** Differenza tra due direzioni, tra −π e π. */
  private static angDiff(a: number, b: number): number {
    return Math.atan2(Math.sin(a - b), Math.cos(a - b));
  }

  /** Posizione ideale (laterale) per arrivare con la lancia sul bersaglio. */
  private idealOffset(t: Target): number {
    return t.kind === 'ring' ? RING_OFFSET - REACH : SAR_DISK_OFFSET + REACH;
  }

  // ---------------------------------------------------------------- logica

  update(dt: number): void {
    this.clock += dt;
    for (const p of this.people) p.update(dt);
    // il giudice tiene alta la bandiera finché non si parte
    this.people[0]?.raiseFlag(this.preStart);
    for (const m of this.msgs) m.t += dt;
    for (const p of this.popups) p.t += dt;
    this.popups = this.popups.filter((p) => p.t < 1.4);
    this.msgs = this.msgs.filter((m) => m.t < 1.8);

    if (this.phase === 'intro') {
      // partenza libera: il cavallo è fermo dietro la linea e si muove come vuoi; il tempo parte alla linea
      this.phase = 'run';
      this.v = 0;
      this.preT = 0;
    }
    if (this.preStart && this.phase === 'run') {
      const before = Math.ceil(PRE_TIME - this.preT);
      this.preT += dt;
      const left = PRE_TIME - this.preT;
      if (left <= 5 && Math.ceil(left) !== before) this.game.sfx.beep(false);
      if (left <= 0) {
        this.timeForced = true;
        this.mossaCrossed = true;
        this.say('30 secondi scaduti: il tempo parte!', '#ff8a5b');
        this.game.sfx.beep(true);
      }
    }

    // scatto: chi preme W appena dopo il VIA parte più forte
    if (this.startBonus > 0) {
      const spur = readControls().spur;
      if (spur && !this.startHeld) {
        const late = 0.7 - this.startBonus;
        if (late < 0.25) {
          this.v = 10;
          this.say('Partenza perfetta!', '#7dff8a');
        } else {
          this.v = 8.5;
          this.say('Buona partenza', '#ffffff');
        }
        this.startBonus = 0;
      } else {
        this.startBonus = Math.max(0, this.startBonus - dt);
      }
      this.startHeld = spur;
    }

    if (this.phase === 'replay') {
      this.updateReplay(dt);
      return;
    }

    // bersaglio in risalto mentre si mira
    {
      const a = this.aim;
      const w = this.game.world;
      w.highlight(a && !a.resolved ? (a.target.kind === 'ring' ? w.rings[a.target.ring] : w.saracinoDisk) : null);
    }
    // scia di velocità solo a galoppo pieno, mai mentre si mira
    this.game.world.speedFx = this.phase === 'run' ? Math.max(0, Math.min(1, (this.v - 11.5) / 3)) : 0;
    if (this.phase === 'run') {
      this.game.world.fxScale = 1;
      this.advance(dt, true);
      const next = this.nextTarget();
      if (next && !this.dq && this.d >= next.d - AIM_WINDOW) this.startAim(next);
    } else if (this.phase === 'aim' && this.aim) {
      const a = this.aim;
      a.t += dt;
      // al Saracino il rallentatore è più marcato
      if (this.impactT >= 0 && this.impactT < IMPACT_DUR) this.impactT += dt;
      const ts = (a.target.kind === 'saracino' ? SLOWMO * 0.75 : SLOWMO) * impactScale(this.impactT);
      this.game.world.fxScale = ts;
      this.advance(dt * ts, false);
      if (!a.resolved) {
        // il mirino segue il ritmo del galoppo; W trattiene il respiro
        const c = readControls();
        a.feel.update(dt, c.spur, this.rider.stridePhase, this.rider.calmPhase);
        a.affondo.update(dt);
        this.lastTs = ts;
        // negli ultimi metri il braccio si assesta; l'affondo al momento giusto lo irrigidisce
        const m0 = a.feel.mul * this.horse.calm * diff().wobble * (1 + 0.5 * this.stamina.tired) * assesta(a.contactD - this.d) * a.affondo.tremolio;
        const oscX = a.amp * m0 * Math.sin(a.w1 * a.t + a.p1) + 0.5 * a.feel.env * Math.sin(a.t * 5.3);
        const oscY = a.amp * 0.72 * m0 * Math.sin(a.w2 * a.t + a.p2) + a.amp * 0.4 * a.feel.bob * (1 - 0.5 * a.feel.focus);
        // A/D spostano la lancia di lato (con la tastiera e i tasti ◀ ▶ del telefono)
        const lim = a.target.kind === 'ring' ? 5 : 16;
        a.kx = Math.max(-lim, Math.min(lim, a.kx + c.steer * dt * (a.target.kind === 'ring' ? 4 : 10)));
        const wind = windDrift(this.cond, this.clock, a.target.kind === 'ring');
        const m = this.mouseCm(a);
        if (m) {
          // tasto destro: la lancia segue il mouse, con un po' di ritardo e il tremolio del galoppo
          if (!a.mouse) {
            a.mx = a.tipX - a.shift;
            a.my = a.tipY;
            a.mouse = true;
          }
          const k = Math.min(1, dt * MOUSE_FOLLOW);
          // il braccio arriva fino a un certo punto: la traiettoria sbagliata non si recupera del tutto col mouse
          a.mx += (Math.max(-lim, Math.min(lim, m.x)) - a.mx) * k;
          a.my += (Math.max(-lim, Math.min(lim, m.y)) - a.my) * k;
          a.tipX = a.mx + a.shift + oscX * MOUSE_WOBBLE + wind;
          a.tipY = a.my + oscY * MOUSE_WOBBLE;
        } else {
          a.mouse = false;
          a.tipX = a.cx + a.kx + oscX + wind;
          a.tipY = oscY;
        }
        // la punta arriva al bersaglio: il tempo è scaduto, il colpo si decide qui
        if (!a.resolved && this.d >= a.contactD) this.resolveShot(false);
      } else {
        a.resultT += dt;
        if (a.resultT > 1.1) {
          this.aim = null;
          this.phase = 'run';
          this.rider.aimLanceAt(null);
        }
      }
    } else if (this.phase === 'done' || this.phase === 'disk') {
      this.game.world.fxScale = 1;
      this.doneT += dt;
      this.v = Math.max(0, this.v - 5 * dt);
      this.advance(dt, false);
      // dopo il traguardo: replay del colpo al Saracino
      if (this.phase === 'done' && this.replayWanted && !this.replayed && this.doneT > 1.4) this.startReplay();
    }
    this.record(dt);
    if (this.finishTime === null && this.d >= this.totalDist) {
      this.finishTime = this.time - (this.d - this.totalDist) / Math.max(1, this.v);
      this.time = this.finishTime;
    }
    if ((this.finishTime !== null || this.dq) && this.phase === 'run') this.finish();
    this.updateCamera(dt);
  }

  private lastGdt = 0;
  // primo piano del colpo (secondi dall'impatto; −1 = nessuno)
  private impactT = -1;
  private impactHit = false;
  private camCut = false;

  private advance(gdt: number, control: boolean): void {
    this.lastGdt = gdt;
    const c = control ? readControls() : { spur: false, brake: false, steer: 0 };
    // fiato: spronare lo consuma, da stanco il cavallo perde un po' di velocità
    // volata: nel rettilineo finale si può spingere oltre, ma il fiato va via il doppio più in fretta
    this.sprint = control && this.d > this.totalDist - (this.kind === 'anelli' ? 90 : 70) && this.d < this.totalDist && this.stamina.value > 0.12;
    // la rincorsa dalla mossa al Saracino stanca poco (un terzo)
    if (this.phase !== 'done') this.stamina.update(gdt, control && c.spur && this.v > VCRUISE - 0.5, this.sprint ? 2 : this.lineCrossed ? 1 : 0.33);
    const vmax = this.vmax * (1 - 0.07 * this.stamina.tired) * (this.sprint ? 1.06 * this.horse.sprint : 1) * (this.fallen ? 0 : 1) * (this.stumbleT > 0 ? 0.8 : 1);
    if (control && c.spur && this.stamina.tired > 0.3) {
      this.snortT -= gdt;
      if (this.snortT <= 0) {
        this.snortT = 2.4;
        this.game.sfx.snort();
        if (!this.tiredSaid) {
          this.tiredSaid = true;
          this.say('Il cavallo è stanco: fallo rifiatare', '#ffb36b');
        }
      }
    }
    if (control) {
      if (!this.mossaCrossed && !this.timeForced) {
        // prima della linea della mossa: libero ovunque, ma al massimo al trotto (S per indietreggiare)
        if (c.spur) this.v = Math.min(VTROT, this.v + 3 * gdt);
        else if (c.brake) this.v = Math.max(-1.6, this.v - 4 * gdt);
        else this.v = this.v > 0 ? Math.max(0, this.v - 3 * gdt) : Math.min(0, this.v + 3 * gdt);
        if (c.spur && this.mossaWarnT <= 0) {
          this.mossaWarnT = 4;
          this.say('Al trotto fino alla linea della mossa', '#ffd27a');
        }
      } else if (this.preStart && !c.spur) {
        // dietro la linea: senza W il cavallo si ferma; con S indietreggia al passo per prendere la rincorsa
        if (c.brake) this.v = Math.max(-1.6, this.v - 4 * gdt);
        else this.v = this.v > 0 ? Math.max(0, this.v - 3 * gdt) : Math.min(0, this.v + 3 * gdt);
      } else if (c.spur) this.v = Math.min(vmax, this.v + ACC * accelOf(this.horse, this.v, this.vmax) * (1 - 0.3 * this.stamina.tired) * gdt);
      else if (this.v > vmax) this.v = Math.max(vmax, this.v - DEC * gdt);
      else if (c.brake) this.v = Math.max(VBRAKE, this.v - BRAKE * gdt);
      else if (this.v > VCRUISE) this.v = Math.max(VCRUISE, this.v - DEC * gdt);
      else this.v = Math.min(VCRUISE, this.v + 2 * gdt);
    }
    // ---- sterzo libero: A/D (o il joystick) fanno girare il cavallo; senza comandi in gara segue la pista da solo
    const here = trackProject(this.px, this.pz);
    const racing = this.lineCrossed && this.phase !== 'done';
    const r0 = R + here.offset;
    let demand: number;
    let assistFf = 0;
    // zona morta: i piccoli movimenti del pollice non contano
    const steer = Math.abs(c.steer) > 0.15 ? c.steer : 0;
    const steering = steer !== 0;
    // a galoppo pieno si gira in modo più ampio e progressivo
    const maxYaw = Math.min(1.9, 0.6 + 8 / (Math.abs(this.v) + 2));
    // l'aiuto in curva c'è dalla mossa in poi (prima il cavallo è libero)
    const aligned = Math.abs(RunScene.angDiff(here.heading, this.hd));
    const assisted =
      ((racing || this.mossaCrossed || this.phase === 'aim' || this.phase === 'done') && aligned < 1.2) ||
      // prima della mossa: se vai nel verso della pista e non sterzi, il cavallo segue la curva da solo
      (!steering && this.v > 0.5 && aligned < 0.6 && here.offset > OUT_LIMIT && here.offset < RAIL_LIMIT);
    if (assisted) {
      // aiuto: il cavallo prende la curva da solo e si rimette nel verso della pista; lo sterzo si somma
      const ff = here.curve ? -this.v / Math.max(6, r0) : 0;
      assistFf = ff;
      demand = ff + RunScene.angDiff(here.heading, this.hd) * (steering ? 1.2 : 2.2) + steer * maxYaw;
    } else {
      demand = steer * maxYaw;
    }
    if (this.fallen) demand = 0;
    // in curva serve "aderenza": oltre il limite il cavallo non gira abbastanza (si allarga)
    const speed = Math.max(0.5, Math.abs(this.v));
    const needDemand = Math.abs(demand) * speed;
    const limit = this.grip * 1.05;
    let yaw = demand;
    if (needDemand > limit && this.v > 3) yaw = (Math.sign(demand) * limit) / speed;
    this.yawRate += (yaw - this.yawRate) * Math.min(1, gdt * 8);
    this.hd += this.yawRate * gdt;
    this.px += Math.cos(this.hd) * this.v * gdt;
    this.pz += Math.sin(this.hd) * this.v * gdt;
    if (this.phase !== 'done' && this.v > 6) {
      // troppo forte in curva: il cavallo perde l'appoggio; se insisti, il cavaliere cade
      // conta quanto si chiede alla curva: sterzando, la richiesta del giocatore; con l'aiuto, la curva stessa
      // perde l'appoggio solo se si esagera davvero (e a lungo)
      const over = (steering ? needDemand : Math.abs(assistFf) * speed) / this.grip - 1.3;
      if (over > 0 && !this.fallen && this.v > 10) this.slip += over * gdt * 2.5;
    }

    // ---- dove si è sulla pista
    let pr = trackProject(this.px, this.pz);
    // staccionata esterna: non si attraversa
    if (pr.offset > RAIL_LIMIT) {
      const q = trackPos(pr.s, RAIL_LIMIT);
      this.px = q.x;
      this.pz = q.z;
      this.hd += RunScene.angDiff(pr.heading, this.hd) * Math.min(1, gdt * 4);
      this.v = Math.max(Math.min(this.v, 6), this.v - 6 * gdt);
      this.railT += gdt;
      if (this.railT > 0.3) {
        this.say('Staccionata!', '#ffb36b');
        this.railT = -1.5;
      }
      pr = trackProject(this.px, this.pz);
    } else {
      this.railT = Math.min(this.railT, 0);
    }
    this.o = pr.offset;
    this.latV = 0;
    const s = pr.s;
    const p = { x: this.px, z: this.pz, h: this.hd, curve: pr.curve };

    this.slip = Math.max(0, this.slip - gdt * 1.0);
    this.stumbleT = Math.max(0, this.stumbleT - gdt);
    if (this.slip > 1 && !this.fallen && !this.dq) {
      this.slip = 0;
      if (this.stumbleT > 0) {
        this.fallen = true;
        this.dq = 'Caduta del cavaliere';
        this.say('CADUTA! Il cavaliere è a terra', '#ff4b4b');
        this.game.sfx.thud();
        this.game.sfx.gasp(0.3);
        // il cavallo scivola giù verso l'interno della curva (la sua sinistra se gira a sinistra)
        this.fallHeading = this.hd;
        this.rider.fall(this.yawRate <= 0 ? 1 : -1, this.v);
      } else {
        this.stumbleT = 3;
        this.v *= 0.72;
        this.say('Il cavallo perde l\'appoggio! Rallenta', '#ff8a5b');
        this.game.sfx.thud();
      }
    }
    if (this.fallen) this.v = Math.max(0, this.v - 7 * gdt); // il cavallo a terra scivola per qualche metro
    if (p.curve && !this.wasCurve && this.d > 0) this.curveNo++;
    this.wasCurve = p.curve;
    // avviso: in curva, troppo vicino alla corda (le bandierine sono lì)
    const gap = this.o - FLAG_O;
    this.innerWarn = racing && p.curve && gap < 0.9 && gap > -1.5 ? Math.min(1, (0.9 - gap) / 0.5) : 0;
    if (racing && this.d > 0 && !this.dq) {
      const fc = this.game.world.flagContact('track', s, this.px, this.pz, Math.cos(this.hd), Math.sin(this.hd));
      if (fc?.kind === 'knock') {
        this.flagsHit++;
        this.flagLog.push(p.curve ? `${this.curveNo}ª curva` : 'rettilineo');
        this.popups.push({ x: fc.x, z: fc.z, t: 0 });
        this.pendingFlags.push([fc.index, fc.dx, fc.dz]);
        this.say('Bandierina abbattuta! −10', '#ff6b6b');
        this.game.sfx.thud();
        this.game.world.kickDust(fc.x, fc.z, this.hd, 8);
      } else if (fc?.kind === 'brush') {
        this.say('Sfiorata!', '#ffd27a');
      }
      // quattro zampe oltre la corda interna: squalifica
      if (this.o < OUT_LIMIT) {
        this.dq = 'Uscita di pista';
        this.game.sfx.miss();
      }
    }

    // ---- linea della mossa: passata nel verso giusto (dentro la pista) si può galoppare
    this.mossaWarnT -= gdt;
    const relM = (((s - S_MOSSA) % L) + L) % L;
    const inLane = this.o > OUT_LIMIT - 1 && this.o < RAIL_LIMIT + 0.5;
    if (!this.mossaCrossed && !this.timeForced) {
      const fwd = Math.cos(RunScene.angDiff(this.hd, pr.heading)) > 0.3;
      if (inLane && fwd && this.prevRelM > L - 6 && relM < 6) {
        this.mossaCrossed = true;
        this.game.sfx.beep(false);
        this.say('Mossa! Via al galoppo', '#7dff8a');
      } else if (inLane && relM > 4 && relM < RUNUP + 15 && this.mossaWarnT <= 0) {
        // nel tratto tra la mossa e il Saracino senza essere partiti: si torna indietro
        this.mossaWarnT = 3;
        this.say('Torna dietro la linea della mossa', '#ffb36b');
      }
    }
    this.prevRelM = relM;

    // ---- avanzamento lungo il percorso (conta solo seguendo la pista, niente scorciatoie)
    const prev = this.d;
    const rel = (((s - S_LINE) % L) + L) % L; // da 0 a L dopo la linea
    if (!this.lineCrossed) {
      // prima del via: si conta quanto manca alla linea solo se si è sul rettilineo di partenza, già in pista
      const onStraight = rel > L - (RUNUP + 25) && this.o > OUT_LIMIT - 1 && this.o < RAIL_LIMIT + 0.5;
      const near = rel < 6 && this.o > OUT_LIMIT - 1 && this.o < RAIL_LIMIT + 0.5;
      const forward = Math.cos(RunScene.angDiff(this.hd, pr.heading)) > 0.3;
      if (near && prev < 0 && prev > -8 && forward && (this.mossaCrossed || this.timeForced)) {
        this.lineCrossed = true;
        this.d = rel;
        if (!this.timeForced) this.game.sfx.beep(true); // linea superata: il tempo parte
        else this.say('Linea superata', '#ffffff');
      } else {
        this.d = onStraight ? rel - L : -60;
      }
    } else {
      // continuità: si sceglie il giro più vicino al valore di prima; salti grossi = scorciatoia, non contano
      const k = Math.round((prev - rel) / L);
      const cand = rel + k * L;
      if (Math.abs(cand - prev) < 6) {
        this.d = cand;
        this.offCourseT = 0;
      } else {
        this.offCourseT += gdt;
      }
    }
    if (this.finishTime === null && (this.lineCrossed || this.timeForced)) {
      this.time += this.lineCrossed && prev < 0 && !this.timeForced ? gdt * Math.min(1, this.d / Math.max(0.01, this.d - prev)) : gdt;
    }
    this.placeRider(gdt);
  }

  private placeRider(gdt: number): void {
    const p = { x: this.px, z: this.pz, h: this.hd };
    // girando, cavallo e cavaliere si inclinano verso l'interno della curva
    const wobble = this.stumbleT > 2 ? Math.sin(this.clock * 22) * 0.12 * (this.stumbleT - 2) : 0;
    if (!this.fallen) this.rider.setBank(Math.atan((this.yawRate * Math.abs(this.v)) / 9.81) * 0.7 + wobble);
    this.rider.setPose(p.x, p.z, p.h);
    this.rider.update(gdt, Math.abs(this.v));
    // zoccoli a tempo con il galoppo (più forti quando si va forte)
    for (let n = this.rider.takeFootfalls(); n > 0; n--) {
      this.game.sfx.hoof(0.08 + Math.min(1, Math.abs(this.v) / 14) * 0.22);
      if (Math.abs(this.v) > 1.5 && this.phase !== 'replay') this.game.world.hoofPrint(p.x, p.z, p.h);
    }
    this.dustT += gdt * this.v;
    if (this.v > 7 && this.dustT > 2.5) {
      this.dustT = 0;
      this.game.world.kickDust(p.x, p.z, p.h, this.v);
    }
    // lancia: alta in giro, si abbassa negli ultimi 24 m prima del bersaglio
    const next = this.nextTarget();
    this.rider.setLanceLower(next && !this.dq && next.d - this.d < 24 ? 1 : this.aim && !this.aim.resolved ? 1 : 0);
    // segnalini verso il prossimo bersaglio
    if (next && this.phase === 'run' && next.d - this.d < 45 && next.d - this.d > AIM_WINDOW - 2) {
      const pts = [];
      for (let dd = Math.max(this.d + 4, next.d - 32); dd < next.d - 1; dd += 2.4) {
        pts.push(trackPos(this.sAt(dd), this.idealOffset(next)));
      }
      this.game.world.setGuide(pts);
    } else {
      this.game.world.setGuide(null);
    }
  }

  private readonly eyeCam = new EyeCam();
  private readonly eyeBlend = new EyeBlend();

  /** Mira in soggettiva: la telecamera negli occhi del cavaliere. true = telecamera già sistemata. */
  private eyeCamera(dt: number): boolean {
    if (!this.aim || this.phase !== 'aim' || getAimView() !== 'occhi') {
      this.eyeBlend.stop();
      return false;
    }
    const cam = this.game.world.camera;
    const pos = new THREE.Vector3();
    const look = new THREE.Vector3();
    const shake = this.impactHit && this.impactT >= 0 && this.impactT < 0.3 ? (0.3 - this.impactT) / 0.3 : 0;
    if (this.eyeBlend.t < 0) this.eyeCam.reset();
    const e = this.eyeBlend.step(dt, this.camPos, this.camLook, cam.fov);
    const fov = this.eyeBlend.apply(e, pos, look, this.eyeCam.view(this.rider, this.targetCenter(this.aim.target), dt, pos, look, shake));
    this.camPos.copy(pos);
    this.camLook.copy(look);
    cam.position.copy(pos);
    cam.lookAt(look);
    cam.fov = fov;
    cam.updateProjectionMatrix();
    this.camInit = true;
    this.camCut = false;
    if (this.impactT >= IMPACT_DUR) this.impactT += dt;
    this.game.world.followShadow(this.px, this.pz);
    this.game.world.focus = !this.aim.resolved ? pos.distanceTo(look) : null;
    return true;
  }

  private updateCamera(dt: number): void {
    const cam = this.game.world.camera;
    if (this.eyeCamera(dt)) {
      this.camH(dt);
      return;
    }
    const p = { x: this.px, z: this.pz, h: this.camH(dt) };
    const fx = Math.cos(p.h);
    const fz = Math.sin(p.h);
    const pos = new THREE.Vector3();
    const look = new THREE.Vector3();
    let fov = 58 + Math.max(0, this.v - 10) * 1.3;
    if (this.phase === 'intro') {
      const a = p.h + Math.PI * 0.75 - this.introT * 0.35;
      pos.set(p.x + Math.cos(a) * 6, 2.6, p.z + Math.sin(a) * 6);
      look.set(p.x, 1.6, p.z);
      fov = 50;
    } else if (this.phase === 'done' && this.fallen) {
      // caduta: niente giri di telecamera, si resta dietro, un po' più in alto, con uno scossone all'impatto
      const hx = Math.cos(this.fallHeading);
      const hz = Math.sin(this.fallHeading);
      const ft = this.rider.fallTime;
      const shake = ft > 0.5 && ft < 0.9 ? (0.9 - ft) * 0.25 : 0;
      pos.set(p.x - hx * 7.5 + (Math.random() - 0.5) * shake, 3.4 + (Math.random() - 0.5) * shake, p.z - hz * 7.5);
      look.set(p.x + hx * 2, 0.7, p.z + hz * 2);
      fov = 55;
    } else if (this.phase === 'done') {
      const a = p.h + Math.PI * 0.4 + this.clock * 0.2;
      pos.set(p.x + Math.cos(a) * 7, 3, p.z + Math.sin(a) * 7);
      look.set(p.x, 1.4, p.z);
      fov = 50;
    } else if (this.aim && this.impactT >= 0 && this.impactT < IMPACT_DUR) {
      fov = impactView(this.targetCenter(this.aim.target), p, fx, fz, this.impactT, this.impactHit, pos, look);
    } else if (this.aim) {
      const target = this.targetCenter(this.aim.target);
      const side = this.aim.target.kind === 'ring' ? 1 : -1;
      const rx = -fz * side;
      const rz = fx * side;
      // sopra la spalla opposta alla lancia, zoom sul bersaglio; ci si avvicina man mano che il bersaglio arriva
      const prog = Math.max(0, Math.min(1, 1 - (this.aim.target.d - this.d) / AIM_WINDOW));
      const back = 3.2 - prog * 0.9;
      pos.set(p.x - fx * back - rx * 1.2, 3.35 - prog * 0.25, p.z - fz * back - rz * 1.2);
      look.copy(target);
      fov = 34 - prog * 5;
    } else {
      pos.set(p.x - fx * 5.2, 2.9, p.z - fz * 5.2);
      look.set(p.x + fx * 8, 1.6, p.z + fz * 8);
    }
    // dopo il primo piano si torna dietro il cavaliere più dolcemente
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

  private targetCenter(t: Target): THREE.Vector3 {
    const w = this.game.world;
    if (t.kind === 'ring') return w.rings[t.ring].getWorldPosition(new THREE.Vector3());
    return w.saracinoDisk.getWorldPosition(new THREE.Vector3());
  }

  private mouseCm(a: Aim): { x: number; y: number } | null {
    const h = trackPos(this.sAt(a.target.d), 0).h;
    const cm = (a.target.kind === 'ring' ? RING_VIS : SAR_DISK_VIS) / 100;
    return mouseTargetCm(this.game.world.camera, this.targetCenter(a.target), new THREE.Vector3(-Math.sin(h), 0, Math.cos(h)), cm, a.target.kind === 'ring' ? 5 : 16);
  }

  /** Punto del mondo dove si trova la punta della lancia (tip in cm sul bersaglio). */
  private tipWorld(a: Aim): THREE.Vector3 {
    const c = this.targetCenter(a.target);
    const h = trackPos(this.sAt(a.target.d), 0).h;
    const cm = (a.target.kind === 'ring' ? RING_VIS : SAR_DISK_VIS) / 100;
    const right = new THREE.Vector3(-Math.sin(h), 0, Math.cos(h));
    return c.addScaledVector(right, a.tipX * cm).add(new THREE.Vector3(0, -a.tipY * cm, 0)).addScaledVector(new THREE.Vector3(Math.cos(h), 0, Math.sin(h)), -0.05);
  }

  private startAim(t: Target): void {
    const speed = this.v / 12;
    const isRing = t.kind === 'ring';
    const w1 = (2.0 * speed + 0.4) * (isRing ? 0.8 : 0.68); // mirino più lento
    const err = isRing ? this.o + REACH - RING_OFFSET : this.o - REACH - SAR_DISK_OFFSET;
    // fino a 40 cm fuori traiettoria non conta, oltre sposta il mirino (6 cm per metro)
    const shift = Math.sign(err) * Math.min(12, Math.max(0, Math.abs(err) - 0.4) * 6);
    this.aim = {
      target: t,
      t: 0,
      feel: new AimFeel(),
      kx: 0,
      zone: SHOT_ZONE[t.kind] * diff().zone * ringFeel(t).zone,
      w1,
      w2: w1 * 1.43,
      p1: Math.random() * Math.PI * 2,
      p2: Math.random() * Math.PI * 2,
      // Saracino: il mirino parte già verso il bordo esterno (il 60) e trema un po' meno
      amp: isRing ? (3.2 + Math.max(0, this.v - 11) * 0.35) * ringFeel(t).wobble : 8.1,
      cx: (isRing ? 0 : 9) + shift,
      shift,
      mouse: false,
      mx: 0,
      my: 0,
      tipX: 0,
      tipY: 0,
      resolved: false,
      hit: false,
      resultText: '',
      resultT: 0,
      label: isRing
        ? `Anello da ${RING_SPECS[t.ring].diamCm} cm · ${RING_SPECS[t.ring].points} punti${['  · il più facile', '', '  · il più difficile'][t.ring]}`
        : 'Il Saracino · il bordo esterno vale 60',
      contactD: t.d - PUNTA,
      startD: this.d,
      affondo: new Affondo(),
    };
    if (Math.abs(err) > 0.8) this.say(err > 0 ? 'Troppo largo!' : 'Troppo stretto!', '#ffb36b');
    this.phase = 'aim';
    this.impactT = -1;
    this.game.world.setGuide(null);
  }

  private resolveShot(timeout: boolean): void {
    const a = this.aim!;
    a.resolved = true;
    a.target.resolved = true;
    const w = this.game.world;
    let points = 0;
    if (a.target.kind === 'ring') {
      const spec = RING_SPECS[a.target.ring];
      const dist = Math.hypot(a.tipX, a.tipY);
      const limit = spec.diamCm / 2 - 0.2 + diff().tol + ringFeel(a.target).tol;
      a.hit = !timeout && dist <= limit;
      // la punta sul bordo (circa mezzo centimetro attorno al cerchio): l'anello si sgancia e cade, niente punti
      const rim = !timeout && !a.hit && dist <= Math.max(limit, spec.diamCm / 2) + 0.6;
      this.rings[a.target.ring] = a.hit;
      points = a.hit ? spec.points : 0;
      const fx = Math.cos(this.hd);
      const fz = Math.sin(this.hd);
      if (!timeout) {
        // per il replay: l'anello si rivede preso, cadere o dondolare quando la lancia ci arriva davvero
        const amp = a.hit || rim ? 0 : Math.max(0.06, 0.22 - (dist - spec.diamCm / 2) * 0.02);
        this.pendingRing = [a.target.ring, a.hit ? 0 : rim ? 1 : 2, amp, fx, fz];
        this.pendingEv |= EV_THRUST | EV_RING | (a.hit ? EV_CHEER : 0);
        this.pendingReach = a.target.d - 1.8;
      }
      if (a.hit) {
        // preso: l'anello si infila sulla lancia e ci resta
        const taken = w.takeRing(a.target.ring);
        if (taken) this.rider.threadRing(taken.mesh, taken.r);
      } else if (rim) {
        w.dropRing(a.target.ring, fx, fz);
      } else {
        // mancato: resta appeso e dondola (di più se la lancia è passata vicino)
        w.swingRing(a.target.ring, fx, fz, timeout ? 0.05 : Math.max(0.06, 0.22 - (dist - spec.diamCm / 2) * 0.02));
      }
      // scritta in base a quanto si è vicini al centro
      const rr = dist / (spec.diamCm / 2);
      const how = rr < 0.3 ? 'CENTRO PERFETTO!' : rr < 0.75 ? 'PRESO!' : 'Di striscio…';
      a.resultText = timeout ? 'Troppo tardi!' : a.hit ? `${how} +${points}` : rim ? 'Preso il bordo: cade!' : rr < 1.35 ? 'Per un soffio!' : 'Mancato!';
    } else {
      points = timeout ? 0 : saracinoPoints(a.tipX, a.tipY);
      a.hit = points > 0;
      this.sarPoints = points;
      if (!timeout) {
        this.sarHit = { x: a.tipX, y: a.tipY };
        this.sarHitWorld = this.tipWorld(a);
        if (points > 0) w.markSaracino(this.sarHitWorld);
        this.pendingEv |= EV_THRUST | (a.hit ? EV_HIT | EV_CHEER : 0);
        this.pendingReach = a.target.d - 1.8;
      }
      if (a.hit) {
        w.spinSaracino();
        if (this.sarHitWorld) w.splinters(this.sarHitWorld, Math.cos(this.hd), Math.sin(this.hd), points >= 25 ? 16 : 10);
      }
      a.resultText = timeout ? 'Troppo tardi!' : a.hit ? `${points} PUNTI!` : 'Disco mancato!';
    }
    if (!timeout) {
      this.rider.thrust();
      // primo piano: il tempo quasi si ferma e la telecamera taglia di lato sul bersaglio
      this.impactT = 0;
      this.impactHit = a.hit;
      this.camCut = true;
    }
    if (a.hit) {
      this.game.sfx.hit();
      this.rider.cheer();
      w.cheerCrowd(points >= 25 ? 1 : 0.5);
    } else {
      this.game.sfx.miss();
    }
  }

  private finish(): void {
    this.phase = 'done';
    this.doneT = 0;
    this.rec.on = false;
    this.game.world.setGuide(null);
    const dq = !!this.dq;
    const time = dq ? (this.kind === 'anelli' ? ANELLI_DQ_TIME : SARACINO_DQ_TIME) : this.finishTime!;
    this.result =
      this.kind === 'anelli'
        ? { kind: 'anelli', rings: [...this.rings], time, flags: this.flagsHit, dq }
        : { kind: 'saracino', points: this.sarPoints, time, flags: this.flagsHit, dq, ...(this.sarHit && !dq ? { hit: this.sarHit } : {}) };
    this.game.sfx.drumroll();
    this.clips = this.planClips();
    const special = this.kind === 'anelli' ? this.rings.every(Boolean) : this.sarPoints >= 40;
    this.replayWanted = !dq && !this.fallen && this.clips.length > 0 && wantReplay(special);
    const r = this.result;
    this.autoT = 0;
    this.buttons = [{
      x: W / 2 - 110, y: 452, w: 220, h: 50, label: 'Continua', primary: true,
      onClick: () => {
        this.dispose();
        this.onDone(r);
      },
    }];
  }

  /** Registra tutta la tornata (dal via al traguardo) per il replay: pochi numeri a fotogramma. */
  private record(_dt: number): void {
    const on = !this.preStart && (this.phase === 'run' || this.phase === 'aim' || (this.phase === 'done' && this.doneT < 1.2));
    this.rec.on = on;
    if (!on) return;
    const a = this.aim;
    if (a && !a.resolved) this.lastTip = this.tipWorld(a);
    // nel replay il colpo si vede quando la lancia arriva davvero al bersaglio
    const held = this.pendingEv !== 0 && this.d < this.pendingReach && this.phase !== 'done';
    this.rec.push({
      flags: this.pendingFlags.length ? this.pendingFlags.splice(0) : undefined,
      px: this.px,
      pz: this.pz,
      hd: this.hd,
      dt: this.lastGdt,
      ev: held ? 0 : this.pendingEv,
      d: this.d,
      o: this.o,
      latV: this.latV,
      v: this.v,
      tip: (a && !a.resolved) || held ? this.lastTip : null,
      ring: !held && this.pendingRing ? this.pendingRing : undefined,
    });
    if (!held) {
      this.pendingEv = 0;
      this.pendingRing = null;
    }
  }

  private lastTip: THREE.Vector3 | null = null;

  /** I momenti da rivedere: gli anelli presi (solo quelli, non i giri a vuoto) oppure il colpo al Saracino. */
  private planClips(): Clip[] {
    const fr = this.rec.frames;
    if (fr.length < 10) return [];
    const pb = new Playback(fr);
    const out: Clip[] = [];
    let t = 0;
    for (const f of fr) {
      t += f.dt;
      if (this.kind === 'anelli' && f.ring && f.ring[1] === 0) out.push({ kind: 'ring', ring: f.ring[0], hit: t, from: Math.max(0, t - 2.3), to: Math.min(pb.total, t + 0.9), passes: 2 });
      if (this.kind === 'saracino' && f.ev & EV_THRUST) out.push({ kind: 'saracino', ring: -1, hit: t, from: Math.max(0, t - 2.6), to: Math.min(pb.total, t + 1.5), passes: 3 });
    }
    // tre anelli su tre: l'ultimo si rivede anche dall'alto
    if (this.kind === 'anelli' && out.length === 3) out[2].passes = 3;
    return this.kind === 'saracino' ? out.slice(0, 1) : out;
  }

  /** Istante (nella registrazione) in cui ogni anello è stato preso; −1 se non preso. */
  private ringTakes(): number[] {
    const r = [-1, -1, -1];
    let t = 0;
    for (const f of this.rec.frames) {
      t += f.dt;
      if (f.ring && f.ring[1] === 0) r[f.ring[0]] = t;
    }
    return r;
  }

  /** Mette gli anelli come erano all'istante t: appesi quelli non ancora presi, sulla lancia gli altri. */
  private ringsAt(t: number): void {
    if (this.kind !== 'anelli') return;
    const w = this.game.world;
    w.resetRings();
    this.rider.clearThreaded();
    this.ringTakes().forEach((tt, i) => {
      if (tt < 0 || tt > t) return;
      const c = w.takeRing(i);
      if (c) this.rider.threadRing(c.mesh, c.r, true);
    });
  }

  private replaySaved2: { ringVis: boolean[] } | null = null;

  private startReplay(): void {
    if (!this.clips.length) this.clips = this.planClips();
    if (!this.clips.length) return;
    this.replayed = true;
    this.replay = new Playback(this.rec.frames);
    this.replaySaved = { d: this.d, o: this.o, v: this.v, latV: this.latV, px: this.px, pz: this.pz, hd: this.hd };
    this.replaySaved2 = { ringVis: this.game.world.rings.map((r) => r.visible) };
    this.phase = 'replay';
    this.replayT = 0;
    this.game.world.highlight(null);
    this.game.world.speedFx = 0;
    // le bandierine abbattute nei tratti rivisti tornano in piedi: nel replay si rivedono cadere
    for (const c of this.clips) for (const f of this.framesIn(c)) for (const [i] of f.flags ?? []) this.game.world.flagStand('track', i);
    this.startClip(0);
  }

  /** Fotogrammi dentro un momento. */
  private framesIn(c: Clip): Frame[] {
    const out: Frame[] = [];
    let t = 0;
    for (const f of this.rec.frames) {
      t += f.dt;
      if (t >= c.from && t <= c.to) out.push(f);
    }
    return out;
  }

  private startClip(i: number): void {
    this.clipIdx = i;
    this.clipT = 0;
    this.replayPass = 0;
    const c = this.clips[i];
    this.replayHit = c.hit;
    this.replay!.seek(c.from);
    this.prepareClipWorld(c.from);
    this.camInit = false;
  }

  private prepareClipWorld(t: number): void {
    const w = this.game.world;
    if (this.kind === 'saracino') {
      w.resetSaracino();
      w.showSaracinoMark(false);
    }
    this.ringsAt(t);
  }

  /** Velocità del replay: normale, poi rallentatore spinto sul colpo, poi metà velocità. */
  private replaySpeed(t: number): number {
    if (t < this.replayHit - 0.2) return this.replayPass > 0 ? 0.5 : 1;
    if (t < this.replayHit + 0.12) return 0.12;
    return 0.5;
  }

  private updateReplay(dt: number): void {
    const pb = this.replay!;
    const c = this.clips[this.clipIdx];
    this.replayT += dt;
    this.clipT += dt;
    // dopo il colpo si torna un attimo indietro e lo si rivede da un'altra angolazione
    if (this.replayPass < c.passes - 1 && pb.t >= this.replayHit + 0.4) {
      this.replayPass++;
      const back = this.replayHit - (this.replayPass === 1 ? 0.8 : 0.6);
      pb.seek(back);
      this.prepareClipWorld(back);
      this.camInit = false;
    }
    const ev = pb.advance(dt * this.replaySpeed(pb.t));
    const w = this.game.world;
    for (const f of pb.crossed) {
      if (this.replayPass === 0) for (const [i, dx, dz] of f.flags ?? []) w.flagKnock('track', i, dx, dz);
      if (f.ring) {
        const [ri, kind, amp, fx, fz] = f.ring;
        if (kind === 0) {
          const t = w.takeRing(ri);
          if (t) this.rider.threadRing(t.mesh, t.r);
          if (ri === c.ring) this.game.sfx.hit();
        } else if (kind === 1) w.rings[ri].visible = false;
        else w.swingRing(ri, fx, fz, amp);
      }
    }
    const { a, b, f } = pb.sample();
    this.d = lerp(a.d, b.d, f);
    this.o = lerp(a.o, b.o, f);
    this.v = lerp(a.v, b.v, f);
    this.px = lerp(a.px, b.px, f);
    this.pz = lerp(a.pz, b.pz, f);
    this.hd = a.hd + RunScene.angDiff(b.hd, a.hd) * f;
    this.yawRate = 0;
    if (ev & EV_THRUST) {
      this.rider.thrust();
      if (this.kind === 'saracino') w.showSaracinoMark(true);
    }
    if (ev & EV_HIT) {
      w.spinSaracino();
      this.game.sfx.hit();
    }
    if (ev & EV_CHEER) {
      this.rider.cheer();
      w.cheerCrowd(0.6);
    }
    const tip = a.tip && b.tip ? a.tip.clone().lerp(b.tip, f) : b.tip;
    this.rider.aimLanceAt(tip);
    this.placeRider(dt * this.replaySpeed(pb.t));
    this.updateReplayCamera(dt);
    if (pb.t >= c.to || pb.done) {
      if (this.clipIdx + 1 < this.clips.length) this.startClip(this.clipIdx + 1);
      else this.endReplay();
    }
  }

  private camHeading = 0;
  private camHInit = false;

  /** Direzione della telecamera: segue quella del cavallo con un po' di ritardo (niente scatti girando). */
  private camH(dt: number): number {
    if (!this.camHInit) {
      this.camHeading = this.hd;
      this.camHInit = true;
    }
    this.camHeading += RunScene.angDiff(this.hd, this.camHeading) * Math.min(1, dt * 5);
    return this.camHeading;
  }

  private updateReplayCamera(dt: number): void {
    const cam = this.game.world.camera;
    const pb = this.replay!;
    const p = { x: this.px, z: this.pz, h: this.hd };
    const fx = Math.cos(p.h);
    const fz = Math.sin(p.h);
    const rx = -fz; // destra del cavaliere
    const rz = fx;
    const clip = this.clips[this.clipIdx];
    const isRing = clip.kind === 'ring';
    const disk = (isRing ? this.game.world.rings[clip.ring] : this.game.world.saracinoDisk).getWorldPosition(new THREE.Vector3());
    if (isRing) disk.y = Math.max(disk.y, 2.0);
    const pos = new THREE.Vector3();
    const look = new THREE.Vector3();
    let fov = 45;
    const tg = this.targets.find((t) => (isRing ? t.kind === 'ring' && t.ring === clip.ring : t.kind === 'saracino')) ?? this.targets[0];
    const h = trackPos(this.sAt(tg.d), 0).h;
    const hx = Math.cos(h);
    const hz = Math.sin(h);
    // lato del Saracino rispetto alla corsa (+1 a destra del cavaliere)
    const sside = Math.sign((disk.x - p.x) * rx + (disk.z - p.z) * rz) || -1;
    if (this.replayPass === 1 && pb.t < this.replayHit + 0.4) {
      // dal bersaglio: dietro il disco, si vede il cavaliere arrivare con la lancia puntata
      // per gli anelli più lontano e più di lato: il palo dell'anello non deve coprire la vista
      const ahead = isRing ? 6.5 : 3.4;
      const lat = isRing ? 2.2 : 0.9;
      pos.set(disk.x + hx * ahead + -hz * sside * lat, disk.y + (isRing ? 0.1 : 0.25), disk.z + hz * ahead + hx * sside * lat);
      look.set(p.x * 0.7 + disk.x * 0.3, 1.9, p.z * 0.7 + disk.z * 0.3);
      fov = 40;
    } else if (this.replayPass === 2 && pb.t < this.replayHit + 0.4) {
      // dall'alto: traiettoria della lancia e punto colpito
      pos.set((p.x + disk.x) / 2 - hx * 2.5, 7.5, (p.z + disk.z) / 2 - hz * 2.5);
      look.set(disk.x * 0.6 + p.x * 0.4, 1.2, disk.z * 0.6 + p.z * 0.4);
      fov = 46;
    } else if (pb.t < this.replayHit - 0.2) {
      // regia televisiva: telecamera fissa in tribuna, dalla parte opposta al Saracino, con il teleobiettivo che segue il cavallo
      const out = -sside; // lato opposto al Saracino rispetto alla corsa (destra del cavaliere = (−hz, hx))
      // Saracino: oltre la staccionata, sui gradoni. Anelli: dentro il campo, più bassa (in tribuna ci sono gli striscioni)
      const dist = isRing ? 10 : RAIL_OUT - R + 12;
      pos.set(disk.x - hx * 6 - hz * out * dist, isRing ? 3.4 : 7.5, disk.z - hz * 6 + hx * out * dist);
      look.set(p.x + fx * 1.5, 1.6, p.z + fz * 1.5);
      fov = 26;
    } else if (pb.t < this.replayHit + 0.12) {
      // ravvicinata sul disco: la lancia che arriva
      pos.set(disk.x + hx * 2.4 - hz * 1.1, disk.y + 0.35, disk.z + hz * 2.4 + hx * 1.1);
      look.set(disk.x - hx * 0.6, disk.y - 0.05, disk.z - hz * 0.6);
      fov = 38;
    } else if (isRing) {
      // dopo l'anello: di fianco al cavaliere che si allontana con l'anello sulla lancia
      pos.set(p.x + rx * sside * 4.5 - fx * 2, 2.4, p.z + rz * sside * 4.5 - fz * 2);
      look.set(p.x + fx * 1.2, 2.0, p.z + fz * 1.2);
      fov = 42;
    } else {
      // il Saracino che gira, dall'alto
      const a = this.replayT * 0.5;
      const sp = this.game.world.saracino.position;
      pos.set(sp.x + Math.cos(a) * 6, 3.4, sp.z + Math.sin(a) * 6);
      look.set(sp.x, 1.9, sp.z);
      fov = 48;
    }
    const cut = !this.camInit || pos.distanceTo(this.camPos) > 4;
    const k = cut ? 1 : 1 - Math.exp(-dt * 8);
    this.camInit = true;
    this.camPos.lerp(pos, k);
    this.camLook.lerp(look, k);
    cam.position.copy(this.camPos);
    cam.lookAt(this.camLook);
    cam.fov = cut ? fov : cam.fov + (fov - cam.fov) * k;
    cam.updateProjectionMatrix();
    this.game.world.followShadow(p.x, p.z);
    this.game.world.focus = null;
  }

  private endReplay(): void {
    const w = this.game.world;
    // se il replay è stato saltato, le bandierine tornano giù
    for (const f of this.rec.frames) for (const [i, dx, dz] of f.flags ?? []) w.flagKnock('track', i, dx, dz);
    if (this.replaySaved) {
      Object.assign(this, this.replaySaved);
      this.replaySaved = null;
    }
    // anelli come a fine corsa: quelli presi sulla lancia, quelli caduti a terra, gli altri appesi
    if (this.kind === 'anelli') {
      w.resetRings();
      this.rider.clearThreaded();
      this.rings.forEach((taken, i) => {
        if (taken) {
          const c = w.takeRing(i);
          if (c) this.rider.threadRing(c.mesh, c.r, true);
        }
      });
      this.replaySaved2?.ringVis.forEach((v, i) => (w.rings[i].visible = v));
    }
    this.replaySaved2 = null;
    this.rider.aimLanceAt(null);
    this.camInit = false;
    if (this.kind === 'saracino') {
      w.showSaracinoMark(true);
      this.phase = 'disk';
      this.diskButtons = [
        { x: W / 2 - 230, y: 452, w: 210, h: 46, label: 'Rivedi', onClick: () => this.startReplay() },
        { x: W / 2 + 20, y: 452, w: 210, h: 46, label: 'Continua', primary: true, onClick: () => (this.phase = 'done') },
      ];
    } else {
      this.phase = 'done';
      this.doneT = 99;
      this.autoT = 0;
      // si può rivedere dalla schermata del risultato
      if (this.buttons[0] && !this.buttons[1]) {
        this.buttons[0].x = W / 2 + 10;
        this.buttons.push({ x: W / 2 - 230, y: this.buttons[0].y, w: 220, h: this.buttons[0].h, label: 'Rivedi', onClick: () => this.startReplay() });
      }
    }
  }

  private diskButtons: Button[] = [];
  /** Il replay deve ancora partire: niente schermata del risultato. */
  private get replayPending(): boolean {
    return this.replayWanted && !this.replayed;
  }
  private autoT = 0; // si continua da soli dopo qualche secondo
  private lastTs = 1; // rallentatore dell'ultimo fotogramma di mira

  /** Secondi veri che mancano al contatto della punta con il bersaglio. */
  private mancano(a: Aim): number {
    return secondiAlContatto(a.contactD - this.d, this.v, this.lastTs);
  }

  /** Siamo nell'ultimo attimo prima del contatto, quando l'affondo vale? */
  private nellaFinestra(a: Aim): boolean {
    return this.mancano(a) <= Affondo.finestra(ringFeel(a.target).zone);
  }

  private say(t: string, color: string): void {
    if (this.msgs.some((m) => m.text === t && m.t < 0.8)) return;
    this.msgs.push({ text: t, color, t: 0 });
  }

  down(x: number, y: number): void {
    if (this.phase === 'replay') {
      this.endReplay(); // clic: salta il replay
      return;
    }
    if (this.phase === 'done' && this.fallen && this.doneT < 5) return;
    if (this.phase === 'disk' || (this.phase === 'done' && !this.replayPending)) {
      pressButtons(this.phase === 'disk' ? this.diskButtons : this.buttons, x, y);
      return;
    }
    if (this.phase === 'aim' && this.aim && !this.aim.resolved && isShotTap(x, y)) {
      // non si colpisce quando si vuole: il tasto è l'AFFONDO, che conta solo nell'ultimo attimo prima del contatto
      const a = this.aim;
      const ok = a.affondo.premi(this.mancano(a), ringFeel(a.target).zone);
      if (ok === 'AFFONDO!') this.game.sfx.beep(true);
    }
  }

  up(): void {}

  get aiming(): boolean {
    return this.phase === 'aim' && !!this.aim && !this.aim.resolved;
  }

  // ---------------------------------------------------------------- disegno

  /** "−10" sopra le bandierine abbattute. */
  private drawPopups(g: CanvasRenderingContext2D): void {
    const cam = this.game.world.camera;
    const v = new THREE.Vector3();
    for (const p of this.popups) {
      v.set(p.x, 1.5, p.z).project(cam);
      if (v.z > 1) continue;
      { const q = daTelecamera(v); drawPenaltyPopup(g, q.x, q.y, p.t); }
    }
  }

  draw(g: CanvasRenderingContext2D): void {
    if (this.phase === 'run' || this.phase === 'aim') drawEdgeWarning(g, -1, this.innerWarn, this.clock);
    this.drawPopups(g);
    if (this.phase === 'replay') {
      this.drawReplay(g);
      return;
    }
    if (this.phase === 'disk') {
      this.drawDiskCard(g);
      return;
    }
    if (this.aim) {
      // punta la lancia 3D verso il mirino
      if (!this.aim.resolved) this.rider.aimLanceAt(this.tipWorld(this.aim));
      this.drawAim(g, this.aim);
    }
    this.drawHud(g);
    this.msgs.forEach((m, i) => {
      g.globalAlpha = Math.min(1, 1.8 - m.t);
      text(g, m.text, W / 2, 150 + i * 34 - m.t * 10, 28, { color: m.color, align: 'center', weight: 'bold', shadow: true, font: SANS });
      g.globalAlpha = 1;
    });
    if (this.preStart && this.phase === 'run') this.drawIntro(g);
    if (this.phase !== 'done') drawTouchControls(g, this.phase === 'aim' && !!this.aim && !this.aim.resolved, false, !!this.aim && !this.aim.resolved && this.nellaFinestra(this.aim));
    // dopo una caduta si lascia vedere la scena per un paio di secondi prima del verdetto
    const wait = this.fallen && this.doneT < 5;
    if (this.phase === 'done' && this.result && !this.replayPending && !wait) {
      if (!this.game.paused) this.autoT += 1 / 60;
      const left = Math.ceil(8 - this.autoT);
      if (this.buttons[0]) this.buttons[0].label = left > 0 ? `Continua (${left})` : 'Continua';
      if (this.autoT >= 8) {
        this.autoT = -999;
        this.buttons[0]?.onClick();
        return;
      }
      this.drawResult(g);
    }
  }

  private drawReplay(g: CanvasRenderingContext2D): void {
    const c = this.clips[this.clipIdx];
    const pb = this.replay!;
    const views = c.kind === 'ring' ? ['dalla tribuna', "dall'anello", "dall'alto"] : ['dalla tribuna', 'dal bersaglio', "dall'alto"];
    const title = c.kind === 'ring' ? `Anello da ${RING_SPECS[c.ring].diamCm} cm` : 'Il colpo al Saracino';
    const footer = c.kind === 'ring' ? `+${RING_SPECS[c.ring].points} punti` : this.sarPoints ? `${this.sarPoints} punti` : 'Disco mancato';
    const span = Math.max(0.01, c.to - c.from);
    drawReplayCard(g, {
      title,
      view: views[this.replayPass],
      footer: pb.t > c.hit ? footer : undefined,
      index: this.clipIdx,
      count: this.clips.length,
      progress: (this.replayPass + Math.max(0, Math.min(1, (pb.t - c.from) / span))) / c.passes,
      slow: this.replaySpeed(pb.t) < 0.2,
      t: this.replayT,
    });
  }

  /** Il disco ingrandito con il segno del colpo. */
  private drawDiskCard(g: CanvasRenderingContext2D): void {
    parchment(g, 230, 40, 500, 476);
    text(g, 'Il colpo al Saracino', W / 2, 86, 28, { align: 'center', weight: 'bold' });
    const hit = this.sarHit!;
    drawSaracinoDisk(g, W / 2, 262, 150, [{ x: hit.x, y: hit.y, color: this.rione.primary, ring: this.rione.secondary }]);
    const band =
      this.sarPoints >= 60 ? 'mezzaluna esterna' : this.sarPoints === 40 ? 'sulla linea 20|60' : this.sarPoints > 2 ? 'settore interno' : this.sarPoints === 2 ? 'resto del disco' : 'fuori dal disco';
    text(g, this.sarPoints ? `${this.sarPoints} punti · ${band}` : 'Disco mancato', W / 2, 438, 22, {
      align: 'center', weight: 'bold', color: this.sarPoints >= 40 ? COL.good : this.sarPoints ? COL.ink : COL.bad,
    });
    for (const b of this.diskButtons) drawButton(g, b);
  }

  private drawAim(g: CanvasRenderingContext2D, a: Aim): void {
    // vignettatura del rallentatore
    const gr = g.createRadialGradient(W / 2, H / 2, H * 0.35, W / 2, H / 2, H * 0.9);
    gr.addColorStop(0, 'rgba(0,0,0,0)');
    gr.addColorStop(1, 'rgba(0,0,0,0.45)');
    g.fillStyle = gr;
    pieno(g);
    g.fillStyle = 'rgba(10,9,8,0.8)';
    g.beginPath();
    g.roundRect(W / 2 - 230, 54, 460, 34, 10);
    g.fill();
    text(g, a.label, W / 2, 72, 18, { color: COL.parchment, align: 'center', baseline: 'middle', weight: 'bold' });
    if (!a.resolved) this.drawDistance(g, a);
    if (!a.resolved) {
      const p = this.tipWorld(a).project(this.game.world.camera);
      const { x, y } = daTelecamera(p);
      // l'anello del tempo si chiude fino al contatto; oro nell'attimo in cui l'affondo vale
      const calm = this.nellaFinestra(a);
      const resta = (a.contactD - this.d) / Math.max(0.1, a.contactD - a.startD);
      drawAnelloTempo(g, x, y, 30, resta, calm, a.affondo);
      drawScrittaAffondo(g, x, y, a.affondo);
      const rr = 8 + 6 * a.feel.env * (1 - 0.4 * a.feel.focus);
      g.strokeStyle = 'rgba(255,255,255,0.95)';
      g.lineWidth = 2.5;
      g.beginPath();
      g.arc(x, y, rr, 0, Math.PI * 2);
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
      // lente di mira: il bersaglio ingrandito e sempre nitido
      drawAimLens(
        g,
        { kind: a.target.kind === 'ring' ? 'ring' : 'saracino', sizeCm: a.target.kind === 'ring' ? RING_SPECS[a.target.ring].diamCm : 0, tipX: a.tipX, tipY: a.tipY, calm },
        W - 92, 262, 70,
      );
      g.globalAlpha = 0.75 + 0.25 * Math.sin(a.t * 9);
      text(g, input.touchUI ? 'Al contatto si colpisce da solo · AFFONDO all’ultimo · ◀ ▶ spostano la lancia' : hint(a.mouse ? 'CLIC SINISTRO = affondo, all’ultimo attimo' : 'Al contatto si colpisce da solo · SPAZIO = affondo all’ultimo · A/D o tasto destro mirano', '□ = affondo all’ultimo · tieni L2 e muovi la levetta per mirare'), W / 2, H - 120, 22, {
        color: '#fff', align: 'center', baseline: 'middle', weight: 'bold', shadow: true, font: SANS,
      });
      g.globalAlpha = 1;
      drawAimFeel(g, a.feel, W / 2, H - 154, input.touchUI, SANS);
    } else {
      const s = 1 + Math.max(0, 0.4 - a.resultT) * 1.2;
      g.save();
      g.translate(W / 2, H / 2 + 80);
      g.scale(s, s);
      text(g, a.resultText, 0, 0, 46, { color: a.hit ? '#7dff8a' : '#ff6b6b', align: 'center', baseline: 'middle', weight: 'bold', shadow: true, font: SANS });
      g.restore();
    }
  }

  /** Barra della distanza dal bersaglio: nella zona verde la lancia ci arriva. */
  private drawDistance(g: CanvasRenderingContext2D, a: Aim): void {
    const x0 = W / 2 - 160;
    const y0 = 96;
    const w = 320;
    // quanto manca al contatto; la parte dorata è l'ultimo attimo, quello dell'affondo
    const left = Math.max(0, a.contactD - this.d);
    const span = Math.max(1, a.contactD - a.startD);
    const px = (m: number) => x0 + w * (1 - Math.min(span, m) / span);
    const zona = Affondo.finestra(ringFeel(a.target).zone) * Math.max(1, this.v) * this.lastTs;
    const inZone = left <= zona;
    g.save();
    g.fillStyle = 'rgba(10,9,8,0.75)';
    g.beginPath();
    g.roundRect(x0 - 6, y0 - 6, w + 12, 24, 8);
    g.fill();
    g.fillStyle = 'rgba(255,255,255,0.18)';
    g.fillRect(x0, y0, w, 12);
    g.fillStyle = inZone ? COL.gold : 'rgba(226,184,74,0.5)';
    g.fillRect(px(zona), y0, x0 + w - px(zona), 12);
    const mx = px(left);
    g.fillStyle = '#fff';
    g.beginPath();
    g.moveTo(mx, y0 + 14);
    g.lineTo(mx - 6, y0 + 22);
    g.lineTo(mx + 6, y0 + 22);
    g.fill();
    g.fillRect(mx - 1.5, y0 - 2, 3, 16);
    g.restore();
    text(g, inZone ? 'AFFONDO!' : `${left.toFixed(1)} m`, x0 + w + 14, y0 + 11, 15, { color: inZone ? COL.gold : '#fff', weight: 'bold', font: SANS, shadow: true });
  }

  private drawHud(g: CanvasRenderingContext2D): void {
    hudBar(g);
    drawShield(g, 24, 23, 26, this.rione);
    text(g, this.rione.name, 46, 30, 19, { color: '#fff', weight: 'bold' });
    text(g, this.provaLabel, W / 2 - 40, 30, 17, { color: COL.gold, align: 'center', weight: 'bold' });
    const t = this.d < 0 ? 0 : this.time;
    text(g, t.toFixed(1), W - 72, 32, 28, { color: t > this.std ? '#ff7a7a' : '#ffffff', align: 'right', weight: 'bold', font: SANS });
    text(g, `s / ${this.std}`, W - 14, 32, 14, { color: '#cbb994', align: 'right', font: SANS });
    if (this.kind === 'anelli') {
      text(g, `GIRO ${this.d < L ? 1 : 2}/2`, 182, 30, 15, { color: '#cbb994', font: SANS });
      RING_SPECS.forEach((spec, i) => {
        const x = 640 + i * 38;
        const tg = this.targets[i];
        g.lineWidth = 3;
        g.strokeStyle = !tg.resolved ? '#9c8f78' : this.rings[i] ? '#7dff8a' : '#ff6b6b';
        g.beginPath();
        g.arc(x, 23, 6 + spec.diamCm - 5, 0, Math.PI * 2);
        g.stroke();
      });
    } else {
      text(g, this.targets[0].resolved ? `Saracino: ${this.sarPoints}` : 'Saracino: —', 690, 30, 17, { color: '#fff', align: 'center', weight: 'bold', font: SANS });
    }
    drawFlagCount(g, this.flagsHit, 66, 76, `−${this.flagsHit * 10}`);
    this.drawMiniMap(g);
    drawWind(g, this.cond, W - 150, 124, SANS);
    if (this.phase === 'done') return;
    if (this.sprint && this.phase === 'run') {
      g.globalAlpha = 0.7 + 0.3 * Math.sin(this.clock * 8);
      text(g, 'VOLATA! Tieni W', W / 2, 120, 26, { color: COL.gold, align: 'center', weight: 'bold', shadow: true, font: SANS });
      g.globalAlpha = 1;
    }
    this.drawGauge(g);
    if (!input.touchUI && (this.phase === 'run' || this.phase === 'intro')) {
      text(g, hint('W sprona · S frena · A/D sterza · al bersaglio: tasto destro mira, sinistro colpisce', 'R2 sprona · ○ frena · levetta sterza · al bersaglio: L2 mira, □ colpisce · OPTIONS pausa'), W / 2, 526, 15, { color: '#fff', align: 'center', weight: 'bold', shadow: true, font: SANS });
    }
    const s = this.sAt(this.d);
    const inCurve = trackPos(s, 0).curve;
    if (this.phase === 'run' && !this.sprint && this.v > this.vcurve + 0.3 && (inCurve || distToCurve(s) < 20)) {
      g.globalAlpha = 0.65 + 0.35 * Math.sin(this.clock * 12);
      text(g, inCurve ? 'TROPPO VELOCE!' : 'CURVA! Rallenta', W / 2, 120, 28, { color: '#ff4b4b', align: 'center', weight: 'bold', shadow: true, font: SANS });
      g.globalAlpha = 1;
    }
  }

  private drawMiniMap(g: CanvasRenderingContext2D): void {
    const x0 = W - 150;
    const y0 = 56;
    g.save();
    g.fillStyle = 'rgba(10,9,8,0.6)';
    g.beginPath();
    g.roundRect(x0, y0, 140, 62, 8);
    g.fill();
    // riuso del disegno 2D dello stadio, in scala
    g.translate(x0 + 70, y0 + 31);
    g.scale(1.15, 1.15);
    g.translate(-480 * 0.2, -305 * 0.2);
    g.scale(0.2, 0.2);
    g.strokeStyle = 'rgba(255,255,255,0.8)';
    g.lineWidth = 8;
    stadiumPath(g, R);
    g.stroke();
    const p = { x: this.px, z: this.pz };
    g.fillStyle = this.rione.primary;
    g.strokeStyle = '#fff';
    g.lineWidth = 6;
    g.beginPath();
    g.arc(480 + p.x * 5, 305 + p.z * 5, 22, 0, Math.PI * 2);
    g.fill();
    g.stroke();
    g.restore();
  }

  private drawGauge(g: CanvasRenderingContext2D): void {
    const cx = input.touchUI ? 480 : 92;
    const cy = 522;
    const r = 46;
    const top = VMAX * 1.06;
    const ang = (v: number) => Math.PI + (v / top) * Math.PI;
    g.save();
    g.fillStyle = 'rgba(10,9,8,0.75)';
    g.beginPath();
    g.arc(cx, cy, r + 10, Math.PI, 0);
    g.fill();
    g.lineWidth = 8;
    g.strokeStyle = '#4caf50';
    g.beginPath();
    g.arc(cx, cy, r, Math.PI, ang(this.vcurve));
    g.stroke();
    g.strokeStyle = '#e53935';
    g.beginPath();
    g.arc(cx, cy, r, ang(this.vcurve), 0);
    g.stroke();
    const a = ang(this.v);
    g.strokeStyle = '#fff';
    g.lineWidth = 3;
    g.beginPath();
    g.moveTo(cx, cy);
    g.lineTo(cx + Math.cos(a) * (r - 2), cy + Math.sin(a) * (r - 2));
    g.stroke();
    text(g, `${Math.round(this.v * 3.6)} km/h`, cx, cy - 14, 13, { color: '#fff', align: 'center', weight: 'bold', font: SANS });
    // fiato del cavallo
    const fy = cy - r - 30;
    g.fillStyle = 'rgba(10,9,8,0.75)';
    g.beginPath();
    g.roundRect(cx - 56, fy - 4, 112, 18, 6);
    g.fill();
    const st = this.stamina.value;
    g.fillStyle = st < 0.35 ? '#e53935' : st < 0.6 ? '#f2c40c' : '#4caf50';
    g.fillRect(cx - 52, fy, 104 * st, 10);
    text(g, st < 0.35 ? 'Fiato · STANCO' : `Fiato · ${this.horse.name}`, cx, fy + 9, 10, { color: '#fff', align: 'center', weight: 'bold', font: SANS, shadow: true });
    g.restore();
  }

  /** Prima del via: conto alla rovescia dei 30 secondi e, all'inizio, il titolo e la scheda del cavallo. */
  private drawIntro(g: CanvasRenderingContext2D): void {
    const left = Math.max(0, PRE_TIME - this.preT);
    const urgent = left <= 5;
    g.save();
    g.fillStyle = 'rgba(8,7,6,0.75)';
    g.beginPath();
    g.roundRect(W / 2 - 100, 54, 200, 58, 10);
    g.fill();
    g.strokeStyle = urgent ? '#ff6b6b' : 'rgba(226,184,74,0.8)';
    g.lineWidth = 1.5;
    g.stroke();
    g.restore();
    text(g, `0:${String(Math.ceil(left)).padStart(2, '0')}`, W / 2, 96, 36, { color: urgent ? '#ff7676' : COL.gold, align: 'center', weight: '700', font: SANS });
    text(g, this.mossaCrossed ? 'GALOPPA! IL TEMPO PARTE ALLA LINEA DEL SARACINO' : 'AL TROTTO FINO ALLA LINEA DELLA MOSSA (CURVA DEL PEDICINO), POI GALOPPO', W / 2, 132, 14, { color: '#fff', align: 'center', weight: '700', font: SANS, spacing: 1.5, shadow: true });
    if (this.preT < 6) {
      g.save();
      g.globalAlpha = Math.min(1, (6 - this.preT) * 1.5);
      text(g, this.kind === 'anelli' ? 'Corsa degli Anelli' : 'Corsa del Saracino', W / 2, 190, 40, { color: COL.parchment, align: 'center', weight: 'bold', shadow: true });
      text(g, this.kind === 'anelli'
        ? '2 giri · i tre anelli si prendono tutti al 1° giro · il 2° giro è solo velocità'
        : '1 giro · colpisci il disco: il bordo esterno vale 60', W / 2, 222, 18, { color: '#fff', align: 'center', shadow: true, font: SANS });
      text(g, 'Prendi la rincorsa: S per indietreggiare, W per partire · muoversi troppo consuma il fiato', W / 2, 248, 15, { color: COL.gold, align: 'center', shadow: true, font: SANS });
      drawHorseCard(g, this.horse, W / 2 - 150, 372);
      g.restore();
    }
  }

  private drawResult(g: CanvasRenderingContext2D): void {
    const r = this.result!;
    const s = scoreRun(r);
    parchment(g, 270, 90, 420, 380);
    drawShield(g, 320, 140, 46, this.rione);
    text(g, this.rione.name, 355, 135, 26, { weight: 'bold' });
    text(g, this.provaLabel, 355, 160, 16, { color: COL.goldDark });
    const rows: [string, string][] = [];
    if (s.dq) {
      rows.push([`Squalifica: ${this.dq.toLowerCase()}`, '0']);
      rows.push([`Tempo d'ufficio ${s.time} s`, signed(s.timeAdj)]);
    } else {
      if (r.kind === 'anelli') {
        RING_SPECS.forEach((spec, i) => rows.push([`Anello ${spec.diamCm} cm`, r.rings[i] ? `+${spec.points}` : '—']));
      } else {
        rows.push(['Saracino', r.points ? `+${r.points}` : '0 (mancato)']);
      }
      const noBonus = s.timeAdj === 0 && s.time < this.std;
      rows.push([`Tempo ${s.time.toFixed(1)} s · ${noBonus ? 'abbuono non valido' : `standard ${this.std} s`}`, signed(s.timeAdj)]);
      if (s.flagPen) rows.push([`Bandierine abbattute: ${r.flags}${this.flagLog.length ? ` (${[...new Set(this.flagLog)].join(', ')})` : ''}`, `−${s.flagPen}`]);
    }
    rows.forEach(([a, b], i) => {
      const y = 205 + i * 30;
      text(g, a, 300, y, 18, { font: SANS });
      text(g, b, 660, y, 18, { align: 'right', weight: 'bold', font: SANS });
    });
    const yt = 205 + rows.length * 30 + 10;
    g.strokeStyle = COL.goldDark;
    g.lineWidth = 1;
    g.beginPath();
    g.moveTo(300, yt - 18);
    g.lineTo(660, yt - 18);
    g.stroke();
    text(g, 'Totale tornata', 300, yt + 6, 22, { weight: 'bold' });
    text(g, signed(s.total), 660, yt + 6, 30, { align: 'right', weight: 'bold', color: s.total >= 0 ? COL.good : COL.bad });
    for (const b of this.buttons) drawButton(g, b);
  }
}

export function signed(n: number): string {
  return n > 0 ? `+${n}` : n < 0 ? `−${-n}` : '0';
}

/** Scheda del cavallo: nome, carattere e caratteristiche a barre. */
export function drawHorseCard(g: CanvasRenderingContext2D, h: HorseStats, x: number, y: number): void {
  g.save();
  g.fillStyle = 'rgba(10,9,8,0.78)';
  g.beginPath();
  g.roundRect(x, y, 300, 128, 10);
  g.fill();
  text(g, `Cavallo: ${h.name}`, x + 14, y + 24, 17, { color: COL.gold, weight: 'bold', font: SANS });
  text(g, h.temperament === 'calmo' ? 'CALMO' : 'INQUIETO', x + 286, y + 24, 12, { color: h.temperament === 'calmo' ? COL.good : '#ffb38a', align: 'right', font: SANS, weight: '800', spacing: 1 });
  text(g, h.trait.replace(/^[^:]*:\s*/, ''), x + 14, y + 44, 13, { color: '#cbb994', font: SANS });
  horseBars(h).forEach(([label, v], i) => {
    const yy = y + 56 + i * 16;
    text(g, label, x + 14, yy + 9, 12, { color: '#fff', font: SANS });
    g.fillStyle = 'rgba(255,255,255,0.15)';
    g.fillRect(x + 80, yy, 200, 10);
    g.fillStyle = COL.gold;
    g.fillRect(x + 80, yy, 200 * (v / 5), 10);
  });
  g.restore();
}
