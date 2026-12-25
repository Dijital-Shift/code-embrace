/** Iron Freeze: a Path's end date may only be changed in the first 30 minutes. */
export const END_DATE_GRACE_MS = 30 * 60 * 1000;

export function endDateEditable(createdAt: string, now: Date = new Date()): boolean {
  return now.getTime() - new Date(createdAt).getTime() < END_DATE_GRACE_MS;
}

/** A course is complete once its end date has passed in the owner's local day. */
export function courseComplete(endsAt: string | null | undefined, today: string): boolean {
  return !!endsAt && endsAt < today;
}

/**
 * A Path belongs on Check-In while it is running, and for one more day after
 * its final day so that last day can still be answered in the morning window.
 */
export function onCheckinRoster(endsAt: string | null | undefined, today: string, yesterday: string, dueToday: boolean, dueYesterday: boolean): boolean {
  if (courseComplete(endsAt, today)) return endsAt === yesterday && dueYesterday;
  return dueToday;
}

/** Final ledger of a finished course: Held, Breached, Silent and Sabbath days. */
export function courseTally(statuses: string[]): { held: number; breached: number; silent: number; sabbath: number } {
  const n = (s: string) => statuses.filter((x) => x === s).length;
  return { held: n('completed'), breached: n('breached'), silent: n('missed'), sabbath: n('skipped') };
}

/** Extension after completion: new end date must be after today, or null (open-ended). */
export function validExtension(newEndsAt: string | null, today: string): boolean {
  return newEndsAt === null || newEndsAt > today;
}

/** Hard delete only within 30 minutes of creation, with no check-ins and no Watchman. Otherwise: Archive. */
export const DELETE_GRACE_MS = 30 * 60 * 1000;
export function pathDeletable(createdAt: string, checkinCount: number, watchmanCount: number, now: Date = new Date()): boolean {
  return watchmanCount === 0 && checkinCount === 0 && now.getTime() - new Date(createdAt).getTime() < DELETE_GRACE_MS;
}

/** Count a confirmed extension from the owner's current day, not an expired end date. */
export function courseExtensionDate(today: string, days: 30 | 60): string {
  return new Date(Date.parse(today + 'T12:00:00Z') + days * 86400000).toISOString().slice(0, 10);
}
