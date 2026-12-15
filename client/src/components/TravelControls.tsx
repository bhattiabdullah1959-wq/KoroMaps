import { ACTIVITIES, type Activity } from '../data/activity';
import { formatClock, inputDateToYmd, inputTimeToMinutes, melbourneTime, ymdToInputDate, type LeaveAt } from '../data/transit';
import { ActivityGlyph } from './icons';

/** The travel-mode chips, shared by the plan sheet and the no-route sheet. */
export function ActivityRow({ activity, onChange }: { activity: Activity; onChange: (activity: Activity) => void }) {
  return (
    <div className="activity-row" role="group" aria-label="Travel by">
      {ACTIVITIES.map((a) => (
        <button
          key={a.id}
          type="button"
          className={`activity-chip ${activity === a.id ? 'activity-chip--on' : ''}`}
          aria-pressed={activity === a.id}
          onClick={() => onChange(a.id)}
        >
          <ActivityGlyph id={a.id} size={18} />
          <span>{a.label}</span>
        </button>
      ))}
    </div>
  );
}

/**
 * Departure date and time for public transport. Empty (`null`) means leave now;
 * picking a date or time plans for later, and "Now" returns to the live clock.
 */
export function LeavePicker({ leaveAt, onChange }: { leaveAt: LeaveAt | null; onChange: (next: LeaveAt | null) => void }) {
  const now = melbourneTime();
  const dateYmd = leaveAt?.ymd ?? now.ymd;
  const minutes = leaveAt?.minutes ?? now.minutes;
  return (
    <div className="leave-picker" role="group" aria-label="Departure date and time">
      <span className="leave-picker__label t-micro faint">Leave</span>
      <div className="leave-picker__row">
        <input
          className="leave-picker__input"
          type="date"
          aria-label="Departure date"
          value={ymdToInputDate(dateYmd)}
          onChange={(e) => {
            const ymd = inputDateToYmd(e.target.value);
            if (ymd) onChange({ ymd, minutes });
          }}
        />
        <input
          className="leave-picker__input"
          type="time"
          aria-label="Departure time"
          value={formatClock(minutes)}
          onChange={(e) => {
            const m = inputTimeToMinutes(e.target.value);
            if (m !== null) onChange({ ymd: dateYmd, minutes: m });
          }}
        />
        {leaveAt && (
          <button className="btn btn--ghost btn--sm" type="button" onClick={() => onChange(null)}>
            Now
          </button>
        )}
      </div>
    </div>
  );
}
