// A játék beállításai: a játékos neve, a billentyűkiosztás és az utoljára
// használt szobabeállítások. Minden a böngészőben őrződik meg.

import { isWheelCode, sanitizeWheel, wheelCodeName, type WheelSettings } from './input/wheel';
import type { MatchSettings } from './sim/match';

const STORAGE_KEY = 'tank-misleny.settings.v2';

/** A billentyűvel kiváltható műveletek. */
export const ACTIONS = ['forward', 'back', 'left', 'right', 'turretLeft', 'turretRight', 'fire', 'nextWeapon', 'prevWeapon', 'boost', 'oil', 'deploy', 'mine', 'smoke', 'strike', 'cloak', 'chat', 'talk', 'scores', 'map', 'gps', 'fullscreen', 'info'] as const;
export type Action = (typeof ACTIONS)[number];

export const ACTION_LABEL: Record<Action, string> = {
  forward: 'Előre',
  back: 'Tolatás',
  left: 'Fordulás balra',
  right: 'Fordulás jobbra',
  turretLeft: 'Torony balra (egér helyett)',
  turretRight: 'Torony jobbra (egér helyett)',
  fire: 'Lövés',
  nextWeapon: 'Következő fegyver (görgő le)',
  prevWeapon: 'Előző fegyver (görgő fel)',
  boost: 'Gyorsító',
  oil: 'Olajfolt lerakása',
  deploy: 'Ágyú telepítése',
  mine: 'Akna lerakása',
  smoke: 'Füst',
  strike: 'Tüzérségi csapás a célkeresztre',
  cloak: 'Álcázás',
  chat: 'Üzenet írása a többieknek',
  talk: 'Beszéd (amíg nyomva van)',
  scores: 'Eredménytábla (amíg nyomva van)',
  map: 'Nagy térkép (kattintás rajta: GPS-cél)',
  gps: 'GPS kikapcsolása',
  fullscreen: 'Teljes képernyő',
  info: 'Irányítás (súgó)',
};

/** Műveletenként legfeljebb két billentyű (KeyboardEvent.code). */
export type KeyBindings = Record<Action, string[]>;

export const DEFAULT_KEYS: KeyBindings = {
  forward: ['KeyW', 'ArrowUp'],
  back: ['KeyS', 'ArrowDown'],
  left: ['KeyA', 'ArrowLeft'],
  right: ['KeyD', 'ArrowRight'],
  turretLeft: [],
  turretRight: [],
  fire: ['Space'],
  nextWeapon: [],
  prevWeapon: [],
  boost: ['ShiftLeft', 'ShiftRight'],
  oil: ['KeyE'],
  deploy: ['KeyQ'],
  mine: ['KeyR'],
  smoke: ['KeyC'],
  strike: ['KeyX'],
  cloak: ['ControlLeft', 'KeyV'],
  chat: ['KeyT', 'Enter'],
  talk: ['KeyB'],
  scores: ['Tab'],
  map: ['KeyM'],
  gps: ['KeyG'],
  fullscreen: ['KeyF'],
  info: ['KeyH'],
};

export const DEFAULT_VOLUME = 80;

export interface Settings {
  /** az utoljára használt játékosnév (a belépési űrlap ezzel töltődik ki) */
  name: string;
  /** a belépve maradás kulcsa (a szervertől kapjuk); üres, ha nincs belépve */
  token: string;
  keys: KeyBindings;
  /** a hangerő százalékban (0: néma) */
  volume: number;
  /** a választott alaptank (0, 1, 2 – csak megjelenés) */
  look: number;
  /** a kormánygombok műveletenként (pl. „Wheel5”; legfeljebb egy gomb egy művelethez) */
  wheelKeys: WheelKeys;
  /** a kormány és a pedálok */
  wheel: WheelSettings;
  /** az utoljára létrehozott játék beállításai (a következő létrehozásnál ezek az alapértékek) */
  lastMatch: Partial<MatchSettings> | null;
}

/** Műveletenként egy kormánygomb (üres: nincs). */
export type WheelKeys = Record<Action, string>;

const noWheelKeys = (): WheelKeys => Object.fromEntries(ACTIONS.map((a) => [a, ''])) as WheelKeys;

const copyKeys = (keys: KeyBindings): KeyBindings => Object.fromEntries(ACTIONS.map((a) => [a, [...keys[a]]])) as KeyBindings;

