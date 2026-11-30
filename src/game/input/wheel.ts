// Kormány és pedál (és bármilyen játékvezérlő) a böngésző Gamepad API-ján át – és amit az nem
// lát (Chrome-ban az Xbox 360-as kormány), azt USB-ről, WebHID-en (hidWheel.ts).
//
// - A gombokat billentyűként kezeljük: minden lenyomás és felengedés egy „Wheel…” kódú
//   keydown/keyup eseményként megy tovább az ablakra, így a játék minden része (lövés, eszközök,
//   üzenet, beszéd, menü) ugyanúgy reagál rájuk, mint a billentyűkre. A beállításokban a gomb
//   egy műveletnél a billentyűk mellé kerül.
// - A kormányt és a pedálokat (tengelyek) a játék minden lépésben közvetlenül kiolvassa; a
//   tengelyeket a beállításokban kell betanítani, mert minden kormány máshogy jelentkezik
//   (a pedál lehet fordított, a tengelyek sorrendje eltér).

import { hidSupported, readHidPads, startHid } from './hidWheel';

/** Egy betanított tengely: melyik eszköz melyik tengelye, és mit mutat nyugalomban, illetve végállásban. */
export interface AxisCal {
  /** az eszköz neve (Gamepad.id); ha nincs ilyen csatlakoztatva, az első eszközt nézzük */
  pad: string;
  axis: number;
  /** a nyers érték nyugalomban (a kormány középen, a pedál felengedve) */
  rest: number;
  /** a nyers érték végállásban (a kormány jobbra, a pedál teljesen lenyomva) */
  full: number;
}

export interface WheelSettings {
  /** a beállításokban bekapcsolva: a kormány és a pedálok vezetik a tankot */
  enabled: boolean;
  steer: AxisCal | null;
  gas: AxisCal | null;
  brake: AxisCal | null;
  /** holtjáték (0–0,3): ekkora kitérés még nem számít */
  deadzone: number;
  /** a tank a kormány végállásának ekkora részénél fordul a leggyorsabban (0,2–1) */
  steerRange: number;
}

/** a kormány szinte minden eszközön az első tengely (balra −1, jobbra 1) */
const DEFAULT_STEER: AxisCal = { pad: '', axis: 0, rest: 0, full: 1 };

export const DEFAULT_WHEEL: WheelSettings = { enabled: false, steer: DEFAULT_STEER, gas: null, brake: null, deadzone: 0.04, steerRange: 0.5 };

/** Egy csatlakoztatott eszköz pillanatnyi állapota (a Gamepad szükséges része). */
export interface PadState {
  id: string;
  axes: readonly number[];
  buttons: readonly { pressed: boolean; value: number }[];
}

const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));

/** A csatlakoztatott eszközök (a sorrendjük a böngészőé; utánuk az USB-n – WebHID – olvasott kormányok). */
export function readPads(): PadState[] {
  if (typeof navigator === 'undefined') return [];
  let list: (Gamepad | null)[] = [];
  try {
    if (typeof navigator.getGamepads === 'function') list = Array.from(navigator.getGamepads());
  } catch {
    list = []; // pl. ha a böngésző tiltja (nem biztonságos oldal)
  }
  const pads = list.filter((p): p is Gamepad => !!p && p.connected !== false).map(normalizePad);
  const usb = readHidPads(pads.map((p) => p.id));
  return usb.length ? [...pads, ...usb.map(normalizePad)] : pads;
}

/** Az Xbox-os (XInput) kormányon a két pedál a két ravasz helyén van: a 7. és a 8. gomb (0-tól: 6, 7). */
export const TRIGGER_BUTTONS = [6, 7] as const;
const RELEASED = { pressed: false, value: 0 };

/**
 * Az Xbox 360-as (XInput) kormányokat (pl. Thrustmaster Ferrari 458 Italia) a böngésző
 * „standard” kiosztású játékvezérlőnek látja: a kormány a 0. tengely, de a pedálok nem
 * tengelyek, hanem a két analóg ravaszgomb (0…1). Ezeket a tengelysor végére tesszük
 * (a szokásos 4 tengely után a 4. a bal, az 5. a jobb ravasz), így a pedál ugyanúgy
 * betanítható; gombként pedig nem jelentkeznek (a pedál lenyomása ne süssön el semmit).
 */
