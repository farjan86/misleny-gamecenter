// Kormány és pedál: a tengelyek átszámítása, a betanítás és a beállítások mentése.
import { describe, expect, it } from 'vitest';
import { AxisLearner, buttonCode, DEFAULT_WHEEL, isWheelCode, normalizePad, pedalValue, sanitizeWheel, steerValue, wheelCodeName, wheelDrive, type AxisCal, type PadState, type WheelSettings } from '../src/game/input/wheel';
import { keyName, playKeys, saveSettings, type Settings } from '../src/game/settings';

/** Egy „kormány”: 0. tengely a kormány, 2. a gáz, 3. a fék (fordított pedálok: felengedve +1). */
function pad(steer: number, gas: number, brake: number, id = 'Ferrari kormány'): PadState {
  return { id, axes: [steer, 0, 1 - 2 * gas, 1 - 2 * brake], buttons: [] };
}
const steerCal: AxisCal = { pad: 'Ferrari kormány', axis: 0, rest: 0, full: 1 };
const gasCal: AxisCal = { pad: 'Ferrari kormány', axis: 2, rest: 1, full: -1 };
const brakeCal: AxisCal = { pad: 'Ferrari kormány', axis: 3, rest: 1, full: -1 };
const wheel: WheelSettings = { ...DEFAULT_WHEEL, enabled: true, steer: steerCal, gas: gasCal, brake: brakeCal, deadzone: 0.05, steerRange: 0.5 };

describe('Xbox 360-as kormány (XInput, „standard” kiosztás)', () => {
  /** Ferrari 458 Italia: kormány a 0. tengely, fék a 6., gáz a 7. (analóg) gomb */
  const xbox = (steer: number, gas: number, brake: number) =>
    normalizePad({
      id: 'Xbox 360 Controller (XInput STANDARD GAMEPAD)',
      mapping: 'standard',
      axes: [steer, 0, 0, 0],
      buttons: Array.from({ length: 17 }, (_, i) => {
        const value = i === 6 ? brake : i === 7 ? gas : i === 0 ? 1 : 0;
        return { pressed: value > 0.1, value };
      }),
    });

  it('a ravaszgomb-pedálok a 4. és 5. tengelyre kerülnek, gombként nem jelentkeznek', () => {
    const p = xbox(0.3, 0.8, 0.2);
    expect(p.axes).toEqual([0.3, 0, 0, 0, 0.2, 0.8]);
    expect(p.buttons[6].pressed).toBe(false);
    expect(p.buttons[7].pressed).toBe(false);
    expect(p.buttons[0].pressed).toBe(true); // a többi gomb marad
  });

  it('a pedál betanítható, és vezet', () => {
    const learner = new AxisLearner(false, [steerCal]);
    let t = 0;
    for (const g of [0, 0.5, 1, 1, 0.5, 0]) learner.feed([xbox(0, g, 0)], (t += 50));
    let gas: AxisCal | null = null;
    for (let i = 0; i < 20 && !gas; i++) gas = learner.feed([xbox(0, 0, 0)], (t += 50));
    expect(gas).toMatchObject({ axis: 5, rest: 0, full: 1 });
    const brake: AxisCal = { pad: gas!.pad, axis: 4, rest: 0, full: 1 };
    const settings: WheelSettings = { ...DEFAULT_WHEEL, enabled: true, steer: { ...steerCal, pad: gas!.pad }, gas, brake, deadzone: 0.05 };
    expect(wheelDrive([xbox(0, 1, 0)], settings).throttle).toBe(1);
    expect(wheelDrive([xbox(0, 0, 1)], settings).throttle).toBe(-1);
    expect(wheelDrive([xbox(1, 0, 0)], settings).turn).toBe(1);
  });

  it('az XInput-eszköz kiosztás nélkül is (a neve alapján) átalakul', () => {
    const p = normalizePad({
      id: 'xinput',
      mapping: '',
      axes: [0.5, 0, 0, 0],
      buttons: Array.from({ length: 17 }, (_, i) => ({ pressed: i === 7, value: i === 7 ? 0.9 : 0 })),
    });
    expect(p.axes).toEqual([0.5, 0, 0, 0, 0, 0.9]);
    expect(p.buttons[7].pressed).toBe(false);
  });

  it('a nem standard kiosztású kormány változatlan', () => {
    const p = { id: 'x', mapping: '', axes: [0.1, 0.2], buttons: [{ pressed: true, value: 1 }] };
    expect(normalizePad(p)).toBe(p);
  });
});

