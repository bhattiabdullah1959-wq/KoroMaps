import { useEffect, useState } from 'react';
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
 * Departure date and time for public transport. Empty (`leaveAt` null) means leave now;
 * typing a date or time plans for later, and "Now" returns to the live clock.
 * Plain text inputs show Australian order (dd/mm/yyyy) and 24-hour time on every device;
 * the browser's native date and time inputs follow the device language instead.
 */
export function LeavePicker({ leaveAt, onChange }: { leaveAt: LeaveAt | null; onChange: (next: LeaveAt | null) => void }) {
  const now = melbourneTime();
  const dateYmd = leaveAt?.ymd ?? now.ymd;
  const minutes = leaveAt?.minutes ?? now.minutes;
  const isNow = leaveAt === null;
  const [dateText, setDateText] = useState(() => ymdToInputDate(dateYmd));
  const [timeText, setTimeText] = useState(() => formatClock(minutes));
  // Follow outside changes (Now, a new destination, the clock moving on) without fighting typing.
  useEffect(() => { setDateText(ymdToInputDate(dateYmd)); }, [dateYmd, isNow]);
  useEffect(() => { setTimeText(formatClock(minutes)); }, [minutes, isNow]);

  const dateOk = inputDateToYmd(dateText) !== null;
  const timeOk = inputTimeToMinutes(timeText) !== null;
  const badDate = dateText.trim() !== '' && !dateOk;
  const badTime = timeText.trim() !== '' && !timeOk;

  return (
    <div className="leave-picker" role="group" aria-label="Departure date and time">
      <span className="leave-picker__label t-micro faint">Leave</span>
      <div className="leave-picker__row">
        <input
          className="leave-picker__input leave-picker__input--date"
          type="text"
          aria-label="Departure date"
          placeholder="dd/mm/yyyy"
          value={dateText}
          autoComplete="off"
          spellCheck={false}
          maxLength={10}
          aria-invalid={badDate || undefined}
          onChange={(e) => {
            const next = e.target.value;
            setDateText(next);
            const ymd = inputDateToYmd(next);
            if (ymd) onChange({ ymd, minutes });
          }}
          onBlur={() => { if (!dateOk) setDateText(ymdToInputDate(dateYmd)); }}
        />
        <input
          className="leave-picker__input leave-picker__input--time"
          type="text"
          aria-label="Departure time"
          placeholder="HH:MM"
          value={timeText}
          autoComplete="off"
          spellCheck={false}
          maxLength={5}
          aria-invalid={badTime || undefined}
          onChange={(e) => {
            const next = e.target.value;
            setTimeText(next);
            const m = inputTimeToMinutes(next);
            if (m !== null) onChange({ ymd: dateYmd, minutes: m });
          }}
          onBlur={() => { if (!timeOk) setTimeText(formatClock(minutes)); }}
        />
        {leaveAt && (
          <button className="btn btn--ghost btn--sm" type="button" onClick={() => onChange(null)}>
            Now
          </button>
        )}
      </div>
      {(badDate || badTime) && (
        <p className="leave-picker__hint t-caption">Use day/month/year and 24-hour time, like 19/12/2026 and 14:30.</p>
      )}
    </div>
  );
}
