// Fegyvertár: a felvett fegyverek megmaradnak, köztük váltani lehet (görgő, 1–5, kormánygomb);
// a lövést módosító tárgyak változatlanul az aktív fegyverre hatnak.
import { describe, expect, it } from 'vitest';
import { packInput, packMe, unpackInput } from '../src/game/net/protocol';
import { botWeapon } from '../src/game/sim/bots';
import { SegmentGrid } from '../src/game/sim/collision';
import { FLAME } from '../src/game/sim/gadgets';
import { isWeapon, ownedSlots, PICKUP_KINDS, PICKUPS, stepWeapon, WEAPON_SLOTS, type PickupKind } from '../src/game/sim/pickups';
import { SIM_DT, World, type TankInput, type TankState, type Terrain } from '../src/game/sim/world';

function arena(): Terrain {
  return { width: 400, height: 400, walls: new SegmentGrid(400, 400), speedFactor: () => 1 };
}
const idle: TankInput = { throttle: 0, turn: 0, aim: null, fire: false, drop: false };

function setup(): { world: World; tank: TankState; step: (input?: Partial<TankInput>) => void; give: (kind: PickupKind) => void } {
  const world = new World(arena(), 1);
  world.pickups.length = 0;
  const tank = world.addTank(200, 200, 0);
  const step = (input: Partial<TankInput> = {}): void => world.step(new Map([[tank.id, { ...idle, ...input }]]));
  const give = (kind: PickupKind): void => {
    world.pickups.push({ id: 9000 + world.pickups.length + Math.floor(Math.random() * 1000), kind, x: tank.x, y: tank.y });
    step();
  };
  return { world, tank, step, give };
}

describe('fegyvertár', () => {
  it('a felvett fegyverek mind megmaradnak; az új rögtön aktív', () => {
    const { tank, give } = setup();
    give('rocket');
    expect(tank.weapon).toBe('rocket');
    give('heavy');
    expect(tank.weapon).toBe('heavy');
    // a választás sorrendjében (nem a felvételében)
    expect(tank.arsenal).toEqual(['heavy', 'rocket']);
    expect(ownedSlots(tank)).toEqual(['basic', 'heavy', 'rocket']);
  });

  it('váltás: csak meglévő fegyverre; az alaplövedék mindig megvan', () => {
    const { tank, give, step } = setup();
    give('laser');
    give('heavy');
    step({ pick: 'laser' });
    expect(tank.weapon).toBe('laser');
    step({ pick: 'rocket' }); // nincs ilyen: marad
    expect(tank.weapon).toBe('laser');
    step({ pick: 'basic' });
    expect(tank.weapon).toBeNull();
  });

  it('görgő: körbe lép előre és hátra', () => {
    const tank = { weapon: null, arsenal: ['heavy', 'laser'] } as Pick<TankState, 'weapon' | 'arsenal'>;
    expect(stepWeapon(tank, 1)).toBe('heavy');
    expect(stepWeapon({ ...tank, weapon: 'laser' }, 1)).toBe('basic');
    expect(stepWeapon(tank, -1)).toBe('laser');
  });

  it('a lövést módosító tárgyak nem fegyverek, és megmaradnak váltáskor', () => {
    const { tank, give, step } = setup();
    give('triple');
    give('ricochet');
    give('rocket');
    expect(tank.arsenal).toEqual(['rocket']);
    step({ pick: 'basic' });
    expect(tank.tripleShots).toBeGreaterThan(0);
    expect(tank.effects.ricochet).toBeGreaterThan(0);
    expect(isWeapon('triple') || isWeapon('ricochet') || isWeapon('rapid')).toBe(false);
  });

  it('lángszóró: az üzemanyag váltáskor megmarad; ha elfogy, kiesik, és a legerősebb megmaradtra vált', () => {
    const { tank, give, step } = setup();
    give('heavy');
    give('laser');
    give('flame');
    expect(tank.weapon).toBe('flame');
    expect(tank.fuel).toBe(FLAME.fuel);
    step({ pick: 'heavy' });
    expect(tank.weapon).toBe('heavy');
    give('flame'); // összeadódik
    expect(tank.fuel).toBe(Math.min(FLAME.maxFuel, FLAME.fuel * 2));
    for (let i = 0; i < Math.ceil((FLAME.maxFuel + 1) / SIM_DT); i++) step({ fire: true });
    expect(tank.arsenal).toEqual(['heavy', 'laser']);
    expect(tank.weapon).toBe('laser');
  });

  it('kilövéskor minden fegyver elvész', () => {
    const { world, tank, give } = setup();
    give('heavy');
    give('rocket');
    const enemy = world.addTank(320, 320, 0, { team: 77 });
    tank.effects.invulnerable = 0;
    (world as unknown as { damage(t: TankState, amount: number, by: number, x: number, y: number, cause: string): void }).damage(tank, 1e6, enemy.id, tank.x, tank.y, 'shell');
    expect(tank.alive).toBe(false);
    for (let i = 0; i < Math.ceil(10 / SIM_DT) && !tank.alive; i++) world.step(new Map());
    expect(tank.arsenal).toEqual([]);
    expect(tank.weapon).toBeNull();
  });

  it('hálózat: a választás átmegy, a fegyvertár a saját állapottal jön', () => {
    for (const slot of WEAPON_SLOTS) expect(unpackInput(packInput({ ...idle, pick: slot }))?.pick).toBe(slot);
    expect(unpackInput(packInput({ ...idle, fire: true, cloak: true }))?.pick).toBeNull();
    const { tank, give } = setup();
    give('laser');
    expect(packMe(tank).arsenal).toEqual(['laser']);
  });

  it('a fegyvertárgyak ritkák: a tárgyak kb. tizede', () => {
    const total = PICKUP_KINDS.reduce((s, k) => s + PICKUPS[k].weight, 0);
    const weapons = PICKUP_KINDS.filter(isWeapon).reduce((s, k) => s + PICKUPS[k].weight, 0);
    expect(weapons / total).toBeLessThan(0.12);
    expect(weapons / total).toBeGreaterThan(0.07);
  });

  it('botok: közelre lángszóró, messzire lézer', () => {
    const bot = { weapon: null, arsenal: ['heavy', 'laser', 'flame'], fuel: 5 } as unknown as TankState;
    expect(botWeapon(bot, 20)).toBe('flame');
    expect(botWeapon(bot, 120)).toBe('laser');
    expect(botWeapon({ ...bot, fuel: 0 }, 20)).toBe('heavy');
    expect(botWeapon({ ...bot, arsenal: [] }, 20)).toBe('basic');
  });
});
