// Virtuális kormány a kipróbáláshoz (a cím végén ?kormanyteszt): egy kis panel csúszkákkal és
// gombokkal, amelyet a böngésző (a játék) igazi kormánynak lát. A pedálok úgy viselkednek, mint
// sok valódi pedál: fordítottak (felengedve +1, lenyomva −1), és az első mozdulatig 0-t jeleznek –
// így a betanítás is kipróbálható.
// ?kormanyteszt=xbox: Xbox 360-as kormány (pl. Ferrari 458 Italia) – a böngésző „standard”
// kiosztásúnak látja, a pedálok a két analóg ravaszgomb (6: fék, 7: gáz), nem tengelyek.

const BUTTONS = 14;

export function installTestWheel(xbox = false): void {
  if (typeof navigator === 'undefined') return;
  const state = { steer: 0, gas: 0, brake: 0, gasTouched: false, brakeTouched: false };
  const buttons = Array.from({ length: BUTTONS }, () => ({ pressed: false, value: 0, touched: false }));
  if (xbox) {
    // a pedálok a ravaszgombok helyén (érték 0…1)
    const trigger = (which: 'gas' | 'brake') => ({
      get pressed(): boolean {
        return state[which] > 0.1;
      },
      get value(): number {
        return state[which];
      },
      touched: false,
    });
    buttons[6] = trigger('brake');
    buttons[7] = trigger('gas');
  }
  const pad = {
    id: xbox ? 'Xbox 360 Controller (XInput STANDARD GAMEPAD)' : 'Virtuális kormány (teszt)',
    index: 0,
    connected: true,
    mapping: xbox ? 'standard' : '',
    timestamp: 0,
    get axes(): number[] {
      if (xbox) return [state.steer, 0, 0, 0];
      return [state.steer, 0, state.gasTouched ? 1 - 2 * state.gas : 0, state.brakeTouched ? 1 - 2 * state.brake : 0, 0, 0];
    },
    buttons,
    vibrationActuator: null,
    hapticActuators: [],
  } as unknown as Gamepad;
  const real = typeof navigator.getGamepads === 'function' ? navigator.getGamepads.bind(navigator) : () => [];
  Object.defineProperty(navigator, 'getGamepads', {
    configurable: true,
    value: () => [pad, ...Array.from(real()).filter((p) => p)],
  });

  const box = document.createElement('div');
  box.id = 'test-wheel';
  box.innerHTML = `
    <b title="Kattintás a címre: összecsuk / kinyit">🎮 Virtuális ${xbox ? 'Xbox 360-as ' : ''}kormány (teszt)</b>
    <div class="tw-body">
      <label>Kormány <input type="range" id="tw-steer" min="-100" max="100" value="0" /></label>
      <label>Gáz <input type="range" id="tw-gas" min="0" max="100" value="0" /></label>
      <label>Fék <input type="range" id="tw-brake" min="0" max="100" value="0" /></label>
      <div class="tw-buttons"></div>
      <small>Dupla kattintás a csúszkán: alaphelyzet. Gomb: amíg nyomod; jobb klikk: beragad / felenged.</small>
    </div>`;
  document.body.appendChild(box);
  const style = document.createElement('style');
  style.textContent = `
    #test-wheel { position: fixed; left: 8px; bottom: 8px; z-index: 10000; width: 250px; padding: 6px 8px;
      background: rgba(12, 15, 20, 0.92); border: 1px solid #ffd84a; color: #f4f0e0; font: 12px sans-serif; user-select: none; }
    #test-wheel > b { display: block; cursor: pointer; margin-bottom: 4px; color: #ffd84a; }
    #test-wheel.closed .tw-body { display: none; }
    #test-wheel label { display: grid; grid-template-columns: 54px 1fr; align-items: center; margin: 2px 0; }
    #test-wheel input { width: 100%; }
    #test-wheel .tw-buttons { display: grid; grid-template-columns: repeat(7, 1fr); gap: 3px; margin: 6px 0; }
    #test-wheel .tw-buttons span { border: 1px solid #f4f0e0; text-align: center; padding: 3px 0; cursor: pointer; }
    #test-wheel .tw-buttons span.on { background: #ffd84a; color: #101418; }
    #test-wheel small { display: block; opacity: 0.7; line-height: 1.3; }`;
  document.head.appendChild(style);
  (box.querySelector('b') as HTMLElement).onclick = () => box.classList.toggle('closed');

  const slider = (id: string, apply: (v: number) => void): void => {
    const input = box.querySelector<HTMLInputElement>(`#${id}`)!;
    input.addEventListener('input', () => apply(Number(input.value)));
    input.addEventListener('dblclick', () => {
      input.value = '0';
      apply(0);
    });
    // a fókusz ne maradjon a csúszkán, különben a nyilak azt is mozgatnák
    input.addEventListener('pointerup', () => input.blur());
  };
  slider('tw-steer', (v) => (state.steer = v / 100));
  slider('tw-gas', (v) => {
    state.gas = v / 100;
    state.gasTouched = true;
  });
  slider('tw-brake', (v) => {
    state.brake = v / 100;
    state.brakeTouched = true;
  });

  const row = box.querySelector('.tw-buttons')!;
  buttons.forEach((b, i) => {
    if (xbox && (i === 6 || i === 7)) return; // ezek a pedálok
    const cap = document.createElement('span');
    cap.textContent = String(i + 1);
    let sticky = false;
    const set = (on: boolean): void => {
      b.pressed = on;
      b.value = on ? 1 : 0;
      cap.classList.toggle('on', on);
    };
    cap.addEventListener('pointerdown', (ev) => {
      if (ev.button !== 0) return;
      sticky = false;
      set(true);
    });
    const up = (): void => {
      if (!sticky) set(false);
    };
    cap.addEventListener('pointerup', up);
    cap.addEventListener('pointerleave', up);
    cap.addEventListener('contextmenu', (ev) => {
      ev.preventDefault();
      sticky = !b.pressed;
      set(sticky);
    });
    row.appendChild(cap);
  });
}
