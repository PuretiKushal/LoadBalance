/**
 * Given a leave date range, returns the set of weekday numbers it touches
 * (1=Mon..7=Sun, matching schema's time_slots.day_of_week). A range of 6+
 * days touches every weekday, so it short-circuits rather than looping —
 * this matters for open-ended/long mandatory leave where enumerating every
 * calendar day would be wasted work for the same result.
 */
export function daysOfWeekBetween(startDate: string, endDate: string): Set<number> {
  const days = new Set<number>();
  const start = new Date(startDate);
  const end = new Date(endDate);
  const diffDays = Math.round((end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24));

  if (diffDays >= 6) {
    for (let d = 1; d <= 7; d++) days.add(d);
    return days;
  }
  for (let d = new Date(start); d <= end; d.setDate(d.getDate() + 1)) {
    const jsDay = d.getDay(); // JS: 0=Sunday..6=Saturday
    days.add(jsDay === 0 ? 7 : jsDay);
  }
  return days;
}
