import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ACTIVITIES, type Activity } from '../data/activity';
import {
  calendarCells, formatClock, formatMonthYear, formatYmdWeekday, inputDateToYmd, inputTimeToMinutes,
  melbourneTime, shiftMonth, stepMinutes, ymdToInputDate, type LeaveAt,
} from '../data/transit';
import { ActivityGlyph, CalendarIcon, ChevronIcon, MinusIcon, PlusIcon } from './icons';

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

/** How many minutes each press of the time spinner's minus or plus button moves. */
const STEP = 15;
const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

/**
 * Departure date and time for public transport. Empty (`leaveAt` null) means leave now;
 * picking or typing a date or time plans for later, and "Now" returns to the live clock.
 * Text inputs show Australian order (dd/mm/yyyy) and 24-hour time on every device.
 * A small calendar popup and the 15-minute minus/plus buttons pick without typing.
 */
export function LeavePicker({ leaveAt, onChange }: { leaveAt: LeaveAt | null; onChange: (next: LeaveAt | null) => void }) {
  const now = melbourneTime();
  const dateYmd = leaveAt?.ymd ?? now.ymd;
  const minutes = leaveAt?.minutes ?? now.minutes;
  const isNow = leaveAt === null;
  const [dateText, setDateText] = useState(() => ymdToInputDate(dateYmd));
  const [timeText, setTimeText] = useState(() => formatClock(minutes));
  const [calOpen, setCalOpen] = useState(false);
  const [calView, setCalView] = useState(() => ({ year: Number(dateYmd.slice(0, 4)), month: Number(dateYmd.slice(4, 6)) }));
  const [calPos, setCalPos] = useState<{ top: number; left: number } | null>(null);
  const pickerRef = useRef<HTMLDivElement>(null);
  const dateBtnRef = useRef<HTMLButtonElement>(null);
  const calRef = useRef<HTMLDivElement>(null);

  // Follow outside changes (Now, a new destination, the clock moving on) without fighting typing.
  useEffect(() => { setDateText(ymdToInputDate(dateYmd)); }, [dateYmd, isNow]);
  useEffect(() => { setTimeText(formatClock(minutes)); }, [minutes, isNow]);

  // The calendar floats over the sheet, placed under the date button, or above it when near the bottom.
  useLayoutEffect(() => {
    if (!calOpen) return;
    const place = () => {
      const popup = calRef.current;
      const anchor = dateBtnRef.current;
      if (!popup || !anchor) return;
      const r = anchor.getBoundingClientRect();
      const w = popup.offsetWidth;
      const h = popup.offsetHeight;
      const left = Math.max(4, Math.min(window.innerWidth - w - 4, r.left - 8));
      let top = r.bottom + 6;
      if (top + h > window.innerHeight - 8) top = Math.max(8, r.top - h - 6);
      setCalPos((prev) => (prev && prev.top === top && prev.left === left ? prev : { top, left }));
    };
    place();
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    return () => {
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
    };
  }, [calOpen, calView]);

  // Close the calendar on a press outside it, or on Escape (focus goes back to the calendar button).
  useEffect(() => {
    if (!calOpen) return;
    const onDown = (e: PointerEvent) => {
      if (!pickerRef.current?.contains(e.target as Node)) setCalOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setCalOpen(false);
        dateBtnRef.current?.focus();
      }
    };
    document.addEventListener('pointerdown', onDown, true);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown, true);
      document.removeEventListener('keydown', onKey);
    };
  }, [calOpen]);

  const dateOk = inputDateToYmd(dateText) !== null;
  const timeOk = inputTimeToMinutes(timeText) !== null;
  const badDate = dateText.trim() !== '' && !dateOk;
  const badTime = timeText.trim() !== '' && !timeOk;

  const toggleCalendar = () => {
    if (calOpen) {
      setCalOpen(false);
      return;
    }
    setCalView({ year: Number(dateYmd.slice(0, 4)), month: Number(dateYmd.slice(4, 6)) });
    setCalPos(null);
    setCalOpen(true);
  };

  const pickDay = (ymd: string) => {
    onChange({ ymd, minutes });
    setCalOpen(false);
  };

  const stepTime = (delta: number) => {
    const next = stepMinutes(minutes, delta);
    if (next === minutes) return;
    setTimeText(formatClock(next));
    onChange({ ymd: dateYmd, minutes: next });
  };

  return (
    <div className="leave-picker" role="group" aria-label="Departure date and time" ref={pickerRef}>
      <span className="leave-picker__label t-micro faint">Leave</span>
      <div className="leave-picker__fields">
        <div className="leave-picker__row">
          <input
            className="leave-picker__input"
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
          <button
            ref={dateBtnRef}
            type="button"
            className="leave-picker__icon-btn"
            aria-label="Pick a date"
            aria-haspopup="dialog"
            aria-expanded={calOpen}
            onClick={toggleCalendar}
          >
            <CalendarIcon />
          </button>
        </div>
        <div className="leave-picker__row">
          <button
            type="button"
            className="leave-picker__icon-btn"
            aria-label="15 minutes earlier"
            disabled={minutes <= 0}
            onClick={() => stepTime(-STEP)}
          >
            <MinusIcon />
          </button>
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
          <button
            type="button"
            className="leave-picker__icon-btn"
            aria-label="15 minutes later"
            disabled={minutes >= 1439}
            onClick={() => stepTime(STEP)}
          >
            <PlusIcon />
          </button>
          {leaveAt && (
            <button className="btn btn--ghost btn--sm" type="button" onClick={() => onChange(null)}>
              Now
            </button>
          )}
        </div>
      </div>
      {calOpen && (
        <div
          ref={calRef}
          className="leave-picker__calendar"
          role="dialog"
          aria-label="Choose departure date"
          style={calPos ? { top: calPos.top, left: calPos.left } : { top: 0, left: 0, visibility: 'hidden' }}
        >
          <div className="leave-picker__cal-head">
            <button
              type="button"
              className="leave-picker__cal-nav"
              aria-label="Previous month"
              onClick={() => setCalView((v) => shiftMonth(v.year, v.month, -1))}
            >
              <ChevronIcon dir="left" />
            </button>
            <span className="leave-picker__cal-title">{formatMonthYear(calView.year, calView.month)}</span>
            <button
              type="button"
              className="leave-picker__cal-nav"
              aria-label="Next month"
              onClick={() => setCalView((v) => shiftMonth(v.year, v.month, 1))}
            >
              <ChevronIcon dir="right" />
            </button>
          </div>
          <div className="leave-picker__cal-week" aria-hidden="true">
            {WEEKDAYS.map((d) => <span key={d} className="leave-picker__cal-wd">{d}</span>)}
          </div>
          <div className="leave-picker__cal-grid">
            {calendarCells(calView.year, calView.month).map((ymd, i) => (
              ymd ? (
                <button
                  key={ymd}
                  type="button"
                  className={`leave-picker__day${ymd === dateYmd ? ' leave-picker__day--on' : ''}${ymd === now.ymd ? ' leave-picker__day--today' : ''}`}
                  aria-label={formatYmdWeekday(ymd)}
                  aria-pressed={ymd === dateYmd}
                  aria-current={ymd === now.ymd ? 'date' : undefined}
                  onClick={() => pickDay(ymd)}
                >
                  {Number(ymd.slice(6, 8))}
                </button>
              ) : (
                <span key={`blank-${i}`} className="leave-picker__day leave-picker__day--blank" aria-hidden="true" />
              )
            ))}
          </div>
        </div>
      )}
      {(badDate || badTime) && (
        <p className="leave-picker__hint t-caption">Use day/month/year and 24-hour time, like 19/12/2026 and 14:30.</p>
      )}
    </div>
  );
}
