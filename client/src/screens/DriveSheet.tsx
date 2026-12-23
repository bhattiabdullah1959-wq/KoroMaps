import { useEffect, useRef, type KeyboardEvent } from 'react';
import { CLASS_LABEL, TRAIL_KIND_LABEL, placeKindLabel, type Destination } from '../data/streets';
import { carFigureNote, carTitle, fuelLabel, isElectricCar, isPlugInHybrid, type Car, type FuelPlan } from '../data/fuel';
import { formatAud, formatCents, formatDistance, formatDuration, formatSpeedLimits } from '../data/geo';
import type { RouteResult } from '../data/network';
import type { StopType } from '../data/group';
import { activityProfile, type Activity } from '../data/activity';
import { formatClock, formatYmdWeekday, TRANSIT_MODE_LABEL, type LeaveAt, type TransitPlan, type TransitRideLeg } from '../data/transit';
import { AlertIcon, CarIcon, CloseIcon, DestPinIcon, PlusIcon, StopGlyph, TransitIcon, UsersIcon, WalkIcon } from '../components/icons';
import { ActivityRow, LeavePicker } from '../components/TravelControls';

type Props = {
  destination: Destination;
  route: RouteResult;
  /** How you travel: car, mountain bike, road bike, walk or public transport. */
  activity: Activity;
  onChangeActivity: (activity: Activity) => void;
  /** Itinerary for public transport (legs, times, saved-timetable notes). */
  transit?: TransitPlan | null;
  /** Chosen departure date and time for public transport; null means leave now. */
  leaveAt: LeaveAt | null;
  onChangeLeaveAt: (next: LeaveAt | null) => void;
  avoidBack: boolean;
  onToggleBack: () => void;
  car: Car | null;
  fuelPlan: FuelPlan | null;
  fuelFailed: boolean;
  priceNote: string | null;
  invited: boolean;
  offline: boolean;
  stopsAccepted: boolean;
  rootRef?: React.RefObject<HTMLElement | null>;
  /** Stops the group accepted, already placed along the route. */
  groupStops?: { id: string; type: StopType; label: string; byName: string; alongM: number }[];
  groupCount?: number;
  /** The room is at its member limit, so this tab is not in it yet. */
  groupFull?: boolean;
  /** Ordered intermediate stops. */
  stops?: Destination[];
  onAddStop?: () => void;
  onRemoveStop?: (index: number) => void;
  maxStops?: number;
  onOpenGroup?: () => void;
  onOpenGarage: () => void;
  onInvite: () => void;
  onShowStops: () => void;
  onClose: () => void;
};

function kindLine(d: Destination): string {
  if (d.kind === 'trail') return `${TRAIL_KIND_LABEL[d.klass] ?? 'Trail'}, Victoria`;
  if (d.kind === 'town') return `${placeKindLabel(d.klass)}, Victoria`;
  if (d.kind === 'address') return `Address, ${d.klass}`;
  return `${CLASS_LABEL[d.klass] ?? 'Road'}, Melbourne`;
}

/** Ordered stops on the route. They stay in the order added; nothing reorders them. */
export function RouteStops({
  stops, onAddStop, onRemoveStop, maxStops,
}: {
  stops: Destination[];
  onAddStop: () => void;
  onRemoveStop: (index: number) => void;
  maxStops: number;
}) {
  const full = stops.length >= maxStops;
  return (
    <div className="route-stops" aria-label="Stops in order">
      <div className="route-stops__head">
        <span className="t-micro faint">
          Stops in order{stops.length > 0 ? ` (${stops.length})` : ''}
        </span>
        <button className="btn btn--ghost btn--sm route-stops__add" type="button" onClick={onAddStop} disabled={full}>
          <PlusIcon size={16} /> Add stop
        </button>
      </div>
      {stops.length > 0 ? (
        <ol className="route-stops__list">
          {stops.map((stop, i) => (
            <li key={`${stop.id}-${i}`} className="route-stop">
              <span className="route-stop__num" aria-hidden="true">{i + 1}</span>
              <span className="route-stop__name">{stop.name}</span>
              <button
                className="route-stop__remove"
                type="button"
                aria-label={`Remove stop ${stop.name}`}
                onClick={() => onRemoveStop(i)}
              >
                <CloseIcon size={16} />
              </button>
            </li>
          ))}
        </ol>
      ) : (
        <p className="t-caption">Stops stay in the order you add them.</p>
      )}
      {full && <p className="t-caption">This route has the most stops it can hold ({maxStops}).</p>}
    </div>
  );
}

