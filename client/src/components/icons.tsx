import type { StopType } from '../data/group';

type Props = { size?: number; className?: string };

const base = {
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.75,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
};

/** Koro Maps' mark: a cat holding an amber steering wheel inside a cobalt tile. */
export const BrandMark = ({ size = 30, className }: Props) => (
  <svg width={size} height={size} viewBox="0 0 32 32" className={className} aria-hidden="true">
    <rect x="1" y="1" width="30" height="30" rx="9" fill="var(--primary)" />
    <g fill="none" stroke="var(--accent)" strokeWidth="2.5" strokeLinecap="round">
      <circle cx="16" cy="22.2" r="5.8" />
      <path d="M10.5 22.2h11M16 24.2v1.8" />
    </g>
    <circle cx="16" cy="22.2" r="1.6" fill="var(--accent)" />
    <path fill="var(--on-primary)" d="M16 17.9C11.5 17.9 8.1 15.3 8.1 11.7L9.7 3.4L14 6.9Q16 6.2 18 6.9L22.3 3.4L23.9 11.7C23.9 15.3 20.5 17.9 16 17.9Z" />
    <ellipse cx="12.1" cy="17.65" rx="2.15" ry="1.85" fill="var(--on-primary)" transform="rotate(-18 12.1 17.65)" />
    <ellipse cx="19.9" cy="17.65" rx="2.15" ry="1.85" fill="var(--on-primary)" transform="rotate(18 19.9 17.65)" />
    <circle cx="12.7" cy="11.6" r="1.35" fill="var(--primary)" />
    <circle cx="19.3" cy="11.6" r="1.35" fill="var(--primary)" />
    <path d="M14.9 13h2.2l-1.1 1.4z" fill="var(--accent)" />
  </svg>
);

/** The destination pin drawn on the map (tip at the bottom centre of the 36x46 box). */
export const DestPinIcon = ({ size = 20, className }: Props) => (
  <svg width={size} height={(size * 46) / 36} viewBox="0 0 36 46" className={className} aria-hidden="true">
    <path d="M18 45C18 45 4 28.6 4 16.8 4 9.2 10.3 3 18 3s14 6.2 14 13.8C32 28.6 18 45 18 45Z" fill="currentColor" />
    <circle cx="18" cy="17" r="5.4" fill="var(--surface)" />
  </svg>
);

export const SearchIcon = ({ size = 20, className }: Props) => (
  <svg width={size} height={size} viewBox="0 0 24 24" className={className} aria-hidden="true" {...base}>
    <circle cx="11" cy="11" r="7" />
    <path d="M16.5 16.5L21 21" />
  </svg>
);

export const MicIcon = ({ size = 20, className }: Props) => (
  <svg width={size} height={size} viewBox="0 0 24 24" className={className} aria-hidden="true" {...base}>
    <rect x="9" y="3" width="6" height="11" rx="3" />
    <path d="M5 11a7 7 0 0 0 14 0" />
    <path d="M12 18v3" />
  </svg>
);

export const HomeIcon = ({ size = 18, className }: Props) => (
  <svg width={size} height={size} viewBox="0 0 24 24" className={className} aria-hidden="true" {...base}>
    <path d="M4 11l8-7 8 7" />
    <path d="M6 10v10h12V10" />
  </svg>
);

export const WorkIcon = ({ size = 18, className }: Props) => (
  <svg width={size} height={size} viewBox="0 0 24 24" className={className} aria-hidden="true" {...base}>
    <rect x="3" y="7" width="18" height="13" rx="2" />
    <path d="M9 7V5a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2" />
  </svg>
);

export const PlusIcon = ({ size = 18, className }: Props) => (
  <svg width={size} height={size} viewBox="0 0 24 24" className={className} aria-hidden="true" {...base}>
    <path d="M12 5v14M5 12h14" />
  </svg>
);

export const PinIcon = ({ size = 20, className }: Props) => (
  <svg width={size} height={size} viewBox="0 0 24 24" className={className} aria-hidden="true" {...base}>
    <path d="M12 21s7-6.2 7-11a7 7 0 1 0-14 0c0 4.8 7 11 7 11z" />
    <circle cx="12" cy="10" r="2.5" />
  </svg>
);

