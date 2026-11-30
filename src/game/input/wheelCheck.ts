// Kormány-ellenőrzés: mit lát a böngésző (eszközök, kiosztás, tengelyek, gombok), és mit
// tehet a felnőtt, ha a kormány nem látszik. A jelentés a beállításokban látszik, másolható,
// és a játék szerverére is elmegy (logs/kormany.txt) – így a játék gazdája akkor is látja, mi
// a gond, ha nála nincs kormány.

import { VERSION } from '../version';
import { padEvents, type AxisCal, type WheelSettings } from './wheel';
import { hidDevices, hidEvents, hidSupported } from './hidWheel';

/** A böngésző neve és fő verziója a userAgent-szövegből (a jelentéshez és a tanácsokhoz). */
export function browserName(ua: string): string {
  const pick = (re: RegExp, name: string): string | null => {
    const m = re.exec(ua);
    return m ? `${name} ${m[1]}` : null;
  };
  return (
    pick(/Edg\/(\d+)/, 'Edge') ??
    pick(/OPR\/(\d+)/, 'Opera') ??
    pick(/Firefox\/(\d+)/, 'Firefox') ??
    pick(/Chrome\/(\d+)/, 'Chrome') ??
    (/Safari\//.test(ua) ? (pick(/Version\/(\d+)/, 'Safari') ?? 'Safari') : null) ??
    'ismeretlen böngésző'
  );
}

/** Az operációs rendszer a userAgent-szövegből. */
export function systemName(ua: string): string {
  if (/Windows NT 10/.test(ua)) return 'Windows 10/11';
  if (/Windows/.test(ua)) return 'Windows (régi)';
  if (/Android/.test(ua)) return 'Android';
  if (/iPhone|iPad/.test(ua)) return 'iOS';
  if (/Mac OS X/.test(ua)) return 'macOS';
  if (/Linux/.test(ua)) return 'Linux';
  return 'ismeretlen rendszer';
}

/** A Safari (Mac, iPhone) a legtöbb kormányt nem látja. */
export const isSafari = (ua: string): boolean => /Safari\//.test(ua) && !/Chrome\/|Chromium\/|Edg\/|OPR\/|Firefox\//.test(ua);

/** Chrome, Edge, Opera és társaik (Chromium): Windowson az Xbox 360-as kormányt a Gamepad API-n nem látják (WebHID-en igen). */
export const isChromium = (ua: string): boolean => /Chrome\/|Chromium\/|Edg\/|OPR\//.test(ua) && !/Firefox\//.test(ua);

/** Tanácsok a felnőttnek, ha a kormány nem látszik (sorrendben). */
export function wheelAdvice(ua: string): string[] {
  const tips: string[] = [];
  if (isSafari(ua)) tips.push('Ez Safari: a legtöbb kormányt nem látja. Nyisd meg a játékot Firefoxban vagy Chrome-ban!');
  // kipróbálva (Thrustmaster Ferrari 458, Windows 11, Chrome 158): a Gamepad API-n a Chrome egyáltalán nem jelzi,
  // a Firefox igen; a Chrome WebHID-en látja (hidWheel.ts) – ehhez egyszer ki kell választani a listából
  if (isChromium(ua)) tips.push('Xbox 360-as kormány (pl. Thrustmaster Ferrari 458)? A Chrome és az Edge magától nem látja: kattints a „🔌 Kormány csatlakoztatása” gombra, válaszd ki a kormányt a listából, majd „Csatlakozás”. (Firefoxban enélkül is működik.)');
  tips.push(
    'Nyomd meg a kormány egyik gombját, miközben ez az oldal látszik – a böngésző csak ezután mutatja meg a kormányt.',
    'Ha más (telepített) játékban működik: zárd be azt a játékot és a Steamet is (a Steam lefoglalhatja a kormányt), aztán töltsd újra ezt az oldalt, és nyomj meg egy gombot a kormányon.',
    'Dugd a kormányt közvetlenül a gépbe (ne USB-elosztóba), és ha van tápegysége, az is legyen bedugva.',
    'Windows: nyomd meg a Win + R gombot, írd be: joy.cpl, majd Enter. Ha a kormány nincs a listában, a Windows sem látja – ilyenkor a böngésző sem.',
    'Ha nincs ott: Win + X → Eszközkezelő. Ha ott sárga felkiáltójellel „Ferrari 458 Racing Wheel” vagy „Ismeretlen eszköz” látszik (Xbox 360-as kormánynál gyakori): jobb klikk rá → Illesztőprogram frissítése → Tallózás a számítógépen → Választás a számítógépen található illesztőprogramok listájából → „Xbox 360-perifériák” (Xbox 360 Peripherals) → „Xbox 360 Controller for Windows” → Tovább, Igen. Utána húzd ki és dugd vissza a kormányt, és töltsd újra a játékot.',
    'Ha a kormányon van PC / Xbox / PS kapcsoló, állítsd PC-re. A gyártó (pl. Thrustmaster) honlapján lehet PC-s meghajtó is.',
  );
  if (!isSafari(ua) && !isChromium(ua)) tips.push('Ha így sem megy, próbáld Chrome-ban vagy Edge-ben is (más típusú kormányt az is láthat).');
  return tips;
}

const f2 = (v: number): string => (Math.round(v * 100) / 100).toFixed(2);
const calText = (cal: AxisCal | null): string => (cal ? `${cal.axis}. tengely (nyugalom ${f2(cal.rest)}, végállás ${f2(cal.full)}${cal.pad ? `, eszköz: ${cal.pad}` : ''})` : 'nincs betanítva');

/** A böngésző nyers eszközlistája (a játék átalakítása nélkül). */
function rawPads(): Gamepad[] {
  if (typeof navigator === 'undefined' || typeof navigator.getGamepads !== 'function') return [];
  try {
    return Array.from(navigator.getGamepads()).filter((p): p is Gamepad => !!p);
  } catch {
    return [];
  }
}

/** A jelentés szövege: böngésző, rendszer, eszközök élő értékekkel, a beállítás. */
export function wheelReport(wheel: WheelSettings | null, reason = ''): string {
  const ua = typeof navigator === 'undefined' ? '' : navigator.userAgent;
  const api = typeof navigator !== 'undefined' && typeof navigator.getGamepads === 'function';
  const pads = rawPads();
  const lines = [
    `Kormány-ellenőrzés – játék v${VERSION}${reason ? ` – ${reason}` : ''}`,
    `Böngésző: ${browserName(ua)} · ${systemName(ua)}`,
    `Biztonságos oldal: ${typeof window !== 'undefined' && window.isSecureContext ? 'igen' : 'NEM'} · kormányfigyelés (Gamepad API): ${api ? 'van' : 'NINCS'} · az oldal előtérben: ${typeof document !== 'undefined' && document.hasFocus() ? 'igen' : 'nem'}`,
    `Csatlakozási események: ${padEvents.length ? padEvents.join(' | ') : 'egy sem (a böngésző még nem jelzett eszközt)'}`,
    `Eszközök: ${pads.length}`,
  ];
  const usb = hidDevices();
  lines.splice(
    lines.length - 1,
    0,
    `USB-ről olvasás (WebHID): ${hidSupported() ? 'van' : 'nincs'}${usb.length ? ` · csatlakoztatva: ${usb.join(', ')}` : ''}${hidEvents.length ? ` · események: ${hidEvents.join(' | ')}` : ''}`,
  );
  pads.forEach((p, i) => {
    const pressed = p.buttons.map((b, k) => (b.pressed || b.value > 0.5 ? k + 1 : 0)).filter(Boolean);
    const analog = p.buttons.map((b, k) => (b.value > 0.02 && b.value < 0.98 ? `${k + 1}:${f2(b.value)}` : '')).filter(Boolean);
    lines.push(
      `  ${i + 1}. „${p.id}” · kiosztás: ${p.mapping || 'nincs'} · ${p.connected ? 'csatlakozva' : 'nincs csatlakozva'}`,
      `     tengelyek (${p.axes.length}): ${p.axes.map(f2).join(' ') || '–'}`,
      `     gombok (${p.buttons.length}): lenyomva ${pressed.length ? pressed.join(', ') : 'egy sem'}${analog.length ? ` · félig: ${analog.join(' ')}` : ''}`,
    );
  });
  if (wheel) {
    lines.push(
      `Beállítás: kormány ${wheel.enabled ? 'BE' : 'KI'} · holtjáték ${Math.round(wheel.deadzone * 100)}% · fordulás ${Math.round(wheel.steerRange * 100)}%`,
      `  kormány: ${calText(wheel.steer)}`,
      `  gáz: ${calText(wheel.gas)}`,
      `  fék: ${calText(wheel.brake)}`,
    );
  }
  lines.push(`userAgent: ${ua}`);
  return lines.join('\n');
}

/** Ennyi jelentés mehet el egy oldalbetöltés alatt (a szerver is korlátoz). */
const MAX_REPORTS = 6;
const sent = new Set<string>();

/**
 * A jelentés elküldése a szervernek – ugyanarról a helyzetről (ok + eszközlista) csak egyszer.
 * `force`: a felhasználó maga kérte (a gombbal): akkor is megy, ha már ment ilyen.
 */
export function sendWheelReport(send: (text: string) => void, wheel: WheelSettings | null, reason: string, force = false): boolean {
  const key = `${reason}|${rawPads()
    .map((p) => `${p.id}/${p.mapping}`)
    .join(',')}`;
  if (sent.size >= MAX_REPORTS || (!force && sent.has(key))) return false;
  sent.add(key);
  send(wheelReport(wheel, reason));
  return true;
}
