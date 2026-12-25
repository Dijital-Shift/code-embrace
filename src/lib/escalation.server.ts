import { sendPushToUser } from './push.server';
import { pushSafely, saveOwnerAlertNotice } from './watchman-response.server';
import { supabaseAdmin } from '@/integrations/supabase/client.server';
import { localParts, localDate, prevDay, DEFAULT_TZ } from './localday';
import { activeWatchmen } from './watchmen.server';
import { reachOutLine } from './sibling';
import { pathIsDue } from './path-start';
import { breachAlertCopy, watchmanAlertName } from './watchman-alert';
import { isUnwatchedReminderSlot, unwatchedReminderPush } from './unwatched-reminder';

/**
 * Owners whose free month has ended without a plan are "resting": no silence
 * rows are written for them and no watchman is pinged, so the gap never counts
 * against them and nobody's phone lights up for a paused account.
 */
async function accessibleOwners(userIds: string[]): Promise<Set<string>> {
  const ok = new Set<string>();
  await Promise.all(
    userIds.map(async (id) => {
      const { data, error } = await supabaseAdmin.rpc('has_access', { _user_id: id });
      // Fail open: a transient DB error must not silence a paying user's watchman.
      if (error || data === true) ok.add(id);
    }),
  );
  return ok;
}

// Record the incident before attempting push; delivery never confirms contact.
async function deliverToWatchman(args: {
  laneId: string; checkinId: string; watchmanId: string; type: string; body: string; title: string;
}): Promise<boolean> {
  const { data: prior, error: priorError } = await supabaseAdmin.from('notifications').select('notification_id')
    .eq('checkin_id', args.checkinId).eq('partner_id', args.watchmanId).eq('type', args.type).maybeSingle();
  if (priorError) throw priorError;
  if (prior) return false;
  const { data: notif, error } = await supabaseAdmin.from('notifications').insert({
    lane_id: args.laneId, partner_id: args.watchmanId, checkin_id: args.checkinId,
    type: args.type, status: 'pending', message_content: args.body, response_started_at: new Date().toISOString(),
  }).select('notification_id, lane_id, partner_id').single();
  if (error?.code === '23505') return false;
  if (error || !notif) throw error ?? new Error('Could not record Watchman alert.');
  const sent = await pushSafely(args.watchmanId, { title: args.title, body: args.body, url: '/partner' });
  const { error: updateError } = await supabaseAdmin.from('notifications').update({
    status: sent ? 'sent' : 'failed', sent_at: sent ? new Date().toISOString() : null, channel: sent ? 'push' : null,
  }).eq('notification_id', notif.notification_id);
  if (updateError) throw updateError;
  if (!sent) await saveOwnerAlertNotice(notif, 'watchman_unreachable');
  return sent;
}

// Every active watchman on the path is pinged immediately on a self-reported breach.
export async function triggerBreachAlert(args: {
  checkinId: string; laneId: string; laneTitle: string; userId: string; late?: boolean;
}) {
  const watchmen = await activeWatchmen(args.laneId);
  if (!watchmen.length) return;
  const { data: u } = await supabaseAdmin.from('profiles').select('first_name, last_name').eq('user_id', args.userId).single();
  const { title, body } = breachAlertCopy(watchmanAlertName(u), args.laneTitle, !!args.late);

  for (const w of watchmen) {
    if (!w.watchman_id) continue;
    await deliverToWatchman({
      laneId: args.laneId, checkinId: args.checkinId, watchmanId: w.watchman_id,
      type: 'breach_report', body, title,
    });
  }
}


// Sabbath skip — quiet notice to every active watchman.
export async function notifyPartnerSkip(args: { laneId: string; laneTitle: string; userId: string }) {
  const watchmen = await activeWatchmen(args.laneId);
  if (!watchmen.length) return;
  const { data: u } = await supabaseAdmin.from('profiles').select('first_name, last_name').eq('user_id', args.userId).single();
  for (const w of watchmen) {
    if (!w.watchman_id) continue;
    await sendPushToUser(w.watchman_id, {
      title: 'Sabbath observed',
      body: `${watchmanAlertName(u)} is observing the Sabbath. No check-in today.`,
      url: '/partner',
    });
  }
}





