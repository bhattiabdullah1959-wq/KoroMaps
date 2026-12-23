import { useRef } from 'react';
import { carFigureNote, carTitle, isElectricCar, isPlugInHybrid, type Car, type FuelPlan } from '../data/fuel';
import { formatDistance } from '../data/geo';
import { FuelIcon } from '../components/icons';
import { useDialogKeys } from '../useDialogKeys';

type Props = {
  destinationName: string;
  distanceM: number;
  car: Car;
  plan: FuelPlan;
  onAccept: () => void;
  onDismiss: () => void;
};

/**
 * The popup a driver gets before the drive when one tank cannot cover it. It
 * says the numbers, and names how Michi will find the stops; it never claims a
 * stop exists when the plan failed.
 */
export function FuelAlert({ destinationName, distanceM, car, plan, onAccept, onDismiss }: Props) {
  const hasStops = plan.stops.length > 0 && !plan.failure;
  const electric = isElectricCar(car);
  const phev = isPlugInHybrid(car);
  const dialogRef = useRef<HTMLDivElement>(null);
  const actionRef = useRef<HTMLButtonElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  // Focus starts on the main action (or Close when no stops could be planned),
  // Tab stays inside the popup, and Escape closes it.
  useDialogKeys(dialogRef, hasStops ? actionRef : closeRef, onDismiss);

  return (
    <div className="scrim" onClick={onDismiss}>
      <div
        ref={dialogRef}
        className="dialog"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="fuel-alert-title"
        aria-describedby="fuel-alert-body"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="dialog__icon" aria-hidden="true"><FuelIcon size={22} /></div>
        <h2 id="fuel-alert-title" className="t-title">{electric ? 'One charge is not enough' : 'One tank is not enough'}</h2>
        <p id="fuel-alert-body" className="t-body">
          {electric ? (
            <>
              Your {carTitle(car)} has a {car.tankL} kWh battery and uses about {car.l100.toFixed(1)} kWh/100 km
              {carFigureNote(car)}, so a full charge goes about {formatDistance(plan.rangeM)}. The drive to{' '}
              {destinationName} is {formatDistance(distanceM)} and uses {plan.tripFuelL.toFixed(1)} kWh of electricity.
            </>
          ) : (
            <>
              Your {carTitle(car)} holds {car.tankL} L and uses about {car.l100.toFixed(1)} L/100 km
              {carFigureNote(car)}, so a full tank goes
              about {formatDistance(plan.rangeM)}.{phev && plan.electricRangeM !== undefined && plan.electricRangeM > 0
                ? ` It drives about ${formatDistance(plan.electricRangeM)} on its battery first${plan.electricKwh !== undefined && plan.electricKwh > 0 ? ` (${plan.electricKwh.toFixed(1)} kWh)` : ''}, then the engine takes over.`
                : ''} The drive to {destinationName} is {formatDistance(distanceM)} and uses{' '}
              {plan.tripFuelL.toFixed(1)} L of {plan.fuelLabel}.
            </>
          )}
        </p>
        <p className="t-body">
          {hasStops ? (
            electric
              ? plan.stops.length === 1
                ? `There is no charger list on this phone, so Michi places one estimated charge stop along the route by distance, within reach of a full charge. It adds about ${plan.stops[0].fillL.toFixed(1)} kWh at ${(plan.chargePriceCents ?? 0).toFixed(1)} c/kWh.`
                : `There is no charger list on this phone, so Michi places ${plan.stops.length} estimated charge stops along the route by distance, each within reach of a full charge. It charges back to 80% at each stop at ${(plan.chargePriceCents ?? 0).toFixed(1)} c/kWh.`
              : plan.stops.length === 1
                ? `Michi found a station selling ${plan.fuelLabel} on the way that is within reach on the fuel left, and plans one fill-up there.`
                : `Michi found ${plan.stops.length} stations selling ${plan.fuelLabel} along the way, each within reach on the fuel left. It picks the cheapest option at each stop and tops up there.`
          ) : (
            plan.failure ?? (electric ? 'No charge stop could be planned for this drive.' : `No ${plan.fuelLabel} stop could be planned for this drive.`)
          )}
        </p>
        <div className="dialog__actions">
          <button ref={closeRef} className="btn btn--secondary" type="button" onClick={onDismiss}>
            {hasStops ? 'Not now' : 'Close'}
          </button>
          {hasStops && (
            <button ref={actionRef} className="btn btn--primary" type="button" onClick={onAccept}>
              {electric ? 'Plan the charge stops' : 'Plan the stops'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
