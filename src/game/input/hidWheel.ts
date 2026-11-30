// Kormány közvetlenül USB-ről (WebHID) – azokhoz a kormányokhoz, amelyeket a böngésző
// kormányfigyelése (Gamepad API) nem lát.
//
// Kipróbálva (Thrustmaster Ferrari 458, Xbox 360-as kormány, Windows 11): a Chrome és az Edge a
// Gamepad API-n egyáltalán nem jelzi (a Windows „kormány” altípusú XInput-eszköznek, a
// Windows.Gaming.Input RacingWheel-nek sorolja, nem Gamepad-nek), a Firefox igen. A Chrome viszont
// WebHID-en látja: a játékos egyszer kiválasztja a listából („🔌 Kormány csatlakoztatása”), és
// onnantól a játék a kormány USB-jelentéseit olvassa.
//
// A jelentést a Firefox által mutatott „standard” kiosztású vezérlővé alakítjuk (X, Y, Rx, Ry
// tengely; 17 gomb; a ravaszok a 7. és 8. gomb), így a wheel.ts normalizePad-je, a betanítás és a
// varázsló ugyanúgy működik, és a Firefoxban betanított kormány itt is jó.
//
// Az Xbox 360-as meghajtó HID-felülete (minden XInput-eszközön ugyanilyen):
//   X (16 bit) – kormány / bal kar vízszintes; Y, Rx, Ry – a többi kar (a kormányon nincs);
//   Z (16 bit) – a két ravasz egy tengelyen: nyugalomban középen, a jobb (gáz) a minimum felé,
//                a bal (fék) a maximum felé visz (egyszerre nyomva kioltják egymást);
//   10 gomb (A, B, X, Y, LB, RB, Back, Start, bal kar, jobb kar), irányítókereszt (1–8, 0 = semmi).

import type { PadState } from './wheel';

// --- a WebHID szükséges része (a TypeScript DOM-típusai nem tartalmazzák) ---
interface HidReportItem {
  isConstant?: boolean;
  usages?: number[];
  usageMinimum?: number;
  usageMaximum?: number;
  reportSize?: number;
  reportCount?: number;
  logicalMinimum?: number;
  logicalMaximum?: number;
}
interface HidReportInfo {
  reportId?: number;
  items?: HidReportItem[];
}
export interface HidCollection {
  usagePage?: number;
  usage?: number;
  inputReports?: HidReportInfo[];
  children?: HidCollection[];
}
interface HidInputEvent extends Event {
  device: HidDevice;
  reportId: number;
  data: DataView;
}
interface HidDevice extends EventTarget {
  opened: boolean;
  vendorId: number;
  productId: number;
  productName: string;
  collections: HidCollection[];
  open(): Promise<void>;
}
interface Hid extends EventTarget {
  getDevices(): Promise<HidDevice[]>;
  requestDevice(options: { filters: { usagePage?: number; usage?: number }[] }): Promise<HidDevice[]>;
}

const hid = (): Hid | null => (typeof navigator !== 'undefined' && 'hid' in navigator ? ((navigator as unknown as { hid: Hid }).hid ?? null) : null);

/** A böngésző tud-e USB-ről kormányt olvasni (Chrome, Edge; Firefox és Safari nem). */
export const hidSupported = (): boolean => hid() !== null && typeof window !== 'undefined' && window.isSecureContext !== false;

// --- a jelentés értelmezése -------------------------------------------------------------------

/** Egy mező a jelentésben: melyik HID-használat (lap << 16 | azonosító), hányadik bittől, hány bit. */
export interface HidField {
  usage: number;
  bit: number;
  size: number;
  min: number;
  max: number;
}

const usage = (page: number, id: number): number => page * 0x10000 + id;
const U = { x: usage(1, 0x30), y: usage(1, 0x31), z: usage(1, 0x32), rx: usage(1, 0x33), ry: usage(1, 0x34), hat: usage(1, 0x39) };
const BUTTON_PAGE = 9;