// Silence Rule threshold 2 — runs frequently.
// For each active lane, once the user's *local* clock is past 10:00 AM and
// they have no check-in for their local "yesterday", mark it missed and ping
// the watchman. Fixed 10 AM grace window — same yardstick for everyone.
// Idempotent — safe to re-run.
//
// Notification policy: alert rows are written per path (full detail lives in
// alert history), but PUSHES are bundled — one per person per run, however
// many paths went silent. Nobody's phone gets carpet-bombed.
export async function markMissedCheckins() {
  const nowUtc = new Date();
  const utcToday = nowUtc.toISOString().split('T')[0];

  void utcToday;
  // Finished courses are NOT auto-archived: the owner chooses Extend or Archive.

  const { data: activeLanes } = await supabaseAdmin.from('lanes')
    .select('lane_id, title, user_id, created_at, starts_at, ends_at').eq('status', 'active');
  if (!activeLanes?.length) return { processed: 0, watchmenPinged: 0 };

  // Pull user timezones.
  const userIds = Array.from(new Set(activeLanes.map((l: any) => l.user_id)));
  const { data: profs } = await supabaseAdmin.from('profiles')
    .select('user_id, timezone, first_name, last_name, gender').in('user_id', userIds);
  const tzMap = new Map((profs ?? []).map((p: any) => [p.user_id, p.timezone || 'America/Chicago']));
  const nameMap = new Map((profs ?? []).map((p: any) => [p.user_id, watchmanAlertName(p)]));
  const genderMap = new Map((profs ?? []).map((p: any) => [p.user_id, p.gender ?? null]));
  const withAccess = await accessibleOwners(userIds as string[]);

  let processed = 0;
  let watchmenPinged = 0;

  // Bundled push buckets, filled during the sweep and flushed at the end.
  const ownerSilent = new Map<string, string[]>();                       // ownerId -> path titles
  type WatchPending = { notificationIds: string[]; owners: Map<string, { name: string; titles: string[] }> };
  const watchQueue = new Map<string, WatchPending>();                    // watchmanId -> pending

  for (const lane of activeLanes) {
    // Resting account — no silence recorded, no watchman pinged.
    if (!withAccess.has(lane.user_id)) continue;
    const tz = tzMap.get(lane.user_id) ?? 'America/Chicago';
    const { date: localToday, hour: localHour } = localParts(nowUtc, tz);

    // Grace window is open until 10 AM local time.
    if (localHour < 10) continue;

    const yesterdayLocal = prevDay(localToday);

    // Never manufacture history: a path cannot be silent on a day it did not exist.
    if (!pathIsDue(lane, yesterdayLocal, tz)) continue;
    // Nothing is owed after a course's final day.
    if ((lane as any).ends_at && yesterdayLocal > (lane as any).ends_at) continue;

    // Recovery runs may find a missed row whose alert was not yet recorded.
    const { data: existing } = await supabaseAdmin.from('checkins')
      .select('checkin_id, status').eq('lane_id', lane.lane_id).eq('checkin_date', yesterdayLocal).maybeSingle();
    if (existing && existing.status !== 'missed') continue;
    let ci = existing;
    if (!ci) {
      const { data: inserted, error } = await supabaseAdmin.from('checkins').insert({
        lane_id: lane.lane_id, user_id: lane.user_id, checkin_date: yesterdayLocal, status: 'missed',
      }).select('checkin_id, status').single();
      if (error && error.code !== '23505') throw error;
      ci = inserted;
      if (inserted) {
        processed++;
        const bucket = ownerSilent.get(lane.user_id) ?? [];
        bucket.push(lane.title); ownerSilent.set(lane.user_id, bucket);
      } else {
        const { data: recovered } = await supabaseAdmin.from('checkins').select('checkin_id, status')
          .eq('lane_id', lane.lane_id).eq('checkin_date', yesterdayLocal).maybeSingle();
        ci = recovered;
      }
    }
    if (!ci || ci.status !== 'missed') continue;

    // Threshold 2 — watchmen are only pinged on a SILENCE STREAK:
    // yesterday missed AND the day before also missed. Day 1 is the user's alone.
    const watchmen = await activeWatchmen(lane.lane_id);
    if (!watchmen.length) continue;
    const dayBefore = prevDay(yesterdayLocal);
    if (!pathIsDue(lane, dayBefore, tz)) continue;
    const { data: priorMiss } = await supabaseAdmin.from('checkins')
      .select('checkin_id').eq('lane_id', lane.lane_id).eq('checkin_date', dayBefore)
      .eq('status', 'missed').maybeSingle();
    if (!priorMiss) continue; // day 1 — user only

    const who = nameMap.get(lane.user_id) ?? 'Someone you watch';
    const body = `${who} has gone silent on "${lane.title}" two days running. ${reachOutLine(genderMap.get(lane.user_id))}`;

    for (const w of watchmen) {
      if (!w.watchman_id) continue;
      // One alert per watchman per path per silent day — survives overlapping runs.
      const { data: prior } = await supabaseAdmin.from('notifications')
        .select('notification_id, status').eq('checkin_id', ci.checkin_id)
        .eq('type', 'missed_checkin').eq('partner_id', w.watchman_id).maybeSingle();
      if (prior && prior.status !== 'pending') continue;

      const { data: notif, error: notificationError } = prior ? { data: prior, error: null } : await supabaseAdmin.from('notifications').insert({
        lane_id: lane.lane_id, partner_id: w.watchman_id, checkin_id: ci.checkin_id,
        type: 'missed_checkin', status: 'pending', message_content: body, response_started_at: new Date().toISOString(),
      }).select('notification_id').single();
      if (notificationError && notificationError.code !== '23505') throw notificationError;
      if (!notif) continue;

      const pending: WatchPending = watchQueue.get(w.watchman_id) ?? { notificationIds: [], owners: new Map() };
      if (notif) pending.notificationIds.push(notif.notification_id);
      const entry = pending.owners.get(lane.user_id) ?? { name: who, titles: [] as string[] };
      entry.titles.push(lane.title);
      pending.owners.set(lane.user_id, entry);
      watchQueue.set(w.watchman_id, pending);
    }
  }

  // ---- Flush: one push per person, whatever the path count. ----

  for (const [ownerId, titles] of ownerSilent) {
    const body = titles.length === 1
      ? `Yesterday went silent on "${titles[0]}". The grace window has closed.`
      : `${titles.length} paths went silent yesterday. The grace window has closed.`;
    await sendPushToUser(ownerId, {
      title: 'Silence on your path',
      body,
      url: '/checkin',
    });
  }

  for (const [watchmanId, pending] of watchQueue) {
    const owners = [...pending.owners.entries()];
    const pathCount = owners.reduce((n, [, o]) => n + o.titles.length, 0);
    let body: string;
    if (owners.length === 1 && pathCount === 1) {
      const [ownerId, o] = owners[0]!;
      body = `${o.name} has gone silent on "${o.titles[0]}" two days running. ${reachOutLine(genderMap.get(ownerId))}`;
    } else if (owners.length === 1) {
      const [ownerId, o] = owners[0]!;
      body = `${o.name} has gone silent on ${o.titles.length} paths, two days running. ${reachOutLine(genderMap.get(ownerId))}`;
    } else {
      body = `${owners.length} people you watch have gone silent, two days running. Reach out to them.`;
    }

    const sent = await pushSafely(watchmanId, { title: 'Silence on the wall', body, url: '/partner' });
    const channel = sent ? 'push' : null;
    if (channel) watchmenPinged++;

    if (pending.notificationIds.length) {
      await supabaseAdmin.from('notifications').update({
        status: channel ? 'sent' : 'failed',
        sent_at: channel ? new Date().toISOString() : null,
        channel,
      }).in('notification_id', pending.notificationIds);
      if (!sent) {
        const { data: failed } = await supabaseAdmin.from('notifications').select('notification_id, lane_id, partner_id').in('notification_id', pending.notificationIds);
        for (const alert of failed ?? []) await saveOwnerAlertNotice(alert, 'watchman_unreachable');
      }
    }
  }

  return { processed, watchmenPinged };
}