export const LocateIcon = ({ size = 20, className }: Props) => (
  <svg width={size} height={size} viewBox="0 0 24 24" className={className} aria-hidden="true" {...base}>
    <circle cx="12" cy="12" r="7" />
    <path d="M12 2v3M12 19v3M2 12h3M19 12h3" />
  </svg>
);

export const HazardIcon = ({ size = 20, className }: Props) => (
  <svg width={size} height={size} viewBox="0 0 24 24" className={className} aria-hidden="true" {...base}>
    <path d="M12 3l9 16H3z" />
    <path d="M12 9v5" />
    <path d="M12 17h.01" />
  </svg>
);

export const AlertIcon = ({ size = 18, className }: Props) => (
  <svg width={size} height={size} viewBox="0 0 24 24" className={className} aria-hidden="true" {...base}>
    <circle cx="12" cy="12" r="9" />
    <path d="M12 7v6" />
    <path d="M12 16h.01" />
  </svg>
);

export const CarIcon = ({ size = 20, className }: Props) => (
  <svg width={size} height={size} viewBox="0 0 24 24" className={className} aria-hidden="true" {...base}>
    <path d="M4 16v-3l2-4.6A2 2 0 0 1 7.8 7h8.4a2 2 0 0 1 1.8 1.4L20 13v3" />
    <path d="M4 13h16" />
    <circle cx="7.5" cy="16.5" r="1.6" />
    <circle cx="16.5" cy="16.5" r="1.6" />
  </svg>
);

export const FuelIcon = ({ size = 20, className }: Props) => (
  <svg width={size} height={size} viewBox="0 0 24 24" className={className} aria-hidden="true" {...base}>
    <path d="M5 20V5a1 1 0 0 1 1-1h7a1 1 0 0 1 1 1v15" />
    <path d="M4 20h11" />
    <path d="M14 9h2.5a1.5 1.5 0 0 1 1.5 1.5v5a1.5 1.5 0 0 0 3 0V9l-3-3" />
    <path d="M7 8h5" />
  </svg>
);

/** A five-pip die for Lucky Dip. */
export const DiceIcon = ({ size = 18, className }: Props) => (
  <svg width={size} height={size} viewBox="0 0 24 24" className={className} aria-hidden="true" {...base}>
    <rect x="3.5" y="3.5" width="17" height="17" rx="4" />
    <circle cx="8.5" cy="8.5" r="0.6" fill="currentColor" />
    <circle cx="15.5" cy="8.5" r="0.6" fill="currentColor" />
    <circle cx="12" cy="12" r="0.6" fill="currentColor" />
    <circle cx="8.5" cy="15.5" r="0.6" fill="currentColor" />
    <circle cx="15.5" cy="15.5" r="0.6" fill="currentColor" />
  </svg>
);

export const UsersIcon = ({ size = 20, className }: Props) => (
  <svg width={size} height={size} viewBox="0 0 24 24" className={className} aria-hidden="true" {...base}>
    <circle cx="9" cy="8" r="3.2" />
    <path d="M3 19c0-3 2.6-5 6-5s6 2 6 5" />
    <path d="M16 5.2a3.2 3.2 0 0 1 0 5.6" />
    <path d="M17.5 14.4c2 .7 3.5 2.4 3.5 4.6" />
  </svg>
);

export const CopyIcon = ({ size = 18, className }: Props) => (
  <svg width={size} height={size} viewBox="0 0 24 24" className={className} aria-hidden="true" {...base}>
    <rect x="9" y="9" width="11" height="11" rx="2" />
    <path d="M5 15V6a2 2 0 0 1 2-2h9" />
  </svg>
);

export const CheckIcon = ({ size = 18, className }: Props) => (
  <svg width={size} height={size} viewBox="0 0 24 24" className={className} aria-hidden="true" {...base}>
    <path d="M5 12.5l4.5 4.5L19 7" />
  </svg>
);

