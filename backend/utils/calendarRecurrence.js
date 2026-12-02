function stepOccurrence(dateInput, recurrence) {
  const d = new Date(dateInput);
  if (recurrence === 'daily') {
    d.setUTCDate(d.getUTCDate() + 1);
  } else if (recurrence === 'weekly') {
    d.setUTCDate(d.getUTCDate() + 7);
  } else if (recurrence === 'monthly') {
    d.setUTCMonth(d.getUTCMonth() + 1);
  }
  return d;
}

/**
 * Expand a HouseEvent (with optional daily/weekly/monthly recurrence)
 * into occurrences overlapping `[rangeStart, rangeEnd]`.
 */
export function expandEventOccurrences(event, rangeStart, rangeEnd, maxOccurrences = 180) {
  const startLimit = new Date(rangeStart).getTime();
  const endLimit = new Date(rangeEnd).getTime();
  const firstStart = new Date(event.startAt).getTime();
  const firstEnd = new Date(event.endAt || event.startAt).getTime();
  const durationMs = Math.max(0, firstEnd - firstStart);

  if (!Number.isFinite(firstStart) || !Number.isFinite(startLimit) || !Number.isFinite(endLimit)) {
    return [];
  }

  const recurrence = event.recurrence || 'none';
  if (recurrence === 'none') {
    if (firstEnd >= startLimit && firstStart <= endLimit) {
      return [{
        ...event,
        occurrenceStartAt: new Date(firstStart).toISOString(),
        occurrenceEndAt: new Date(firstEnd).toISOString(),
        occurrenceDate: new Date(firstStart).toISOString().slice(0, 10),
        isRecurringInstance: false,
      }];
    }
    return [];
  }

  const occurrences = [];
  let cursor = new Date(firstStart);
  let count = 0;

  while (cursor.getTime() <= endLimit && count < maxOccurrences) {
    const occStart = cursor.getTime();
    const occEnd = occStart + durationMs;

    if (occEnd >= startLimit && occStart <= endLimit) {
      occurrences.push({
        ...event,
        occurrenceStartAt: new Date(occStart).toISOString(),
        occurrenceEndAt: new Date(occEnd).toISOString(),
        occurrenceDate: new Date(occStart).toISOString().slice(0, 10),
        isRecurringInstance: count > 0,
      });
    }

    cursor = stepOccurrence(cursor, recurrence);
    count += 1;
  }

  return occurrences;
}