/** A bemeneti jelentések mezői, jelentésazonosítónként (a leírásból, ahogy a böngésző átadja). */
export function hidLayout(collections: readonly HidCollection[]): Map<number, HidField[]> {
  const out = new Map<number, HidField[]>();
  const walk = (list: readonly HidCollection[]): void => {
    for (const c of list) {
      for (const r of c.inputReports ?? []) {
        const fields = out.get(r.reportId ?? 0) ?? [];
        out.set(r.reportId ?? 0, fields);
        let bit = 0;
        for (const it of r.items ?? []) {
          const size = it.reportSize ?? 0;
          const count = it.reportCount ?? 1;
          let min = it.logicalMinimum ?? 0;
          let max = it.logicalMaximum ?? 0;
          // a 16 bites 0…65535 tartományt a böngésző előjelesen adja (max = −1): előjel nélküli
          if (max < min) max = 2 ** size - 1;
          if (min < 0 && max <= 0) min = 0;
          for (let k = 0; k < count; k++) {
            const u = it.usages?.length ? it.usages[Math.min(k, it.usages.length - 1)] : it.usageMinimum !== undefined ? it.usageMinimum + k : undefined;
            if (!it.isConstant && u !== undefined && size > 0 && size <= 32) fields.push({ usage: u, bit, size, min, max });
            bit += size;
          }
        }
      }
      walk(c.children ?? []);
    }
  };
  walk(collections);
  return out;
}

/** Egy mező nyers értéke (kicsi bájt elöl, ahogy az USB küldi). */
function readBits(data: DataView, bit: number, size: number): number | null {
  if ((bit + size + 7) >> 3 > data.byteLength) return null;
  let v = 0;
  for (let i = 0; i < size; i++) {
    const b = bit + i;
    if (data.getUint8(b >> 3) & (1 << (b & 7))) v += 2 ** i;
  }
  return v;
}

/** Az XInput HID-gombok (1-től) helye a „standard” kiosztásban. */
const BUTTON_TO_STANDARD = [0, 1, 2, 3, 4, 5, 8, 9, 10, 11];
/** irányítókereszt (1 = fel, óramutató szerint 8 irány): fel, le, balra, jobbra gomb (12–15) */
const HAT_DIRS: Record<number, number[]> = { 1: [12], 2: [12, 15], 3: [15], 4: [13, 15], 5: [13], 6: [13, 14], 7: [14], 8: [12, 14] };
const STANDARD_BUTTONS = 17;

/** Egy jelentés → „standard” kiosztású vezérlő (mint a Firefoxban: tengelyek, gombok, ravaszok). */
export function hidPad(id: string, fields: readonly HidField[], data: DataView): PadState & { mapping: string } {
  const axes = [0, 0, 0, 0];
  const values = new Array<number>(STANDARD_BUTTONS).fill(0);
  const extra: number[] = [];
  for (const f of fields) {
    const raw = readBits(data, f.bit, f.size);
    if (raw === null) continue;
    // középre igazítva (0…65535-nél a 32768 a pontos 0: a felengedett pedál ne jelezzen semmit)
    const mid = (f.min + f.max + 1) / 2;
    const t = f.max > f.min ? Math.max(-1, Math.min(1, (raw - mid) / (mid - f.min))) : 0;
    const page = Math.floor(f.usage / 0x10000);
    const n = f.usage % 0x10000;
    if (f.usage === U.x) axes[0] = t;
    else if (f.usage === U.y) axes[1] = t;
    else if (f.usage === U.rx) axes[2] = t;
    else if (f.usage === U.ry) axes[3] = t;
    else if (f.usage === U.z) {
      values[7] = Math.max(0, -t); // jobb ravasz (gáz) a minimum felé
      values[6] = Math.max(0, t); // bal ravasz (fék) a maximum felé
    } else if (f.usage === U.hat) {
      for (const b of HAT_DIRS[raw - f.min + 1] ?? []) values[b] = 1;
    } else if (page === BUTTON_PAGE && n >= 1) {
      if (n <= BUTTON_TO_STANDARD.length) values[BUTTON_TO_STANDARD[n - 1]] = raw ? 1 : 0;
      else extra.push(raw ? 1 : 0);
    }
  }
  // a ravasz „lenyomva” csak a felénél (a normalizePad úgyis tengellyé alakítja)
  const buttons = [...values, ...extra].map((value, i) => ({ pressed: i === 6 || i === 7 ? value > 0.5 : value > 0, value }));
  return { id, mapping: 'standard', axes: axes.map((a) => (Math.abs(a) < 0.0001 ? 0 : a)), buttons };
}

// --- a csatlakoztatott eszközök -----------------------------------------------------------------

