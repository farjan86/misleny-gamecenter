// Felvehető tárgyak (bónuszok) típusai és szabályai. Tiszta adat és logika,
// a szimuláció része – a megjelenítésük (ikon, név) az entities/pickupStyle.ts-ben van.

export const PICKUP_KINDS = [
  'heavy',
  'triple',
  'rapid',
  'ricochet',
  'rocket',
  'laser',
  'oil',
  'repair',
  'speed',
  'allTerrain',
  'shield',
  'invulnerable',
  'radar',
  'turret',
  'mine',
  'smoke',
  'super',
  'gun',
  'flame',
] as const;
export type PickupKind = (typeof PICKUP_KINDS)[number];
/**
 * Fegyverek: a felvettek mind megmaradnak a tanknál (a fegyvertárában), amíg ki nem lövik
 * (utána újra csak az alaplövedék van); közülük egy az aktív, a játékos választja ki
 * (görgő, számbillentyű, kormánygomb). Az újonnan felvett fegyver rögtön aktív lesz.
 * A lövést módosító tárgyak (hármas lövés, gyorstöltő, pattanó lövedék) mindig az aktív
 * fegyverre hatnak.
 */
export const WEAPON_KINDS = ['heavy', 'rocket', 'laser', 'flame'] as const;
export type WeaponKind = (typeof WEAPON_KINDS)[number];
export const isWeapon = (kind: PickupKind): kind is WeaponKind => (WEAPON_KINDS as readonly string[]).includes(kind);

/** A választható fegyverek sorrendje (a görgő és az 1–5 számbillentyű is ezt követi): az alaplövedék mindig megvan. */
export const WEAPON_SLOTS = ['basic', ...WEAPON_KINDS] as const;
export type WeaponSlot = (typeof WEAPON_SLOTS)[number];

/** A tank fegyverei a választás sorrendjében (az alaplövedékkel együtt). */
export function ownedSlots(tank: { arsenal: readonly WeaponKind[] }): WeaponSlot[] {
  return WEAPON_SLOTS.filter((s) => s === 'basic' || tank.arsenal.includes(s));
}

/** Az aktív fegyver választási helye. */
export const activeSlot = (tank: { weapon: WeaponKind | null }): WeaponSlot => tank.weapon ?? 'basic';

/** A következő (dir = 1) vagy az előző (dir = −1) meglévő fegyver, körbe. */
export function stepWeapon(tank: { weapon: WeaponKind | null; arsenal: readonly WeaponKind[] }, dir: 1 | -1): WeaponSlot {
  const owned = ownedSlots(tank);
  const at = Math.max(0, owned.indexOf(activeSlot(tank)));
  return owned[(at + dir + owned.length) % owned.length];
}
/** Lövésszámra szóló tárgy: a hármas lövés PICKUP.tripleShots lövésig tart, bármelyik fegyverrel. */
export type AmmoKind = 'triple';
/** Töltetekben számolódnak (pajzs, olaj) vagy azonnal hatnak (javítás). */
export type ChargeKind = 'shield' | 'oil' | 'repair' | 'turret' | 'mine' | 'smoke';
/**
 * Az időzített hatások. A pattanó lövedék is ilyen: a fegyvertől függetlenül hat (az alap- és a
 * nehéz lövedék pattan, a rakéta és a lézer nem), de csak PICKUPS.ricochet.duration másodpercig.
 */
export type TimedKind = Exclude<PickupKind, ChargeKind | WeaponKind | AmmoKind>;
export const TIMED_KINDS = PICKUP_KINDS.filter((k): k is TimedKind => !isWeapon(k) && k !== 'triple' && k !== 'shield' && k !== 'oil' && k !== 'repair' && k !== 'turret' && k !== 'mine' && k !== 'smoke');

/**
 * duration: a hatás ideje másodpercben (csak az időzített tárgyaknál; a
 * fegyvereknél, a lövésszámra szóló és a töltetes tárgyaknál 0);
 * weight: milyen gyakran kerül ilyen tárgy a pályára a többihez képest. A fegyverek ritkábbak
 * (együtt kb. minden tizedik tárgy), mert a felvett fegyverek megmaradnak.
 */
export const PICKUPS: Record<PickupKind, { duration: number; weight: number }> = {
  /** nehéz lövedék: nagyobb robbanás, nagyobb lőtáv, dupla sebzés */
  heavy: { duration: 0, weight: 6 },
  /** hármas lövés: egyszerre három lövedék (rakéta, lézersugár) legyezőben, PICKUP.tripleShots lövésig */
  triple: { duration: 0, weight: 12 },
  /** gyorstöltő: jóval rövidebb idő két lövés között */
  rapid: { duration: 15, weight: 10 },
  /** pattanó lövedék: a falról kétszer visszapattan, mielőtt robban; 60 másodpercig tart */
  ricochet: { duration: 60, weight: 9 },
  /** rakéta: lassan indul, felgyorsul, messzire repül, nagyot robban */
  rocket: { duration: 0, weight: 5 },
  /** lézer: azonnal célba érő sugár, nagy lőtávval */
  laser: { duration: 0, weight: 4 },
  /** olajfolt: lerakható töltetek; aki ráhajt, megcsúszik */
  oil: { duration: 0, weight: 10 },
  /** javítókészlet: azonnal visszaad PICKUP.repairAmount életerőt; a leggyakoribb tárgy (kb. minden ötödik) */
  repair: { duration: 0, weight: 34 },
  /** turbó: nagyobb végsebesség és gyorsulás */
  speed: { duration: 12, weight: 12 },
  /** terepjáró lánctalp: terepen sem lassul a tank, és olajon sem csúszik meg */
  allTerrain: { duration: 25, weight: 7 },
  /** pajzs: egy töltet egy találatot nyel el */
  shield: { duration: 0, weight: 10 },
  /** sebezhetetlenség (olajon sem csúszik meg) */
  invulnerable: { duration: 10, weight: 5 },
  /** radar: a térképeken látszanak a felvehető tárgyak */
  radar: { duration: 30, weight: 8 },
  /** telepíthető ágyú: lerakható töltet; az ágyú magától lő a közeli ellenséges tankokra */
  turret: { duration: 0, weight: 6 },
  /** akna: lerakható töltetek; az ellenséges tank alatt robban */
  mine: { duration: 0, weight: 9 },
  /** füst: lerakható töltetek; a felhő eltakarja, ami benne van */
  smoke: { duration: 0, weight: 7 },
  /**
   * szupertárgy: teljes javítás, tele pajzs, és amíg tart, többszörös sebzés. Véletlenül nem
   * kerül a pályára (a súlya 0): időnként a pálya közepén jelenik meg, előre bejelentve.
   */
  super: { duration: 20, weight: 0 },
  /** kiegészítő géppuska: amíg tart, magától lő a közeli ellenségre a fő fegyver mellett */
  gun: { duration: 60, weight: 9 },
  /** lángszóró: fegyver; amíg van üzemanyaga, folyamatos lángcsóvát lő, ami mindent felgyújt */
  flame: { duration: 0, weight: 4 },
};

