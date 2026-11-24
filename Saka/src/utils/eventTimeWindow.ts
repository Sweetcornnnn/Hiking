export function getBroadEventTimeLabel(time: string): string {
  const value = time.trim();
  const match24 = /^(\d{1,2}):(\d{2})(?::\d{2})?$/.exec(value);
  const match12 = /^(\d{1,2}):(\d{2})\s*(AM|PM)$/i.exec(value);
  if (!match24 && !match12) return 'Hike planned';

  const match = match24 ?? match12;
  const minute = Number(match?.[2]);
  let hour = Number(match?.[1]);
  if (match12) {
    if (hour < 1 || hour > 12) return 'Hike planned';
    const isPm = match12[3]?.toUpperCase() === 'PM';
    hour = hour % 12 + (isPm ? 12 : 0);
  }
  if (hour < 0 || hour > 23 || minute < 0 || minute > 59) return 'Hike planned';

  if (hour >= 5 && hour < 12) return 'Morning hike';
  if (hour < 17) return 'Afternoon hike';
  if (hour < 21) return 'Evening hike';
  return 'Night hike';
}
