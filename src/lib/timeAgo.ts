export function parseTimestampMs(isoOrMs?: string | number | null): number | null {
  if (typeof isoOrMs === 'number') {
    return Number.isFinite(isoOrMs) && isoOrMs > 0 ? isoOrMs : null;
  }
  if (typeof isoOrMs === 'string' && isoOrMs.trim().length > 0) {
    const parsed = Date.parse(isoOrMs);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
  }
  return null;
}

export function formatRelativeTime(
  isoOrMs?: string | number | null,
  nowMs: number = Date.now()
): string {
  const ts = parseTimestampMs(isoOrMs);
  if (ts === null) return 'Just now';

  const diffSeconds = Math.floor((nowMs - ts) / 1000);
  if (diffSeconds < 60) return 'Just now';

  const diffMinutes = Math.floor(diffSeconds / 60);
  if (diffMinutes < 60) {
    return diffMinutes === 1 ? '1 min ago' : `${diffMinutes} mins ago`;
  }

  const diffHours = Math.floor(diffMinutes / 60);
  if (diffHours < 24) {
    return diffHours === 1 ? '1 hour ago' : `${diffHours} hours ago`;
  }

  const diffDays = Math.floor(diffHours / 24);
  return diffDays === 1 ? '1 day ago' : `${diffDays} days ago`;
}