/** Az ellátó teherautó rakománya: fegyverek és képességek. */
export const CARGO_KINDS: readonly PickupKind[] = ['heavy', 'rocket', 'laser', 'ricochet', 'triple', 'shield', 'invulnerable', 'turret', 'mine', 'gun', 'flame'];

export const PICKUP = {
  /** a tárgy sugara méterben (a tank érintésre veszi fel) */
  radius: 1.5,
  /** felvétel után ennyi idővel jelenik meg helyette egy új, máshol (mp) */
  respawnDelay: 12,
  maxShield: 3,
  /** egy hármas lövés tárgy ennyi lövésre elég; több felvéve összeadódik eddig a határig */
  tripleShots: 25,
  maxTripleShots: 75,
  /** egy olajos tárgy ennyi lerakható foltot ad */
  oilPerPickup: 3,
  maxOil: 6,
  /** ennyi telepíthető ágyú lehet egyszerre a tanknál */
  maxTurrets: 8,
  /** a javítókészlet ennyi életerőt ad vissza (a kezdő tank életerejének fele) */
  repairAmount: 100,
  /** két tárgy legkisebb távolsága egymástól (m) */
  minGap: 12,
} as const;

/** A hatások mértéke. */
export const BOOST = {
  speed: 1.45,
  accel: 1.3,
  rapidCooldown: 0.4,
  tripleSpread: 0.14,
  heavySpeed: 1.15,
  /** a gyorsabb lövedék rövidebb ideig él: a lőtávja így is legfeljebb SHOT_RANGE (world.ts) */
  heavyLife: 0.88,
  ricochetBounces: 2,
} as const;

export const ROCKET = {
  /** induló sebesség, gyorsulás és végsebesség (m/s, m/s²) */
  startSpeed: 35,
  accel: 150,
  maxSpeed: 120,
  /** kb. 160 m-t tesz meg (SHOT_RANGE, world.ts) */
  life: 1.53,
  /** a tűzgyorsaság szorzója: a rakéta lassabban tölt */
  cooldown: 1.5,
} as const;

export const LASER = {
  /** lőtáv méterben */
  range: 160,
  cooldown: 0.75,
} as const;

export const OIL = {
  /** a folt sugara méterben */
  radius: 7,
  /** ennyi ideig marad az úton (mp) */
  life: 45,
  /** két lerakás között eltelő legkisebb idő (mp) */
  dropCooldown: 0.7,
  /** a megcsúszás ideje (mp) */
  slipTime: 1.7,
  /** ennél lassabban haladva a tank nem csúszik meg (m/s) */
  minSpeed: 4,
  /** csúszás közben ennyivel lassul a tank (m/s²) */
  friction: 5,
  /** aki belehajtott, annak ennyi ideig olajos a lánctalpa a folt elhagyása után (mp) */
  spinTime: 4,
  /** olajos lánctalppal: a végsebesség, a gyorsulás és a fékezés ennyi része marad (kipörög, mint a jégen) */
  spinSpeed: 0.45,
  spinAccel: 0.3,
  spinBrake: 0.3,
} as const;

/** Rögzített magú véletlenszám-generátor: ugyanabból a magból mindig ugyanaz a sorozat. */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const TOTAL_WEIGHT = PICKUP_KINDS.reduce((sum, kind) => sum + PICKUPS[kind].weight, 0);

/** esőben a terepjáró lánctalpból (a sáros zöld területen is gyorsan halad vele a tank) ennyiszer több kerül a pályára */
export const RAIN_ALL_TERRAIN = 4;

/** Véletlen tárgytípus a súlyok szerint; esőben több a terepjáró lánctalp. */
export function pickKind(rnd: () => number, rain = false): PickupKind {
  const weight = (kind: PickupKind): number => PICKUPS[kind].weight * (rain && kind === 'allTerrain' ? RAIN_ALL_TERRAIN : 1);
  let roll = rnd() * (rain ? TOTAL_WEIGHT + PICKUPS.allTerrain.weight * (RAIN_ALL_TERRAIN - 1) : TOTAL_WEIGHT);
  for (const kind of PICKUP_KINDS) {
    roll -= weight(kind);
    if (roll < 0) return kind;
  }
  return PICKUP_KINDS[0];
}
