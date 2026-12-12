import { beforeEach, describe, expect, it } from 'vitest';
import { livePads, masterPad, padConnected, pollPad, resetPadsForTest, takeDisconnects } from './gamepad';
import { controlsFor, input } from './input';

/** Un controller finto come lo vede Chrome. */
interface Fake {
  index: number;
  id: string;
  connected: boolean;
  mapping: string;
  axes: number[];
  buttons: { pressed: boolean; value: number }[];
}
const DS = 'DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)';
const XB = 'Xbox 360 Controller (XInput STANDARD GAMEPAD)';

function fake(index: number, id: string): Fake {
  return { index, id, connected: true, mapping: 'standard', axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })) };
}
let pads: (Fake | null)[] = [];
function press(p: Fake, b: number, on = true): void {
  p.buttons[b] = { pressed: on, value: on ? 1 : 0 };
}

beforeEach(() => {
  resetPadsForTest();
  pads = [];
  Object.defineProperty(globalThis, 'navigator', { value: { getGamepads: () => pads }, configurable: true });
});

describe('controller', () => {
  it('due controller PlayStation veri: ognuno ha il suo numero e i suoi comandi', () => {
    const a = fake(0, DS);
    const b = fake(1, DS);
    pads = [a, b];
    pollPad(0);
    press(a, 0);
    expect(pollPad(16)).toEqual([{ k: 'cross', pad: 0 }]);
    press(a, 0, false);
    press(b, 0);
    expect(pollPad(500)).toEqual([{ k: 'cross', pad: 1 }]);
    b.buttons[7] = { pressed: true, value: 1 }; // R2 sul secondo
    pollPad(520);
    expect(controlsFor(1).spur).toBe(true);
    expect(controlsFor(0).spur).toBe(false);
    expect(livePads()).toEqual([0, 1]);
  });

  it('lo stesso controller visto due volte (Steam): una pressione sola, e il secondo controller resta libero', () => {
    const ds = fake(0, DS);
    const copy = fake(1, XB);
    const friend = fake(2, DS);
    pads = [ds, copy, friend];
    pollPad(0);
    // ✕ sul DualSense: arriva anche dalla copia Xbox nello stesso istante
    press(ds, 0);
    press(copy, 0);
    expect(pollPad(16)).toEqual([{ k: 'cross', pad: 0 }]);
    expect(livePads()).toEqual([0, 2]);
    // ✕ dell'amico: è il secondo giocatore
    press(friend, 0);
    expect(pollPad(800)).toEqual([{ k: 'cross', pad: 2 }]);
  });

  it('la copia arriva un fotogramma prima: niente doppia pressione, e vale il controller vero', () => {
    const ds = fake(0, DS);
    const copy = fake(1, XB);
    pads = [ds, copy];
    pollPad(0);
    press(copy, 0);
    const first = pollPad(16);
    press(ds, 0);
    const second = pollPad(33);
    expect(first.length + second.length).toBe(1);
    expect(masterPad(1)).toBe(0);
    expect(masterPad(first[0].pad)).toBe(0);
  });

  it('due amici che premono ✕ quasi insieme non restano uniti per sempre', () => {
    const a = fake(0, DS);
    const b = fake(1, DS);
    pads = [a, b];
    pollPad(0);
    press(a, 0);
    press(b, 0);
    pollPad(16); // scambiati per un controller solo
    press(a, 0, false);
    press(b, 0, false);
    pollPad(100);
    // poi il secondo preme da solo: era un controller vero
    press(b, 2);
    pollPad(1000);
    pollPad(1300);
    expect(livePads()).toEqual([0, 1]);
  });

  it('scollegato e ricollegato: riprende lo stesso numero, gli altri non cambiano', () => {
    const a = fake(0, DS);
    const b = fake(1, DS);
    pads = [a, b];
    pollPad(0);
    pads = [null, b];
    pollPad(16);
    expect(takeDisconnects()).toEqual([0]);
    expect(padConnected(0)).toBe(false);
    b.buttons[7] = { pressed: true, value: 1 };
    pollPad(32);
    expect(controlsFor(1).spur).toBe(true); // il secondo resta il secondo
    // torna in un'altra posizione del browser
    const a2 = fake(2, DS);
    pads = [null, b, a2];
    pollPad(48);
    expect(padConnected(0)).toBe(true);
    expect(input.pads.length).toBe(2);
  });
});