export const CloseIcon = ({ size = 20, className }: Props) => (
  <svg width={size} height={size} viewBox="0 0 24 24" className={className} aria-hidden="true" {...base}>
    <path d="M6 6l12 12M18 6L6 18" />
  </svg>
);

export const CalendarIcon = ({ size = 20, className }: Props) => (
  <svg width={size} height={size} viewBox="0 0 24 24" className={className} aria-hidden="true" {...base}>
    <rect x="3.5" y="5" width="17" height="15" rx="2.5" />
    <path d="M3.5 10h17M8 3v4M16 3v4" />
  </svg>
);

export const ChevronIcon = ({ dir, size = 20, className }: Props & { dir: 'left' | 'right' }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" className={className} aria-hidden="true" {...base}>
    <path d={dir === 'left' ? 'M14.5 6l-6 6 6 6' : 'M9.5 6l6 6-6 6'} />
  </svg>
);

export const MinusIcon = ({ size = 18, className }: Props) => (
  <svg width={size} height={size} viewBox="0 0 24 24" className={className} aria-hidden="true" {...base}>
    <path d="M5 12h14" />
  </svg>
);

/** A folded map for the whole-state view button. */
export const StateIcon = ({ size = 18, className }: Props) => (
  <svg width={size} height={size} viewBox="0 0 24 24" className={className} aria-hidden="true" {...base}>
    <path d="M3 6.5l6-2.5 6 2.5 6-2.5v13.5l-6 2.5-6-2.5-6 2.5z" />
    <path d="M9 4v13.5M15 6.5V20" />
  </svg>
);

/** Compass needle: the north half is filled, the south half outlined. */
export const CompassIcon = ({ size = 22, className }: Props) => (
  <svg width={size} height={size} viewBox="0 0 24 24" className={className} aria-hidden="true">
    <path d="M12 3.5l4 8.5-4-1.5-4 1.5z" fill="currentColor" />
    <path d="M12 20.5l-4-8.5 4 1.5 4-1.5z" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinejoin="round" />
  </svg>
);

/** A scenic view: hills and a sun. */
export const LookoutIcon = ({ size = 20, className }: Props) => (
  <svg width={size} height={size} viewBox="0 0 24 24" className={className} aria-hidden="true" {...base}>
    <path d="M2 19l6-10 4 6.5 2.5-3.5L21 19z" />
    <circle cx="17" cy="6" r="2" />
  </svg>
);

export const FoodIcon = ({ size = 20, className }: Props) => (
  <svg width={size} height={size} viewBox="0 0 24 24" className={className} aria-hidden="true" {...base}>
    <path d="M5 9h11v4.5A5.5 5.5 0 0 1 10.5 19h-1A4.5 4.5 0 0 1 5 14.5z" />
    <path d="M16 10h1.5a2.5 2.5 0 0 1 0 5H16" />
    <path d="M8 3v3M12 3v3" />
  </svg>
);

/** The icon for a stop request type. */
export const StopGlyph = ({ type, size = 18, className }: Props & { type: StopType }) =>
  type === 'lookout' ? <LookoutIcon size={size} className={className} />
    : type === 'fuel' ? <FuelIcon size={size} className={className} />
      : type === 'food' ? <FoodIcon size={size} className={className} />
        : <PinIcon size={size} className={className} />;

/** Account: a simple person outline. */
export const PersonIcon = ({ size = 20, className }: Props) => (
  <svg width={size} height={size} viewBox="0 0 24 24" className={className} aria-hidden="true" {...base}>
    <circle cx="12" cy="8" r="3.4" />
    <path d="M5 20c0-3.4 3-5.6 7-5.6s7 2.2 7 5.6" />
  </svg>
);

export const SunIcon = ({ size = 20, className }: Props) => (
  <svg width={size} height={size} viewBox="0 0 24 24" className={className} aria-hidden="true" {...base}>
    <circle cx="12" cy="12" r="4" />
    <path d="M12 2.5v2.2M12 19.3v2.2M2.5 12h2.2M19.3 12h2.2M5.3 5.3l1.6 1.6M17.1 17.1l1.6 1.6M18.7 5.3l-1.6 1.6M6.9 17.1l-1.6 1.6" />
  </svg>
);

