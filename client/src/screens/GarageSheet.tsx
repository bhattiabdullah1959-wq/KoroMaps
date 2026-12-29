import { useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent, type KeyboardEvent, type WheelEvent } from 'react';
import { isCarSearch, searchVehicles, vehicleTitle, type Vehicle, type VehicleFile } from '../data/cars';
import {
  carFigureNote, carTitle, effectiveL100, fuelLabel, fullTankRangeM, isOlderTest, loadLabel, FUEL_BRANDS, FUEL_NAMES,
  LOAD_OPTIONS, type Car,
} from '../data/fuel';
import { formatDistance } from '../data/geo';
import { garageIsFull, MAX_GARAGE_CARS, type Garage } from '../data/garage';
import {
  blankCarForm, buildCar, carFormFromCar, carFormFromVehicle,
  CAR_FUELS, CAR_L100_MAX, CAR_L100_MIN, CAR_MAKE_MAX, CAR_MODEL_MAX, CAR_NICKNAME_MAX,
  CAR_TANK_MAX, CAR_TANK_MIN, CAR_VARIANT_MAX, type CarFormValues,
} from '../data/carForm';
import {
  deleteCarPhotos, loadCarPhotos, MAX_CAR_PHOTOS, pruneCarPhotos, saveCarPhotos, shrinkPhoto, type CarPhoto,
} from '../data/photos';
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
  const grade = car.minOctane === 98 ? ' (98 only)' : car.minOctane === 95 ? ' (95 or higher)' : car.premiumDiesel ? ' (premium only)' : '';
  const load = car.load ? ` · with ${loadLabel(car)} about ${effectiveL100(car).toFixed(1)} L/100 km` : '';
  const brands = car.brands && car.brands.length > 0 ? ` · ${car.brands.join(', ')} only` : '';
  return `${fuelLabel(car.fuel)}${grade} · ${car.l100.toFixed(1)} L/100 km${carFigureNote(car)}${load} · ${car.tankL} L tank · about ${formatDistance(fullTankRangeM(car))} on a full tank${brands}`;
}

type EditMode = 'custom' | 'vehicle' | 'edit';

type Editing = {
  mode: EditMode;
  carId?: string;
  picked?: Vehicle;
  title: string;
  draft: CarFormValues;
  photos: CarPhoto[];
  /** The official combined figure for a catalogue car; undefined for a custom car. */
  officialL100?: number;
  /** Model year the official figure belongs to (before any edit). */
  officialYear?: number;
};

