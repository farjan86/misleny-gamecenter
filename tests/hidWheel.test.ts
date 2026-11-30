// Kormány USB-ről (WebHID): a Thrustmaster Ferrari 458 (Xbox 360) valódi leírása és jelentései
// (Chrome 158, Windows 11 – a játék gazdájának gépén mérve) → „standard” kiosztású vezérlő,
// ugyanúgy, ahogy a Firefox mutatja (kormány: 0. tengely; gáz: 7., fék: 6. gomb → 5., 4. tengely).

import { describe, expect, it } from 'vitest';
import { hidLayout, hidPad, readHidPads, type HidCollection } from '../src/game/input/hidWheel';
import { normalizePad } from '../src/game/input/wheel';

const FERRARI: HidCollection[] = [
  {
    usagePage: 1,
    usage: 5,
    inputReports: [
      {
        reportId: 0,
        items: [
          { reportSize: 16, reportCount: 1, logicalMinimum: 0, logicalMaximum: -1, isConstant: false, usages: [0x10030] },
          { reportSize: 16, reportCount: 1, logicalMinimum: 0, logicalMaximum: -1, isConstant: false, usages: [0x10032] },
          { reportSize: 1, reportCount: 10, logicalMinimum: 0, logicalMaximum: 0, isConstant: false, usages: [], usageMinimum: 0x90001, usageMaximum: 0x9000a },
          { reportSize: 6, reportCount: 1, logicalMinimum: 0, logicalMaximum: 0, isConstant: true, usages: [] },
          { reportSize: 4, reportCount: 1, logicalMinimum: 1, logicalMaximum: 8, isConstant: false, usages: [0x10039] },
          { reportSize: 12, reportCount: 1, logicalMinimum: 0, logicalMaximum: 0, isConstant: true, usages: [] },
        ],
      },
    ],
  },
];

const report = (hex: string): DataView => new DataView(Uint8Array.from(hex.split(' '), (h) => parseInt(h, 16)).buffer);
const fields = hidLayout(FERRARI).get(0)!;
const pad = (hex: string) => hidPad('Wheel (Ferrari 458 Racing Wheel) (USB)', fields, report(hex));

describe('kormány USB-ről (WebHID)', () => {
  it('a leírásból kiolvassa a mezőket (kormány, ravaszok, 10 gomb, irányítókereszt)', () => {
    expect(fields.map((f) => [f.usage, f.bit, f.size])).toEqual([
      [0x10030, 0, 16],
      [0x10032, 16, 16],
      ...Array.from({ length: 10 }, (_, i) => [0x90001 + i, 32 + i, 1]),
      [0x10039, 48, 4],
    ]);
    // a 16 bites tartomány előjel nélküli (a böngésző max = −1-et ad)
    expect(fields[0].max).toBe(65535);
  });

  it('a kormány: középen ~0, teljesen balra −1, teljesen jobbra 1', () => {
    expect(pad('99 7d 00 80 00 00 00 00').axes[0]).toBeCloseTo(-0.02, 1);
    expect(pad('7c 01 00 80 00 00 00 00').axes[0]).toBeCloseTo(-0.99, 2);
    expect(pad('ff ff 00 80 00 00 00 00').axes[0]).toBeCloseTo(1, 3);
  });

  it('a pedálok: nyugalomban 0; gáz → 7. gomb (jobb ravasz), fék → 6. gomb (bal ravasz); normalizálva 5. és 4. tengely', () => {
    const rest = normalizePad(pad('99 7d 00 80 00 00 00 00'));
    expect(rest.axes.slice(4)).toEqual([0, 0]);
    const gas = pad('99 7d 80 00 00 00 00 00');
    expect(gas.buttons[7].value).toBeGreaterThan(0.99);
    expect(gas.buttons[6].value).toBe(0);
    const brake = normalizePad(pad('99 7d 80 ff 00 00 00 00'));
    expect(brake.axes[4]).toBeGreaterThan(0.99);
    expect(brake.axes[5]).toBe(0);
    // a pedál nem süt el gombot
    expect(brake.buttons[6].pressed).toBe(false);
  });

  it('a gombok a „standard” helyükre kerülnek; az irányítókereszt a 12–15. gomb', () => {
    const a = pad('99 7d 00 80 01 00 00 00'); // 1. gomb (A)
    expect(a.buttons[0].pressed).toBe(true);
    const back = pad('99 7d 00 80 40 00 00 00'); // 7. gomb (Back) → 8
    expect(back.buttons[8].pressed).toBe(true);
    const rs = pad('99 7d 00 80 00 02 00 00'); // 10. gomb (jobb kar) → 11
    expect(rs.buttons[11].pressed).toBe(true);
    const upRight = pad('99 7d 00 80 00 00 02 00'); // kereszt: 2 = fel-jobbra
    expect(upRight.buttons.map((b, i) => (b.pressed ? i : -1)).filter((i) => i >= 0)).toEqual([12, 15]);
    expect(pad('99 7d 00 80 00 00 00 00').buttons.some((b) => b.pressed)).toBe(false);
    expect(a.buttons).toHaveLength(17);
    expect(a.mapping).toBe('standard');
  });

  it('rövid jelentésből nem olvas a végén túl', () => {
    const p = pad('99 7d');
    expect(p.axes[0]).toBeCloseTo(-0.02, 1);
    expect(p.buttons[6].value).toBe(0);
  });

  it('csatlakoztatott eszköz nélkül nincs USB-s kormány', () => {
    expect(readHidPads()).toEqual([]);
  });
});
