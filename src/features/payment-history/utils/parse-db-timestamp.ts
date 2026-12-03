/**
 * A timestamp from a database column that Drizzle does not decode (a value built with `sql`): a
 * Date, or Postgres's text form such as "2026-11-26 04:45:00.5+00". `new Date` of that text is not
 * reliable (a space instead of "T", and an offset of whole hours with no minutes), so it is first
 * written as ISO 8601.
 */
export function parseDbTimestamp(value: Date | string): Date {
  if (value instanceof Date) return value;
  const iso = value
    .trim()
    .replace(" ", "T")
    .replace(/([+-]\d{2})$/, "$1:00");
  return new Date(iso);
}
