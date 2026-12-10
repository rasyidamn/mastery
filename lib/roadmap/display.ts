/** "90 mnt" / "2 jam" / "2,5 jam". */
export function formatEstimate(minutes: number | null | undefined): string | null {
  if (!minutes) return null;
  if (minutes < 60) return `${minutes} mnt`;
  const hours = Math.round((minutes / 60) * 2) / 2;
  return `${hours.toLocaleString("id-ID")} jam`;
}
