// Wait-time estimation.
//
// Instead of a fixed "10 minutes per patient", we learn each doctor's real pace from the
// durations of their most recent completed consultations, and blend it with the configured
// default while there is little history (so the first patient of a new doctor still gets
// a sensible estimate).

const HISTORY_SIZE = 20;
const MIN_SAMPLES_FOR_FULL_TRUST = 8;

/**
 * Average consultation length in minutes.
 * @param {number[]} recentDurations  minutes, most recent first
 * @param {number} defaultMinutes      doctor's configured default
 */
function averageConsultMinutes(recentDurations, defaultMinutes) {
  // Ignore outliers: a consult under 1 min is a mis-click, over 3x default is an exception.
  const clean = recentDurations
    .slice(0, HISTORY_SIZE)
    .filter((m) => m >= 1 && m <= defaultMinutes * 3);

  if (clean.length === 0) return defaultMinutes;

  const observed = clean.reduce((sum, m) => sum + m, 0) / clean.length;
  const trust = Math.min(clean.length / MIN_SAMPLES_FOR_FULL_TRUST, 1);
  return round1(trust * observed + (1 - trust) * defaultMinutes);
}

/**
 * Estimated minutes until a patient is called.
 * @param {object} p
 * @param {number} p.ahead           patients waiting before this one
 * @param {number} p.avgMinutes      average consult length
 * @param {number|null} p.currentElapsed minutes the current consultation has run (null if nobody inside)
 */
function estimateWaitMinutes({ ahead, avgMinutes, currentElapsed }) {
  const remainingCurrent =
    currentElapsed == null ? 0 : Math.max(avgMinutes - currentElapsed, avgMinutes * 0.15);
  return Math.max(0, Math.round(ahead * avgMinutes + remainingCurrent));
}

const round1 = (n) => Math.round(n * 10) / 10;

module.exports = { averageConsultMinutes, estimateWaitMinutes, HISTORY_SIZE };
