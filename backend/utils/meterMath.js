/**
 * Compute chronological consumption between utility meter readings,
 * estimated cost, and period-over-period change.
 */
export function computeMeterHistory(readings = [], rateMinorPerUnit = 0) {
  const sorted = [...readings].sort((a, b) => new Date(a.date) - new Date(b.date));
  const rate = Math.max(0, Number(rateMinorPerUnit) || 0);

  const history = sorted.map((r, idx) => {
    const prev = idx > 0 ? sorted[idx - 1] : null;
    const rawDelta = prev ? Number(r.value) - Number(prev.value) : 0;
    const resetDetected = prev !== null && rawDelta < 0;
    const consumption = prev && !resetDetected ? Number(rawDelta.toFixed(2)) : 0;
    const estimatedCostMinor = Math.round(consumption * rate);

    return {
      _id: r._id,
      date: r.date,
      value: r.value,
      consumption,
      estimatedCostMinor,
      resetDetected,
      note: r.note || '',
      photoUploadId: r.photoUploadId || null,
      recordedBy: r.recordedBy || null,
    };
  });

  let momChangePct = null;
  if (history.length >= 3) {
    const latest = history[history.length - 1].consumption;
    const previous = history[history.length - 2].consumption;
    if (previous > 0) {
      momChangePct = Math.round(((latest - previous) / previous) * 100);
    }
  }

  return {
    history,
    latestReading: history[history.length - 1] || null,
    previousReading: history[history.length - 2] || null,
    momChangePct,
  };
}
