// Kormány-varázsló: lépésről lépésre, nagy betűkkel és rajzokkal, úgy, hogy egy kisgyerek is
// végig tudja csinálni (egy felnőtt felolvassa, ő teker és nyom). Minden, ami a kormányhoz
// tartozik, itt beállítható: a kormány és a pedálok betanítása, a kanyarodás érzékenysége,
// a holtjáték, és az összes kormánygomb. Minden lépés magától észreveszi, ha sikerült:
// megdicsér, és továbblép.

import { AxisLearner, axisPosition, isWheelCode, rawAxis, readPads, wheelCodeName, wheelDrive, type AxisCal } from '../input/wheel';
import { wheelAdvice } from '../input/wheelCheck';
import { connectHidWheel, hidSupported } from '../input/hidWheel';
import type { Action, Settings } from '../settings';
import { ACTIONS } from '../settings';

type StepKind = 'plug' | 'steer' | 'gas' | 'brake' | 'try' | 'button' | 'more' | 'done';

interface Step {
  kind: StepKind;
  title: string;
  /** a kérés (a felnőtt felolvassa) */
  text: string;
  /** a dicséret, ha sikerült */
  praise: string;
  /** gomb-lépésnél: melyik művelet gombját kérjük */
  action?: Action;
  /** kihagyható (nem kötelező) */
  optional?: boolean;
  /** nagy jel a rajz helyén (gomb-lépéseknél) */
  icon?: string;
}

/** A gombok neve a varázslóban (gyerek-nyelven). */
const BUTTON_NAME: Partial<Record<Action, string>> = {
  fire: 'lövés',
  nextWeapon: 'fegyverváltás',
  prevWeapon: 'előző fegyver',
  turretLeft: 'ágyú balra',
  turretRight: 'ágyú jobbra',
  boost: 'turbó',
  oil: 'olajfolt',
  deploy: 'ágyú lerakása',
  mine: 'akna',
  smoke: 'füst',
  strike: 'tüzérségi csapás',
  cloak: 'láthatatlanság',
  talk: 'beszéd',
  scores: 'eredmények',
  map: 'nagy térkép',
};

const button = (action: Action, icon: string, title: string, text: string, praise: string, optional = true): Step => ({ kind: 'button', action, icon, title, text, praise, optional });

const MAIN: Step[] = [
  {
    kind: 'plug',
    title: 'Dugd be!',
    text: 'Dugd be a kormány zsinórját a számítógépbe. Aztán nyomj meg egy gombot a kormányon!',
    praise: 'Megvan a kormány! 👍',
  },
  {
    kind: 'steer',
    title: 'Tekerd!',
    text: 'Tekerd a kormányt JOBBRA, ameddig csak lehet! ➡️ Aztán tekerd vissza középre.',
    praise: 'Szuper! Most már tudom, merre van a jobb. 👏',
  },
  {
    kind: 'gas',
    title: 'Gáz!',
    text: 'Taposs a GÁZRA – ez a jobb szélső pedál! Nyomd le egészen, aztán engedd fel.',
    praise: 'Ügyes! Ezzel megy ELŐRE a tank. 🚀',
  },
  {
    kind: 'brake',
    title: 'Fék!',
    text: 'Most a FÉK jön – ez a gáz melletti pedál. Nyomd le egészen, aztán engedd fel.',
    praise: 'Remek! Ezzel megy HÁTRA a tank. 👍',
  },
  {
    kind: 'try',
    title: 'Próbáld ki!',
    text: 'Tekerd a kormányt, nyomd a pedálokat: a kis tank úgy mozog, mint a játékban. Milyen gyorsan kanyarodjon?',
    praise: '',
  },
  button('fire', '💥', 'Lövés!', 'Melyik gombbal akarsz LŐNI? Nyomd meg azt a gombot a kormányon!', 'Ezzel a gombbal fogsz lőni!', false),
  button('nextWeapon', '🔄', 'Fegyverváltás', 'Melyik gombbal VÁLTASZ FEGYVERT? Minden megnyomásra a következő fegyvered jön (amit a pályán felvettél).', 'Ezzel váltasz fegyvert!'),
  button('turretLeft', '↖️', 'Ágyú balra', 'Melyik gomb fordítsa az ágyút BALRA? A kormány mögötti bal oldali fül a legjobb – húzd meg!', 'Ezzel fordul balra az ágyú!'),
  button('turretRight', '↗️', 'Ágyú jobbra', 'És melyik fordítsa JOBBRA? A kormány mögötti jobb oldali fül a legjobb – húzd meg!', 'Ezzel fordul jobbra az ágyú!'),
  button('boost', '⚡', 'Turbó', 'Melyik gomb legyen a TURBÓ? Amíg nyomod, a tank gyorsabban megy.', 'Ez lesz a turbó!'),
  {
    kind: 'more',
    icon: '➕',
    title: 'Még több gomb?',
    text: 'Akarsz még gombot az olajfoltnak, az aknának, a füstnek, a láthatatlanságnak és a többinek?',
    praise: '',
  },
];