export function GarageSheet({ garage, vehicles, vehiclesFailed, synced, syncLoading, syncLabel, syncError, onChange, onClose }: Props) {
  const [query, setQuery] = useState('');
  const [picked, setPicked] = useState<Vehicle | null>(null);
  const [tank, setTank] = useState('');
  const [nickname, setNickname] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<Editing | null>(null);
  const [photosByCar, setPhotosByCar] = useState<Record<string, CarPhoto[]>>({});
  const [photoBusy, setPhotoBusy] = useState(false);
  const tankRef = useRef<HTMLInputElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const yearRef = useRef<HTMLInputElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const photoInputRef = useRef<HTMLInputElement>(null);
  const photoWasBusyRef = useRef(false);

  useEffect(() => {
    closeRef.current?.focus();
  }, []);

  // Photos are read asynchronously and the Add photos input is disabled while that runs, so
  // a keyboard user's focus falls to the page body. When the read ends and focus was lost,
  // put it back on the Add photos input, or on the first Remove photo button when the car
  // already has the most photos it can hold, so Escape and Tab keep working.
  useEffect(() => {
    if (photoBusy) {
      photoWasBusyRef.current = true;
      return;
    }
    if (!photoWasBusyRef.current) return;
    photoWasBusyRef.current = false;
    const frame = requestAnimationFrame(() => {
      if (document.querySelector('[role="alertdialog"]')) return;
      if (document.activeElement && document.activeElement !== document.body) return;
      const input = photoInputRef.current;
      if (input && !input.disabled) input.focus();
      else document.querySelector<HTMLButtonElement>('.caredit .photo-item__remove')?.focus();
    });
    return () => cancelAnimationFrame(frame);
  }, [photoBusy]);

  // Each screen of the sheet (car list, add form, edit form) starts at its top. The body is
  // the same element for all of them, so without this a form opened from a scrolled list
  // keeps that scroll and shows up halfway down (the heading is cut off on a short screen).
  const screenKey = editing
    ? `edit:${editing.mode}:${editing.carId ?? editing.picked?.id ?? ''}`
    : picked
      ? `pick:${picked.id}`
      : 'list';
  useEffect(() => {
    bodyRef.current?.scrollTo({ top: 0 });
  }, [screenKey]);

  useEffect(() => {
    if (picked) tankRef.current?.focus();
  }, [picked]);

  const editingKey = editing ? `${editing.mode}:${editing.carId ?? ''}` : '';
  useEffect(() => {
    // preventScroll: on a short screen (phone on its side) the Year field is below the fold;
    // scrolling to it would push the form heading out of view as soon as the form opens.
    if (editingKey) yearRef.current?.focus({ preventScroll: true });
  }, [editingKey]);

  // Photos live on this device in IndexedDB, separate from the synced garage.
  useEffect(() => {
    let alive = true;
    loadCarPhotos()
      .then((map) => { if (alive) setPhotosByCar(map); })
      .catch(() => {});
    return () => { alive = false; };
  }, []);

  // Drop stored photos for cars that are no longer in the garage once the account copy is known.
  const carIdsKey = garage.cars.map((c) => c.id).join('|');
  useEffect(() => {
    if (syncLoading || syncError) return;
    const ids = new Set(garage.cars.map((c) => c.id));
    pruneCarPhotos(ids).catch(() => {});
    setPhotosByCar((prev) => {
      let changed = false;
      const next: Record<string, CarPhoto[]> = {};
      for (const [id, list] of Object.entries(prev)) {
        if (ids.has(id)) next[id] = list;
        else changed = true;
      }
      return changed ? next : prev;
    });
  }, [carIdsKey, syncLoading, syncError]);

  const onKeyDown = (e: KeyboardEvent<HTMLElement>) => {
    if (e.key === 'Escape') {
      e.stopPropagation();
      onClose();
    }
  };

  // Escape still closes the sheet when focus has fallen to the page body (for example
  // after clicking text in the sheet). An Escape from inside the sheet is handled by the
  // section and stopped there; while a dialog is open over the sheet, Escape closes only
  // the dialog.
  useEffect(() => {
    const onDocKey = (e: globalThis.KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (document.querySelector('[role="alertdialog"], [role="dialog"]')) return;
      onClose();
    };
    document.addEventListener('keydown', onDocKey);
    return () => document.removeEventListener('keydown', onDocKey);
  }, [onClose]);

  // A mouse wheel over a focused number field scrolls the sheet. Without this, the wheel
  // changes the typed figure (year, fuel use or tank size) by one step per notch.
  const blurOnWheel = (e: WheelEvent<HTMLInputElement>) => e.currentTarget.blur();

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
  // it starts, so Escape still closes the sheet, and scroll the body back to the top so
  // the changed car list is in view on a short screen. A save with photos waits for the
  // photo store, so the form can still be on screen when the first frame runs: in that
  // case look again on the next frames, until the form is gone. If a fuel popup opens
  // over the sheet, that popup keeps focus for itself.
  const focusAfterChange = () => {
    let tries = 0;
    const settle = () => {
      bodyRef.current?.scrollTo({ top: 0 });
      if (document.querySelector('[role="alertdialog"]')) return;
      const active = document.activeElement;
      if (active && active !== document.body && active.closest('.caredit')) {
        // The form is still up; a save is in flight. Try again next frame, for up to a second.
        tries += 1;
        if (tries < 60) requestAnimationFrame(settle);
        return;
      }
      if (active && active !== document.body) return;
      closeRef.current?.focus();
      bodyRef.current?.scrollTo({ top: 0 });
    };
    requestAnimationFrame(settle);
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
      officialL100: picked.l100,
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

  const startCustom = (seed = '') => {
    setPicked(null);
    setQuery('');
    setError(null);
    setEditing({
      mode: 'custom',
      title: 'Your own car',
      draft: blankCarForm(seed.trim()),
      photos: [],
    });
  };

  const startVehicleEdit = (vehicle: Vehicle) => {
    setError(null);
    setEditing({
      mode: 'vehicle',
      picked: vehicle,
      title: vehicleTitle(vehicle),
      draft: carFormFromVehicle(vehicle),
      photos: [],
      officialL100: vehicle.l100,
      officialYear: vehicle.year,
    });
  };

  const startEditCar = (car: Car) => {
    setError(null);
    setQuery('');
    setPicked(null);
    const official = car.custom ? undefined : (car.officialL100 ?? car.l100);
    setEditing({
      mode: 'edit',
      carId: car.id,
      title: carTitle(car),
      draft: carFormFromCar(car),
      photos: photosByCar[car.id] ?? [],
      officialL100: official,
      officialYear: official !== undefined ? car.year : undefined,
    });
  };

  const cancelEdit = () => {
    const backToPick = editing?.mode === 'vehicle';
    setEditing(null);
    setError(null);
    requestAnimationFrame(() => {
      if (backToPick) tankRef.current?.focus();
      else if (!document.querySelector('[role="alertdialog"]')) closeRef.current?.focus();
    });
  };

  const setDraft = (patch: Partial<CarFormValues>) => {
    setEditing((prev) => (prev ? { ...prev, draft: { ...prev.draft, ...patch } } : prev));
  };

  const onPhotoFiles = async (e: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    e.target.value = '';
    if (!editing || files.length === 0) return;
    const room = MAX_CAR_PHOTOS - editing.photos.length;
    if (room <= 0) {
      setError(`You can add up to ${MAX_CAR_PHOTOS} photos per car.`);
      return;
    }
    const chosen = files.slice(0, room);
    setPhotoBusy(true);
    setError(null);
    const added: CarPhoto[] = [];
    let failed = 0;
    for (const file of chosen) {
      try {
        added.push(await shrinkPhoto(file));
      } catch {
        failed += 1;
      }
    }
    setEditing((prev) => (prev ? { ...prev, photos: [...prev.photos, ...added].slice(0, MAX_CAR_PHOTOS) } : prev));
    setPhotoBusy(false);
    if (failed > 0) {
      setError(
        `${failed === 1 ? 'One photo' : `${failed} photos`} could not be read. Use a JPEG or PNG image under 25 MB.`
        + (files.length > room ? ` You can add up to ${MAX_CAR_PHOTOS} photos per car.` : ''),
      );
    } else if (files.length > room) {
      setError(`You can add up to ${MAX_CAR_PHOTOS} photos per car. Only the first ${room} ${room === 1 ? 'photo was' : 'photos were'} added.`);
    }
  };

  const removePhoto = (id: string) => {
    setError(null);
    const left = editing ? editing.photos.filter((p) => p.id !== id) : [];
    const at = editing ? editing.photos.findIndex((p) => p.id === id) : -1;
    setEditing((prev) => (prev ? { ...prev, photos: prev.photos.filter((p) => p.id !== id) } : prev));
    // The pressed Remove button goes with its photo, so focus would fall to the page body.
    // Move it to the next photo's Remove button (or the last one left), and to the Add
    // photos input when no photo is left, so Escape and Tab keep working.
    requestAnimationFrame(() => {
      const input = photoInputRef.current;
      if (left.length === 0) {
        input?.focus();
        return;
      }
      const buttons = Array.from(document.querySelectorAll<HTMLButtonElement>('.caredit .photo-item__remove'));
      (buttons[Math.min(Math.max(at, 0), buttons.length - 1)] ?? input)?.focus();
    });
  };

  const saveEdit = async (e?: FormEvent) => {
    e?.preventDefault();
    if (!editing || photoBusy) return;
    const existing = editing.mode === 'edit' ? garage.cars.find((c) => c.id === editing.carId) : undefined;
    if (editing.mode === 'edit' && !existing) {
      // The car was removed elsewhere (another tab or the account copy).
      setEditing(null);
      setError(null);
      focusAfterChange();
      return;
    }
    const adding = editing.mode !== 'edit';
    if (adding && full) {
      setError(fullMessage);
      return;
    }
    const custom = editing.mode === 'custom' ? true : editing.mode === 'edit' ? existing!.custom === true : false;
    const id = editing.mode === 'edit'
      ? existing!.id
      : editing.mode === 'vehicle'
        ? `${editing.picked!.id}-${Date.now()}`
        : `own-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
    const officialL100 = custom
      ? undefined
      : editing.mode === 'edit'
        ? (existing!.officialL100 ?? existing!.l100)
        : editing.picked?.l100;
    const built = buildCar(editing.draft, { id, custom, officialL100 });
    if (!built.ok) {
      setError(built.error);
      return;
    }
    const car = built.car;
    const photos = editing.photos;
    if (photos.length > 0) {
      try {
        await saveCarPhotos(id, photos);
      } catch {
        setError('The photos could not be saved in this browser. Remove a photo and try again, or add the car without photos.');
        return;
      }
    } else if (editing.mode === 'edit') {
      await deleteCarPhotos(id).catch(() => {});
    }
    setPhotosByCar((prev) => {
      const next = { ...prev };
      if (photos.length > 0) next[id] = photos;
      else delete next[id];
      return next;
    });
    if (editing.mode === 'edit') {
      onChange({ ...garage, cars: garage.cars.map((c) => (c.id === id ? car : c)) });
    } else {
      onChange({ cars: [...garage.cars, car], activeId: garage.activeId ?? car.id });
    }
    setEditing(null);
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
    setPhotosByCar((prev) => {
      if (!(id in prev)) return prev;
      const next = { ...prev };
      delete next[id];
      return next;
    });
    void deleteCarPhotos(id).catch(() => {});
    focusAfterChange();
  };

  const photosFull = editing ? editing.photos.length >= MAX_CAR_PHOTOS : false;
  const photoDisabled = photoBusy || photosFull;

  return (
    <section className="sheet" aria-label="Garage" onKeyDown={onKeyDown}>
      <div className="sheet__head">
        <h2 className="t-title">Garage</h2>
        <button ref={closeRef} className="sheet__close" type="button" onClick={onClose} aria-label="Close garage">
          <CloseIcon />
        </button>
      </div>

      <div ref={bodyRef} className="sheet__body">
        {syncLoading ? (
          syncError ? (
            <p className="info-line info-line--warn" role="alert">{syncError}</p>
          ) : (
            <p className="t-caption garage-wait" role="status">
              <span className="spinner" aria-hidden="true" /> {syncLabel}
            </p>
          )
        ) : editing ? (
          <form className="caredit" noValidate onSubmit={(e) => { void saveEdit(e); }}>
            <div>
              <p className="t-micro faint">{editing.mode === 'edit' ? 'Edit car' : 'Add to garage'}</p>
              <h3 className="t-body caredit__title">{editing.title}</h3>
            </div>
            {editing.mode === 'custom' ? (
              <p className="t-caption">
                Add the details from your car's manual or dashboard. Fuel use and tank size plan your fuel stops.
              </p>
            ) : editing.officialL100 !== undefined ? (
              <p className="t-caption">
                Official combined figure: {editing.officialL100.toFixed(1)} L/100 km
                {editing.officialYear !== undefined && isOlderTest(editing.officialYear) ? ' (older Fuel Consumption Guide test)' : ''}.
                {' '}Change any detail that is wrong.
              </p>
            ) : (
              <p className="t-caption">Your own car. Change any detail that is wrong.</p>
            )}

            <div className="caredit__row">
              <label className="field">
                <span className="field__label">Year</span>
                <input
                  ref={yearRef}
                  className="field__input"
                  type="number"
                  inputMode="numeric"
                  min={1900}
                  max={2100}
                  step={1}
                  placeholder="e.g. 2006"
                  value={editing.draft.year}
                  onChange={(e) => setDraft({ year: e.target.value })}
                  onWheel={blurOnWheel}
                />
              </label>
              <label className="field">
                <span className="field__label">Make</span>
                <input
                  className="field__input"
                  type="text"
                  maxLength={CAR_MAKE_MAX}
                  placeholder="e.g. Porsche"
                  autoComplete="off"
                  value={editing.draft.make}
                  onChange={(e) => setDraft({ make: e.target.value })}
                />
              </label>
            </div>
            <div className="caredit__row">
              <label className="field">
                <span className="field__label">Model</span>
                <input
                  className="field__input"
                  type="text"
                  maxLength={CAR_MODEL_MAX}
                  placeholder="e.g. Boxster"
                  autoComplete="off"
                  value={editing.draft.model}
                  onChange={(e) => setDraft({ model: e.target.value })}
                />
              </label>
              <label className="field">
                <span className="field__label">Variant (optional)</span>
                <input
                  className="field__input"
                  type="text"
                  maxLength={CAR_VARIANT_MAX}
                  placeholder="e.g. S 2.7"
                  autoComplete="off"
                  value={editing.draft.variant}
                  onChange={(e) => setDraft({ variant: e.target.value })}
                />
              </label>
            </div>
            <div className="caredit__row">
              <label className="field">
                <span className="field__label">Fuel type</span>
                <select
                  className="field__input"
                  value={editing.draft.fuel}
                  onChange={(e) => setDraft({ fuel: e.target.value })}
                >
                  {CAR_FUELS.map((code) => (
                    <option key={code} value={code}>{fuelName(code)}</option>
                  ))}
                </select>
              </label>
              <label className="field">
                <span className="field__label">Fuel use (L/100 km)</span>
                <input
                  className="field__input"
                  type="number"
                  inputMode="decimal"
                  min={CAR_L100_MIN}
                  max={CAR_L100_MAX}
                  step={0.1}
                  placeholder="e.g. 9.8"
                  value={editing.draft.l100}
                  onChange={(e) => setDraft({ l100: e.target.value })}
                  onWheel={blurOnWheel}
                />
              </label>
            </div>
            <div className="caredit__row">
              <label className="field">
                <span className="field__label">Tank size (litres)</span>
                <input
                  className="field__input"
                  type="number"
                  inputMode="decimal"
                  min={CAR_TANK_MIN}
                  max={CAR_TANK_MAX}
                  step={0.5}
                  placeholder="e.g. 55"
                  value={editing.draft.tank}
                  onChange={(e) => setDraft({ tank: e.target.value })}
                  onWheel={blurOnWheel}
                />
              </label>
              <label className="field">
                <span className="field__label">Name it (optional)</span>
                <input
                  className="field__input"
                  type="text"
                  maxLength={CAR_NICKNAME_MAX}
                  placeholder="e.g. Daily"
                  value={editing.draft.nickname}
                  onChange={(e) => setDraft({ nickname: e.target.value })}
                />
              </label>
            </div>
            {!['DSL', 'PDSL', 'LPG', 'E85'].includes(editing.draft.fuel) ? (
              <label className="field">
                <span className="field__label">Lowest petrol grade it can use</span>
                <select
                  className="field__input"
                  value={editing.draft.minOctane}
                  onChange={(e) => setDraft({ minOctane: e.target.value })}
                >
                  <option value="91">Unleaded 91 or E10 (any unleaded)</option>
                  <option value="95">Premium 95 or 98</option>
                  <option value="98">Premium 98 only</option>
                </select>
              </label>
            ) : editing.draft.fuel === 'DSL' ? (
              <label className="check">
                <input
                  type="checkbox"
                  checked={editing.draft.premiumDiesel}
                  onChange={(e) => setDraft({ premiumDiesel: e.target.checked })}
                />
                <span>Premium diesel only (high-flow or low-sulphur diesel)</span>
              </label>
            ) : null}
            <label className="field">
              <span className="field__label">Load or towing</span>
              <select
                className="field__input"
                value={editing.draft.load}
                onChange={(e) => setDraft({ load: e.target.value })}
              >
                {LOAD_OPTIONS.map((o) => (
                  <option key={o.key} value={o.key}>{o.label}</option>
                ))}
              </select>
            </label>
            <label className="check">
              <input
                type="checkbox"
                checked={editing.draft.hybrid}
                onChange={(e) => setDraft({ hybrid: e.target.checked })}
              />
              <span>Hybrid (engine plus electric motor)</span>
            </label>
            <fieldset className="brands">
              <legend className="field__label">Fuel brands to use (optional)</legend>
              <p className="t-caption" id="brands-hint">
                Leave all unticked to allow any brand. If you tick brands, fuel stops use only those brands.
              </p>
              <div className="brands__grid" role="group" aria-describedby="brands-hint">
                {FUEL_BRANDS.map((brand) => {
                  const on = editing.draft.brands.includes(brand);
                  return (
                    <label key={brand} className={`check brands__item${on ? ' brands__item--on' : ''}`}>
                      <input
                        type="checkbox"
                        checked={on}
                        onChange={(e) => setDraft({
                          brands: e.target.checked
                            ? [...editing.draft.brands, brand]
                            : editing.draft.brands.filter((b) => b !== brand),
                        })}
                      />
                      <span>{brand}</span>
                    </label>
                  );
                })}
              </div>
            </fieldset>

            <div className="photo-field">
              <span className="field__label">Photos</span>
              {editing.photos.length > 0 && (
                <ul className="photo-list" aria-label="Photos of this car">
                  {editing.photos.map((p, i) => (
                    <li key={p.id} className="photo-item">
                      <img className="photo-item__img" src={p.dataUrl} alt={`Photo ${i + 1} of this car`} />
                      <button
                        className="btn btn--ghost btn--sm photo-item__remove"
                        type="button"
                        onClick={() => removePhoto(p.id)}
                        aria-label={`Remove photo ${i + 1}`}
                      >
                        Remove
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              <div className="photo-add">
                <input
                  ref={photoInputRef}
                  id="car-photo-input"
                  className="photo-add__input"
                  type="file"
                  accept="image/*"
                  multiple
                  disabled={photoDisabled}
                  onChange={(e) => { void onPhotoFiles(e); }}
                />
                <label
                  htmlFor="car-photo-input"
                  className={`btn btn--secondary photo-add__btn${photoDisabled ? ' photo-add__btn--off' : ''}`}
                  aria-disabled={photoDisabled}
                >
                  {photoBusy ? 'Adding photos…' : photosFull ? `Photos full (${MAX_CAR_PHOTOS})` : 'Add photos'}
                </label>
              </div>
              <p className="t-caption">
                Up to {MAX_CAR_PHOTOS} photos. Photos stay on this device and do not sync to your account.
              </p>
            </div>

            {error && <p className="field__error" role="alert">{error}</p>}
            <div className="sheet__actions">
              <button className="btn btn--secondary" type="button" onClick={cancelEdit}>
                {editing.mode === 'vehicle' ? 'Back' : 'Cancel'}
              </button>
              <button className="btn btn--primary" type="submit" disabled={photoBusy}>
                {photoBusy ? 'Adding photos…' : editing.mode === 'edit' ? 'Save changes' : 'Add to garage'}
              </button>
            </div>
          </form>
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
                onWheel={blurOnWheel}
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
            <button className="btn btn--secondary addcar__more" type="button" onClick={() => startVehicleEdit(picked)}>
              Edit details or add photos
            </button>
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
                  const photos = photosByCar[car.id] ?? [];
                  return (
                    <div key={car.id} className={`garage-row ${active ? 'garage-row--active' : ''}`}>
                      {photos.length > 0 ? (
                        <button
                          className="garage-row__photo-btn"
                          type="button"
                          onClick={() => startEditCar(car)}
                          aria-label={`Edit ${carTitle(car)} and its photos`}
                        >
                          <img className="garage-row__photo" src={photos[0].dataUrl} alt="" />
                          {photos.length > 1 && (
                            <span className="garage-row__photo-count" aria-hidden="true">+{photos.length - 1}</span>
                          )}
                        </button>
                      ) : (
                        <CarIcon className="garage-row__icon" />
                      )}
                      <div className="garage-row__main">
                        <span className="garage-row__title">
                          {carTitle(car)}
                          {active && <span className="badge">Active</span>}
                          {car.custom === true && <span className="badge badge--quiet">Your car</span>}
                        </span>
                        <span className="garage-row__sub">{carSpecLine(car)}</span>
                      </div>
                      <div className="garage-row__actions">
                        <button
                          className="btn btn--ghost btn--sm garage-row__edit"
                          type="button"
                          onClick={() => startEditCar(car)}
                          aria-label={`Edit ${carTitle(car)}`}
                        >
                          Edit
                        </button>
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
              <div className="garage-own">
                <p className="t-caption">No car called “{query.trim()}” in the 1990–2026 list.</p>
                <button className="btn btn--secondary garage-own__btn" type="button" onClick={() => startCustom(query)}>
                  Add your own car
                </button>
              </div>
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
            {!(vehicles && searching && results.length === 0) && (
              <button className="btn btn--secondary garage-own__btn" type="button" onClick={() => startCustom('')}>
                Add your own car
              </button>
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
