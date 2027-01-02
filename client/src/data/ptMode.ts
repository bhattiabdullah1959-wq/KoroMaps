/**
 * Public transport mode. When it is on, the app plans every trip with trains,
 * trams, buses and coaches, hides the car and fuel parts, and shows the ticket.
 * The choice is saved in this browser only.
 */
export const PT_MODE_KEY = 'michi.ptmode';

export function loadPtMode(): boolean {
  try {
    return localStorage.getItem(PT_MODE_KEY) === '1';
  } catch {
    return false;
  }
}

export function savePtMode(on: boolean): void {
  try {
    localStorage.setItem(PT_MODE_KEY, on ? '1' : '0');
  } catch {
    // Private mode: the choice lasts for this visit only.
  }
}

/**
 * Concession myki choice for the ticket card: half the adult cap, also on the
 * Free Tram Zone card's outside-zone line. Saved in this browser only. The fare
 * day follows the trip start day, so an arrive-by trip that starts the day
 * before uses that day.
 */
export const CONCESSION_KEY = 'michi.concession';

export function loadConcession(): boolean {
  try {
    return localStorage.getItem(CONCESSION_KEY) === '1';
  } catch {
    return false;
  }
}

export function saveConcession(on: boolean): void {
  try {
    localStorage.setItem(CONCESSION_KEY, on ? '1' : '0');
  } catch {
    // Private mode: the choice lasts for this visit only.
  }
}