const EXTRA: Step[] = [
  button('prevWeapon', '↩️', 'Előző fegyver', 'Melyik gombbal mész VISSZA az előző fegyverre?', 'Ezzel jön az előző fegyver!'),
  button('oil', '🛢️', 'Olajfolt', 'Melyik gomb rakjon le OLAJFOLTOT a tank mögé? (Ha nem kell, nyomd meg: Kihagyom.)', 'Ezzel rakod le az olajat!'),
  button('deploy', '🏗️', 'Ágyú lerakása', 'Melyik gomb rakjon le egy ÁGYÚT, ami magától lő?', 'Ezzel rakod le az ágyút!'),
  button('mine', '💣', 'Akna', 'Melyik gomb rakjon le AKNÁT?', 'Ezzel rakod le az aknát!'),
  button('smoke', '🌫️', 'Füst', 'Melyik gomb csináljon FÜSTÖT a tank köré, hogy elbújhass?', 'Ezzel jön a füst!'),
  button('strike', '🎯', 'Tüzérségi csapás', 'Melyik gomb hívja a TÜZÉRSÉGI CSAPÁST? Előre, az ágyú irányába esik.', 'Ezzel hívod a csapást!'),
  button('cloak', '👻', 'Láthatatlanság', 'Melyik gombtól legyen a tank LÁTHATATLAN egy kis időre?', 'Ezzel leszel láthatatlan!'),
  button('talk', '🎤', 'Beszéd', 'Melyik gombot nyomva tartva BESZÉLHETSZ a többiekhez?', 'Ezt nyomva tartva beszélhetsz!'),
  button('scores', '🏅', 'Eredmények', 'Melyik gombot nyomva tartva látod az EREDMÉNYEKET?', 'Ezzel látod, ki nyer!'),
  button('map', '🗺️', 'Nagy térkép', 'Melyik gomb nyissa ki a NAGY TÉRKÉPET?', 'Ezzel nyílik a térkép!'),
];

const DONE: Step = {
  kind: 'done',
  title: 'Kész! 🎉',
  text: 'GÁZ = előre · FÉK = hátra · KORMÁNY = kanyar. Bármikor újra elindíthatod ezt a segítőt. Jó játékot!',
  praise: '',
};

/** A kanyarodás érzékenysége: a kormány végállásának ekkora részénél teljes a kanyar. */
const TURN_SPEEDS: { label: string; range: number }[] = [
  { label: '🐢 Lassan', range: 0.8 },
  { label: '🙂 Közepesen', range: 0.5 },
  { label: '🐇 Gyorsan', range: 0.3 },
];

/** Ennyi idő után lép tovább magától a sikeres lépés után (ms). */
const ADVANCE_MS = 1600;

const WHEEL_SVG = `
<svg viewBox="-64 -64 128 128" class="wg-wheel" aria-hidden="true">
  <g class="wg-rot">
    <circle r="50" fill="none" stroke="#d8262b" stroke-width="11" />
    <path d="M-44 4 L-12 8 M44 4 L12 8 M0 14 L0 46" stroke="#d8262b" stroke-width="9" stroke-linecap="round" />
    <circle r="15" fill="#1a1d24" stroke="#ffd84a" stroke-width="3" />
    <path d="M-5 -6 L5 -6 L0 6 Z" fill="#ffd84a" />
    <rect x="-5" y="-60" width="10" height="14" rx="2" fill="#ffd84a" />
  </g>
</svg>`;

