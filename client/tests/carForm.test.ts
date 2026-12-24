import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  blankCarForm, buildCar, carFormFromCar, carFormFromVehicle,
  CAR_L100_MAX, CAR_L100_MIN, CAR_TANK_MAX, CAR_TANK_MIN,
} from '../src/data/carForm.ts';
import { carFigureNote, l100IsUser } from '../src/data/fuel.ts';
import { parseGarage } from '../src/data/garage.ts';

const base = () => ({
  year: '2005',
  make: 'Porsche',
  model: 'Boxster',
  variant: 'S 2.7',
  fuel: 'P95',
  l100: '9.8',
  tank: '55',
  nickname: 'Boxster',
  hybrid: false,
  minOctane: '91',
  premiumDiesel: false,
  brands: [] as string[],
  load: 'none',
});

function ok(values: ReturnType<typeof base>, ctx = { id: 'own-1', custom: true }) {
  const result = buildCar(values, ctx);
  assert.ok(result.ok, result.ok ? '' : result.error);
  return result.car;
}

test('a custom car takes every detail and is marked as the driver\'s own', () => {
  const car = ok({ ...base(), l100: '9,85', tank: '55,25', nickname: '  Boxster  ' });
  assert.deepEqual(car, {
    id: 'own-1',
    year: 2005,
    make: 'Porsche',
    model: 'Boxster',
    variant: 'S 2.7',
    fuel: 'P95',
    l100: 9.9,
    hybrid: false,
    tankL: 55.3,
    custom: true,
    nickname: 'Boxster',
  });
  assert.equal(l100IsUser(car), true);
  assert.equal(carFigureNote(car), ' (your figure)');
  const noName = ok({ ...base(), variant: '  ', nickname: '   ', hybrid: true });
  assert.equal('nickname' in noName, false);
  assert.equal(noName.variant, '');
  assert.equal(noName.hybrid, true);
});

test('a catalogue car keeps its official figure when the driver edits it', () => {
  const keep = ok({ ...base(), l100: '8.0' }, { id: '123-1', custom: false, officialL100: 8 });
  assert.equal(keep.custom, undefined);
  assert.equal(keep.officialL100, 8);
  assert.equal(carFigureNote(keep), '');
  const older = ok({ ...base(), year: '2003', l100: '10.2' }, { id: 'fcg-1-1', custom: false, officialL100: 10.2 });
  assert.equal(carFigureNote(older), ' (older test)');
  const edited = ok({ ...base(), l100: '11.4' }, { id: '123-1', custom: false, officialL100: 8 });
  assert.equal(edited.officialL100, 8);
  assert.equal(l100IsUser(edited), true);
  assert.equal(carFigureNote(edited), ' (your figure)');
  // Only the tank changed: the official figure still shows as the official figure.
  const tankOnly = ok({ ...base(), l100: '8.0', tank: '60' }, { id: '123-1', custom: false, officialL100: 8 });
  assert.equal(carFigureNote(tankOnly), '');
});

test('the car form rejects missing or impossible details', () => {
  const fail = (patch: Partial<ReturnType<typeof base>>, msg: RegExp) => {
    const result = buildCar({ ...base(), ...patch }, { id: 'x', custom: true });
    assert.equal(result.ok, false, JSON.stringify(patch));
    if (!result.ok) assert.match(result.error, msg);
  };
  fail({ year: '' }, /model year from 1900 to 2100/);
  fail({ year: '1899' }, /model year/);
  fail({ year: '2101' }, /model year/);
  fail({ year: '2020.5' }, /model year/);
  fail({ year: 'soon' }, /model year/);
  fail({ make: '   ' }, /make of the car/);
  fail({ make: 'm'.repeat(81) }, /Keep the make to 80/);
  fail({ model: '' }, /model of the car/);
  fail({ model: 'm'.repeat(81) }, /Keep the model to 80/);
  fail({ variant: 'v'.repeat(121) }, /variant to 120/);
  fail({ fuel: 'EV' }, /fuel type/);
  fail({ l100: '' }, /fuel consumption/);
  fail({ l100: '0' }, /fuel consumption/);
  fail({ l100: '0.09' }, /fuel consumption/);
  fail({ l100: '200.1' }, /fuel consumption/);
  fail({ l100: 'lots' }, /fuel consumption/);
  fail({ tank: '' }, /tank size/);
  fail({ tank: '4.9' }, /tank size/);
  fail({ tank: '400.1' }, /tank size/);
  fail({ tank: 'x' }, /tank size/);
  fail({ nickname: 'n'.repeat(25) }, /Keep the name to 24/);
  // The edges are accepted.
  const low = ok({ ...base(), year: '1900', make: 'm'.repeat(80), model: 'm'.repeat(80), variant: 'v'.repeat(120), l100: String(CAR_L100_MIN), tank: String(CAR_TANK_MIN) });
  assert.equal(low.l100, 0.1);
  assert.equal(low.tankL, 5);
  const high = ok({ ...base(), year: '2100', l100: String(CAR_L100_MAX), tank: String(CAR_TANK_MAX) });
  assert.equal(high.l100, 200);
  assert.equal(high.tankL, 400);
});

