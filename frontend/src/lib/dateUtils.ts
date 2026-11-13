/**
 * Normalizes any receipt date string into an HTML <input type="date"> compatible ISO string (YYYY-MM-DD).
 * Handles formats like DD-MM-YYYY, DD/MM/YYYY, YYYY-MM-DD, dates with timestamps, and locale dates.
 */
export function toIsoDate(dateStr: string | null | undefined): string {
  if (!dateStr) return '';
  const trimmed = dateStr.trim();
  if (!trimmed) return '';

  // Extract just the date part before whitespace/time
  const datePart = trimmed.split(/\s+/)[0];

  // 1. YYYY-MM-DD, YYYY/MM/DD, YYYY.MM.DD
  const ymdMatch = datePart.match(/^(\d{4})[./-](\d{1,2})[./-](\d{1,2})$/);
  if (ymdMatch) {
    const [, y, m, d] = ymdMatch;
    return `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
  }

  // 2. DD-MM-YYYY, DD/MM/YYYY, DD.MM.YYYY
  const dmyMatch = datePart.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$/);
  if (dmyMatch) {
    const [, p1, p2, y] = dmyMatch;
    const num1 = parseInt(p1, 10);
    const num2 = parseInt(p2, 10);

    let day = p1;
    let month = p2;
    // If first number > 12, it must be day (DD-MM-YYYY)
    if (num1 > 12 && num2 <= 12) {
      day = p1;
      month = p2;
    } else if (num2 > 12 && num1 <= 12) {
      // MM-DD-YYYY
      day = p2;
      month = p1;
    } else {
      // Default for Cambodia / Southeast Asia: DD-MM-YYYY
      day = p1;
      month = p2;
    }

    return `${y}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`;
  }

  // 3. Fallback: JavaScript Date parser
  const parsed = new Date(trimmed);
  if (!isNaN(parsed.getTime())) {
    try {
      return parsed.toISOString().split('T')[0];
    } catch {
      // ignore
    }
  }

  return '';
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** Human-friendly date for display, e.g. "15 Mar 2026". Falls back to the raw string. */
export function formatDisplayDate(dateStr: string | null | undefined): string {
  const iso = toIsoDate(dateStr);
  if (!iso) return dateStr || '';
  const [y, m, d] = iso.split('-').map(Number);
  return `${d} ${MONTHS[m - 1]} ${y}`;
}