const PEDALS_SVG = `
<svg viewBox="0 0 160 110" class="wg-pedals" aria-hidden="true">
  <g class="wg-pedal wg-brake"><rect x="22" y="10" width="46" height="80" rx="8" /><text x="45" y="104">FÉK</text></g>
  <g class="wg-pedal wg-gas"><rect x="92" y="10" width="46" height="80" rx="8" /><text x="115" y="104">GÁZ</text></g>
</svg>`;

/** Kis tank felülnézetből (a „Próbáld ki!” lépéshez): fordul és előre-hátra gurul. */
const TANK_SVG = `
<svg viewBox="-80 -80 160 160" class="wg-tank" aria-hidden="true">
  <circle r="74" fill="#26402a" stroke="rgba(244,240,224,0.35)" stroke-width="2" />
  <g class="wg-tank-body">
    <g class="wg-tank-roll">
      <rect x="-26" y="-30" width="52" height="12" rx="3" fill="#2b2f36" />
      <rect x="-26" y="18" width="52" height="12" rx="3" fill="#2b2f36" />
      <rect x="-24" y="-20" width="48" height="40" rx="5" fill="#6d8f3e" stroke="#1a1d24" stroke-width="2" />
      <path d="M18 -8 L28 0 L18 8 Z" fill="#ffd84a" />
      <circle r="11" fill="#58762f" stroke="#1a1d24" stroke-width="2" />
      <rect x="6" y="-3" width="34" height="6" rx="2" fill="#3f5422" stroke="#1a1d24" stroke-width="1.5" />
    </g>
  </g>
</svg>`;

export class WheelGuide {
  private readonly box: HTMLDivElement;
  /** a lépések sora (a „Még több gomb?” után bővülhet) */
  private path: Step[] = [...MAIN, DONE];
  private index = 0;
  private learner: AxisLearner | null = null;
  private doneAt = 0;
  private message = '';
  private open = false;
  /** a varázslóban most beállított gombok (ezek nem írhatók felül egy másik lépésben) */
  private readonly setNow = new Map<string, Action>();
  /** a „Próbáld ki!” kis tankja */
  private tankAngle = -Math.PI / 2;
  private tankRoll = 0;
  private lastFrame = 0;
  /** a lépés kezdete, és hogy elakadt-e (ilyenkor jön a felnőtteknek szóló segítség és a jelentés) */
  private stepAt = 0;
  private stuck = false;

  constructor(
    private readonly getSettings: () => Settings,
    /** a módosított beállítás mentése és a beállítások oldal frissítése */
    private readonly apply: (settings: Settings) => void,
    /** kormány-ellenőrzés: a jelentés a játék szerverére (ha elakad, a játék gazdája is látja, mi a gond) */
    private readonly report: (reason: string) => void = () => undefined,
  ) {
    this.box = document.createElement('div');
    this.box.id = 'wheel-guide';
    this.box.className = 'hidden';
    this.box.setAttribute('role', 'dialog');
    this.box.innerHTML = `
      <div class="wg-card">
        <span class="wg-close" role="button" title="Bezárás">✕</span>
        <div class="wg-dots"></div>
        <h2 class="wg-title"></h2>
        <div class="wg-art"></div>
        <p class="wg-text"></p>
        <div class="wg-choices"></div>
        <p class="wg-praise"></p>
        <div class="wg-help hidden"><b>Felnőtteknek – ha a játék nem látja a kormányt:</b><ol></ol></div>
        <div class="buttons">
          <span class="btn wg-back" role="button">◀ Vissza</span>
          <span class="btn wg-again" role="button">Még egyszer</span>
          <span class="btn wg-next" role="button">Tovább ▶</span>
        </div>
      </div>`;
    document.body.appendChild(this.box);
    this.q('.wg-close').onclick = () => this.close();
    this.q('.wg-back').onclick = () => this.go(this.index - 1);
    this.q('.wg-again').onclick = () => this.go(this.index);
    this.q('.wg-next').onclick = () => this.next();
    this.box.addEventListener('click', (ev) => {
      if (ev.target === this.box) this.close();
    });
    // a kormánygombok (a gomb-lépéseknél) – a beállítások oldal elől elkapjuk
    window.addEventListener(
      'keydown',
      (ev) => {
        if (!this.open) return;
        if (ev.code === 'Escape') {
          this.close();
          ev.preventDefault();
          ev.stopImmediatePropagation();
          return;
        }
        if (!isWheelCode(ev.code)) return;
        ev.preventDefault();
        ev.stopImmediatePropagation();
        this.onButton(ev.code);
      },
      true,
    );
  }

