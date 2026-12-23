/**
 * Format a Date as "YYYY-MM-DD" using IST (Asia/Kolkata) local time.
 * Avoids UTC rollover: 10:23 AM IST = 04:53 AM UTC so toISOString()
 * would report the previous calendar day.
 */
const toLocalDateStr = (d = new Date()) => {
  const ist = new Date(d.toLocaleString('en-US', { timeZone: 'Asia/Kolkata' }));
  const y   = ist.getFullYear();
  const m   = String(ist.getMonth() + 1).padStart(2, '0');
  const day = String(ist.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
};

/**
 * Returns today's date string as "YYYY-MM-DD" in IST
 */
const todayStr = () => toLocalDateStr();

/**
 * Convert a Date to "YYYY-MM-DD" in IST
 */
const toDateStr = (date) => toLocalDateStr(new Date(date));

/**
 * Count working days between two dates (inclusive), Mon-Fri
 */
const countWorkingDays = (start, end) => {
  let count = 0;
  const cur = new Date(start);
  const last = new Date(end);
  while (cur <= last) {
    const day = cur.getDay();
    if (day !== 0 && day !== 6) count++;
    cur.setDate(cur.getDate() + 1);
  }
  return count;
};

/**
 * Generate array of date strings for a month
 */
const getDatesInMonth = (year, month) => {
  const dates = [];
  const days = new Date(year, month, 0).getDate();
  for (let d = 1; d <= days; d++) {
    dates.push(`${year}-${String(month).padStart(2, '0')}-${String(d).padStart(2, '0')}`);
  }
  return dates;
};

/**
 * Get start and end of week containing the given date
 */
const getWeekRange = (date = new Date()) => {
  const d = new Date(date);
  const day = d.getDay();
  const diff = d.getDate() - day + (day === 0 ? -6 : 1);
  const start = new Date(d.setDate(diff));
  const end = new Date(start);
  end.setDate(end.getDate() + 6);
  return {
    start: toDateStr(start),
    end: toDateStr(end),
  };
};

/**
 * Returns true if a "YYYY-MM-DD" date string falls on a Sunday.
 */
const isSundayDateStr = (dateStr) => {
  if (!dateStr || typeof dateStr !== 'string') return false;
  const d = new Date(`${dateStr}T12:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.getUTCDay() === 0;
};

/**
 * Returns all Sunday "YYYY-MM-DD" strings between startDate and endDate (inclusive),
 * capped at maxDate (defaults to todayStr() in IST so future Sundays are not pre-created).
 */
const getSundaysInRange = (startDateStr, endDateStr, maxDateStr = todayStr()) => {
  if (!startDateStr || !endDateStr) return [];
  const effectiveEnd = endDateStr > maxDateStr ? maxDateStr : endDateStr;
  if (effectiveEnd < startDateStr) return [];

  const sundays = [];
  const cur = new Date(`${startDateStr}T12:00:00Z`);
  const end = new Date(`${effectiveEnd}T12:00:00Z`);
  if (Number.isNaN(cur.getTime()) || Number.isNaN(end.getTime())) return [];

  while (cur <= end) {
    if (cur.getUTCDay() === 0) {
      sundays.push(cur.toISOString().slice(0, 10));
    }
    cur.setUTCDate(cur.getUTCDate() + 1);
  }
  return sundays;
};

/**
 * Compute late cutoff in minutes from midnight (IST) from WorkingHours config.
 * Honors admin-configured punchInTime + lateThresholdMinutes when customized;
 * falls back to 10:00 AM IST (600 mins) when using the untouched 09:00 + 15m defaults.
 */
const getLateCutoffMinutes = (config = null) => {
  if (config && config.punchInTime) {
    const threshold = Number(config.lateThresholdMinutes ?? 15);
    const isUntouchedDefault = config.punchInTime === '09:00' && threshold === 15;
    if (!isUntouchedDefault) {
      const [h, m] = String(config.punchInTime).split(':').map(Number);
      if (!Number.isNaN(h) && !Number.isNaN(m)) {
        return h * 60 + m + (Number.isNaN(threshold) ? 0 : threshold);
      }
    }
  }
  return 10 * 60; // 10:00 AM IST
};

/**
 * Returns true if the check-in timestamp is after the late cutoff (default 10:00 AM IST).
 * Uses fixed UTC+05:30 offset so server timezone/locale never affects IST calculation.
 */
const isLateCheckIn = (date = new Date(), cutoffMinutes = 10 * 60) => {
  const d = new Date(date);
  if (Number.isNaN(d.getTime())) return false;
  const ist = new Date(d.getTime() + 330 * 60 * 1000);
  const totalMinutes = ist.getUTCHours() * 60 + ist.getUTCMinutes();
  return totalMinutes > cutoffMinutes;
};

module.exports = {
  todayStr,
  toDateStr,
  countWorkingDays,
  getDatesInMonth,
  getWeekRange,
  isSundayDateStr,
  getSundaysInRange,
  getLateCutoffMinutes,
  isLateCheckIn,
};