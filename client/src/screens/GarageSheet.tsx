import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { isCarSearch, searchVehicles, vehicleTitle, type Vehicle, type VehicleFile } from '../data/cars';
import { carTitle, fuelLabel, fullTankRangeM, isOlderTest, FUEL_NAMES, type Car } from '../data/fuel';
import { formatDistance } from '../data/geo';
import { garageIsFull, MAX_GARAGE_CARS, type Garage } from '../data/garage';
import { CarIcon, CloseIcon } from '../components/icons';

type Props = {
  garage: Garage;
  vehicles: VehicleFile | null;
  vehiclesFailed: boolean;
  /** Signed-in users keep the garage with their account too. */
  synced: boolean;
  /** True while the signed-in account's garage is still being loaded. */
  syncLoading: boolean;
  /** Words shown while the account copy is loading. */
  syncLabel: string;
  /** Why the account copy could not load, if it failed for good. */
  syncError: string | null;
  onChange: (garage: Garage) => void;
  onClose: () => void;
};

/** "60 L tank · about 810 km on a full tank" — the numbers the drive is planned around. */
function carSpecLine(car: Car): string {
  const test = isOlderTest(car.year) ? ' (older test)' : '';
  return `${fuelLabel(car.fuel)} · ${car.l100.toFixed(1)} L/100 km${test} · ${car.tankL} L tank · about ${formatDistance(fullTankRangeM(car))} on a full tank`;
}