  /** A varázsló megnyitása az elejéről (a kormányt be is kapcsolja). */
  show(): void {
    const settings = this.getSettings();
    if (!settings.wheel.enabled) this.apply({ ...settings, wheel: { ...settings.wheel, enabled: true } });
    this.setNow.clear();
    this.path = [...MAIN, DONE];
    this.open = true;
    this.box.classList.remove('hidden');
    this.go(0);
    const tick = (): void => {
      if (!this.open) return;
      this.update();
      window.requestAnimationFrame(tick);
    };
    window.requestAnimationFrame(tick);
  }

  close(): void {
    this.open = false;
    this.learner = null;
    this.box.classList.add('hidden');
  }

  private q<T extends HTMLElement = HTMLElement>(sel: string): T {
    return this.box.querySelector(sel) as T;
  }

  private get step(): Step {
    return this.path[this.index];
  }

  private next(): void {
    if (this.step.kind === 'done') this.close();
    // „Még több gomb?” – a Tovább itt azt jelenti: nem kell több
    else if (this.step.kind === 'more') this.choose(false);
    else this.go(this.index + 1);
  }

  /** A „Még több gomb?” válasza. */
  private choose(more: boolean): void {
    const at = this.path.findIndex((s) => s.kind === 'more');
    this.path = [...this.path.slice(0, at + 1), ...(more ? EXTRA : []), DONE];
    this.go(at + 1);
  }

  private go(index: number): void {
    this.index = Math.max(0, Math.min(this.path.length - 1, index));
    const step = this.step;
    this.doneAt = 0;
    this.message = '';
    this.stepAt = performance.now();
    this.stuck = false;
    this.q('.wg-help').classList.add('hidden');
    const wheel = this.getSettings().wheel;
    this.learner =
      step.kind === 'steer' ? new AxisLearner(true) : step.kind === 'gas' || step.kind === 'brake' ? new AxisLearner(false, wheel.steer ? [wheel.steer] : []) : null;
    this.q('.wg-dots').innerHTML = this.path.map((_, i) => `<i class="${i < this.index ? 'past' : i === this.index ? 'now' : ''}"></i>`).join('');
    this.q('.wg-title').textContent = step.title;
    this.q('.wg-text').textContent = step.text;
    const art = this.q('.wg-art');
    art.className = `wg-art wg-${step.kind}`;
    art.innerHTML =
      step.kind === 'steer' || step.kind === 'plug'
        ? WHEEL_SVG
        : step.kind === 'gas' || step.kind === 'brake'
          ? PEDALS_SVG
          : step.kind === 'try'
            ? TANK_SVG
            : `<span class="wg-icon">${step.kind === 'done' ? '🏆' : (step.icon ?? '🎮')}</span>`;
    this.tankAngle = -Math.PI / 2;
    this.tankRoll = 0;
    this.renderChoices();
    this.q('.wg-back').classList.toggle('hidden', this.index === 0);
    this.q('.wg-again').classList.add('hidden');
    // a már beállított gomb: megmarad, ha nem nyom másikat
    if (step.kind === 'button' && step.action) {
      const code = this.getSettings().wheelKeys[step.action];
      if (code) this.message = `Most ez a ${BUTTON_NAME[step.action] ?? ''} gombja: ${wheelCodeName(code)}. Nyomd meg ugyanazt, vagy egy másikat!`;
    }
    this.render();
  }