interface Open {
  device: HidDevice;
  id: string;
  vendor: string;
  product: string;
  layout: Map<number, HidField[]>;
  pad: (PadState & { mapping: string }) | null;
}
const open = new Map<HidDevice, Open>();
/** események a kormány-ellenőrzés jelentéséhez */
export const hidEvents: string[] = [];
const note = (text: string): void => {
  hidEvents.push(`${new Date().toLocaleTimeString('hu-HU')} ${text}`);
  if (hidEvents.length > 6) hidEvents.shift();
};

const hex4 = (n: number): string => n.toString(16).padStart(4, '0');

/** A játékvezérlő-gyűjtemény (joystick, gamepad, többtengelyes) – csak ilyet olvasunk. */
const CONTROLLER_USAGES = [4, 5, 8];
const isController = (d: HidDevice): boolean => d.collections.some((c) => c.usagePage === 1 && CONTROLLER_USAGES.includes(c.usage ?? -1));

async function attach(device: HidDevice): Promise<boolean> {
  if (open.has(device) || !isController(device)) return open.has(device);
  try {
    if (!device.opened) await device.open();
  } catch (e) {
    note(`nem sikerült megnyitni: „${device.productName}” (${String(e)})`);
    return false;
  }
  const entry: Open = {
    device,
    id: `${device.productName || 'USB-s kormány'} (USB)`,
    vendor: hex4(device.vendorId),
    product: hex4(device.productId),
    layout: hidLayout(device.collections),
    pad: null,
  };
  open.set(device, entry);
  device.addEventListener('inputreport', (ev) => {
    const e = ev as HidInputEvent;
    const fields = entry.layout.get(e.reportId);
    if (fields?.length) entry.pad = hidPad(entry.id, fields, e.data);
  });
  note(`csatlakozott (USB): „${device.productName}” ${entry.vendor}:${entry.product}`);
  return true;
}

let started = false;

/** A korábban már engedélyezett kormányok megnyitása, és a ki-/bedugás figyelése. */
export function startHid(): void {
  const h = hid();
  if (started || !h || !hidSupported()) return;
  started = true;
  h.getDevices()
    .then((list) => list.forEach((d) => void attach(d)))
    .catch(() => undefined);
  h.addEventListener('connect', (ev) => void attach((ev as unknown as { device: HidDevice }).device));
  h.addEventListener('disconnect', (ev) => {
    const d = (ev as unknown as { device: HidDevice }).device;
    const entry = open.get(d);
    if (entry) note(`levált (USB): „${d.productName}”`);
    open.delete(d);
  });
}

/**
 * A kormány kiválasztása a böngésző listájából (gombnyomásra kell hívni). Visszaadja a
 * csatlakoztatott kormány nevét, vagy null-t (nem választott, vagy nem játékvezérlő).
 */
export async function connectHidWheel(): Promise<string | null> {
  const h = hid();
  if (!h) return null;
  startHid();
  let list: HidDevice[];
  try {
    list = await h.requestDevice({ filters: CONTROLLER_USAGES.map((u) => ({ usagePage: 1, usage: u })) });
  } catch (e) {
    note(`választás: hiba (${String(e)})`);
    return null;
  }
  if (!list.length) note('választás: nem választott eszközt');
  let name: string | null = null;
  for (const d of list) if (await attach(d)) name = d.productName || 'USB-s kormány';
  return name;
}

/**
 * Az USB-n olvasott kormányok (amelyik már küldött jelentést). Ha ugyanazt az eszközt a Gamepad
 * API is látja (a neve végén „Vendor: xxxx Product: yyyy”), azt nem adjuk hozzá még egyszer.
 */
export function readHidPads(gamepadIds: readonly string[] = []): PadState[] {
  const out: PadState[] = [];
  for (const e of open.values()) {
    if (!e.pad) continue;
    const dup = gamepadIds.some((id) => new RegExp(`Vendor: ?${e.vendor}.*Product: ?${e.product}`, 'i').test(id) || id === e.id);
    if (!dup) out.push(e.pad);
  }
  return out;
}

/** a kormány-ellenőrzés jelentéséhez: az USB-n csatlakoztatott eszközök */
export const hidDevices = (): string[] => [...open.values()].map((e) => `„${e.device.productName}” ${e.vendor}:${e.product}${e.pad ? '' : ' (még nem küldött adatot)'}`);
