import { supabaseAdmin } from '@/integrations/supabase/client.server';
import { sendPushToUser } from './push.server';
import { responseClock } from './watchman-response';
import { watchmanAlertName } from './watchman-alert';

export async function pushSafely(userId: string, payload: { title: string; body: string; url: string }): Promise<boolean> {
  try { return await sendPushToUser(userId, payload); } catch { return false; }
}

/** Unique source/type key prevents duplicate owner notices on overlapping runs. */
export async function saveOwnerAlertNotice(source: { notification_id: string; lane_id: string; partner_id: string }, type: 'watchman_unreachable' | 'watchman_unresponsive') {
  const { data: lane, error } = await supabaseAdmin.from('lanes').select('user_id, title').eq('lane_id', source.lane_id).maybeSingle();
  if (error) throw error;
  if (!lane) return;
  const { data: profile } = await supabaseAdmin.from('profiles').select('first_name, last_name').eq('user_id', source.partner_id).maybeSingle();
  const name = watchmanAlertName(profile);
  const body = type === 'watchman_unreachable'
    ? `The alert for ${name} on "${lane.title}" could not be delivered to a registered device. You can contact them directly.`
    : `${name} hasn't confirmed reaching out about "${lane.title}" in 24 hours. They may have contacted you outside the app.`;
  const { data: notice, error: noticeError } = await supabaseAdmin.from('notifications').insert({
    lane_id: source.lane_id, partner_id: lane.user_id, type, status: 'sent', channel: 'in_app',
    message_content: body, sent_at: new Date().toISOString(), source_notification_id: source.notification_id,
    subject_watchman_id: source.partner_id,
  }).select('notification_id').maybeSingle();
  if (noticeError && noticeError.code !== '23505') throw noticeError;
  if (notice) await pushSafely(lane.user_id, {
    title: type === 'watchman_unreachable' ? 'Watchman alert could not be delivered' : 'Watchman response still unconfirmed',
    body, url: '/dashboard',
  });
}

/** One hourly pass, paged by timestamp/id; no growing in-memory queue or SMS. */
export async function followUpWatchmanAlerts(now = new Date()) {
  const before12 = new Date(now.getTime() - 12 * 3600000).toISOString();
  const before24 = new Date(now.getTime() - 24 * 3600000).toISOString();
  let cursor: { at: string; id: string } | null = null;
  let reminded = 0, ownerNotices = 0;
  for (;;) {
    let query = supabaseAdmin.from('notifications')
      .select('notification_id, lane_id, partner_id, response_started_at, reached_out_at, reminder_sent_at, owner_notified_at')
      .in('type', ['breach_report', 'missed_checkin']).is('reached_out_at', null)
      .not('response_started_at', 'is', null)
      .or(`and(response_started_at.lte.${before12},reminder_sent_at.is.null),and(response_started_at.lte.${before24},owner_notified_at.is.null)`)
      .order('response_started_at').order('notification_id').limit(100);
    if (cursor) query = query.or(`response_started_at.gt.${cursor.at},and(response_started_at.eq.${cursor.at},notification_id.gt.${cursor.id})`);
    const { data: rows, error } = await query;
    if (error) throw error;
    if (!rows?.length) break;
    for (const alert of rows) {
      const { data: lane } = await supabaseAdmin.from('lanes').select('user_id, title, status, ends_at').eq('lane_id', alert.lane_id).maybeSingle();
      const { data: seat } = await supabaseAdmin.from('path_watchmen').select('id').eq('path_id', alert.lane_id).eq('watchman_id', alert.partner_id).eq('status', 'active').maybeSingle();
      if (!lane || lane.status !== 'active' || !seat) {
        await supabaseAdmin.from('notifications').update({ reminder_sent_at: now.toISOString(), owner_notified_at: now.toISOString() }).eq('notification_id', alert.notification_id);
        continue;
      }
      const { data: access, error: accessError } = await supabaseAdmin.rpc('has_access', { _user_id: lane.user_id });
      if (!accessError && !access) continue;
      // Re-read immediately before acting, so a contact confirmation wins over stale sweep data.
      const { data: current } = await supabaseAdmin.from('notifications').select('response_started_at, reached_out_at, reminder_sent_at, owner_notified_at').eq('notification_id', alert.notification_id).single();
      if (!current) continue;
      const due = responseClock(current, now);
      if (due.remind) {
        const { data: claimed, error: claimError } = await supabaseAdmin.from('notifications').update({ reminder_sent_at: now.toISOString() })
          .eq('notification_id', alert.notification_id).is('reached_out_at', null).is('reminder_sent_at', null).select('notification_id').maybeSingle();
        if (claimError) throw claimError;
        if (claimed) {
          const sent = await pushSafely(alert.partner_id, { title: 'Reach-out reminder', body: `An alert on "${lane.title}" still needs your response. Reach out, then tap I reached out.`, url: '/partner' });
          reminded++;
          if (!sent) await saveOwnerAlertNotice(alert, 'watchman_unreachable');
        }
      }
      if (due.notifyOwner) {
        const { data: stillPending } = await supabaseAdmin.from('notifications').select('notification_id').eq('notification_id', alert.notification_id).is('reached_out_at', null).maybeSingle();
        if (stillPending) {
          await saveOwnerAlertNotice(alert, 'watchman_unresponsive');
          const { error: updateError } = await supabaseAdmin.from('notifications').update({ owner_notified_at: now.toISOString() }).eq('notification_id', alert.notification_id);
          if (updateError) throw updateError;
          ownerNotices++;
        }
      }
    }
    const last = rows[rows.length - 1]!;
    cursor = { at: last.response_started_at!, id: last.notification_id };
  }
  return { reminded, ownerNotices };
}
