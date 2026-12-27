/** "25th", for the day-of-month picker. */
export function ordinal(day: number) {
  const tens = day % 100;
  const suffix =
    tens >= 11 && tens <= 13 ? "th" : ({ 1: "st", 2: "nd", 3: "rd" }[day % 10] ?? "th");
  return `${day}${suffix}`;
}

export const issueDayLabel = (day: number) => (day === 0 ? "last day" : ordinal(day));
