/**
 * How you travel. "Car" is the original driving plan: road speed limits, fuel
 * and motorways. The other modes reuse the same road map, leave motorways out
 * and estimate time from a stated average pace. The saved map has no separate
 * cycle paths or dirt trails, so rides and walks follow public roads only;
 * the sheet says so rather than pretending otherwise.
 */
export type Activity = 'car' | 'mtb' | 'roadbike' | 'walk';

export type ActivityProfile = {
  id: Activity;
  /** Short label for the chooser. */
  label: string;
  /** Lower-case word for sentences: "ride", "walk", "drive". */
  verb: string;
  /** Average speed in km/h when the time is not taken from road limits; null for car. */
  avgKph: number | null;
  allowMotorways: boolean;
  usesFuel: boolean;
  /** Extra note shown in the drive sheet. */
  note: string;
};

export const ACTIVITIES: ActivityProfile[] = [
  {
    id: 'car',
    label: 'Car',
    verb: 'drive',
    avgKph: null,
    allowMotorways: true,
    usesFuel: true,
    note: '',
  },
  {
    id: 'mtb',
    label: 'Mountain bike',
    verb: 'ride',
    avgKph: 16,
    allowMotorways: false,
    usesFuel: false,
    note: 'Time assumes a 16 km/h average. The saved map has no dirt trails yet, so this ride keeps to public roads and leaves out motorways.',
  },
  {
    id: 'roadbike',
    label: 'Road bike',
    verb: 'ride',
    avgKph: 22,
    allowMotorways: false,
    usesFuel: false,
    note: 'Time assumes a 22 km/h average. This ride keeps to public roads and leaves out motorways.',
  },
  {
    id: 'walk',
    label: 'Walk',
    verb: 'walk',
    avgKph: 5,
    allowMotorways: false,
    usesFuel: false,
    note: 'Time assumes a 5 km/h walking pace. The saved map has roads only, so this walk follows public roads and leaves out motorways.',
  },
];

export function isActivity(value: unknown): value is Activity {
  return value === 'car' || value === 'mtb' || value === 'roadbike' || value === 'walk';
}

export function activityProfile(id: Activity): ActivityProfile {
  return ACTIVITIES.find((a) => a.id === id) ?? ACTIVITIES[0];
}
