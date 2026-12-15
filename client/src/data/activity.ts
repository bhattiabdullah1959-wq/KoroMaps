/**
 * How you travel. "Car" is the original driving plan: road speed limits, fuel
 * and motorways. The other modes use the trail and road network:
 *  - Mountain bike: cycleways, shared paths, named tracks and trails, no
 *    motorways, no footways where bikes are not allowed, 16 km/h average.
 *  - Road bike: roads and sealed shared paths, rough tracks and steps left out,
 *    no motorways, 22 km/h average.
 *  - Walk: footpaths, shared paths, hiking tracks and roads, no motorways,
 *    5 km/h average.
 *  - Public transport: trains, trams, city and town buses, and regional
 *    coaches from the saved timetable (see transit.ts).
 * Every non-car time is a stated average pace, not a slope-aware estimate.
 */
export type Activity = 'car' | 'mtb' | 'roadbike' | 'walk' | 'pt';

export type ActivityProfile = {
  id: Activity;
  /** Short label for the chooser. */
  label: string;
  /** Lower-case word for sentences: "ride", "walk", "drive", "trip". */
  verb: string;
  /** Average speed in km/h when the time is not taken from road limits; null for car and public transport. */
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
    note: 'Time assumes a 16 km/h average. Uses cycleways, shared paths, named tracks and trails, and leaves out motorways and footways where bikes are not allowed. Trails are preferred to main roads.',
  },
  {
    id: 'roadbike',
    label: 'Road bike',
    verb: 'ride',
    avgKph: 22,
    allowMotorways: false,
    usesFuel: false,
    note: 'Time assumes a 22 km/h average. Uses roads and sealed shared paths; rough tracks, steps and rough trails are left out, and so are motorways. Sealed paths are preferred to main roads.',
  },
  {
    id: 'walk',
    label: 'Walk',
    verb: 'walk',
    avgKph: 5,
    allowMotorways: false,
    usesFuel: false,
    note: 'Time assumes a 5 km/h walking pace. Uses footpaths, shared paths, hiking tracks and roads, and leaves out motorways. Tracks and paths are preferred to main roads.',
  },
  {
    id: 'pt',
    label: 'Public transport',
    verb: 'trip',
    avgKph: null,
    allowMotorways: false,
    usesFuel: false,
    note: 'Trains, trams, city and town buses, and regional coaches from the saved timetable.',
  },
];

export function isActivity(value: unknown): value is Activity {
  return value === 'car' || value === 'mtb' || value === 'roadbike' || value === 'walk' || value === 'pt';
}

export function activityProfile(id: Activity): ActivityProfile {
  return ACTIVITIES.find((a) => a.id === id) ?? ACTIVITIES[0];
}
