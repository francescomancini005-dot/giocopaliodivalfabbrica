import * as THREE from 'three';
import { Sfx } from './audio';
import { assets, loadHeavyAssets } from './assets';
import { Sfocatura } from './sfocatura';
import { risoluzioneDopo } from './risoluzione';
import { MOBILE, PostFX, applySky, loadQuality, loadTimeOfDay, markRisky, markSafe, saveQuality, saveTimeOfDay, setNotice, type Quality, type TimeOfDay } from './three/graphics';
import { horseSettings } from './three/rider';
import { masterPad, padLabel, pollPad, takeDisconnects, type PadButton, type PadPress } from './gamepad';
import { getAimView, setAimView } from './three/eyecam';
import { input, joyEnd, joyMove, joyStart, keyAllowed, posizionaComandi, type ControlSource } from './input';
import { World } from './three/world';
import type { Tournament } from './tournament';
import type { RioneId } from './rules';
import { COL, H, SANS, SERIF, TASTO, W, daTastiera, drawButton, ornament, parchment, pieno, pressButtons, schermo, text, uiFocus, type Button } from './ui';

export interface Scene {
  update(dt: number): void;
  /** Disegno 2D sopra la scena 3D (menu, HUD). */
  draw(g: CanvasRenderingContext2D): void;
  /** Tocco/clic in coordinate di gioco; (TASTO, TASTO) = tasto Spazio/Invio. */
  down(x: number, y: number): void;
  up(): void;
  /** true durante corse e sfide: lì la risoluzione si cambia solo se la fluidità crolla. */
  racing?: boolean;
  /** Si può ancora ricominciare la prova (nessun risultato già deciso)? */
  canRestart?(): boolean;
  /** Ricomincia la prova da capo. */
  restart?(): void;
  /** Toglie dalla scena 3D ciò che la corsa ha aggiunto (cavalli, cavalieri…). */
  dispose?(): void;
  /** true mentre si sta mirando al bersaglio (□ colpisce, ✕ non fa niente). */
  readonly aiming?: boolean;
  /** Altri tasti del controller (△, L1, R1) fuori dalla pausa; true = gestito. */
  padPress?(k: PadButton, pad: number): boolean;
  /**
   * Schermo diviso: le inquadrature da disegnare, ognuna in un riquadro (frazioni dello schermo, y dall'alto).
   * null/assente = una sola inquadratura (la telecamera del mondo) a tutto schermo.
   */
  views?(): SplitView[] | null;
  /** Croce direzionale del controller: la scena può usarla (es. scegliere il rione); true = gestita. */
  padNav?(dir: 'up' | 'down' | 'left' | 'right', focused: Button | null): boolean;
}

/** Un riquadro dello schermo diviso. */
export interface SplitView {
  camera: THREE.PerspectiveCamera;
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Tasti che fanno da "azione" (colpire, confermare). */
const ACTION_KEYS = new Set(['Space', 'Enter']);

/** Sotto questa risoluzione non si scende (sotto lo 0,8 l'immagine diventa troppo impastata). */
const PR_FLOOR = 0.8;
/** Pixel disegnati al massimo in grafica Alta e Leggera (1920 × 1080). */
const PIXEL_MAX = 1920 * 1080;

export class Game {
  scene!: Scene;
  tournament: Tournament | null = null;
  readonly sfx = new Sfx();
  readonly renderer: THREE.WebGLRenderer;
  world!: World;
  quality: Quality = loadQuality();
  private postfx: PostFX | null = null;
  private cssSize = { w: W, h: H };
  /** Risoluzione massima per la qualità scelta e quella attuale (si abbassa da sola se il computer arranca). */
  private maxPR = 1;
  private pr = 1;
  private perf = { acc: 0, frames: 0, worst: 0, fps: 60, ms: 16, show: false, timer: 0 };
  /** Com'è andata l'ultima volta che si è abbassata la risoluzione (vedi trackPerformance). */
  private riduzione = { prima: 0, inutili: 0, da: 1, ferma: false };
  /** Pixel reali per unità di gioco (per i disegni 2D in cache). */
  rs = 1;
  private readonly g: CanvasRenderingContext2D;
  private last = 0;
  private readonly wrap: HTMLElement;

