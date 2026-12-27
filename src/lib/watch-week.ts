import { prevDay } from './localday';
import { statusLabel } from './status';

/** Only recorded outcomes are colored; absence is not invented as a breach or silence. */
export function buildWatchWeek(today: string, rows: { checkin_date: string; status: string }[], startsAt?: string | null) {
  const dates = [today];
  for (let i = 1; i < 7; i++) dates.unshift(prevDay(dates[0]!));
  const recorded = new Map(rows.map((row) => [row.checkin_date, row.status]));
  return dates.map((date) => {
    if (startsAt && date < startsAt) return { date, mark: 'none', label: 'Not started' };
    const status = recorded.get(date);
    const mark = status && ['completed', 'breached', 'missed', 'skipped'].includes(status) ? status : 'open';
    return { date, mark, label: mark === 'open' ? (date === today ? 'Open' : 'Unreported') : statusLabel(mark) };
  });
}

/** Snapshot the displayed alerts so new incidents cannot be cleared by an earlier contact attempt. */
export async function confirmDisplayedAlerts(alerts: { notification_id: string }[], confirm: (id: string) => Promise<unknown>) {
  const ids = [...new Set(alerts.map((alert) => alert.notification_id))];
  for (const id of ids) await confirm(id);
}