export function normalizePad(pad: PadState & { mapping?: string }): PadState {
  // (az XInput-eszközt a böngésző általában „standard” kiosztásúnak jelzi; ha mégsem, a neve elárulja)
  const xinput = pad.mapping === 'standard' || /xinput/i.test(pad.id);
  if (!xinput || pad.buttons.length <= TRIGGER_BUTTONS[1]) return pad;
  const triggers = TRIGGER_BUTTONS.map((i) => pad.buttons[i].value);
  return {
    id: pad.id,
    axes: [...pad.axes, ...triggers],
    buttons: pad.buttons.map((b, i) => ((TRIGGER_BUTTONS as readonly number[]).includes(i) ? RELEASED : b)),
  };
}

/** A tengely nyers értéke (ha az eszköz nincs meg, az első eszközé; ha az sincs: null). */
export function rawAxis(pads: readonly PadState[], cal: AxisCal): number | null {
  const pad = pads.find((p) => p.id === cal.pad) ?? pads[0];
  const v = pad?.axes[cal.axis];
  return typeof v === 'number' && Number.isFinite(v) ? v : null;
}

/** A nyers érték a betanítás szerint: 0 nyugalomban, 1 végállásban (a másik irányban negatív). */
export function axisPosition(raw: number, cal: AxisCal): number {
  const span = cal.full - cal.rest;
  return Math.abs(span) < 1e-6 ? 0 : (raw - cal.rest) / span;
}

/** Pedál: 0 (felengedve) … 1 (lenyomva), a holtjáték után. */
export function pedalValue(raw: number, cal: AxisCal, deadzone: number): number {
  const t = axisPosition(raw, cal);
  return clamp((t - deadzone) / (1 - deadzone), 0, 1);
}

/** Kormány: −1 (balra) … 1 (jobbra); a holtjáték után, a steerRange-nél már teljes. */
export function steerValue(raw: number, cal: AxisCal, deadzone: number, steerRange: number): number {
  const t = clamp(axisPosition(raw, cal), -1, 1);
  const a = Math.max(0, Math.abs(t) - deadzone) / (1 - deadzone);
  return Math.sign(t) * clamp(a / Math.max(0.05, steerRange), 0, 1);
}

/** A kormány és a pedálok szerinti gáz (−1 tolatás … 1 előre) és fordulás (−1 … 1). */
export function wheelDrive(pads: readonly PadState[], wheel: WheelSettings): { throttle: number; turn: number } {
  if (!wheel.enabled || !pads.length) return { throttle: 0, turn: 0 };
  const read = (cal: AxisCal | null, f: (raw: number, cal: AxisCal) => number): number => {
    if (!cal) return 0;
    const raw = rawAxis(pads, cal);
    return raw === null ? 0 : f(raw, cal);
  };
  const gas = read(wheel.gas, (r, c) => pedalValue(r, c, wheel.deadzone));
  const brake = read(wheel.brake, (r, c) => pedalValue(r, c, wheel.deadzone));
  const turn = read(wheel.steer, (r, c) => steerValue(r, c, wheel.deadzone, wheel.steerRange));
  return { throttle: gas - brake, turn };
}

// --- gombok: billentyűként -----------------------------------------------------------------

/** A gomb billentyűkódja: az első eszközön „Wheel5”, a többin „Wheel2-5” (2. eszköz). */
export function buttonCode(padIndex: number, button: number): string {
  return padIndex === 0 ? `Wheel${button}` : `Wheel${padIndex + 1}-${button}`;
}

export const isWheelCode = (code: string): boolean => /^Wheel\d+(-\d+)?$/.test(code);

