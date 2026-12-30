export const FIRST_YEAR = 2026;

export function dateInYear(year: number, now = new Date()) {
  const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Seoul' }).format(now);
  if (year < Number(today.slice(0, 4))) return `${year}-12-31`;
  if (year > Number(today.slice(0, 4))) return `${year}-01-01`;
  return today;
}

export const currentYear = () => Number(new Intl.DateTimeFormat('en', {
  timeZone: 'Asia/Seoul', year: 'numeric'
}).format(new Date()));

export const monthInYear = (year: number) => String(Number(dateInYear(year).slice(5, 7)));
export const yearBounds = (year: number) => ({ min: `${year}-01-01`, max: `${year}-12-31` });
export const inYear = (date: string, year: number) => date.startsWith(`${year}-`);