export async function sendBedtimeReminders() {
  const utcHour = new Date().getUTCHours();
  const { data: profiles } = await supabaseAdmin.from('profiles')
    .select('user_id, timezone').eq('status', 'active').eq('reminder_utc_hour', utcHour);
  if (!profiles?.length) return { sent: 0 };
  const reminderAccess = await accessibleOwners(profiles.map((p: any) => p.user_id));
  let sent = 0;
  for (const p of profiles) {
    // Resting accounts get no nightly nudge.
    if (!reminderAccess.has(p.user_id)) continue;
    const today = localDate((p as any).timezone || DEFAULT_TZ);
    const { data: lanes } = await supabaseAdmin.from('lanes')
      .select('lane_id, created_at, starts_at, ends_at').eq('user_id', p.user_id).eq('status', 'active');
    if (!lanes?.length) continue;
    const { data: cs } = await supabaseAdmin.from('checkins')
      .select('lane_id').eq('user_id', p.user_id).eq('checkin_date', today);
    const checked = new Set((cs ?? []).map((c: any) => c.lane_id));
    const pending = lanes.filter((l: any) => pathIsDue(l, today, p.timezone || DEFAULT_TZ) && !(l.ends_at && today > l.ends_at) && !checked.has(l.lane_id)).length;
    if (pending > 0) {
      await sendPushToUser(p.user_id, {
        title: 'Check-in reminder', body: `${pending} path${pending !== 1 ? 's' : ''} pending before bed.`, url: '/checkin',
      });
      sent++;
    }
  }
  return { sent };
}