test('the form starts from a blank car, a garage car or an official list car', () => {
  const blank = blankCarForm('Porsche Boxster');
  assert.deepEqual(blank, {
    year: '', make: '', model: 'Porsche Boxster', variant: '', fuel: 'U91', l100: '', tank: '', nickname: '', hybrid: false,
    minOctane: '91', premiumDiesel: false, brands: [], load: 'none',
  });
  const car = { id: 'c', year: 2006, make: 'Holden', model: 'Commodore', variant: 'SV6', fuel: 'U91', l100: 10.5, hybrid: false, tankL: 73, nickname: 'Daily' };
  assert.deepEqual(carFormFromCar(car), {
    year: '2006', make: 'Holden', model: 'Commodore', variant: 'SV6', fuel: 'U91', l100: '10.5', tank: '73.0', nickname: 'Daily', hybrid: false,
    minOctane: '91', premiumDiesel: false, brands: [], load: 'none',
  });
  const vehicle = { id: '42', year: 2006, make: 'Holden', model: 'Commodore', variant: 'SV6', fuel: 'P95', l100: 9.8, hybrid: false };
  assert.deepEqual(carFormFromVehicle(vehicle), {
    year: '2006', make: 'Holden', model: 'Commodore', variant: 'SV6', fuel: 'P95', l100: '9.8', tank: '', nickname: '', hybrid: false,
    minOctane: '95', premiumDiesel: false, brands: [], load: 'none',
  });
  assert.equal(blankCarForm('x'.repeat(100)).model.length, 80);
});

test('a stored garage keeps the custom and official-figure flags and drops bad ones', () => {
  const baseCar = { id: 'c1', year: 2005, make: 'Porsche', model: 'Boxster', variant: '', fuel: 'P95', l100: 9.8, hybrid: false, tankL: 55 };
  const parsed = parseGarage({ cars: [{ ...baseCar, custom: true }, { ...baseCar, id: 'c2', officialL100: 8.1 }], activeId: 'c1' });
  assert.ok(parsed);
  assert.equal(parsed.cars[0].custom, true);
  assert.equal(parsed.cars[1].officialL100, 8.1);
  assert.equal(parseGarage({ cars: [{ ...baseCar, custom: 'yes' }], activeId: 'c1' }), null);
  assert.equal(parseGarage({ cars: [{ ...baseCar, officialL100: 0 }], activeId: 'c1' }), null);
  assert.equal(parseGarage({ cars: [{ ...baseCar, officialL100: 'many' }], activeId: 'c1' }), null);
  assert.equal(parseGarage({ cars: [{ ...baseCar, nickname: 7 }], activeId: 'c1' }), null);
});

test('octane, premium diesel, brands and load are kept on the car', () => {
  const tuned = ok({ ...base(), fuel: 'U91', minOctane: '98', load: 'camper', brands: ['BP', 'Ampol', 'Not A Brand'] });
  assert.equal(tuned.minOctane, 98);
  assert.equal(tuned.load, 'camper');
  assert.deepEqual(tuned.brands, ['BP', 'Ampol'], 'unknown brands are dropped');
  const diesel = ok({ ...base(), fuel: 'DSL', premiumDiesel: true, minOctane: '98' });
  assert.equal(diesel.premiumDiesel, true);
  assert.equal(diesel.minOctane, undefined, 'octane is for petrol cars only');
  const plain = ok({ ...base(), fuel: 'U91', minOctane: '91', premiumDiesel: true, load: 'none', brands: ['Ampol', 'Ampol'] });
  assert.equal(plain.minOctane, undefined, '91 is the default and is not stored');
  assert.equal(plain.premiumDiesel, undefined, 'petrol cars do not keep the diesel flag');
  assert.deepEqual(plain.brands, ['Ampol'], 'brands are de-duplicated');
  assert.equal(plain.load, undefined, 'no load is not stored');
  const badOctane = buildCar({ ...base(), minOctane: '100' }, { id: 'x', custom: true });
  assert.equal(badOctane.ok, false);
  const badLoad = buildCar({ ...base(), load: 'boat' }, { id: 'x', custom: true });
  assert.equal(badLoad.ok, false);
});
