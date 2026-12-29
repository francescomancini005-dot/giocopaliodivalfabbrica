import { describe, expect, it } from 'vitest';
import { EV_RING, EV_THRUST, Playback, setReplayPref, wantReplay, type BaseFrame } from './replay';

interface F extends BaseFrame {
  x: number;
}

const frames: F[] = Array.from({ length: 100 }, (_, i) => ({ dt: 0.1, ev: i === 40 ? EV_THRUST | EV_RING : 0, x: i }));

describe('replay', () => {
  it('trova il colpo e salta senza far scattare gli eventi precedenti', () => {
    const pb = new Playback(frames);
    expect(pb.timeOf(EV_RING)).toBeCloseTo(4.1);
    pb.seek(3.5);
    expect(pb.advance(0.3)).toBe(0);
    expect(pb.advance(0.4) & EV_THRUST).toBeTruthy();
    pb.seek(2); // si torna indietro per la seconda angolazione: il colpo si rivede
    expect(pb.advance(2.5) & EV_THRUST).toBeTruthy();
  });

  it('interpola tra due fotogrammi', () => {
    const pb = new Playback(frames);
    pb.seek(1.05);
    const { a, b, f } = pb.sample();
    expect(a.x + (b.x - a.x) * f).toBeCloseTo(9.5, 0);
  });

  it('rispetta la scelta del menu', () => {
    setReplayPref('tutti');
    expect(wantReplay(false)).toBe(true);
    setReplayPref('migliori');
    expect(wantReplay(false)).toBe(false);
    expect(wantReplay(true)).toBe(true);
    setReplayPref('nessuno');
    expect(wantReplay(true)).toBe(false);
    setReplayPref('tutti');
  });
});
