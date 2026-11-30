// A kormány-ellenőrzés jelentéseinek letöltése a felhős gépről (a kormany-naplo.bat hívja).
//
// A játékosok böngészője elküldi, mit lát (eszközök, kiosztás, tengelyek, gombok), ha a
// kormány nem működik – a szerver a /opt/tank/logs/kormany.txt-be írja. Ez a szkript
// letölti ide: logs/kormany-felho.txt (git-ből kihagyva), és kiírja a végét.

import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const KEY = path.join(homedir(), '.ssh', 'oracle_tank');
const hostFile = path.join(ROOT, 'felho.txt');
if (!existsSync(hostFile)) {
  console.error('Hiányzik a felho.txt (első sorában a gép címe, pl. ubuntu@1.2.3.4).');
  process.exit(1);
}
const HOST = readFileSync(hostFile, 'utf8').split(/\r?\n/)[0].trim();
if (!/^[a-z_][a-z0-9_-]*@[A-Za-z0-9.-]+$/.test(HOST)) {
  console.error('A felho.txt első sora nem jó cím: ' + HOST);
  process.exit(1);
}

let text = '';
try {
  text = execFileSync('ssh', ['-i', KEY, '-o', 'BatchMode=yes', HOST, 'sudo cat /opt/tank/logs/kormany.txt 2>/dev/null || true'], { encoding: 'utf8' });
} catch {
  console.error('Nem sikerült elérni a felhős gépet.');
  process.exit(1);
}
if (!text.trim()) {
  console.log('Még nem jött kormány-jelentés.');
  process.exit(0);
}
const out = path.join(ROOT, 'logs', 'kormany-felho.txt');
mkdirSync(path.dirname(out), { recursive: true });
writeFileSync(out, text);
const reports = text.split(/\r?\n(?==== )/);
console.log(`${reports.length} jelentés; a teljes napló: logs\\kormany-felho.txt\n`);
console.log(reports.slice(-4).join('\n'));
