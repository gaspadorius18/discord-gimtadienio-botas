const TIMEZONE = process.env.TZ || 'Europe/Vilnius';

/**
 * Grąžina dabartinę datą ir laiką Europe/Vilnius laiko zonoje
 */
function getZonedNow(date = new Date()) {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false
  });

  const parts = Object.fromEntries(
    formatter.formatToParts(date).map((p) => [p.type, p.value])
  );

  const year = Number(parts.year);
  const month = Number(parts.month);
  const day = Number(parts.day);
  const hour = Number(parts.hour);
  const minute = Number(parts.minute);
  const second = Number(parts.second);

  return {
    year,
    month,
    day,
    hour,
    minute,
    second,
    dateKey: `${parts.year}-${parts.month}-${parts.day}`, // YYYY-MM-DD
    mmddKey: `${parts.month}-${parts.day}`,               // MM-DD
    timeKey: `${parts.hour}:${parts.minute}`             // HH:MM
  };
}

/**
 * Patikrina, ar metai keliamieji
 */
function isLeapYear(year) {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

/**
 * Konvertuoja DD-MM arba DD-MM-YYYY į normalizuotą objektą
 * Grąžina null, jei formatas neteisingas
 */
function parseBirthdayInput(raw) {
  const trimmed = String(raw || '').trim();
  const match = trimmed.match(/^(\d{1,2})-(\d{1,2})(?:-(\d{4}))?$/);
  if (!match) return null;

  const day = Number(match[1]);
  const month = Number(match[2]);
  const birthYear = match[3] ? Number(match[3]) : null;

  if (month < 1 || month > 12 || day < 1 || day > 31) return null;

  // Leidžiame 02-29 (keliamųjų metų data), bet tikriname realias mėnesio ribas
  const daysInMonth = {
    1: 31, 2: 29, 3: 31, 4: 30, 5: 31, 6: 30,
    7: 31, 8: 31, 9: 30, 10: 31, 11: 30, 12: 31
  };
  if (day > daysInMonth[month]) return null;

  if (birthYear !== null) {
    const nowYear = getZonedNow().year;
    if (birthYear < 1900 || birthYear > nowYear) return null;
    if (month === 2 && day === 29 && !isLeapYear(birthYear)) return null;
  }

  const mm = String(month).padStart(2, '0');
  const dd = String(day).padStart(2, '0');

  return {
    day,
    month,
    birthYear,
    mmdd: `${mm}-${dd}`,
    display: birthYear ? `${dd}-${mm}-${birthYear}` : `${dd}-${mm}`
  };
}

/**
 * Ar šiandien (pagal Europe/Vilnius) yra vartotojo gimtadienis?
 * Vasario 29 d. nekeliamais metais priskiriama vasario 28 d.
 */
function isBirthdayToday(month, day, now = getZonedNow()) {
  if (month === 2 && day === 29 && !isLeapYear(now.year)) {
    return now.month === 2 && now.day === 28;
  }
  return now.month === month && now.day === day;
}

/**
 * Ar dabartinis laikas >= nustatytam HH:MM?
 */
function isTimeReached(nowTimeKey, targetTimeKey) {
  return nowTimeKey >= targetTimeKey;
}

module.exports = {
  TIMEZONE,
  getZonedNow,
  isLeapYear,
  parseBirthdayInput,
  isBirthdayToday,
  isTimeReached
};
