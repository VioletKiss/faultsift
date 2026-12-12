export const stamp = (seconds: number) =>
  new Date(seconds * 1000).toISOString().split(".")[0].replace("T", " ");

export function parseMinute(input: string): number | null {
  // Use the same Gregorian coordinates as stamp on both axes. A local log's
  // wall clock must never acquire the workstation's timezone or DST rules.
  if (
    !/^(?:[0-9]{4}|[+-][0-9]{6})-[0-9]{2}-[0-9]{2}[ T][0-9]{2}:[0-9]{2}$/.test(
      input,
    )
  )
    return null;
  const seconds = Date.parse(input.replace(" ", "T") + ":00Z") / 1000;
  // Reject normalized dates such as February 30 and 24:00.
  if (
    !Number.isSafeInteger(seconds) ||
    stamp(seconds).slice(0, -3) !== input.replace("T", " ")
  )
    return null;
  return seconds;
}
