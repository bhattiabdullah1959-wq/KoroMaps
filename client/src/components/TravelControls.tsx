import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ACTIVITIES, type Activity } from '../data/activity';
import {
  calendarCells, departureOnDate, formatClock, formatMonthYear, formatYmdWeekday, inputDateToYmd, inputTimeToMinutes,
  isPastDeparture, melbourneTime, shiftMonth, stepDeparture, ymdToInputDate, type LeaveAt,
} from '../data/transit';
import { ActivityGlyph, CalendarIcon, ChevronIcon, MinusIcon, PlusIcon } from './icons';
import { useDialogKeys } from '../useDialogKeys';

/** The travel-mode chips, shared by the plan sheet and the no-route sheet. */
export function ActivityRow({ activity, onChange }: { activity: Activity; onChange: (activity: Activity) => void }) {
  const rowRef = useRef<HTMLDivElement>(null);
  // A sheet can open with the chip row at its left edge even when Walk or Public transport
  // is the chosen mode (a new sheet after a route or error, or an invite link). Move the
  // row so the selected chip is in view; do not scroll the page or the sheet.
  useLayoutEffect(() => {
    const row = rowRef.current;
    const on = row?.querySelector<HTMLElement>('.activity-chip--on');
    if (!row || !on) return;
    const rr = row.getBoundingClientRect();
    const cr = on.getBoundingClientRect();
    if (cr.left < rr.left) row.scrollLeft -= rr.left - cr.left;
    else if (cr.right > rr.right) row.scrollLeft += cr.right - rr.right;
  }, [activity]);
  return (
    <div ref={rowRef} className="activity-row" role="group" aria-label="Travel by">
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

type CalendarProps = {
  dateYmd: string;
  todayYmd: string;
  /** Name of the dialog: "Choose departure date" for leaving, "Choose arrival date" for arriving by. */
  label: string;
  anchorRef: React.RefObject<HTMLButtonElement | null>;
  pickerRef: React.RefObject<HTMLDivElement | null>;
  onPick: (ymd: string) => void;
  onClose: () => void;
};

/** Small month grid that floats over the sheet, under the calendar button or above it. */
function CalendarPopup({ dateYmd, todayYmd, label, anchorRef, pickerRef, onPick, onClose }: CalendarProps) {
  const [view, setView] = useState(() => ({ year: Number(dateYmd.slice(0, 4)), month: Number(dateYmd.slice(4, 6)) }));
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
  const popRef = useRef<HTMLDivElement>(null);
  const selectedRef = useRef<HTMLButtonElement>(null);
  // Focus starts on the chosen day, Tab stays inside the calendar, and Escape closes it
  // and returns focus to the "Pick a date" button.
  const closeAndReturn = useCallback(() => {
    onClose();
    anchorRef.current?.focus();
  }, [onClose, anchorRef]);
  useDialogKeys(popRef, selectedRef, closeAndReturn);
  // The popup is hidden until its position is measured; focus the chosen day once it is shown.
  useEffect(() => {
    if (pos) selectedRef.current?.focus();
  }, [pos]);

  useLayoutEffect(() => {
    const popup = popRef.current;
    const anchor = anchorRef.current;
    if (!popup || !anchor) return;
    const r = anchor.getBoundingClientRect();
    const w = popup.offsetWidth;
    const h = popup.offsetHeight;
    const left = Math.max(4, Math.min(window.innerWidth - w - 4, r.left - 8));
    let top = r.bottom + 6;
    if (top + h > window.innerHeight - 8) top = Math.max(8, r.top - h - 6);
    setPos({ top, left });
  }, [anchorRef, view]);

  // Close on a press outside or any scroll/resize (the button may have moved).
  useEffect(() => {
    const onDown = (e: PointerEvent) => {
      if (!pickerRef.current?.contains(e.target as Node)) onClose();
    };
    const onMove = (e: Event) => {
      // The calendar scrolls its own weeks on a short screen; that is not the page moving.
      if (e.target instanceof Node && popRef.current?.contains(e.target)) return;
      onClose();
    };
    document.addEventListener('pointerdown', onDown, true);
    window.addEventListener('scroll', onMove, true);
    window.addEventListener('resize', onMove);
    return () => {
      document.removeEventListener('pointerdown', onDown, true);
      window.removeEventListener('scroll', onMove, true);
      window.removeEventListener('resize', onMove);
    };
  }, [onClose, pickerRef]);

  return (
    <div
      ref={popRef}
      className="leave-picker__calendar"
      role="dialog"
      aria-label={label}
      style={pos ? { top: pos.top, left: pos.left } : { top: 0, left: 0, visibility: 'hidden' }}
    >
      <div className="leave-picker__cal-head">
        <button
          type="button"
          className="leave-picker__cal-nav"
          aria-label="Previous month"
          onClick={() => setView((v) => shiftMonth(v.year, v.month, -1))}
        >
          <ChevronIcon dir="left" />
        </button>
        <span className="leave-picker__cal-title">{formatMonthYear(view.year, view.month)}</span>
        <button
          type="button"
          className="leave-picker__cal-nav"
          aria-label="Next month"
          onClick={() => setView((v) => shiftMonth(v.year, v.month, 1))}
        >
          <ChevronIcon dir="right" />
        </button>
      </div>
      <div className="leave-picker__cal-week" aria-hidden="true">
        {WEEKDAYS.map((d) => <span key={d} className="leave-picker__cal-wd">{d}</span>)}
      </div>
      <div className="leave-picker__cal-grid">
        {calendarCells(view.year, view.month).map((ymd, i) => (
          ymd ? (
            <button
              key={ymd}
              ref={ymd === dateYmd ? selectedRef : undefined}
              type="button"
              className={`leave-picker__day${ymd === dateYmd ? ' leave-picker__day--on' : ''}${ymd === todayYmd ? ' leave-picker__day--today' : ''}`}
              aria-label={formatYmdWeekday(ymd)}
              aria-pressed={ymd === dateYmd}
              aria-current={ymd === todayYmd ? 'date' : undefined}
              disabled={ymd < todayYmd}
              onClick={() => { onPick(ymd); anchorRef.current?.focus(); }}
            >
              {Number(ymd.slice(6, 8))}
            </button>
          ) : (
            <span key={`blank-${i}`} className="leave-picker__day leave-picker__day--blank" aria-hidden="true" />
          )
        ))}
      </div>
    </div>
  );
}

/**
 * Departure date and time for public transport. Empty (`leaveAt` null) means leave now;
 * picking or typing a date or time plans for later, and "Now" returns to the live clock.
 * Text inputs show Australian order (dd/mm/yyyy) and 24-hour time on every device.
 * A small calendar popup and the 15-minute minus/plus buttons pick without typing.
 */
export function LeavePicker({ leaveAt, onChange, mode = 'leave', onModeChange }: {
  leaveAt: LeaveAt | null;
  /** focusLabel names the control to focus once the trip is planned again. */
  onChange: (next: LeaveAt | null, focusLabel?: string) => void;
  /** "arrive" means the chosen date and time is the latest arrival, not the departure. */
  mode?: 'leave' | 'arrive';
  onModeChange?: (mode: 'leave' | 'arrive') => void;
}) {
  const arrive = mode === 'arrive';
  const now = melbourneTime();
  const dateYmd = leaveAt?.ymd ?? now.ymd;
  const minutes = leaveAt?.minutes ?? now.minutes;
  const isNow = leaveAt === null;
  const [dateText, setDateText] = useState(() => ymdToInputDate(dateYmd));
  const [timeText, setTimeText] = useState(() => formatClock(minutes));
  const [calOpen, setCalOpen] = useState(false);
  const pickerRef = useRef<HTMLDivElement>(null);
  const dateBtnRef = useRef<HTMLButtonElement>(null);
  const dateFieldRef = useRef<HTMLInputElement>(null);
  const timeFieldRef = useRef<HTMLInputElement>(null);

  // Follow outside changes (Now, a new destination, the clock moving on) without fighting typing.
  // A field the user is typing in keeps its text: a re-render after the minute turns (or at
  // midnight) must not replace half-typed or invalid text with the live clock.
  useEffect(() => { if (document.activeElement !== dateFieldRef.current) setDateText(ymdToInputDate(dateYmd)); }, [dateYmd, isNow]);
  useEffect(() => { if (document.activeElement !== timeFieldRef.current) setTimeText(formatClock(minutes)); }, [minutes, isNow]);

  const closeCalendar = useCallback(() => setCalOpen(false), []);

  const typedYmd = inputDateToYmd(dateText);
  const typedMinutes = inputTimeToMinutes(timeText);
  const dateOk = typedYmd !== null;
  const timeOk = typedMinutes !== null;
  const badDate = dateText.trim() !== '' && !dateOk;
  const badTime = timeText.trim() !== '' && !timeOk;
  const pastDate = typedYmd !== null && typedYmd < now.ymd;
  const pastTime = typedMinutes !== null && dateYmd === now.ymd && typedMinutes < now.minutes;
  const earlierMinutes = Math.max(0, Math.min(1439, minutes - STEP));
  const canStepEarlier = minutes > 0 && !(dateYmd === now.ymd && earlierMinutes < now.minutes);

  const stepTime = (delta: number) => {
    // The live clock, not the clock of the last render: the sheet can sit idle for a long time.
    const next = stepDeparture(leaveAt, delta, melbourneTime());
    if (next) onChange(next, delta < 0 ? '15 minutes earlier' : '15 minutes later');
  };

  return (
    <div className="leave-picker" role="group" aria-label={arrive ? 'Arrival date and time' : 'Departure date and time'} ref={pickerRef}>
      {onModeChange && (
        <div className="leave-picker__modes">
          <div className="seg seg--sm" role="group" aria-label="Leave at or arrive by">
            <button type="button" className="seg__btn" aria-pressed={!arrive} onClick={() => onModeChange('leave')}>
              Leave at
            </button>
            <button type="button" className="seg__btn" aria-pressed={arrive} onClick={() => onModeChange('arrive')}>
              Arrive by
            </button>
          </div>
        </div>
      )}
      <span className="leave-picker__label t-micro faint">{arrive ? 'Arrive by' : 'Leave'}</span>
      <div className="leave-picker__fields">
        <div className="leave-picker__row">
          <input
            ref={dateFieldRef}
            className="leave-picker__input"
            type="text"
            aria-label={arrive ? 'Arrival date' : 'Departure date'}
            placeholder="dd/mm/yyyy"
            value={dateText}
            autoComplete="off"
            spellCheck={false}
            maxLength={10}
            aria-invalid={badDate || pastDate || undefined}
            onChange={(e) => {
              setDateText(e.target.value);
              const ymd = inputDateToYmd(e.target.value);
              if (!ymd) return;
              // Today with a time already gone starts from the live clock; a past day is refused.
              const next = departureOnDate(ymd, minutes, melbourneTime());
              if (next) onChange(next, arrive ? 'Arrival date' : 'Departure date');
            }}
            onBlur={() => { if (!dateOk || pastDate) setDateText(ymdToInputDate(dateYmd)); }}
          />
          <button
            ref={dateBtnRef}
            type="button"
            className="leave-picker__icon-btn"
            aria-label="Pick a date"
            aria-haspopup="dialog"
            aria-expanded={calOpen}
            onClick={() => setCalOpen((open) => !open)}
          >
            <CalendarIcon />
          </button>
        </div>
        <div className="leave-picker__row">
          <button
            type="button"
            className="leave-picker__icon-btn"
            aria-label="15 minutes earlier"
            disabled={!canStepEarlier}
            onClick={() => stepTime(-STEP)}
          >
            <MinusIcon />
          </button>
          <input
            ref={timeFieldRef}
            className="leave-picker__input leave-picker__input--time"
            type="text"
            aria-label={arrive ? 'Arrival time' : 'Departure time'}
            placeholder="HH:MM"
            value={timeText}
            autoComplete="off"
            spellCheck={false}
            maxLength={5}
            aria-invalid={badTime || pastTime || undefined}
            onChange={(e) => {
              setTimeText(e.target.value);
              const m = inputTimeToMinutes(e.target.value);
              if (m === null) return;
              if (isPastDeparture({ ymd: dateYmd, minutes: m }, melbourneTime())) return;
              onChange({ ymd: dateYmd, minutes: m }, arrive ? 'Arrival time' : 'Departure time');
            }}
            onBlur={() => { if (!timeOk || pastTime) setTimeText(formatClock(minutes)); }}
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
          {leaveAt && !arrive && (
            <button className="btn btn--ghost btn--sm" type="button" onClick={() => onChange(null, '15 minutes later')}>
              Now
            </button>
          )}
        </div>
      </div>
      {calOpen && (
        <CalendarPopup
          dateYmd={dateYmd}
          todayYmd={now.ymd}
          label={arrive ? 'Choose arrival date' : 'Choose departure date'}
          anchorRef={dateBtnRef}
          pickerRef={pickerRef}
          onPick={(ymd) => {
            const next = departureOnDate(ymd, minutes, melbourneTime());
            if (next) onChange(next, 'Pick a date');
            closeCalendar();
          }}
          onClose={closeCalendar}
        />
      )}
      {(badDate || badTime) && (
        <p className="leave-picker__hint t-caption">Use day/month/year and 24-hour time, like 19/12/2026 and 14:30.</p>
      )}
      {(pastDate || pastTime) && (
        <p className="leave-picker__hint t-caption">Choose a date and time from now on.</p>
      )}
    </div>
  );
}