  /** A lépés választógombjai („Próbáld ki!”: érzékenység; „Még több gomb?”: igen / nem). */
  private renderChoices(): void {
    const box = this.q('.wg-choices');
    box.replaceChildren();
    const make = (label: string, on: boolean, click: () => void): void => {
      const b = document.createElement('span');
      b.className = on ? 'btn big wg-choice on' : 'btn big wg-choice';
      b.setAttribute('role', 'button');
      b.textContent = label;
      b.onclick = click;
      box.appendChild(b);
    };
    const step = this.step;
    if (step.kind === 'try') {
      const wheel = this.getSettings().wheel;
      for (const speed of TURN_SPEEDS) {
        make(speed.label, Math.abs(wheel.steerRange - speed.range) < 0.01, () => {
          const s = this.getSettings();
          this.apply({ ...s, wheel: { ...s.wheel, steerRange: speed.range } });
          this.renderChoices();
        });
      }
      const fix = document.createElement('span');
      fix.className = 'btn wg-fix';
      fix.setAttribute('role', 'button');
      fix.textContent = '😮 A tank magától is mozog, pedig nem nyúlok semmihez';
      fix.onclick = () => {
        const s = this.getSettings();
        const deadzone = Math.min(0.3, Math.round((s.wheel.deadzone + 0.04) * 100) / 100);
        this.apply({ ...s, wheel: { ...s.wheel, deadzone } });
        this.message = deadzone >= 0.3 ? 'Ennél jobban nem lehet. Kérd meg a felnőttet, hogy tanítsátok be újra a pedálokat!' : 'Kijavítottam. Most is mozog? Akkor kattints rá még egyszer!';
        this.render();
      };
      box.appendChild(fix);
    } else if (step.kind === 'more') {
      make('👍 Igen, jöhet!', false, () => this.choose(true));
      make('🏁 Nem, kész vagyok', false, () => this.choose(false));
    } else if (step.kind === 'plug' && hidSupported() && !this.doneAt) {
      // Chrome / Edge: az Xbox 360-as kormányt csak így látja (egyszer ki kell választani a listából)
      make('🔌 Nem látja? Kattints ide, és válaszd ki a kormányt!', false, () => {
        void connectHidWheel().then((name) => {
          this.report(name ? 'varázsló: USB-n csatlakoztatva' : 'varázsló: USB-s csatlakoztatás nem sikerült');
          if (!name && !this.doneAt) {
            this.message = 'Nem választottál kormányt. Kattints újra, és a listában kattints a kormány nevére, aztán a „Csatlakozás” gombra!';
            this.render();
          }
        });
      });
    }
  }

  /** A felnőtteknek szóló segítség (ha a böngésző nem látja a kormányt). */
  private showHelp(): void {
    const list = this.q('.wg-help ol');
    list.replaceChildren(
      ...wheelAdvice(navigator.userAgent).map((tip) => {
        const li = document.createElement('li');
        li.textContent = tip;
        return li;
      }),
    );
    this.q('.wg-help').classList.remove('hidden');
  }

  /** A lépés sikerült: dicséret, és kis idő múlva tovább. */
  private succeed(text: string): void {
    this.doneAt = performance.now();
    this.message = text;
    this.learner = null;
    this.q('.wg-again').classList.toggle('hidden', this.step.kind === 'plug');
    this.render();
  }

  private render(): void {
    const step = this.step;
    const free = step.kind === 'done' || step.kind === 'try' || step.kind === 'more';
    const done = this.doneAt > 0 || free;
    const kept = step.kind === 'button' && step.action && this.getSettings().wheelKeys[step.action] !== '';
    const praise = this.q('.wg-praise');
    praise.textContent = this.message || (done ? '' : '…várom…');
    praise.classList.toggle('ok', this.doneAt > 0);
    praise.classList.toggle('warn', this.doneAt === 0 && this.message !== '' && !kept);
    const next = this.q('.wg-next');
    next.classList.toggle('hidden', step.kind === 'more');
    next.textContent = step.kind === 'done' ? 'Bezárom ✔' : this.doneAt > 0 || free ? 'Tovább ▶' : kept ? 'Marad így ▶' : step.optional ? 'Kihagyom ▶' : 'Tovább ▶';
    next.classList.toggle('dim', !done && !step.optional && !kept);
  }

  private onButton(code: string): void {
    const step = this.step;
    if (step.kind === 'plug' && !this.doneAt) {
      this.succeed(step.praise);
      return;
    }
    if (step.kind !== 'button' || !step.action || this.doneAt) return;
    const taken = this.setNow.get(code);
    if (taken && taken !== step.action) {
      this.message = `Ez a gomb már a(z) ${BUTTON_NAME[taken] ?? taken} gombja. Válassz egy másikat! 🙂`;
      this.render();
      this.q('.wg-praise').classList.add('warn');
      return;
    }
    const settings = this.getSettings();
    const keys = { ...settings.wheelKeys };
    for (const a of ACTIONS) if (keys[a] === code) keys[a] = '';
    keys[step.action] = code;
    this.setNow.set(code, step.action);
    this.apply({ ...settings, wheelKeys: keys });
    this.succeed(`${step.praise} (${wheelCodeName(code)})`);
  }

