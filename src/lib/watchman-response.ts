export const WATCHMAN_REMINDER_HOURS = 12;
export const OWNER_NOTICE_HOURS = 24;
export const RESPONSE_ALERT_TYPES = ['breach_report', 'missed_checkin'] as const;
export const OWNER_NOTICE_TYPES = ['watchman_stepped_down', 'watchman_unreachable', 'watchman_unresponsive'] as const;

/** Delivery, attempted contact, and resolution are deliberately different states. */
export function responseClock(alert: {
  response_started_at: string | null; reached_out_at: string | null;
  reminder_sent_at: string | null; owner_notified_at: string | null;
}, now = new Date()) {
  if (!alert.response_started_at || alert.reached_out_at) return { remind: false, notifyOwner: false };
  const age = now.getTime() - Date.parse(alert.response_started_at);
  return {
    remind: age >= WATCHMAN_REMINDER_HOURS * 3600000 && !alert.reminder_sent_at,
    notifyOwner: age >= OWNER_NOTICE_HOURS * 3600000 && !alert.owner_notified_at,
  };
}

export function ownerNoticeParts(message: string | null) {
  const text = message ?? '';
  const at = text.indexOf(' Reason: ');
  return { message: at < 0 ? text : text.slice(0, at), reason: at < 0 ? null : text.slice(at + 9) };
}
