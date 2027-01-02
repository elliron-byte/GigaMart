function formatDurationMinutes(totalMinutes: number): string {
  const rounded = Math.round(totalMinutes);
  if (rounded < 1) return 'Less than 1 minute';
  if (rounded === 1) return '1 minute';
  if (rounded < 60) return `${rounded} minutes`;

  const hours = Math.floor(rounded / 60);
  const mins = rounded % 60;
  if (mins === 0) {
    return hours === 1 ? '1 hour' : `${hours} hours`;
  }
  const hrLabel = hours === 1 ? '1 hr' : `${hours} hrs`;
  const minLabel = mins === 1 ? '1 min' : `${mins} min`;
  return `${hrLabel} ${minLabel}`;
}

interface ParsedClockTime {
  hours: number;
  minutes: number;
  seconds: number;
  meridiem: 'am' | 'pm' | null;
}

function toMinutesFromClock(t: ParsedClockTime, fallbackMeridiem: 'am' | 'pm' | null = null): number {
  let h = t.hours;
  const mer = t.meridiem ?? fallbackMeridiem;
  if (mer === 'am') {
    if (h === 12) h = 0;
  } else if (mer === 'pm') {
    if (h < 12) h += 12;
  }
  return h * 60 + t.minutes + t.seconds / 60;
}

function extractClockTimes(text: string): ParsedClockTime[] {
  const results: ParsedClockTime[] = [];
  const regex = /\b(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(a\.?m\.?|p\.?m\.?)?\b/gi;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(text)) !== null) {
    const hours = Number(match[1]);
    const minutes = Number(match[2]);
    const seconds = match[3] ? Number(match[3]) : 0;
    if (!Number.isFinite(hours) || !Number.isFinite(minutes)) continue;
    if (hours > 23 || minutes > 59 || seconds > 59) continue;
    const rawMer = match[4] ? match[4].replace(/\./g, '').toLowerCase() : '';
    const meridiem: 'am' | 'pm' | null = rawMer === 'am' || rawMer === 'pm' ? rawMer : null;
    results.push({ hours, minutes, seconds, meridiem });
  }
  return results;
}

function extractHumanDurationFromText(text: string): string | null {
  // Handle strings that already include something like "15m", "1h 20m", "2 hrs", "45 min"
  const hrMinMatch = text.match(/\b(\d+)\s*(?:h|hr|hrs|hour|hours)\s*(?:and\s*)?(\d+)\s*(?:m|min|mins|minute|minutes)\b/i);
  if (hrMinMatch) {
    const total = Number(hrMinMatch[1]) * 60 + Number(hrMinMatch[2]);
    if (Number.isFinite(total) && total >= 0 && total <= 7 * 24 * 60) {
      return formatDurationMinutes(total);
    }
  }
  return null;
}

/**
 * Computes a friendly delivery duration label (e.g. "15 minutes", "1 hr 25 min", "2 hours")
 * from a Delivery Tracker summary string (placed time vs delivered time) or its duration field.
 */
export function computeDeliveryDurationLabel(
  summary?: string | null,
  existingDuration?: string | null
): string | null {
  const cleanDuration = typeof existingDuration === 'string' ? existingDuration.trim() : '';
  if (cleanDuration) {
    const parsedFromDuration = extractHumanDurationFromText(cleanDuration);
    if (parsedFromDuration) return parsedFromDuration;

    const minOnly = cleanDuration.match(/^(\d+(?:\.\d+)?)\s*(?:m|min|mins|minute|minutes)$/i);
    if (minOnly) return formatDurationMinutes(Number(minOnly[1]));

    const hrOnly = cleanDuration.match(/^(\d+(?:\.\d+)?)\s*(?:h|hr|hrs|hour|hours)$/i);
    if (hrOnly) return formatDurationMinutes(Number(hrOnly[1]) * 60);

    const secOnly = cleanDuration.match(/^(\d+(?:\.\d+)?)\s*(?:s|sec|secs|second|seconds)$/i);
    if (secOnly) return formatDurationMinutes(Number(secOnly[1]) / 60);

    return cleanDuration;
  }

  const text = typeof summary === 'string' ? summary.trim() : '';
  if (!text) return null;

  // First try parsing two clock times (e.g., "placed at 2:15 pm, delivered at 2:30 pm")
  const times = extractClockTimes(text);
  if (times.length >= 2) {
    const start = times[0];
    const end = times[times.length - 1];
    const startMer = start.meridiem ?? end.meridiem;
    const endMer = end.meridiem ?? start.meridiem;

    let startMins = toMinutesFromClock(start, startMer);
    let endMins = toMinutesFromClock(end, endMer);

    // Handle shorthand where start is just before noon/midnight (e.g. "11:50 - 12:15 PM")
    if (!start.meridiem && end.meridiem && startMins > endMins) {
      const flippedStart = toMinutesFromClock(start, end.meridiem === 'pm' ? 'am' : 'pm');
      if (endMins >= flippedStart) {
        startMins = flippedStart;
      }
    }

    let diffMins = endMins - startMins;
    if (diffMins < 0) {
      // Crossed midnight (e.g., 23:50 -> 00:15)
      diffMins += 24 * 60;
    }

    if (Number.isFinite(diffMins) && diffMins >= 0 && diffMins <= 7 * 24 * 60) {
      return formatDurationMinutes(diffMins);
    }
  }

  return extractHumanDurationFromText(text);
}

/**
 * Strips "batches queued for delivery" / "estimated delivery 1-2 hours" phrasing
 * from live tracker messages and falls back to the network's clean headline.
 */
export function formatTrackerHeadline(
  rawMessage?: string | null,
  fallback = 'Delivering fast right now — new orders arriving within minutes.'
): string {
  const clean = typeof rawMessage === 'string' ? rawMessage.trim() : '';
  if (!clean) return fallback;

  const bannedPattern =
    /batches?\s*queued|queued\s*for\s*delivery|check\s*estimated|estimated\s*delivery|1\s*[–-]\s*2\s*(?:hr|hrs|hour|hours)/i;

  if (!bannedPattern.test(clean)) {
    return clean;
  }

  const kept = clean
    .split(/(?:[•|\n]|(?<=[.!?])\s+|\s+[—-]\s+)/)
    .map((part) => part.trim())
    .filter((part) => part.length > 0 && !bannedPattern.test(part));

  if (kept.length === 0) return fallback;
  return kept.join(' — ');
}