/** "Train Geelong towards Waurn Ponds" or "Tram 96 towards St Kilda Beach". */
function rideTitle(leg: TransitRideLeg): string {
  const mode = TRANSIT_MODE_LABEL[leg.mode];
  const line = leg.route.short && leg.route.short.toLowerCase() !== leg.mode ? leg.route.short : '';
  const towards = leg.towards && leg.towards !== leg.alight.name ? leg.towards : '';
  return `${mode} ${line}${towards ? ` towards ${towards}` : ''}`.replace(/\s+/g, ' ').trim();
}

export function DriveSheet({
  destination, route, activity, onChangeActivity, transit, leaveAt, onChangeLeaveAt, avoidBack, onToggleBack, car, fuelPlan,
  fuelFailed, priceNote, invited, offline, stopsAccepted, rootRef, groupStops, groupCount, groupFull, stops = [], onAddStop, onRemoveStop, maxStops = 20,
  onOpenGroup, onOpenGarage, onInvite, onShowStops, onClose,
}: Props) {
  const profile = activityProfile(activity);
  const isCar = profile.id === 'car';
  const isPt = profile.id === 'pt';
  const plan = isPt ? transit ?? null : null;
  const fuelName = car ? fuelLabel(car.fuel) : '';
  const electric = car ? isElectricCar(car) : false;
  const phev = car ? isPlugInHybrid(car) : false;
  const energyUnit = electric ? 'kWh' : 'L';
  const buyTotal = fuelPlan ? fuelPlan.stops.reduce((sum, s) => sum + s.costAud, 0) : 0;
  const stopPlanReady = Boolean(fuelPlan && fuelPlan.needsStop && !fuelPlan.failure && fuelPlan.stops.length > 0);
  const needsPrimaryStop = Boolean(car && stopPlanReady && !stopsAccepted);
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    closeRef.current?.focus();
  }, []);

  const onKeyDown = (e: KeyboardEvent<HTMLElement>) => {
    if (e.key !== 'Escape') return;
    // Escape inside the departure calendar closes only the calendar, not the plan.
    if ((e.target as HTMLElement | null)?.closest?.('[role="dialog"]')) return;
    e.stopPropagation();
    onClose();
  };

  return (
    <section ref={rootRef} className="sheet sheet--drive" aria-label="Drive plan" onKeyDown={onKeyDown}>
      <div className="sheet__head">
        <div className="sheet__titles">
          <h2 className="t-title sheet__title">
            <DestPinIcon size={20} className="sheet__title-pin" />
            <span>{destination.name}</span>
          </h2>
          <p className="t-caption">
            {kindLine(destination)} · {formatDistance(destination.distance ?? 0)} from you
          </p>
        </div>
        {onOpenGroup && (
          <button
            className="sheet__group"
            type="button"
            onClick={onOpenGroup}
            aria-label={groupFull ? 'Group drive, full' : `Group drive, ${groupCount ?? 1} in the drive`}
          >
            <UsersIcon size={18} />
            <span>{groupFull ? 'Full' : (groupCount ?? 1)}</span>
          </button>
        )}
        <button ref={closeRef} className="sheet__close" type="button" onClick={onClose} aria-label="Close drive plan">
          <CloseIcon />
        </button>
      </div>

      <div className="sheet__body">
        {invited && (
          <p className="invite-note" role="status">
            <UsersIcon size={18} />
            You were invited to this drive.
          </p>
        )}

        <ActivityRow activity={activity} onChange={onChangeActivity} />

        {onAddStop && onRemoveStop && (
          <RouteStops stops={stops} onAddStop={onAddStop} onRemoveStop={onRemoveStop} maxStops={maxStops} />
        )}

        <div className="drive-summary">
          {plan ? (
            <>
              <span className="drive-summary__num">{formatDuration(route.durationS)}</span>
              <span className="drive-summary__time">arrive {formatClock(plan.arriveMin)}</span>
            </>
          ) : (
            <>
              <span className="drive-summary__num">{formatDistance(route.distanceM)}</span>
              <span className="drive-summary__time">{formatDuration(route.durationS)}</span>
            </>
          )}
        </div>
        {isCar ? (
          <p className="t-caption">
            {route.freewayM > 100
              ? `Uses ${formatDistance(route.freewayM)} of freeway.`
              : 'No freeways on this route.'}{' '}
            Time is worked out from road speed limits. No live traffic.
          </p>
        ) : plan ? (
          <p className="t-caption">
            {plan.walkOnly
              ? 'Walking is quicker than waiting for a train, tram, bus or coach for this short trip. About ' +
                `${Math.max(1, Math.round(route.durationS / 60))} min at 4.8 km/h; a straight-line estimate, not a footpath route.`
              : `${leaveAt ? `Leaves at ${formatClock(plan.startMin)} on ${formatYmdWeekday(leaveAt.ymd)}` : `Leaves now at ${formatClock(plan.startMin)}`}. ` +
                `Times are from the saved ${plan.dayLabel} timetable. ` +
                'Walking legs are straight-line estimates at 4.8 km/h, not footpath routes. No live delays.'}
          </p>
        ) : (
          <p className="t-caption">{profile.note}</p>
        )}

        {isPt && <LeavePicker leaveAt={leaveAt} onChange={onChangeLeaveAt} />}

        {isCar && (
          <p className="speed-limits">
            <span className="t-micro faint">Speed limits on this drive</span>
            <span className="speed-limits__value">{formatSpeedLimits(route.speedLimits)}</span>
          </p>
        )}

        {isCar && (
          <div className="toggle-row">
            <div className="toggle-row__text">
              <span className="toggle-row__label" id="back-roads-label">Prefer back roads</span>
              <span className="toggle-row__sub">Avoids motorways where the map has another way through.</span>
            </div>
            <button
              className="toggle"
              type="button"
              role="switch"
              aria-checked={avoidBack}
              aria-labelledby="back-roads-label"
              onClick={onToggleBack}
            />
          </div>
        )}

        {!isCar && !plan && (
          <div className="fuel-block">
            <span className="t-micro faint">{profile.label}</span>
            <dl className="fuel-stats">
              <div>
                <dt>Average pace</dt>
                <dd>{profile.avgKph} km/h</dd>
              </div>
              <div>
                <dt>Off-road</dt>
                <dd>{formatDistance(route.offroadM)}</dd>
              </div>
            </dl>
            <p className="t-caption">
              Motorways are left out.
              {profile.id === 'roadbike'
                ? ' Rough tracks, steps and rough trails are left out too.'
                : ' Cycleways, paths, shared footpaths and tracks come from OpenStreetMap.'}
            </p>
          </div>
        )}

        {plan && (
          <div className="fuel-block transit-block">
            <span className="t-micro faint">Public transport plan</span>
            <ol className="itinerary">
              {plan.legs.map((leg, i) =>
                leg.kind === 'walk' ? (
                  <li key={`walk-${i}`} className="itinerary__leg">
                    <span className="itinerary__icon"><WalkIcon size={18} /></span>
                    <div className="itinerary__main">
                      <span className="itinerary__title">
                        {leg.fromName === leg.toName ? `Change at ${leg.toName}` : `Walk ${formatDistance(leg.metres)} to ${leg.toName}`}
                      </span>
                      <span className="itinerary__sub">
                        {leg.fromName === leg.toName
                          ? `At ${formatClock(leg.startMin)} · about ${Math.max(1, Math.round(leg.minutes))} min`
                          : `${formatClock(leg.startMin)}–${formatClock(leg.endMin)} · about ${Math.max(1, Math.round(leg.minutes))} min`}
                      </span>
                    </div>
                  </li>
                ) : (
                  <li key={`ride-${i}`} className="itinerary__leg">
                    <span className="itinerary__icon itinerary__icon--ride"><TransitIcon size={18} /></span>
                    <div className="itinerary__main">
                      <span className="itinerary__title">{rideTitle(leg)}</span>
                      <span className="itinerary__sub">
                        Board {formatClock(leg.departMin)} at {leg.board.name} · get off {formatClock(leg.arriveMin)} at {leg.alight.name}
                      </span>
                      <span className="itinerary__sub">
                        {leg.stops} {leg.stops === 1 ? 'stop' : 'stops'} · {Math.max(1, Math.round(leg.arriveMin - leg.departMin))} min · {formatDistance(leg.metres)}
                      </span>
                    </div>
                  </li>
                ),
              )}
            </ol>
            <dl className="fuel-stats">
              <div>
                <dt>Walking</dt>
                <dd>{formatDistance(plan.walkM)}</dd>
              </div>
              <div>
                <dt>On board</dt>
                <dd>{formatDistance(plan.rideM)}</dd>
              </div>
            </dl>
            {plan.dateNote && !plan.walkOnly && <p className="t-caption">{plan.dateNote}</p>}
            {!plan.walkOnly && (
              <p className="t-caption">
                Timetable: Public Transport Victoria / Department of Transport and Planning, GTFS Schedule (CC BY 4.0).
                No live delays.
              </p>
            )}
          </div>
        )}

        {isCar && (
          <>
        <hr className="rule" />

        <div className="fuel-block">
          <span className="t-micro faint">Your car</span>

          {!car ? (
            <>
              <p className="t-body fuel-block__none">No car in your garage yet.</p>
              <p className="t-caption">
                Add one and every drive shows its fuel or electricity use, how far a tank or charge goes, and where to stop when one is not enough.
              </p>
              <button className="btn btn--secondary" type="button" onClick={onOpenGarage}>
                <CarIcon size={18} /> Add your car
              </button>
            </>
          ) : (
            <>
              <div className="car-line">
                <CarIcon className="car-line__icon" />
                <div className="car-line__main">
                  <span className="car-line__title">{carTitle(car)}</span>
                  <span className="car-line__sub">
                    {electric
                      ? `Electric · ${car.l100.toFixed(1)} kWh/100 km${carFigureNote(car)} · ${car.tankL} kWh battery`
                      : phev
                        ? `${fuelName} plug-in hybrid · ${car.l100.toFixed(1)} L/100 km${carFigureNote(car)} · ${car.tankL} L tank` +
                          (car.kwh100 !== undefined ? ` · ${car.kwh100.toFixed(1)} kWh/100 km` : '') +
                          (car.batteryKwh !== undefined ? ` · ${car.batteryKwh} kWh battery` : '')
                        : `${fuelName} · ${car.l100.toFixed(1)} L/100 km${carFigureNote(car)} · ${car.tankL} L tank`}
                  </span>
                </div>
                <button className="btn btn--ghost btn--sm" type="button" onClick={onOpenGarage}>Garage</button>
              </div>

              {fuelFailed ? (
                <p className="fuel-warn" role="status">
                  <AlertIcon className="fuel-warn__icon" />
                  <span>The fuel price list could not load, so fuel stops cannot be planned.</span>
                </p>
              ) : !fuelPlan ? (
                <p className="t-caption garage-wait" role="status">
                  <span className="spinner" aria-hidden="true" /> Working out fuel for this drive…
                </p>
              ) : (
                <>
                  <dl className="fuel-stats">
                    <div>
                      <dt>{electric ? 'Range on a full charge' : 'Range on a full tank'}</dt>
                      <dd>{formatDistance(fuelPlan.rangeM)}</dd>
                    </div>
                    <div>
                      <dt>{electric ? 'Electricity this drive uses' : 'Fuel this drive uses'}</dt>
                      <dd>{fuelPlan.tripFuelL.toFixed(1)} {energyUnit}</dd>
                    </div>
                  </dl>

                  {phev && fuelPlan.electricRangeM !== undefined && fuelPlan.electricRangeM > 0 && (
                    <p className="fuel-ok">
                      <span className="fuel-ok__dot" aria-hidden="true" />
                      <span>
                        Battery first: about {formatDistance(fuelPlan.electricRangeM)} on the battery
                        {fuelPlan.electricKwh !== undefined && fuelPlan.electricKwh > 0 ? ` (${fuelPlan.electricKwh.toFixed(1)} kWh)` : ''}, then the engine.
                      </span>
                    </p>
                  )}

                  {!fuelPlan.needsStop ? (
                    <p className="fuel-ok">
                      <span className="fuel-ok__dot" aria-hidden="true" />
                      <span>
                        {electric
                          ? `One full charge covers this drive, arriving with about ${Math.max(0, car.tankL - fuelPlan.tripFuelL).toFixed(1)} kWh (${Math.round(Math.max(0, 1 - fuelPlan.tripFuelL / car.tankL) * 100)}%).`
                          : phev
                            ? 'The battery and one full tank cover this drive.'
                            : `One full tank covers this drive, arriving with about ${(car.tankL - fuelPlan.tripFuelL).toFixed(1)} L.`}
                      </span>
                    </p>
                  ) : (
                    <div className="fuel-warn" role="status">
                      <AlertIcon className="fuel-warn__icon" />
                      <div>
                        <b>{electric ? 'One charge is not enough' : 'One tank is not enough'}</b>
                        <p>
                          {electric
                            ? `This drive uses ${fuelPlan.tripFuelL.toFixed(1)} kWh; the battery holds ${car.tankL} kWh.`
                            : `This drive uses ${fuelPlan.tripFuelL.toFixed(1)} L of ${fuelPlan.fuelLabel}; the tank holds ${car.tankL} L.`}
                        </p>
                        {fuelPlan.failure && <p>{fuelPlan.failure}</p>}
                        {!fuelPlan.failure && !stopsAccepted && (
                          <button className="btn btn--secondary btn--sm fuel-warn__btn" type="button" onClick={onShowStops}>
                            {electric ? 'Show the charge stop plan' : 'Show the fuel stop plan'}
                          </button>
                        )}
                      </div>
                    </div>
                  )}

                  {fuelPlan.cheapest && fuelPlan.tripCostAud != null && (
                    <p className="t-caption">
                      Cheapest {fuelPlan.fuelLabel} on this route: {formatCents(fuelPlan.cheapest.price)} at{' '}
                      {fuelPlan.cheapest.station.name}. The fuel this drive uses would cost about{' '}
                      {formatAud(fuelPlan.tripCostAud)} at that price.
                    </p>
                  )}

                  {stopsAccepted && fuelPlan.stops.length > 0 && (
                    <>
                      <ol className="stops" aria-label={electric ? 'Charge stops' : 'Fuel stops'}>
                        {fuelPlan.stops.map((stop, i) => (
                          <li key={`${stop.station.id}-${i}`} className="stop">
                            <span className="stop__num" aria-hidden="true">{i + 1}</span>
                            <div className="stop__main">
                              <span className="stop__name">{stop.station.name}</span>
                              <span className="stop__sub">{stop.station.address}</span>
                              <span className="stop__sub">
                                {electric
                                  ? `${stop.price.toFixed(1)} c/kWh · ${formatDistance(stop.alongM)} along · arrive with ${stop.arriveFuelL.toFixed(1)} kWh`
                                  : `${fuelPlan.fuelLabel} ${formatCents(stop.price)} · ${formatDistance(stop.alongM)} along · ${Math.round(stop.offRouteM)} m off route`}
                              </span>
                              <span className="stop__buy">
                                {electric
                                  ? `Charge ${stop.fillL.toFixed(1)} kWh for ${formatAud(stop.costAud)}`
                                  : `Put in ${stop.fillL.toFixed(1)} L for ${formatAud(stop.costAud)}`}
                              </span>
                            </div>
                          </li>
                        ))}
                      </ol>
                      <p className="t-caption">
                        {electric
                          ? `Estimated charging on the way: ${formatAud(buyTotal)} at ${(fuelPlan.chargePriceCents ?? 0).toFixed(1)} c/kWh. No charger data is saved on this phone, so stops are placed by distance along the route: the car leaves full, keeps a 10% reserve and charges to 80% at each stop.`
                          : `Fuel bought on the way: ${formatAud(buyTotal)}. The car starts on a full tank.`}
                      </p>
                    </>
                  )}

                  {priceNote && <p className="t-caption fuel-note">{priceNote}</p>}
                </>
              )}
            </>
          )}
        </div>
          </>
        )}

        {groupStops && groupStops.length > 0 && (
          <div className="group-stops" aria-label="Stops from the group">
            <span className="t-micro faint">Stops from the group</span>
            <ul className="group-stops__list">
              {groupStops.map((s) => (
                <li key={s.id} className="group-stop">
                  <span className="group-stop__icon"><StopGlyph type={s.type} size={16} /></span>
                  <span className="group-stop__main">
                    <span className="group-stop__name">{s.label}</span>
                    <span className="group-stop__sub">{formatDistance(s.alongM)} along · asked by {s.byName}</span>
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>

      {offline && (
        <p className="sheet__offline t-caption" role="status">
          Offline. It uses the map, trails, saved timetable, fuel prices and speed limits on this device.
          Group drives need the internet.
        </p>
      )}

      <div className="sheet__foot">
        {needsPrimaryStop && (
          <button className="btn btn--secondary btn--lg" type="button" disabled={offline} onClick={onInvite}>
            <UsersIcon size={18} /> Invite
          </button>
        )}
        {needsPrimaryStop ? (
          <button className="btn btn--primary btn--lg" type="button" onClick={onShowStops}>
            {electric ? 'Plan the charge stops' : 'Plan the fuel stops'}
          </button>
        ) : (
          <button className="btn btn--primary btn--lg" type="button" disabled={offline} onClick={onInvite}>
            <UsersIcon size={18} /> Invite friends to this {profile.verb}
          </button>
        )}
      </div>
    </section>
  );
}