function sanitize(raw: Partial<Settings> | null): Settings {
  const keys = copyKeys(DEFAULT_KEYS);
  const given = (raw?.keys ?? {}) as Partial<Record<Action, unknown>>;
  for (const action of ACTIONS) {
    const list = given[action];
    if (Array.isArray(list)) keys[action] = list.filter((c): c is string => typeof c === 'string' && c.length > 0 && c.length < 24 && !isWheelCode(c)).slice(0, 2);
  }
  // a rögzített billentyűk mindig a helyükön vannak, és más művelethez nem tartozhatnak
  for (const [action, codes] of Object.entries(FIXED_KEYS) as [Action, string[]][]) {
    for (const other of ACTIONS) if (other !== action) keys[other] = keys[other].filter((c) => !codes.includes(c));
    keys[action] = [...codes];
  }
  // a régi alapkiosztás (Enter: üzenet, T: beszéd) helyett az új: T vagy Enter az üzenet, B a beszéd
  if (JSON.stringify(given.chat) === '["Enter"]' && JSON.stringify(given.talk) === '["KeyT"]') {
    keys.chat = [...DEFAULT_KEYS.chat];
    keys.talk = [...DEFAULT_KEYS.talk];
  }
  const name = typeof raw?.name === 'string' ? raw.name.replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 18) : '';
  const token = typeof raw?.token === 'string' && raw.token.length < 200 ? raw.token : '';
  const volume = typeof raw?.volume === 'number' && Number.isFinite(raw.volume) ? Math.max(0, Math.min(100, Math.round(raw.volume))) : DEFAULT_VOLUME;
  const look = typeof raw?.look === 'number' && Number.isInteger(raw.look) && raw.look >= 0 && raw.look < 6 ? raw.look : 0;
  const wheelKeys = noWheelKeys();
  const givenWheel = (raw?.wheelKeys ?? {}) as Partial<Record<Action, unknown>>;
  const usedWheel = new Set<string>();
  for (const action of ACTIONS) {
    const code = givenWheel[action];
    if (typeof code === 'string' && isWheelCode(code) && !usedWheel.has(code)) {
      wheelKeys[action] = code;
      usedWheel.add(code);
    }
  }
  return { name, token, keys, wheelKeys, wheel: sanitizeWheel(raw?.wheel), volume, look, lastMatch: raw?.lastMatch && typeof raw.lastMatch === 'object' ? raw.lastMatch : null };
}

/** A rögzített (át nem állítható) billentyűk: a térkép mindig az M (mint map). */
export const FIXED_KEYS: Partial<Record<Action, string[]>> = { map: ['KeyM'] };

export function loadSettings(): Settings {
  try {
    const text = window.localStorage.getItem(STORAGE_KEY);
    return sanitize(text ? (JSON.parse(text) as Partial<Settings>) : null);
  } catch {
    return sanitize(null); // letiltott tárhely vagy sérült adat
  }
}

export function saveSettings(settings: Settings): Settings {
  const clean = sanitize(settings);
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(clean));
  } catch {
    /* ha nem menthető, a beállítás csak erre az alkalomra érvényes */
  }
  return clean;
}

export function defaultKeys(): KeyBindings {
  return copyKeys(DEFAULT_KEYS);
}

export function defaultWheelKeys(): WheelKeys {
  return noWheelKeys();
}

/** A játékban érvényes kiosztás: a billentyűk mellett a kormánygombok is (ha a kormány be van kapcsolva). */
export function playKeys(settings: Settings): KeyBindings {
  const keys = copyKeys(settings.keys);
  if (settings.wheel.enabled) for (const action of ACTIONS) if (settings.wheelKeys[action]) keys[action].push(settings.wheelKeys[action]);
  return keys;
}

const KEY_NAMES: Record<string, string> = {
  Space: 'Szóköz',
  ShiftLeft: 'Bal Shift',
  ShiftRight: 'Jobb Shift',
  ControlLeft: 'Bal Ctrl',
  ControlRight: 'Jobb Ctrl',
  AltLeft: 'Bal Alt',
  AltRight: 'Jobb Alt (AltGr)',
  ArrowUp: '↑',
  ArrowDown: '↓',
  ArrowLeft: '←',
  ArrowRight: '→',
  Enter: 'Enter',
  NumpadEnter: 'Num Enter',
  Tab: 'Tab',
  Backspace: 'Backspace',
  CapsLock: 'Caps Lock',
  Comma: ',',
  Period: '.',
  Minus: '-',
  Equal: '=',
  Backquote: '0 / `',
  IntlBackslash: 'Í',
};

/** A billentyű kiírható neve (a fizikai helye szerint, amerikai kiosztás betűivel). */
export function keyName(code: string): string {
  if (KEY_NAMES[code]) return KEY_NAMES[code];
  if (isWheelCode(code)) return wheelCodeName(code);
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  if (code.startsWith('Numpad')) return `Num ${code.slice(6)}`;
  return code;
}

/** A művelet billentyűi kiírva, pl. „W / ↑”. */
export function keysText(keys: KeyBindings, action: Action): string {
  return keys[action].length ? keys[action].map(keyName).join(' / ') : '–';
}