/** A gomb kiírható neve (1-től számozva, ahogy a kormányok tesztprogramjai is). */
export function wheelCodeName(code: string): string {
  const m = /^Wheel(?:(\d+)-)?(\d+)$/.exec(code);
  if (!m) return code;
  const button = Number(m[2]) + 1;
  return m[1] ? `${m[1]}. eszköz ${button}. gomb` : `Kormánygomb ${button}`;
}

/** Az utolsó kormánymozdulat vagy gombnyomás ideje (performance.now) – ebből tudjuk, hogy kormánnyal játszik-e. */
let lastActivity = -Infinity;
export const wheelActivityAt = (): number => lastActivity;

/** A nyomon követett állapot: a lenyomott gombok és a tengelyek utolsó „mozdulatnyi” értéke. */
const pressed = new Set<string>();
const axisMark = new Map<string, number>();
/** ekkora tengelymozgás már szándékos mozdulat (a pedálok nyugalmi zaja ennél kisebb) */
const ACTIVITY_STEP = 0.12;

function emit(type: 'keydown' | 'keyup', code: string): void {
  window.dispatchEvent(new KeyboardEvent(type, { code, key: code, bubbles: true, cancelable: true }));
}

/** Egy lekérdezés: a gombok változásai billentyűeseményként mennek tovább. */
export function pollWheel(now = performance.now()): void {
  const pads = readPads();
  const seen = new Set<string>();
  pads.forEach((pad, p) => {
    pad.buttons.forEach((b, i) => {
      const code = buttonCode(p, i);
      if (b.pressed || b.value > 0.5) seen.add(code);
    });
    pad.axes.forEach((v, i) => {
      const key = `${p}:${i}`;
      const mark = axisMark.get(key);
      if (mark === undefined) axisMark.set(key, v);
      else if (Math.abs(v - mark) > ACTIVITY_STEP) {
        axisMark.set(key, v);
        lastActivity = now;
      }
    });
  });
  for (const code of pressed) {
    if (!seen.has(code)) {
      pressed.delete(code);
      emit('keyup', code);
    }
  }
  for (const code of seen) {
    if (!pressed.has(code)) {
      pressed.add(code);
      lastActivity = now;
      emit('keydown', code);
    }
  }
}

let started = false;

/** a böngésző csatlakozási jelzései (a kormány-ellenőrzés jelentéséhez; az utolsó néhány) */
export const padEvents: string[] = [];

/** A kormány figyelése az oldal teljes élete alatt (képkockánként). */
export function startWheel(): void {
  if (started || typeof window === 'undefined') return;
  started = true;
  startHid();
  if (typeof navigator.getGamepads !== 'function' && !hidSupported()) return;
  const note = (text: string): void => {
    padEvents.push(`${new Date().toLocaleTimeString('hu-HU')} ${text}`);
    if (padEvents.length > 6) padEvents.shift();
  };
  window.addEventListener('gamepadconnected', (ev) => note(`csatlakozott: „${ev.gamepad.id}” (kiosztás: ${ev.gamepad.mapping || 'nincs'})`));
  window.addEventListener('gamepaddisconnected', (ev) => note(`levált: „${ev.gamepad.id}”`));
  const loop = (): void => {
    pollWheel();
    window.requestAnimationFrame(loop);
  };
  window.requestAnimationFrame(loop);
}

// --- betanítás -----------------------------------------------------------------------------

/**
 * Egy tengely betanítása: a játékos végállásba viszi a kormányt / lenyomja a pedált, majd
 * visszaengedi. Az a tengely nyer, amelyik a legtöbbet mozdult; a nyugalmi érték az, ahol a
 * végén megállt, a végállás a tőle legtávolabbi szélső érték. (Egyes pedálok az első mozdulatig
 * 0-t jeleznek, ezért a kezdő értékre nem építünk.)
 */
interface AxisTrace {
  pad: string;
  axis: number;
  min: number;
  max: number;
  last: number;
  /** az utolsó mozdulás ideje */
  still: number;
  /** a tengely odamozdult a minimumához, illetve a maximumához (nem eleve ott volt) */
  wentLow: boolean;
  wentHigh: boolean;
}

export class AxisLearner {
  private readonly range = new Map<string, AxisTrace>();