export function GarageSheet({ garage, vehicles, vehiclesFailed, synced, syncLoading, syncLabel, syncError, onChange, onClose }: Props) {
  const [query, setQuery] = useState('');
  const [picked, setPicked] = useState<Vehicle | null>(null);
  const [tank, setTank] = useState('');
  const [nickname, setNickname] = useState('');
  const [error, setError] = useState<string | null>(null);
  const tankRef = useRef<HTMLInputElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    closeRef.current?.focus();
  }, []);

  useEffect(() => {
    if (picked) tankRef.current?.focus();
  }, [picked]);

  const onKeyDown = (e: KeyboardEvent<HTMLElement>) => {
    if (e.key === 'Escape') {
      e.stopPropagation();
      onClose();
    }
  };

  const results = useMemo(
    () => (vehicles ? searchVehicles(vehicles.vehicles, query, 30) : []),
    [vehicles, query],
  );
  const searching = isCarSearch(query);

  const fuelName = (code: string) => vehicles?.fuelTypes?.[code] ?? FUEL_NAMES[code] ?? code;
  const full = garageIsFull(garage);
  const overBy = garage.cars.length - MAX_GARAGE_CARS;
  const fullMessage = overBy > 0
    ? `Your garage has ${garage.cars.length} cars, over the ${MAX_GARAGE_CARS}-car limit. Remove at least ${overBy} ${overBy === 1 ? 'car' : 'cars'}${synced ? ' so it can sync with your account' : ''}.`
    : `Your garage is full (limit ${MAX_GARAGE_CARS} cars). Remove a car before adding another.`;

  // Adding, removing or switching a car takes away the button that had focus (the add
  // form, the remove button or the Use button). Put focus back on "Close garage", where
  // it starts, so Escape still closes the sheet. If a fuel popup opens over the sheet,
  // that popup keeps focus for itself.
  const focusAfterChange = () => {
    requestAnimationFrame(() => {
      if (document.querySelector('[role="alertdialog"]')) return;
      if (document.activeElement && document.activeElement !== document.body) return;
      closeRef.current?.focus();
    });
  };

  const choose = (vehicle: Vehicle) => {
    setPicked(vehicle);
    setTank('');
    setNickname('');
    setError(null);
  };

  const cancelPick = () => {
    setPicked(null);
    setError(null);
    focusAfterChange();
  };

  const addCar = () => {
    if (!picked) return;
    if (full) {
      setError(fullMessage);
      return;
    }
    const litres = Number(tank.replace(',', '.'));
    if (!Number.isFinite(litres) || litres < 5 || litres > 400) {
      setError('Enter the tank size in litres, from 5 to 400.');
      return;
    }
    const car: Car = {
      id: `${picked.id}-${Date.now()}`,
      year: picked.year,
      make: picked.make,
      model: picked.model,
      variant: picked.variant,
      fuel: picked.fuel,
      l100: picked.l100,
      hybrid: picked.hybrid,
      tankL: Math.round(litres * 10) / 10,
      ...(nickname.trim() ? { nickname: nickname.trim().slice(0, 24) } : {}),
    };
    onChange({ cars: [...garage.cars, car], activeId: garage.activeId ?? car.id });
    setPicked(null);
    setQuery('');
    setTank('');
    setNickname('');
    setError(null);
    focusAfterChange();
  };

  const setActive = (id: string) => {
    onChange({ ...garage, activeId: id });
    focusAfterChange();
  };
  const removeCar = (id: string) => {
    const cars = garage.cars.filter((c) => c.id !== id);
    onChange({ cars, activeId: garage.activeId === id ? (cars[0]?.id ?? null) : garage.activeId });
    focusAfterChange();
  };

  return (
    <section className="sheet" aria-label="Garage" onKeyDown={onKeyDown}>
      <div className="sheet__head">
        <h2 className="t-title">Garage</h2>
        <button ref={closeRef} className="sheet__close" type="button" onClick={onClose} aria-label="Close garage">
          <CloseIcon />
        </button>
      </div>

      <div className="sheet__body">
        {syncLoading ? (
          syncError ? (
            <p className="info-line info-line--warn" role="alert">{syncError}</p>
          ) : (
            <p className="t-caption garage-wait" role="status">
              <span className="spinner" aria-hidden="true" /> {syncLabel}
            </p>
          )
        ) : picked ? (
          <div className="addcar" aria-label={`Add ${vehicleTitle(picked)}`}>
            <p className="t-micro faint">Add to garage</p>
            <h3 className="t-body addcar__title">{vehicleTitle(picked)}</h3>
            <p className="t-caption">
              {fuelName(picked.fuel)} · {picked.l100.toFixed(1)} L/100 km combined{' '}
              {isOlderTest(picked.year) ? '(older Fuel Consumption Guide test)' : '(official figure)'}
            </p>
            <label className="field">
              <span className="field__label">Tank size in litres</span>
              <input
                ref={tankRef}
                className="field__input"
                type="number"
                inputMode="decimal"
                min="5"
                max="400"
                step="0.5"
                placeholder="e.g. 55"
                value={tank}
                onChange={(e) => setTank(e.target.value)}
                aria-describedby="tank-hint"
              />
            </label>
            <p id="tank-hint" className="t-caption">
              The government car data does not list tank size. Your owner's manual or the compliance plate has it.
            </p>
            <label className="field">
              <span className="field__label">Name it (optional)</span>
              <input
                className="field__input"
                type="text"
                maxLength={24}
                placeholder="e.g. Daily"
                value={nickname}
                onChange={(e) => setNickname(e.target.value)}
              />
            </label>
            {error && (
              <p className="field__error" role="alert">{error}</p>
            )}
            <div className="sheet__actions">
              <button className="btn btn--secondary" type="button" onClick={cancelPick}>Back</button>
              <button className="btn btn--primary" type="button" onClick={addCar}>Add to garage</button>
            </div>
          </div>
        ) : (
          <>
            {garage.cars.length > 0 && (
              <div className="garage-list" aria-label="Cars in your garage">
                {garage.cars.map((car) => {
                  const active = car.id === garage.activeId;
                  return (
                    <div key={car.id} className={`garage-row ${active ? 'garage-row--active' : ''}`}>
                      <CarIcon className="garage-row__icon" />
                      <div className="garage-row__main">
                        <span className="garage-row__title">
                          {carTitle(car)}
                          {active && <span className="badge">Active</span>}
                        </span>
                        <span className="garage-row__sub">{carSpecLine(car)}</span>
                      </div>
                      <div className="garage-row__actions">
                        {!active && (
                          <button className="btn btn--secondary btn--sm" type="button" onClick={() => setActive(car.id)}>
                            Use
                          </button>
                        )}
                        <button className="btn btn--ghost btn--sm garage-row__remove" type="button" onClick={() => removeCar(car.id)}>
                          Remove
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {full && (
              <p className="info-line info-line--warn" role="status">
                {fullMessage}
              </p>
            )}

            <div className="garage-search">
              <label className="field">
                <span className="field__label">Find your car</span>
                <input
                  className="field__input"
                  type="search"
                  inputMode="search"
                  placeholder="Make, model or year"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); setQuery(''); (e.target as HTMLInputElement).blur(); closeRef.current?.focus(); } }}
                />
              </label>
              <p className="t-caption">
                The official Australian car list: model years 1990 to 2026, petrol, diesel, hybrid and LPG cars.
                Cars from 1990 to 2003 use the older Fuel Consumption Guide test; compare them with other cars of that era.
              </p>
            </div>

            {vehiclesFailed && (
              <p className="notice notice--warn" role="status">
                The car list could not load. Check your connection and open the garage again.
              </p>
            )}
            {!vehicles && !vehiclesFailed && (
              <p className="t-caption garage-wait" role="status"><span className="spinner" aria-hidden="true" /> Loading the car list…</p>
            )}
            {vehicles && !searching && (
              <p className="t-caption">Type at least two letters to search {vehicles.vehicles.length.toLocaleString('en-AU')} cars.</p>
            )}
            {vehicles && searching && results.length === 0 && (
              <p className="t-caption">No car called “{query.trim()}” in the 1990–2026 list.</p>
            )}
            {results.length > 0 && (
              <ul className="carlist" aria-label="Car search results">
                {results.map((v) => (
                  <li key={`${v.id}-${v.year}`}>
                    <button className="carlist__row" type="button" onClick={() => choose(v)}>
                      <span className="carlist__main">
                        <span className="carlist__title">{vehicleTitle(v)}</span>
                        <span className="carlist__sub">
                          {fuelName(v.fuel)} · {v.l100.toFixed(1)} L/100 km{isOlderTest(v.year) ? ' · older test' : ''}
                        </span>
                      </span>
                      <span className="carlist__add">Add</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {vehicles && searching && results.length >= 30 && (
              <p className="t-caption">Showing the 30 closest matches. Add a year or trim to narrow it down.</p>
            )}
          </>
        )}
      </div>

      <p className="sheet__source">
        Car data: Australian Government Green Vehicle Guide (2004–2026) and Fuel Consumption Guide (1990–2003) (CC BY 4.0).{' '}
        {synced
          ? 'Your garage is saved in this browser and synced to your account.'
          : 'Your garage is saved in this browser only.'}
      </p>
    </section>
  );
}