  /** Képkockánként: élő rajz, a betanítás menete, és a továbblépés. */
  private update(): void {
    const step = this.step;
    const pads = readPads();
    const wheel = this.getSettings().wheel;
    const now = performance.now();
    const dt = this.lastFrame ? Math.min(0.1, (now - this.lastFrame) / 1000) : 0;
    this.lastFrame = now;

    if (step.kind === 'plug' && !this.doneAt) {
      if (typeof navigator.getGamepads !== 'function') {
        if (!this.message) {
          this.message = 'Ez a böngésző nem ismeri a kormányt. Kérd meg a felnőttet, hogy nyissa meg a játékot Firefoxban vagy Chrome-ban!';
          this.render();
        }
      } else if (pads.length) {
        this.report('varázsló: megvan az eszköz');
        this.succeed(`${step.praise} (${pads[0].id.replace(/\s*\(.*?Vendor.*?\)/i, '')})`);
        this.renderChoices();
      } else if (!this.stuck && now - this.stepAt > 8000) {
        // 8 másodperce nincs eszköz: segítség a felnőttnek, és a jelentés a játék gazdájának
        this.stuck = true;
        this.showHelp();
        this.report('varázsló: 8 mp után sincs eszköz');
        this.message = 'Még nem látom a kormányt. Kérd meg a felnőttet, hogy olvassa el a lenti sárga részt! 🙂';
        this.render();
      }
    }
    // a kormány / pedál betanítása 20 másodperc után sem sikerül: jelentés (milyen tengelyeket lát a böngésző)
    if (this.learner && !this.doneAt && !this.stuck && now - this.stepAt > 20000) {
      this.stuck = true;
      this.report(`varázsló: a(z) „${step.title}” lépés 20 mp után sem sikerült`);
      this.message = pads.length
        ? 'Nem érzem a mozdulatot. Nyomd le egészen, aztán engedd fel! (A felnőtt: a beállításokban a „Nem működik?” rész megmutatja, mit lát a gép.)'
        : 'Eltűnt a kormány! Nézd meg, be van-e dugva. 🔌';
      this.render();
    }

    // a betanítás
    if (this.learner && !this.doneAt) {
      const result = this.learner.feed(pads, now);
      if (result) {
        const which = step.kind as 'steer' | 'gas' | 'brake';
        const settings = this.getSettings();
        this.apply({ ...settings, wheel: { ...settings.wheel, [which]: result } });
        this.succeed(step.praise);
      }
    }

    // élő rajz: a kormány fordul, a pedál lenyomódik
    const live = (cal: AxisCal | null): number => {
      if (!cal) return 0;
      const raw = rawAxis(pads, cal);
      return raw === null ? 0 : Math.max(-1, Math.min(1, axisPosition(raw, cal)));
    };
    const rot = this.box.querySelector<SVGGElement>('.wg-rot');
    if (rot) rot.style.transform = `rotate(${live(wheel.steer) * 120}deg)`;
    for (const which of ['gas', 'brake'] as const) {
      const pedal = this.box.querySelector<SVGGElement>(`.wg-${which}`);
      if (!pedal) continue;
      pedal.classList.toggle('target', step.kind === which && !this.doneAt);
      const depth = Math.max(0, live(step.kind === which && this.learner ? null : wheel[which]));
      (pedal.firstElementChild as SVGRectElement).style.transform = `translateY(${depth * 12}px) scaleY(${1 - depth * 0.25})`;
    }
    // a kis tank: úgy fordul és gurul, ahogy a játékban
    const body = this.box.querySelector<SVGGElement>('.wg-tank-body');
    if (body) {
      const drive = wheelDrive(pads, { ...wheel, enabled: true });
      this.tankAngle += drive.turn * 2.4 * dt;
      this.tankRoll = Math.max(-26, Math.min(26, this.tankRoll * (1 - dt * 3) + drive.throttle * 60 * dt));
      body.style.transform = `rotate(${(this.tankAngle * 180) / Math.PI}deg)`;
      (body.firstElementChild as SVGGElement).style.transform = `translateX(${this.tankRoll}px)`;
    }

    // siker után kis idő múlva magától tovább
    if (this.doneAt && step.kind !== 'done' && now - this.doneAt > ADVANCE_MS) this.go(this.index + 1);
  }
}