  constructor(
    /** a kormánynál a középállás 0 körül van: ha a végén ott áll meg, az pontosan 0 */
    private readonly centered: boolean,
    /** ezeket a tengelyeket nem nézi (pl. a pedálnál a kormányt, ha közben véletlenül elfordul) */
    private readonly exclude: readonly AxisCal[] = [],
  ) {}

  private excluded(pad: PadState, p: number, axis: number): boolean {
    return this.exclude.some((c) => c.axis === axis && (c.pad === pad.id || (c.pad === '' && p === 0)));
  }

  /** Egy lekérdezés; ha a betanítás kész, visszaadja az eredményt. */
  feed(pads: readonly PadState[], now: number): AxisCal | null {
    pads.forEach((pad, p) => {
      pad.axes.forEach((v, axis) => {
        if (this.excluded(pad, p, axis)) return;
        const key = `${p}:${axis}`;
        const r = this.range.get(key);
        if (!r) {
          this.range.set(key, { pad: pad.id, axis, min: v, max: v, last: v, still: now, wentLow: false, wentHigh: false });
          return;
        }
        // végállás az, ahová legalább félútnyit mozdult (ami eleve ott volt – pl. már lenyomott pedál –, az nem)
        if (r.max - v >= 0.5) r.wentLow = true;
        if (v - r.min >= 0.5) r.wentHigh = true;
        r.min = Math.min(r.min, v);
        r.max = Math.max(r.max, v);
        if (Math.abs(v - r.last) > 0.02) r.still = now;
        r.last = v;
      });
    });
    let best: AxisTrace | null = null;
    for (const r of this.range.values()) if (!best || r.max - r.min > best.max - best.min) best = r;
    if (!best || best.max - best.min < 0.5) return null;
    // a végén vissza kell engedni: a mostani állás messze a szélsőtől, és fél másodperce nem mozdul
    const far = Math.max(best.last - best.min, best.max - best.last);
    if (far < 0.5 || now - best.still < 500) return null;
    let rest = best.last;
    if (this.centered && Math.abs(rest) < 0.2) rest = 0;
    const low = Math.abs(best.min - rest) > Math.abs(best.max - rest);
    // a végállásba a betanítás alatt kellett eljutnia (nyomva tartott pedálnál még nem tudjuk, melyik a nyugalmi állás)
    if (low ? !best.wentLow : !best.wentHigh) return null;
    const full = low ? best.min : best.max;
    return { pad: best.pad, axis: best.axis, rest, full };
  }
}

/** A tengelybeállítás ellenőrzése (sérült vagy régi mentés ellen). */
export function sanitizeWheel(raw: unknown): WheelSettings {
  const w = (raw && typeof raw === 'object' ? raw : {}) as Partial<Record<keyof WheelSettings, unknown>>;
  const num = (v: unknown, lo: number, hi: number, d: number): number => (typeof v === 'number' && Number.isFinite(v) ? clamp(v, lo, hi) : d);
  const cal = (v: unknown): AxisCal | null => {
    if (!v || typeof v !== 'object') return null;
    const c = v as Partial<Record<keyof AxisCal, unknown>>;
    if (typeof c.pad !== 'string' || typeof c.axis !== 'number' || !Number.isInteger(c.axis) || c.axis < 0 || c.axis > 63) return null;
    if (typeof c.rest !== 'number' || typeof c.full !== 'number' || !Number.isFinite(c.rest) || !Number.isFinite(c.full)) return null;
    if (Math.abs(c.full - c.rest) < 0.1) return null;
    return { pad: c.pad.slice(0, 200), axis: c.axis, rest: c.rest, full: c.full };
  };
  return {
    enabled: w.enabled === true,
    steer: cal(w.steer) ?? { ...DEFAULT_STEER },
    gas: cal(w.gas),
    brake: cal(w.brake),
    deadzone: num(w.deadzone, 0, 0.3, DEFAULT_WHEEL.deadzone),
    steerRange: num(w.steerRange, 0.2, 1, DEFAULT_WHEEL.steerRange),
  };
}
