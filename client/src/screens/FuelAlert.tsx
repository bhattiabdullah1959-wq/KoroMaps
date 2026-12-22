import { useRef } from 'react';
import { carTitle, isOlderTest, type Car, type FuelPlan } from '../data/fuel';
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
        <h2 id="fuel-alert-title" className="t-title">One tank is not enough</h2>
        <p id="fuel-alert-body" className="t-body">
          Your {carTitle(car)} holds {car.tankL} L and uses about {car.l100.toFixed(1)} L/100 km
          {isOlderTest(car.year) ? ' (older test)' : ''}, so a full tank goes
          about {formatDistance(plan.rangeM)}. The drive to {destinationName} is {formatDistance(distanceM)} and uses{' '}
          {plan.tripFuelL.toFixed(1)} L of {plan.fuelLabel}.
        </p>
        <p className="t-body">
          {hasStops
            ? plan.stops.length === 1
              ? `Michi found a station selling ${plan.fuelLabel} on the way that is within reach on the fuel left, and plans one fill-up there.`
              : `Michi found ${plan.stops.length} stations selling ${plan.fuelLabel} along the way, each within reach on the fuel left. It picks the cheapest option at each stop and tops up there.`
            : (plan.failure ?? `No ${plan.fuelLabel} stop could be planned for this drive.`)}
        </p>
        <div className="dialog__actions">
          <button ref={closeRef} className="btn btn--secondary" type="button" onClick={onDismiss}>
            {hasStops ? 'Not now' : 'Close'}
          </button>
          {hasStops && (
            <button ref={actionRef} className="btn btn--primary" type="button" onClick={onAccept}>
              Plan the stops
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