/**
 * One consolidated 9 AM local reminder — never one per Path. Only for members
 * who still owe today's or yesterday's check-in on an active Path.
 * Runs on the same hourly hook as the bedtime reminder.
 */
export async function sendMorningReminders() {
  const now = new Date();
  const { data: profiles } = await supabaseAdmin.from('profiles')
    .select('user_id, timezone').eq('status', 'active');
  const due = (profiles ?? []).filter((p: any) => localParts(now, p.timezone || DEFAULT_TZ).hour === 9);
  if (!due.length) return { morningSent: 0 };
  const access = await accessibleOwners(due.map((p: any) => p.user_id));
  let morningSent = 0;
  for (const p of due) {
    if (!access.has(p.user_id)) continue;
    const today = localDate((p as any).timezone || DEFAULT_TZ, now);
    const yesterday = prevDay(today);
    const { data: lanes } = await supabaseAdmin.from('lanes')
      .select('lane_id, created_at, starts_at, ends_at').eq('user_id', p.user_id).eq('status', 'active');
    if (!lanes?.length) continue;
    const { data: cs } = await supabaseAdmin.from('checkins')
      .select('lane_id, checkin_date').eq('user_id', p.user_id).in('checkin_date', [today, yesterday]);
    const got = new Set((cs ?? []).map((c: any) => `${c.lane_id}|${c.checkin_date}`));
    const owesYesterday = lanes.some((l: any) =>
      pathIsDue(l, yesterday, p.timezone || DEFAULT_TZ) && !(l.ends_at && yesterday > l.ends_at) && !got.has(`${l.lane_id}|${yesterday}`));
    const owesToday = lanes.some((l: any) => pathIsDue(l, today, p.timezone || DEFAULT_TZ) && !(l.ends_at && today > l.ends_at) && !got.has(`${l.lane_id}|${today}`));
    if (!owesYesterday && !owesToday) continue;
    await sendPushToUser(p.user_id, {
      title: 'Kingdom Protocol',
      body: owesYesterday
        ? "Yesterday's check-in closes at 10 AM. Answer before it counts as silent."
        : "Your Paths are waiting for today's check-in.",
      url: '/checkin',
    });
    morningSent++;
  }
  return { morningSent };
}

/** Thursday noon + Sunday 6 PM local: one nudge per owner with unwatched, uninvited Paths. */
export async function sendUnwatchedReminders() {
  const now = new Date();
  const { data: profiles } = await supabaseAdmin.from('profiles')
    .select('user_id, timezone').eq('status', 'active');
  const due = (profiles ?? []).filter((p: any) => {
    const { date, hour } = localParts(now, p.timezone || DEFAULT_TZ);
    return isUnwatchedReminderSlot(date, hour);
  });
  if (!due.length) return { unwatchedSent: 0 };
  const access = await accessibleOwners(due.map((p: any) => p.user_id));
  let unwatchedSent = 0;
  for (const p of due) {
    if (!access.has(p.user_id)) continue;
    const today = localDate((p as any).timezone || DEFAULT_TZ, now);
    const { data: lanes } = await supabaseAdmin.from('lanes')
      .select('lane_id, ends_at').eq('user_id', p.user_id).eq('status', 'active');
    const open = (lanes ?? []).filter((l: any) => !l.ends_at || String(l.ends_at).slice(0, 10) >= today);
    if (!open.length) continue;
    const ids = open.map((l: any) => l.lane_id);
    const [{ data: watched }, { data: invites }] = await Promise.all([
      supabaseAdmin.from('path_watchmen').select('path_id').in('path_id', ids).eq('status', 'active'),
      supabaseAdmin.from('lane_invites').select('lane_id').in('lane_id', ids)
        .eq('status', 'pending').gt('expires_at', now.toISOString()),
    ]);
    const covered = new Set([
      ...(watched ?? []).map((w: any) => w.path_id),
      ...(invites ?? []).map((i: any) => i.lane_id),
    ]);
    const push = unwatchedReminderPush(ids.filter((id) => !covered.has(id)));
    if (!push) continue;
    await sendPushToUser(p.user_id, push);
    unwatchedSent++;
  }
  return { unwatchedSent };
}
