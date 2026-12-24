/** Tanggal hari ini menurut HP, format YYYY-MM-DD. */
export const todayValue = () => new Intl.DateTimeFormat('en-CA').format(new Date());

export const clockTime = (value: string, timeZone: string) =>
  new Intl.DateTimeFormat('id-ID', { timeZone, hour: '2-digit', minute: '2-digit' }).format(
    new Date(value),
  );

export const dayName = (value: string) =>
  new Intl.DateTimeFormat('id-ID', {
    timeZone: 'UTC',
    weekday: 'long',
    day: 'numeric',
    month: 'short',
  }).format(new Date(`${value}T00:00:00Z`));