describe('kormány: átszámítás', () => {
  it('a pedál fordított tengelye is 0…1 lesz, a holtjáték alatt 0', () => {
    expect(pedalValue(1, gasCal, 0.05)).toBe(0);
    expect(pedalValue(-1, gasCal, 0.05)).toBe(1);
    expect(pedalValue(0.96, gasCal, 0.05)).toBe(0); // 2% lenyomás: holtjáték
    expect(pedalValue(0, gasCal, 0)).toBeCloseTo(0.5);
  });

  it('a kormány a végállás felénél már teljes kanyar, középen semmi', () => {
    expect(steerValue(0, steerCal, 0.05, 0.5)).toBe(0);
    expect(steerValue(0.03, steerCal, 0.05, 0.5)).toBe(0);
    expect(steerValue(0.6, steerCal, 0.05, 0.5)).toBe(1);
    expect(steerValue(-0.6, steerCal, 0.05, 0.5)).toBe(-1);
    const quarter = steerValue(0.275, steerCal, 0.05, 0.5);
    expect(quarter).toBeGreaterThan(0.4);
    expect(quarter).toBeLessThan(0.6);
  });

  it('gáz: előre, fék: tolatás; a kormány fordít', () => {
    expect(wheelDrive([pad(0, 1, 0)], wheel)).toEqual({ throttle: 1, turn: 0 });
    expect(wheelDrive([pad(0, 0, 1)], wheel).throttle).toBe(-1);
    expect(wheelDrive([pad(-1, 0.5, 0)], wheel).turn).toBe(-1);
    expect(wheelDrive([pad(0, 0.5, 0)], wheel).throttle).toBeCloseTo(0.47, 1);
  });

  it('kikapcsolva, vagy ha nincs eszköz, nem vezet', () => {
    expect(wheelDrive([pad(1, 1, 0)], { ...wheel, enabled: false })).toEqual({ throttle: 0, turn: 0 });
    expect(wheelDrive([], wheel)).toEqual({ throttle: 0, turn: 0 });
  });

  it('ha a betanított eszköz neve nem egyezik, az első eszközt használja', () => {
    expect(wheelDrive([pad(0, 1, 0, 'másik név')], wheel).throttle).toBe(1);
  });
});