  constructor(gl: HTMLCanvasElement, private readonly ui: HTMLCanvasElement) {
    this.wrap = gl.parentElement!;
    this.g = ui.getContext('2d')!;
    // sul computer i bordi li leviga l'ultimo passaggio (PostFX): qui sarebbe lavoro doppio
    this.renderer = new THREE.WebGLRenderer({ canvas: gl, antialias: MOBILE, powerPreference: 'high-performance' });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap; // PCFSoftShadowMap in Three.js 0.187 non esiste più
    window.addEventListener('resize', () => this.resize());
    this.resize();

    // da pixel dello schermo a coordinate di gioco (il campo 960×540 è al centro, il resto ai lati)
    const toGame = (e: MouseEvent) => ({ x: e.clientX / this.scala + schermo.intero.x0, y: e.clientY / this.scala + schermo.intero.y0 });
    // se la scheda video "si arrende" (memoria finita), si torna a Leggera invece di restare bloccati
    gl.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      if (this.quality !== 'leggera') {
        saveQuality('leggera');
        setNotice('La grafica Alta era troppo pesante per questo dispositivo: torno a Leggera.');
      }
      markSafe();
      location.reload();
    });
    ui.addEventListener('pointerdown', (e) => {
      // per il mouse NON blocchiamo l'evento: altrimenti il browser non genera più i "mousedown" (clic e tasto destro)
      if (e.pointerType !== 'mouse') e.preventDefault();
      // tre tocchi veloci nell'angolo in alto a sinistra: contatore FPS (come il tasto F2 sul computer)
      {
        const q = toGame(e);
        if (q.x < 90 && q.y < 60) {
          const now = performance.now();
          this.cornerTaps = this.cornerTaps.filter((t) => now - t < 900);
          this.cornerTaps.push(now);
          if (this.cornerTaps.length >= 3) {
            this.cornerTaps = [];
            this.perf.show = !this.perf.show;
          }
        }
      }
      if (e.pointerType === 'touch') {
        this.lastTouchT = performance.now();
        input.touchUI = true;
        this.goFullscreen();
      }
      this.sfx.unlock();
      const p = toGame(e);
      // joystick: il dito appoggiato nella metà sinistra durante una corsa (non su ❚❚)
      input.joyEnabled = !!this.scene.racing && !this.paused;
      if (e.pointerType !== 'mouse' && !this.onPauseButton(p.x, p.y) && joyStart(e.pointerId, p.x, p.y)) {
        input.pointers.set(e.pointerId, p);
        return;
      }
      input.pointers.set(e.pointerId, p);
      // il mouse è gestito a parte (sinistro = colpo, destro = mira), anche con più tasti premuti insieme
      if (e.pointerType !== 'mouse') this.press(p.x, p.y);
    });
    ui.addEventListener('pointermove', (e) => {
      if (input.pointers.has(e.pointerId)) {
        const p = toGame(e);
        input.pointers.set(e.pointerId, p);
        joyMove(e.pointerId, p.x, p.y);
      }
    });
    const mouseGame = toGame;
    window.addEventListener('mousemove', (e) => {
      input.mouse = mouseGame(e);
    });
    ui.addEventListener('mousedown', (e) => {
      e.preventDefault();
      // Safari, dopo un tocco, manda anche un "clic" finto nello stesso punto: lo si ignora
      // (altrimenti premerebbe il pulsante della schermata appena comparsa, es. "Palio completo")
      if (performance.now() - this.lastTouchT < 900) return;
      this.sfx.unlock();
      input.padActive = false;
      input.mouse = mouseGame(e);
      if (e.button === 2) input.mouseAim = true;
      else if (e.button === 0) this.press(input.mouse.x, input.mouse.y);
    });
    window.addEventListener('mouseup', (e) => {
      if (e.button === 2) input.mouseAim = false;
    });
    const release = (e: PointerEvent) => {
      input.pointers.delete(e.pointerId);
      joyEnd(e.pointerId);
      if (input.pointers.size === 0) this.scene.up();
    };
    window.addEventListener('pointerup', release);
    window.addEventListener('pointercancel', release);
    window.addEventListener('keydown', (e) => {
      if (e.code.startsWith('Arrow') || ACTION_KEYS.has(e.code)) e.preventDefault();
      if (e.repeat) return;
      this.sfx.unlock();
      input.padActive = false;
      input.keys.add(e.code);
      if (e.code === 'F2' || e.code === 'KeyF') this.perf.show = !this.perf.show; // contatore FPS
      if (e.code === 'Escape' || e.code === 'KeyP') {
        this.togglePause();
        return;
      }
      if (ACTION_KEYS.has(e.code) && (this.paused || keyAllowed(e.code))) this.press(TASTO, TASTO);
    });
    window.addEventListener('keyup', (e) => {
      input.keys.delete(e.code);
      if (ACTION_KEYS.has(e.code)) this.scene.up();
    });
    window.addEventListener('blur', () => {
      input.keys.clear();
      input.mouseAim = false;
    });
    ui.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  private triedFullscreen = false;
  /** Sul telefono: al primo tocco schermo intero e blocco in orizzontale (dove il browser lo permette). */
  private goFullscreen(): void {
    if (this.triedFullscreen || document.fullscreenElement) return;
    this.triedFullscreen = true;
    const el = document.documentElement;
    if (!el.requestFullscreen) return;
    el.requestFullscreen({ navigationUI: 'hide' })
      .then(() => (screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> }).lock?.('landscape'))
      .catch(() => undefined);
  }

  createWorld(): void {
    this.world = new World();
    applySky(this.renderer, this.world.scene, assets.sky);
    this.world.setTimeOfDay(this.timeOfDay, this.renderer);
    this.setQuality(this.quality);
    this.aspetto();
  }

  /**
   * Prepara la scheda video per tutto ciò che c'è in scena (materiali, ombre, effetti).
   * Va chiamato quando la scena cambia (inizio corsa): così gli scatti non arrivano a metà gara.
   */
  warmUp(): void {
    if (!this.world) return;
    this.world.showForWarmUp(true);
    this.renderer.compile(this.world.scene, this.world.camera);
    if (this.postfx) this.postfx.warmUp();
    else this.renderer.render(this.world.scene, this.world.camera);
    this.world.showForWarmUp(false);
  }

  /** Alta: effetti completi e ombre definite. Leggera: per telefoni e computer meno potenti. */
  timeOfDay: TimeOfDay = loadTimeOfDay();

  /** Palio di giorno o di sera (con i fari accesi). */
  setTimeOfDay(t: TimeOfDay): void {
    this.timeOfDay = t;
    saveTimeOfDay(t);
    this.world.setTimeOfDay(t, this.renderer);
  }

  setQuality(q: Quality): void {
    this.quality = q;
    saveQuality(q);
    const ultra = q === 'ultra';
    horseSettings.realistic = q !== 'leggera';
    this.world.dustRich = q !== 'leggera'; // cavallo realistico con grafica Alta e Ultra (vale dalla prossima corsa)
    this.world.setShadowQuality(ultra ? 4096 : q === 'alta' && !MOBILE ? 2048 : 1024);
    // ombre morbide (più costose) solo in Ultra
    const shadowType = THREE.PCFShadowMap;
    if (this.renderer.shadowMap.type !== shadowType) {
      this.renderer.shadowMap.type = shadowType;
      this.renderer.shadowMap.needsUpdate = true;
      this.world.scene.traverse((o) => {
        const m = (o as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
        if (m) (Array.isArray(m) ? m : [m]).forEach((x) => (x.needsUpdate = true));
      });
    }
    // risoluzione: più alta = più nitido (gli schermi dei telefoni hanno il doppio dei pixel)
    this.maxPR = Math.min(window.devicePixelRatio || 1, ultra ? 1.5 : q === 'alta' ? (MOBILE ? 1.3 : 1.25) : 1);
    // passando ad Alta/Ultra dopo aver iniziato in Leggera, i file pesanti si scaricano in sottofondo
    if (q !== 'leggera' && (!assets.horseReal || !assets.riderReal || (!assets.skyHigh && !MOBILE))) {
      void loadHeavyAssets().then(({ skyChanged }) => {
        if (skyChanged) {
          applySky(this.renderer, this.world.scene, assets.sky);
          this.world.setTimeOfDay(this.timeOfDay, this.renderer);
        }
      });
    }
    // su uno schermo grande i pixel sono già tanti: in Alta non se ne disegnano più di quelli di uno schermo Full HD
    if (!ultra) this.maxPR = Math.min(this.maxPR, Math.max(PR_FLOOR, Math.sqrt(PIXEL_MAX / (this.cssSize.w * this.cssSize.h))));
    this.pr = this.maxPR;
    this.lenta = 0;
    this.riduzione = { prima: 0, inutili: 0, da: this.pr, ferma: false };
    this.applyPixelRatio();
    this.postfx?.dispose();
    // effetti a schermo intero (bagliore, ombre di contatto, sfocatura) solo in Ultra: ognuno ridisegna tutto lo schermo
    // Ultra: tutto (ombre di contatto, scia di velocità). Alta sul computer: colore da film e bagliore, leggeri.
    // Sui telefoni in Alta niente effetti a schermo intero (memoria): resta la vignettatura disegnata a parte.
    this.postfx = ultra
      ? new PostFX(this.renderer, this.world.scene, this.world.camera, this.cssSize.w, this.cssSize.h, { ssao: true, bloom: 0.12, speed: true })
      : q === 'alta' && !MOBILE
        ? new PostFX(this.renderer, this.world.scene, this.world.camera, this.cssSize.w, this.cssSize.h, { ssao: false, bloom: 0.08, speed: false })
        : MOBILE
          ? null
          : // Leggera sul computer: solo il passaggio finale (bordi levigati e colore), che costa pochissimo
            new PostFX(this.renderer, this.world.scene, this.world.camera, this.cssSize.w, this.cssSize.h, { ssao: false, bloom: 0, speed: false });
    this.warmUp();
  }

  private applyPixelRatio(): void {
    this.renderer.setPixelRatio(this.pr);
    this.renderer.setSize(this.cssSize.w, this.cssSize.h);
    this.postfx?.setSize(this.cssSize.w, this.cssSize.h, this.pr);
  }

  /** Misura la fluidità e, se serve, abbassa (o rialza) da sola la risoluzione. */
  private trackPerformance(dt: number): void {
    const p = this.perf;
    p.acc += dt;
    p.frames++;
    p.worst = Math.max(p.worst, dt);
    if (p.acc < 3) return;
    const avg = p.acc / p.frames;
    p.fps = Math.round(1 / avg);
    p.ms = Math.round(avg * 1000);
    p.timer = p.worst * 1000;
    p.acc = 0;
    p.frames = 0;
    p.worst = 0;
    // mai durante il rallentatore: cambiare risoluzione costa un attimo e si sentirebbe proprio al bersaglio
    if (document.visibilityState !== 'visible' || !this.world || this.world.focus !== null) return;
    // sul computer in gara non si cambia: rifare le immagini degli effetti può far lampeggiare lo schermo.
    // Si prende nota, e se serve si abbassa quando la prova finisce (vedi go). Preso dal Palio de Bastioli.
    if (!MOBILE && this.scene.racing) {
      if (!this.paused) this.lenta = Math.max(this.lenta, avg);
      return;
    }
    const r = this.riduzione;
    if (r.prima && avg > r.prima * 0.96) {
      // la risoluzione più bassa non ha aiutato: il limite è altrove (schermo a 30 Hz, risparmio energetico, processore)
      if (++r.inutili >= 2) {
        this.pr = r.da;
        r.ferma = true;
        this.applyPixelRatio();
      }
    } else if (r.prima) r.inutili = 0;
    r.prima = 0;
    if (avg > 1 / 55 && this.pr > PR_FLOOR && !r.ferma) {
      if (!r.inutili) r.da = this.pr;
      r.prima = avg;
      this.pr = Math.max(PR_FLOOR, Math.round((this.pr - 0.1) * 100) / 100);
      this.applyPixelRatio();
    } else if (!this.scene.racing && avg < 1 / 57 && this.pr < this.maxPR) {
      this.pr = Math.min(this.maxPR, Math.round((this.pr + 0.05) * 100) / 100);
      this.applyPixelRatio();
    }
  }

  /** Computer: il ritmo peggiore visto nella prova in corso (secondi a fotogramma, su 3 secondi). */
  private lenta = 0;

  /** Finita una prova che andava a scatti, la prossima si disegna con meno pixel (e i menu non li rialzano). */
  private alleggerisci(): void {
    const avg = this.lenta;
    this.lenta = 0;
    if (avg <= 1 / 55 || this.pr <= PR_FLOOR) return;
    this.pr = this.maxPR = risoluzioneDopo(this.pr, avg, PR_FLOOR);
    this.applyPixelRatio();
  }

  private vignetteCanvas: HTMLCanvasElement | null = null;
  private vignette(): HTMLCanvasElement {
    if (this.vignetteCanvas) return this.vignetteCanvas;
    const c = document.createElement('canvas');
    c.width = 480;
    c.height = 270;
    const v = c.getContext('2d')!;
    const gr = v.createRadialGradient(240, 135, 90, 240, 135, 290);
    gr.addColorStop(0, 'rgba(0,0,0,0)');
    gr.addColorStop(1, 'rgba(0,0,0,0.35)');
    v.fillStyle = gr;
    v.fillRect(0, 0, 480, 270);
    this.vignetteCanvas = c;
    return c;
  }

  /** Il nome della scheda video, mostrato con F2: serve a capire quanta grafica può reggere. */
  private get schedaVideo(): string {
    const gl = this.renderer.getContext();
    const info = gl.getExtension('WEBGL_debug_renderer_info');
    return String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
  }

  private drawPerf(g: CanvasRenderingContext2D): void {
    const p = this.perf;
    g.fillStyle = 'rgba(0,0,0,0.6)';
    g.fillRect(W / 2 - 190, 92, 380, 42);
    const col = p.fps >= 55 ? '#7dff8a' : p.fps >= 40 ? '#ffd27a' : '#ff6b6b';
    text(g, `${p.fps} FPS · ${p.ms} ms · picco ${Math.round(p.timer)} ms · ris. ${this.pr.toFixed(2)} · ${this.quality.toUpperCase()}${MOBILE ? ' TEL' : ''}`, W / 2, 104, 13, {
      color: col, align: 'center', baseline: 'middle', font: SANS, weight: 'bold',
    });
    text(g, `v. ${__VERSIONE__} · ${this.schedaVideo}`, W / 2, 122, 11, { color: '#fff', align: 'center', baseline: 'middle', font: SANS, maxWidth: 370 });
  }

  private cornerTaps: number[] = [];
  /** Gioco in pausa (solo durante corse e sfide). */
  paused = false;
  private pauseButtons: Button[] = [];
  /** true durante un Palio completo (non in allenamento): uscendo si perde. */
  inPalio = false;
  /** Gioco in 2: il rione del giocatore 2 (null = si gioca da soli). Resta scelto tornando al menu. */
  player2: RioneId | null = null;
  /**
   * Chi usa cosa (scelto nella schermata dei giocatori): [Giocatore 1, Giocatore 2].
   * Un numero = quel controller; 'wasd' / 'arrows' = metà tastiera; null = qualsiasi comando (gioco da soli).
   */
  controls: (ControlSource | null)[] = [null, null];
  /** Avviso mostrato nel menu di pausa (es. controller scollegato). */
  private pauseNotice = '';
  /** Come tornare al menu principale (lo imposta main.ts). */
  menuFactory: (() => Scene) | null = null;
  /** Il pulsante ❚❚, in alto a sinistra: sui telefoni lunghi segue il bordo (fuori dalla tacca). */
  private static get PAUSE_BTN(): { x: number; y: number; w: number; h: number } {
    return { x: Math.max(schermo.sicura.x0, schermo.intero.x0 * 0.8) + 12, y: 58, w: 44, h: 36 };
  }

  /** Mette in pausa o riprende. */
  togglePause(): void {
    if (!this.scene.racing) return;
    this.paused = !this.paused;
    this.pauseNotice = '';
    input.keys.clear();
    input.mouseAim = false;
    if (this.paused) this.buildPauseMenu();
  }

  private buildPauseMenu(): void {
    const x = W / 2 - 150;
    const can = this.scene.canRestart?.() ?? false;
    const list: Button[] = [{ x, y: 196, w: 300, h: 50, label: 'Riprendi', primary: true, onClick: () => this.togglePause() }];
    if (can && this.scene.restart) {
      list.push({
        x, y: 260, w: 300, h: 44, label: 'Ricomincia la prova',
        onClick: () => {
          this.paused = false;
          this.scene.restart!();
        },
      });
    }
    // visuale durante la mira: dagli occhi del cavaliere o da dietro (resta scelta anche per le prossime corse)
    const aimLabel = () => (getAimView() === 'occhi' ? 'Visuale in mira: cavaliere' : 'Visuale in mira: da dietro');
    const viewBtn: Button = {
      x, y: list.length === 2 ? 318 : 260, w: 300, h: 44, label: aimLabel(),
      onClick: () => {
        setAimView(getAimView() === 'occhi' ? 'dietro' : 'occhi');
        viewBtn.label = aimLabel();
      },
    };
    list.push(viewBtn);
    // contatore della fluidità (fotogrammi al secondo), per vedere come gira sul proprio computer
    const fpsLabel = () => (this.perf.show ? 'Contatore FPS: acceso' : 'Contatore FPS: spento');
    const fpsBtn: Button = {
      x, y: viewBtn.y + 54, w: 300, h: 40, label: fpsLabel(),
      onClick: () => {
        this.perf.show = !this.perf.show;
        fpsBtn.label = fpsLabel();
      },
    };
    list.push(fpsBtn);
    list.push({
      x, y: fpsBtn.y + 54, w: 300, h: 44, label: 'Menu principale',
      onClick: () => {
        this.paused = false;
        this.scene.dispose?.();
        this.tournament = null;
        if (this.menuFactory) this.go(this.menuFactory());
      },
    });
    this.pauseButtons = list;
  }

  private drawPause(g: CanvasRenderingContext2D): void {
    g.fillStyle = 'rgba(6,5,4,0.62)';
    pieno(g);
    const h = this.pauseButtons.length * 60 + 130;
    parchment(g, W / 2 - 200, 100, 400, h);
    text(g, 'PAUSA', W / 2, 152, 34, { color: COL.gold, align: 'center', weight: '700', spacing: 3 });
    ornament(g, W / 2, 168, 260);
    for (const b of this.pauseButtons) drawButton(g, b);
    if (this.inPalio) text(g, 'Uscendo, il Palio in corso andrà perso', W / 2, 100 + h - 18, 12, { color: COL.dim, align: 'center', font: SANS });
    if (this.pauseNotice) {
      g.fillStyle = 'rgba(120,20,20,0.92)';
      g.beginPath();
      g.roundRect(W / 2 - 280, 52, 560, 36, 8);
      g.fill();
      text(g, this.pauseNotice, W / 2, 75, 15, { color: '#fff', align: 'center', font: SANS, weight: '700' });
    }
  }

  /**
   * Un controller si è scollegato: se era in uso durante una corsa, si va in pausa
   * (così nessuno perde la prova mentre lo ricollega).
   */
  private onPadsLost(lost: number[]): void {
    const assigned = this.controls.filter((c): c is number => typeof c === 'number').map(masterPad);
    const relevant = lost.filter((n) => assigned.includes(n) || (assigned.length === 0 && input.padActive));
    if (!relevant.length || !this.scene.racing) return;
    const who = relevant.map((n) => padLabel(n)).join(' e ');
    if (!this.paused) this.togglePause();
    this.pauseNotice = `${who} scollegato: ricollegalo, poi premi Riprendi`;
  }

  /** Pulsante ❚❚ in alto a sinistra durante la corsa. */
  private drawPauseButton(g: CanvasRenderingContext2D): void {
    const b = Game.PAUSE_BTN;
    g.save();
    g.fillStyle = 'rgba(8,7,6,0.7)';
    g.beginPath();
    g.roundRect(b.x, b.y, b.w, b.h, 8);
    g.fill();
    g.strokeStyle = 'rgba(226,184,74,0.8)';
    g.lineWidth = 1.25;
    g.stroke();
    g.fillStyle = COL.gold;
    g.fillRect(b.x + 15, b.y + 10, 5, 16);
    g.fillRect(b.x + 25, b.y + 10, 5, 16);
    g.restore();
  }

  private onPauseButton(x: number, y: number): boolean {
    const b = Game.PAUSE_BTN;
    return x >= b.x - 6 && x <= b.x + b.w + 6 && y >= b.y - 6 && y <= b.y + b.h + 6;
  }

  /** Smista un tocco/clic: menu di pausa, pulsante ❚❚ o la scena. */
  private press(x: number, y: number): void {
    // appena cambiata schermata, un tocco "rimasto indietro" non deve premere i nuovi pulsanti
    if (!daTastiera(x) && this.sceneT < 0.45) return;
    if (this.paused) {
      pressButtons(this.pauseButtons, x, y);
      return;
    }
    if (this.scene.racing && !daTastiera(x) && this.onPauseButton(x, y)) {
      this.togglePause();
      return;
    }
    this.scene.down(x, y);
  }
  private sceneT = 0;
  private lastTouchT = -1e9;

  /**
   * Schermo diviso: ogni riquadro con la sua telecamera, senza effetti a schermo intero.
   * Le ombre si calcolano una volta sola per fotogramma (servono a tutte e due le inquadrature).
   */
  private renderSplit(campo: SplitView[]): void {
    const r = this.renderer;
    // i riquadri sono pensati sul campo 960×540: sullo schermo intero restano lì (ai lati, bande nere)
    const { x0, y0, x1, y1 } = schermo.intero;
    const views = campo.map((v) => ({ ...v, x: (v.x * W - x0) / (x1 - x0), y: (v.y * H - y0) / (y1 - y0), w: (v.w * W) / (x1 - x0), h: (v.h * H) / (y1 - y0) }));
    if (this.postfx) {
      // con il passaggio finale: bordi levigati e colore anche nello schermo diviso
      const auto = r.shadowMap.autoUpdate;
      this.postfx.renderRiquadri(views, (i) => {
        const v = views[i];
        v.camera.aspect = (v.w * this.cssSize.w) / Math.max(1, v.h * this.cssSize.h);
        v.camera.updateProjectionMatrix();
        r.shadowMap.autoUpdate = i === 0; // le ombre una volta sola per fotogramma
        r.render(this.world.scene, v.camera);
      });
      r.shadowMap.autoUpdate = auto;
      return;
    }
    const { w: cw, h: ch } = this.cssSize;
    const auto = r.shadowMap.autoUpdate;
    r.shadowMap.autoUpdate = false;
    r.shadowMap.needsUpdate = true;
    r.setScissorTest(false);
    r.clear(); // fuori dai riquadri: nero
    r.setScissorTest(true);
    for (const v of views) {
      const x = Math.round(v.x * cw);
      const w = Math.round(v.w * cw);
      const h = Math.round(v.h * ch);
      const y = Math.round((1 - v.y - v.h) * ch); // WebGL conta dal basso
      v.camera.aspect = w / Math.max(1, h);
      v.camera.updateProjectionMatrix();
      r.setViewport(x, y, w, h);
      r.setScissor(x, y, w, h);
      r.render(this.world.scene, v.camera);
    }
    r.setScissorTest(false);
    r.setViewport(0, 0, cw, ch);
    r.shadowMap.autoUpdate = auto;
  }
  private padTargets: Button[] = [];

  /** Tasti del controller appena premuti: pausa, menu (croce + ✕), colpo (□). */
  private handlePad(pressed: PadPress[]): void {
    for (const { k, pad } of pressed) {
      // a turno: durante la corsa i tasti degli altri controller non contano (la pausa sì, per tutti)
      const o = input.only;
      if (o !== null && !this.paused && k !== 'options' && (typeof o !== 'number' || masterPad(o) !== masterPad(pad))) continue;
      if (!this.paused && k !== 'options' && this.scene.padPress?.(k, pad)) continue;
      if (k === 'options') {
        this.togglePause();
      } else if (k === 'up' || k === 'down' || k === 'left' || k === 'right') {
        if (!this.paused && this.scene.padNav?.(k, uiFocus.focused)) continue;
        this.moveFocus(k);
      } else if (k === 'cross') {
        this.sfx.unlock();
        const f = uiFocus.focused;
        if (f && this.padTargets.includes(f)) this.press(f.x + f.w / 2, f.y + f.h / 2);
        else if (!this.paused && !this.scene.aiming) this.press(TASTO, TASTO);
      } else if (k === 'square') {
        if (!this.paused && this.scene.aiming) this.press(TASTO, TASTO);
      }
    }
  }

  /** Sposta la scelta sul pulsante più vicino nella direzione indicata. */
  private moveFocus(dir: 'up' | 'down' | 'left' | 'right'): void {
    const cur = uiFocus.focused;
    if (!cur) return;
    const [dx, dy] = dir === 'up' ? [0, -1] : dir === 'down' ? [0, 1] : dir === 'left' ? [-1, 0] : [1, 0];
    const cx = cur.x + cur.w / 2;
    const cy = cur.y + cur.h / 2;
    let best: Button | null = null;
    let bestScore = Infinity;
    for (const b of this.padTargets) {
      if (b === cur) continue;
      const ox = b.x + b.w / 2 - cx;
      const oy = b.y + b.h / 2 - cy;
      const along = ox * dx + oy * dy;
      const side = Math.abs(ox * dy - oy * dx);
      if (along <= 4 || side > along * 2.2) continue; // solo pulsanti davvero in quella direzione
      const score = along + side * 2.5;
      if (score < bestScore) {
        bestScore = score;
        best = b;
      }
    }
    if (best) {
      uiFocus.focused = best;
      this.sfx.beep(false);
    }
  }

  /**
   * Chi è in sella adesso: nel gioco in 2 a turno contano solo i suoi comandi.
   * null (o gioco da soli) = tutti i comandi.
   */
  focusPlayer(id: RioneId | null): void {
    const i = id && this.tournament ? this.tournament.players.indexOf(id) : -1;
    input.only = i >= 0 && this.tournament!.players.length > 1 ? this.controls[i] ?? null : null;
  }

  go(scene: Scene): void {
    // ogni schermata riparte con tutti i comandi; la corsa a turno sceglie poi chi guida
    if (!scene.racing) input.only = null;
    if (this.scene?.racing || this.lenta) this.alleggerisci();
    this.scene = scene;
    this.paused = false;
    this.fade = 0.35;
    this.sceneT = 0;
    // una corsa è il momento più pesante: se il gioco si chiude adesso, al prossimo avvio si torna a Leggera
    if ((scene as Scene & { racing?: boolean }).racing && this.quality !== 'leggera') markRisky();
  }

  start(scene: Scene): void {
    this.scene = scene;
    requestAnimationFrame((t) => {
      this.last = t;
      this.frame(t);
    });
  }

  /** Pixel dello schermo per unità di gioco. */
  private scala = 1;

  private resize(): void {
    // la scena 3D riempie tutto lo schermo; menu e scritte stanno in un riquadro 960×540 al centro, e ciò che avanza ai
    // lati (i telefoni sono più larghi, i tablet più alti) mostra ancora la scena
    const w = window.innerWidth;
    const h = window.innerHeight;
    const k = Math.min(w / W, h / H);
    this.scala = k;
    const mx = (w / k - W) / 2;
    const my = (h / k - H) / 2;
    // bordi da lasciare liberi (tacca, angoli tondi, barra di iPhone): li dice il browser
    const m = getComputedStyle(this.wrap);
    const [mt, mr, mb, ml] = [m.paddingTop, m.paddingRight, m.paddingBottom, m.paddingLeft].map((v) => (parseFloat(v) || 0) / k);
    schermo.intero = { x0: -mx, y0: -my, x1: W + mx, y1: H + my };
    schermo.sicura = { x0: ml - mx, y0: mt - my, x1: W + mx - mr, y1: H + my - mb };
    posizionaComandi(schermo.sicura);
    const uiDpr = Math.min(window.devicePixelRatio || 1, MOBILE ? 1.6 : 2);
    this.ui.style.width = `${w}px`;
    this.ui.style.height = `${h}px`;
    this.ui.width = Math.round(w * uiDpr);
    this.ui.height = Math.round(h * uiDpr);
    this.rs = Math.round(k * uiDpr * 100) / 100;
    this.cssSize = { w, h };
    this.applyPixelRatio();
    this.aspetto();
  }

  /** La telecamera del mondo prende le proporzioni dello schermo. */
  private aspetto(): void {
    if (!this.world) return;
    const aspect = this.cssSize.w / Math.max(1, this.cssSize.h);
    this.world.camera.aspect = aspect;
    // schermi più alti di 16:9 (tablet): si allarga in altezza invece di tagliare i lati dell'inquadratura
    this.world.camera.zoom = Math.min(1, aspect / (16 / 9));
    this.world.camera.updateProjectionMatrix();
  }

  /** Velo sfocato del rallentatore al bersaglio, quando la sfocatura vera (solo Ultra) non c'è. */
  private velo: Sfocatura | null = null;
  private veloK = 0;

  private sdt = 1 / 60;
  private fade = 0; // dissolvenza dal nero dopo un cambio di schermata

  private frame(t: number): void {
    // il tempo tra due fotogrammi oscilla (soprattutto sul telefono): lo si ammorbidisce, così cavallo e telecamera
    // scorrono senza piccoli scatti; i salti grossi (un attimo di blocco) vengono spalmati su pochi fotogrammi
    const raw = Math.min(0.05, Math.max(0.001, (t - this.last) / 1000));
    this.last = t;
    this.sdt += (raw - this.sdt) * 0.3;
    const dt = this.sdt;
    this.trackPerformance(dt);
    // dopo 8 secondi senza problemi la grafica scelta è considerata "sicura"
    const before = this.sceneT;
    this.sceneT += dt;
    if (before < 8 && this.sceneT >= 8) markSafe();
    // in pausa il tempo di gioco si ferma (la scena resta disegnata sotto il menu)
    this.handlePad(pollPad());
    const lost = takeDisconnects();
    if (lost.length) this.onPadsLost(lost);
    if (!this.paused) this.scene.update(dt);
    // brusio del pubblico: più forte in gara e quando si esulta
    if (this.world) this.sfx.ambience(this.paused ? 0.1 : (this.scene.racing ? 0.45 : 0.2) + this.world.cheerLevel * 0.7);
    if (this.world) {
      this.world.update(this.paused ? 0 : dt);
      const views = this.scene.views?.() ?? null;
      // al bersaglio lo sfondo si sfoca: in Ultra lo fa la post-produzione, altrimenti un velo del browser (quasi gratis)
      const vuole = !views && this.world.focus !== null && this.quality !== 'ultra' ? 1 : 0;
      this.veloK += (vuole - this.veloK) * Math.min(1, dt * 6);
      if (this.veloK > 0.01 || this.velo) (this.velo ??= new Sfocatura(1)).mostra([this.veloK]);
      if (views) {
        this.renderSplit(views);
      } else if (this.postfx) {
        // la sfocatura al rallentatore costa un secondo disegno della scena: solo con grafica Ultra
        this.postfx.setFocus(this.world.focus);
        this.postfx.setSpeed(this.paused ? 0 : this.world.speedFx);
        this.postfx.render();
        this.world.speedFx = 0; // ogni scena lo reimposta a ogni fotogramma
      } else {
        this.renderer.render(this.world.scene, this.world.camera);
      }
    }
    const g = this.g;
    // coordinate di gioco: il campo 960×540 al centro dello schermo
    const px = this.ui.width / this.cssSize.w;
    g.setTransform(this.scala * px, 0, 0, this.scala * px, -schermo.intero.x0 * this.scala * px, -schermo.intero.y0 * this.scala * px);
    g.clearRect(schermo.intero.x0 - 1, schermo.intero.y0 - 1, schermo.intero.x1 - schermo.intero.x0 + 2, schermo.intero.y1 - schermo.intero.y0 + 2);
    // vignettatura leggera disegnata sul livello dell'interfaccia (quasi gratis) quando non ci sono gli effetti Ultra
    if (this.world && !this.postfx && this.quality === 'alta') g.drawImage(this.vignette(), schermo.intero.x0, schermo.intero.y0, schermo.intero.x1 - schermo.intero.x0, schermo.intero.y1 - schermo.intero.y0);
    uiFocus.drawn = [];
    this.scene.draw(g);
    const nScene = uiFocus.drawn.length;
    if (this.scene.racing) {
      if (this.paused) this.drawPause(g);
      else this.drawPauseButton(g);
    }
    // pulsanti che si possono scegliere con il controller: quelli del menu di pausa, se aperto
    this.padTargets = this.paused ? uiFocus.drawn.slice(nScene) : uiFocus.drawn.slice(0, nScene);
    if (!this.padTargets.includes(uiFocus.focused as Button)) {
      uiFocus.focused = this.padTargets.find((b) => b.primary) ?? this.padTargets[0] ?? null;
    }
    if (this.fade > 0) {
      g.fillStyle = `rgba(6,5,4,${Math.min(1, this.fade / 0.35)})`;
      pieno(g);
      this.fade = Math.max(0, this.fade - dt);
    }
    if (this.perf.show) this.drawPerf(g);
    if (window.innerHeight > window.innerWidth * 1.05) this.drawRotateHint(g);
    requestAnimationFrame((n) => this.frame(n));
  }

  private drawRotateHint(g: CanvasRenderingContext2D): void {
    g.fillStyle = 'rgba(8,7,6,0.94)';
    pieno(g);
    text(g, '↻', W / 2, H / 2 - 40, 120, { color: COL.gold, align: 'center', baseline: 'middle', font: SERIF });
    text(g, 'Gira il telefono in orizzontale', W / 2, H / 2 + 70, 44, { color: COL.parchment, align: 'center', weight: 'bold' });
  }
}