export const MoonIcon = ({ size = 20, className }: Props) => (
  <svg width={size} height={size} viewBox="0 0 24 24" className={className} aria-hidden="true" {...base}>
    <path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z" />
  </svg>
);

/** Mountain bike: knobbly look through a small bike with a low frame and a hill line. */
export const BikeIcon = ({ size = 20, className }: Props) => (
  <svg width={size} height={size} viewBox="0 0 24 24" className={className} aria-hidden="true" {...base}>
    <circle cx="5.5" cy="16.5" r="3" />
    <circle cx="18.5" cy="16.5" r="3" />
    <path d="M5.5 16.5l4-7.5h5l4 7.5" />
    <path d="M9.5 9h4.5" />
    <path d="M8 16.5h6.5" />
    <path d="M12 6.5l1.5 2.5" />
  </svg>
);

/** Road bike: drop bars and a slimmer frame. */
export const RoadBikeIcon = ({ size = 20, className }: Props) => (
  <svg width={size} height={size} viewBox="0 0 24 24" className={className} aria-hidden="true" {...base}>
    <circle cx="5.5" cy="16.5" r="3" />
    <circle cx="18.5" cy="16.5" r="3" />
    <path d="M5.5 16.5l4.5-8h5.5l3 8" />
    <path d="M10 8.5h5" />
    <path d="M17 8.5h1.5a1.5 1.5 0 0 1 0 3H17" />
    <path d="M10 16.5h6" />
  </svg>
);

/** Walking: one person mid-step. */
export const WalkIcon = ({ size = 20, className }: Props) => (
  <svg width={size} height={size} viewBox="0 0 24 24" className={className} aria-hidden="true" {...base}>
    <circle cx="13" cy="4.5" r="1.9" />
    <path d="M12 8.5l-1.5 5.5 3 3v4" />
    <path d="M10.5 14l-3 3.5-1 2.5" />
    <path d="M12 9.5l3.5 2.5 1.5 4" />
    <path d="M12.5 10.5L9 13" />
  </svg>
);

/** Public transport: the front of a train. */
export const TransitIcon = ({ size = 20, className }: Props) => (
  <svg width={size} height={size} viewBox="0 0 24 24" className={className} aria-hidden="true" {...base}>
    <rect x="5" y="3.5" width="14" height="14" rx="3" />
    <path d="M5 10.5h14" />
    <circle cx="8.8" cy="14" r="1.1" />
    <circle cx="15.2" cy="14" r="1.1" />
    <path d="M8.5 21l2-3.5" />
    <path d="M15.5 21l-2-3.5" />
  </svg>
);

/** The travel-mode icon for the activity chooser. */
export const ActivityGlyph = ({ id, size = 18, className }: Props & { id: 'car' | 'mtb' | 'roadbike' | 'walk' | 'pt' }) =>
  id === 'car' ? <CarIcon size={size} className={className} />
    : id === 'mtb' ? <BikeIcon size={size} className={className} />
      : id === 'roadbike' ? <RoadBikeIcon size={size} className={className} />
        : id === 'pt' ? <TransitIcon size={size} className={className} />
          : <WalkIcon size={size} className={className} />;

/** Map layers: three stacked sheets. */
export const LayersIcon = ({ size = 20, className }: Props) => (
  <svg width={size} height={size} viewBox="0 0 24 24" className={className} aria-hidden="true" {...base}>
    <path d="M12 3.5 3 8l9 4.5L21 8 12 3.5Z" />
    <path d="M3 12.5 12 17l9-4.5" />
    <path d="M3 17 12 21.5 21 17" />
  </svg>
);

/** GPS record: a circle inside a ring. */
export const RecordIcon = ({ size = 20, className }: Props) => (
  <svg width={size} height={size} viewBox="0 0 24 24" className={className} aria-hidden="true" {...base}>
    <circle cx="12" cy="12" r="8.5" />
    <circle cx="12" cy="12" r="4" fill="currentColor" stroke="none" />
  </svg>
);