describe('kormány: betanítás', () => {
  /** Egy tengely mozgatása: időpontonként a tengelyek értékei. */
  function learn(centered: boolean, frames: number[][]): AxisCal | null {
    const learner = new AxisLearner(centered);
    let result: AxisCal | null = null;
    frames.forEach((axes, i) => {
      result ??= learner.feed([{ id: 'K', axes, buttons: [] }], i * 50);
    });
    return result;
  }
  const hold = (axes: number[], n: number): number[][] => Array.from({ length: n }, () => axes);

  it('pedál: az első mozdulatig 0-t jelez, felengedve +1 – mégis jól tanul (nyugalom +1, végállás −1)', () => {
    const frames = [...hold([0, 0, 0, 0], 4), [0, 0, 0, 0], [0, 0, 0.2, 0], [0, 0, -0.6, 0], ...hold([0, 0, -1, 0], 4), [0, 0, 0.3, 0], ...hold([0, 0, 1, 0], 14)];
    expect(learn(false, frames)).toEqual({ pad: 'K', axis: 2, rest: 1, full: -1 });
  });

  it('kormány: jobbra, majd vissza középre – a közép pontosan 0', () => {
    const frames = [...hold([0.01, 0, 1, 1], 3), [0.4, 0, 1, 1], ...hold([0.9, 0, 1, 1], 4), [0.3, 0, 1, 1], ...hold([0.04, 0, 1, 1], 14)];
    expect(learn(true, frames)).toEqual({ pad: 'K', axis: 0, rest: 0, full: 0.9 });
  });

  it('amíg nincs visszaengedve, vagy alig mozdult, nem fejeződik be', () => {
    expect(learn(false, [...hold([0, 0, 1, 1], 3), ...hold([0, 0, -1, 1], 20)])).toBeNull();
    expect(learn(false, [...hold([0, 0, 1, 1], 3), ...hold([0, 0, 0.8, 1], 20)])).toBeNull();
  });

  it('ha a pedál már a betanítás előtt le volt nyomva, a felengedés után még egy lenyomásra vár', () => {
    const released = [...hold([0, 0, -1, 1], 3), ...hold([0, 0, 1, 1], 14)];
    expect(learn(false, released)).toBeNull();
    expect(learn(false, [...released, ...hold([0, 0, -1, 1], 3), ...hold([0, 0, 1, 1], 14)])).toEqual({ pad: 'K', axis: 2, rest: 1, full: -1 });
  });
});

describe('kormány: gombok és beállítások', () => {
  it('a gombok kódjai és nevei', () => {
    expect(buttonCode(0, 4)).toBe('Wheel4');
    expect(buttonCode(1, 4)).toBe('Wheel2-4');
    expect(isWheelCode('Wheel4') && isWheelCode('Wheel2-4')).toBe(true);
    expect(isWheelCode('KeyW')).toBe(false);
    expect(wheelCodeName('Wheel4')).toBe('Kormánygomb 5');
    expect(keyName('Wheel2-0')).toBe('2. eszköz 1. gomb');
  });

  it('mentés: a kormánygomb csak a kormány oszlopába kerülhet, egy gomb egy művelethez', () => {
    const raw = { keys: { fire: ['Space', 'Wheel3'] }, wheelKeys: { fire: 'Wheel5', boost: 'Wheel5', mine: 'KeyQ' }, wheel: { enabled: true } } as unknown as Settings;
    const s = saveSettings(raw);
    expect(s.keys.fire).toEqual(['Space']);
    expect(s.wheelKeys.fire).toBe('Wheel5');
    expect(s.wheelKeys.boost).toBe('');
    expect(s.wheelKeys.mine).toBe('');
    expect(s.wheel.enabled).toBe(true);
    expect(s.wheel.steer).toEqual({ pad: '', axis: 0, rest: 0, full: 1 });
  });

  it('a játékban a kormánygombok a billentyűk mellé kerülnek – de csak bekapcsolt kormánnyal', () => {
    const s = saveSettings({ wheelKeys: { fire: 'Wheel5', turretLeft: 'Wheel8' }, wheel: { enabled: true } } as unknown as Settings);
    expect(playKeys(s).fire).toEqual(['Space', 'Wheel5']);
    expect(playKeys(s).turretLeft).toEqual(['Wheel8']);
    expect(playKeys({ ...s, wheel: { ...s.wheel, enabled: false } }).fire).toEqual(['Space']);
  });

  it('a sérült kormánybeállítás alapértékre áll', () => {
    const w = sanitizeWheel({ steer: { pad: 1 }, gas: { pad: 'x', axis: 2, rest: 1, full: 1 }, deadzone: 9, steerRange: 'a' });
    expect(w.steer).toEqual({ pad: '', axis: 0, rest: 0, full: 1 });
    expect(w.gas).toBeNull();
    expect(w.deadzone).toBe(0.3);
    expect(w.steerRange).toBe(DEFAULT_WHEEL.steerRange);
    expect(w.enabled).toBe(false);
  });
});
