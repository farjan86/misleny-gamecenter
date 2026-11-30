// Kormány-ellenőrzés: a böngésző és a rendszer felismerése, a felnőtteknek szóló tanácsok,
// és a jelentés küldése (ugyanarról a helyzetről csak egyszer).

import { describe, expect, it } from 'vitest';
import { browserName, isSafari, sendWheelReport, systemName, wheelAdvice } from '../src/game/input/wheelCheck';

const CHROME = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const EDGE = `${CHROME} Edg/131.0.0.0`;
const FIREFOX = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:133.0) Gecko/20100101 Firefox/133.0';
const SAFARI = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15';

describe('kormány-ellenőrzés', () => {
  it('felismeri a böngészőt és a rendszert', () => {
    expect(browserName(CHROME)).toBe('Chrome 131');
    expect(browserName(EDGE)).toBe('Edge 131');
    expect(browserName(FIREFOX)).toBe('Firefox 133');
    expect(browserName(SAFARI)).toBe('Safari 18');
    expect(systemName(CHROME)).toBe('Windows 10/11');
    expect(systemName(SAFARI)).toBe('macOS');
    expect(isSafari(SAFARI)).toBe(true);
    expect(isSafari(CHROME)).toBe(false);
  });

  it('Safariban és Chrome-ban először a Firefoxot tanácsolja; Windowson a joy.cpl és az Xbox 360-as meghajtó is szerepel', () => {
    expect(wheelAdvice(SAFARI)[0]).toContain('Firefox');
    // Chrome / Edge: az Xbox 360-as kormányt nem látják → első tanács: Firefox
    expect(wheelAdvice(CHROME)[0]).toContain('Firefox');
    expect(wheelAdvice(EDGE)[0]).toContain('Firefox');
    expect(wheelAdvice(FIREFOX).join('\n')).not.toContain('nyisd meg a játékot Firefoxban');
    const tips = wheelAdvice(CHROME).join('\n');
    expect(tips).toContain('joy.cpl');
    expect(tips).toContain('Xbox 360 Controller for Windows');
    expect(wheelAdvice(FIREFOX).at(-1)).toContain('Chrome');
  });

  it('ugyanarról a helyzetről csak egyszer küld, kérésre újra', () => {
    const sent: string[] = [];
    expect(sendWheelReport((t) => sent.push(t), null, 'teszt: nincs eszköz')).toBe(true);
    expect(sendWheelReport((t) => sent.push(t), null, 'teszt: nincs eszköz')).toBe(false);
    expect(sendWheelReport((t) => sent.push(t), null, 'teszt: nincs eszköz', true)).toBe(true);
    expect(sent).toHaveLength(2);
    expect(sent[0]).toContain('teszt: nincs eszköz');
    expect(sent[0]).toContain('Eszközök: 0');
  });
});
