import { createServerFn } from '@tanstack/react-start';
import { getRequest } from '@tanstack/react-start/server';
import { allowsAutomaticTimezone } from './timezone-sync';
import { endDateEditable, courseComplete, onCheckinRoster, validExtension, pathDeletable } from './path-endlock';
import { pathIdentityEditable, pathIdentityChanged } from './path-identity';
import { z } from 'zod';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { supabaseAdmin } from '@/integrations/supabase/client.server';

import { sendPushToUser } from './push.server';
import { requireAccess } from './access.server';
import { userDay, invalidateUserTimezone } from './day.server';
import { friendlyLaneError } from './lane-errors.server';
import { localDate, localHour, prevDay, reminderUtcHour, DEFAULT_TZ } from './localday';
import { alertContextLabel } from './alert-context';
import { removalNotice } from './watchman-removal';
import { breachAlertCopy, isLateBreachMessage, watchmanAlertName } from './watchman-alert';
import { defaultPathStart, resolvePathStart, pathStartDate, pathIsDue } from './path-start';
import { trailDates } from './recent-trail';
import { courseTally } from './path-endlock';

import {
  activeWatchmen,
  activeWatchmenFor,
  watchedPathIds,
  isActiveWatchman,
  watchmanName,
} from './watchmen.server';
import {
  triggerBreachAlert,
  notifyPartnerSkip,
} from './escalation.server';


// ===== Profile =====
export const getMyProfile = createServerFn({ method: 'GET' })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context;
    const { data } = await supabase.from('profiles').select('*').eq('user_id', userId).single();
    return data;
  });

export const saveOnboarding = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({
    first_name: z.string().min(1).max(50),
    last_name: z.string().min(1).max(50),
    gender: z.enum(['male', 'female']).nullable().optional(),
    phone: z.string().min(7).max(30).refine((v) => { const d = v.replace(/\D/g, ''); return d.length >= 8 && d.length <= 15; }, 'Enter a valid phone number'),
  }))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { error } = await supabase.from('profiles').update(data).eq('user_id', userId);
    if (error) return { error: error.message };
    return { success: true };
  });

export const updateProfile = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    z.object({
      first_name: z.string().max(50).optional().nullable(),
      last_name: z.string().max(50).optional().nullable(),
      phone: z.string().max(30).refine((v) => { const t = v.trim(); const d = t.replace(/\D/g, ''); return t.startsWith('+') ? d.length >= 8 && d.length <= 15 : d.length === 10 || (d.length === 11 && d.startsWith('1')); }, 'Enter your full phone number'),
      bedtime: z.string(),
      timezone: z.string(),
      timezone_auto: z.boolean().optional(),
      gender: z.enum(['male', 'female']).optional().nullable(),
    }),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const reminder_utc_hour = reminderUtcHour(data.bedtime, data.timezone);
    const baseUpdate: any = {
      first_name: data.first_name || null, last_name: data.last_name || null,
      phone: data.phone || null, bedtime: data.bedtime, timezone: data.timezone, reminder_utc_hour,
    };
    if (typeof data.timezone_auto === 'boolean') baseUpdate.timezone_auto = data.timezone_auto;
    // Saving unrelated settings in preview must not adopt the sandbox's clock.
    if (data.timezone_auto !== false && !allowsAutomaticTimezone(new URL(getRequest().url).hostname)) {
      const { data: profile, error: profileError } = await supabase.from('profiles')
        .select('timezone').eq('user_id', userId).single();
      if (profileError || !profile) return { error: "Couldn't verify your saved timezone. Try again." };
      baseUpdate.timezone = profile.timezone || DEFAULT_TZ;
      baseUpdate.reminder_utc_hour = reminderUtcHour(data.bedtime, baseUpdate.timezone);
    }
    const update = data.gender ? { ...baseUpdate, gender: data.gender } : baseUpdate;
    const { error } = await supabase.from('profiles').update(update).eq('user_id', userId);
    if (error) return { error: error.message };
    invalidateUserTimezone(userId);
    return { success: true };
  });

/** Background sync: if the user is on Auto, adopt the device's timezone. */
export const syncDeviceTimezone = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({ timezone: z.string().min(1).max(64) }))
  .handler(async ({ data, context }) => {
    // Enforce this on the server too, including calls from older preview clients.
    if (!allowsAutomaticTimezone(new URL(getRequest().url).hostname)) return { changed: false };
    const { supabase, userId } = context;
    try { new Intl.DateTimeFormat('en-US', { timeZone: data.timezone }); } catch { return { changed: false }; }
    const { data: p } = await supabase.from('profiles').select('timezone, timezone_auto, bedtime').eq('user_id', userId).maybeSingle();
    if (!p || p.timezone_auto === false || p.timezone === data.timezone) return { changed: false };
    const bedtime = String(p.bedtime ?? '22:00').slice(0, 5);
    const { error } = await supabase.from('profiles')
      .update({ timezone: data.timezone, reminder_utc_hour: reminderUtcHour(bedtime, data.timezone) })
      .eq('user_id', userId);
    if (error) return { changed: false };
    invalidateUserTimezone(userId);
    return { changed: true };
  });

/** Optional profile photo, stored as a small pre-resized JPEG data URL. */
export const updateAvatar = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    z.object({
      avatar_url: z.string().max(200000).regex(/^data:image\/(jpeg|png|webp);base64,/).nullable(),
    }),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { error } = await supabase.from('profiles').update({ avatar_url: data.avatar_url }).eq('user_id', userId);
    if (error) return { error: error.message };
    return { success: true };
  });

export const dismissWatchmanPrompt = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context;
    await supabase.from('profiles').update({ dismissed_watchman_prompt: true }).eq('user_id', userId);
    return { ok: true };
  });

// Auto-link pending lanes after login (call after sign-in client-side)
export const linkPendingLanes = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { userId, claims } = context;
    const email = (claims as any)?.email?.toLowerCase();
    if (!email) return { ok: false };
    await supabaseAdmin.from('profiles').upsert({ user_id: userId, email }, { onConflict: 'user_id' });
    // Claim any watchman seats that were created against this email before signup.
    await supabaseAdmin.from('path_watchmen').update({ watchman_id: userId })
      .eq('watchman_email', email).is('watchman_id', null).eq('status', 'active');

    const { data: prof } = await supabaseAdmin.from('profiles').select('first_name').eq('user_id', userId).maybeSingle();
    const needsName = !(prof?.first_name ?? '').trim();
    // Seed admin role if email in ADMIN_EMAILS
    const admins = (process.env.ADMIN_EMAILS || '').split(',').map((e) => e.trim().toLowerCase()).filter(Boolean);
    if (admins.includes(email)) {
      await supabaseAdmin.from('user_roles').upsert({ user_id: userId, role: 'admin' as any }, { onConflict: 'user_id,role' });
    }
    return { ok: true, needsName };
  });

// ===== Lanes =====
export const listMyLanes = createServerFn({ method: 'GET' })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context;
    const { data } = await supabase
      .from('lanes')
      .select('lane_id, title, description, notes, status, created_at, starts_at, lane_type, support_scripture, ends_at')
      .eq('user_id', userId)
      .order('created_at', { ascending: false });
    const { tz, today } = await userDay(supabase, userId);
    const lanes = (data ?? []).map((l) => ({ ...l, upcoming: !pathIsDue(l, today, tz), ownerToday: today }));
    const watchmenByPath = await activeWatchmenFor(lanes.map((l) => l.lane_id));
    // Unread words from a watchman, per path — drives the "New" mark.
    const { data: unreadRows } = await supabase.from('encouragements')
      .select('lane_id').eq('owner_id', userId).is('read_at', null).is('hidden_at', null);
    const unreadByPath = new Map<string, number>();
    for (const r of (unreadRows ?? []) as any[]) {
      unreadByPath.set(r.lane_id, (unreadByPath.get(r.lane_id) ?? 0) + 1);
    }
    // Open Watchman invitations per path — lets each card show which Paths have an invite out.
    const pendingByPath = new Map<string, number>();
    if (lanes.length) {
      const { data: inviteRows } = await supabase.from('lane_invites').select('lane_id')
        .in('lane_id', lanes.map((l) => l.lane_id)).eq('status', 'pending').gt('expires_at', new Date().toISOString());
      for (const r of inviteRows ?? []) pendingByPath.set(r.lane_id, (pendingByPath.get(r.lane_id) ?? 0) + 1);
    }
    // The three-day trail lives on the Dashboard only; this roster stays lean.
    return lanes.map((l) => {
      const ws = watchmenByPath.get(l.lane_id) ?? [];
      return {
        ...l,
        watchman_count: ws.length,
        watchman_names: ws.map((w) => watchmanName(w)),
        pending_invites: pendingByPath.get(l.lane_id) ?? 0,
        unread_encouragements: unreadByPath.get(l.lane_id) ?? 0,
      };
    });
  });


export const getLane = createServerFn({ method: 'GET' })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({ id: z.string().uuid() }))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { data: lane } = await supabase
      .from('lanes')
      .select('*')
      .eq('lane_id', data.id)
      .eq('user_id', userId)
      .single();
    if (!lane) return { lane: null, checkins: [], watchmen: [], standing: 0, breached: 0, silent: 0, encouragements: [], ownerFirstName: null };

    const watchmenRows = await activeWatchmen(data.id);
    const watchmen = watchmenRows.map((w) => ({
      id: w.id,
      watchman_id: w.watchman_id,
      name: watchmanName(w),
      email: w.watchman_email,
      relationship: w.relationship,
    }));

    // Full history for this path only — never before the day the path was created.
    const { tz } = await userDay(supabase, userId);
    const createdLocal = pathStartDate(lane, tz);
    const { data: allChks } = await supabase
      .from('checkins').select('checkin_id, checkin_date, status, breach_explanation').eq('lane_id', data.id)
      .gte('checkin_date', createdLocal)
      .order('checkin_date', { ascending: false });
    const history = allChks ?? [];
    // Three separate counts: a silent day is an unreported day, never a confessed breach.
    const { held: standing, breached, silent } = courseTally(history.map((c) => c.status));

    const { data: encRows } = await supabase
      .from('encouragements').select('id, body, created_at, read_at, watchman_id, checkin_id, hidden_at')
      .eq('lane_id', data.id).eq('owner_id', userId)
      .order('created_at', { ascending: false });

    const nameByWatchman = new Map(watchmenRows.map((w) => [w.watchman_id, watchmanName(w)]));
    const chkById = new Map(history.map((c: any) => [c.checkin_id, c]));
    const avatarByWatchman = new Map<string, string | null>();
    {
      const wIds = [...new Set((encRows ?? []).map((e: any) => e.watchman_id).filter(Boolean))];
      if (wIds.length) {
        const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
        const { data: av } = await supabaseAdmin.from('profiles').select('user_id, avatar_url').in('user_id', wIds);
        for (const a of av ?? []) avatarByWatchman.set(a.user_id, a.avatar_url ?? null);
      }
    }
    const encouragements = (encRows ?? []).map((e: any) => {
      const c = e.checkin_id ? chkById.get(e.checkin_id) : null;
      return {
        id: e.id, body: e.body, created_at: e.created_at, read_at: e.read_at,
        hidden_at: e.hidden_at,
        from_name: nameByWatchman.get(e.watchman_id) ?? 'Your watchman',
        from_avatar: avatarByWatchman.get(e.watchman_id) ?? null,
        history_date: c?.checkin_date ?? localDate(tz, new Date(e.created_at)),
        context: c ? alertContextLabel(c.checkin_date, c.status) : null,
      };
    });

    const { data: me } = await supabase.from('profiles').select('first_name').eq('user_id', userId).maybeSingle();
    return {
      lane,
      checkins: history,
      historyStartDate: createdLocal,
      historyToday: localDate(tz),
      watchmen,
      standing,
      breached,
      silent,
      encouragements: encouragements.filter((e) => !e.hidden_at),
      hiddenEncouragements: encouragements.filter((e) => !!e.hidden_at),
      ownerFirstName: me?.first_name ?? null,
    };
  });



export const getPathStartOptions = createServerFn({ method: 'GET' })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { tz, today, yesterday } = await userDay(context.supabase, context.userId);
    const { data: profile } = await context.supabase.from('profiles').select('bedtime').eq('user_id', context.userId).maybeSingle();
    return { today, tomorrow: resolvePathStart('tomorrow', today), yesterday, defaultStart: defaultPathStart(tz, profile?.bedtime ?? '22:00') };
  });

export const createLane = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    z.object({
      title: z.string().min(1).max(80),
      description: z.string().max(300).optional().nullable(),
      notes: z.string().max(500).optional().nullable(),
      lane_type: z.enum(['avoid', 'complete']),
      start: z.enum(['today', 'tomorrow']).optional(),
      support_scripture: z.array(z.string().max(800)).max(3).optional(),
      ends_at: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().nullable(),
    }),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;

    const denied = await requireAccess(supabase as any, userId);
    if (denied) return denied;

    const { count: ownLaneCount } = await supabase.from('lanes')
      .select('lane_id', { count: 'exact', head: true })
      .eq('user_id', userId).eq('status', 'active');
    if ((ownLaneCount ?? 0) >= 10) return { error: 'You have 10 active paths — that is the cap. A watchman can only truly track so much. Archive or complete one before adding another.' };

    const scriptures = (data.support_scripture ?? []).map((s) => s.trim()).filter(Boolean);
    const { tz, today } = await userDay(supabase, userId);
    const { data: profile } = await supabase.from('profiles').select('bedtime').eq('user_id', userId).maybeSingle();
    const starts_at = resolvePathStart(data.start ?? defaultPathStart(tz, profile?.bedtime ?? '22:00'), today);
    if (data.ends_at && data.ends_at < starts_at) return { error: 'The end date cannot be before the Path starts.' };
    const { data: lane, error } = await supabase.from('lanes').insert({
      user_id: userId,
      title: data.title.trim(),
      description: data.description?.trim() || null,
      notes: data.notes?.trim() || null,
      support_scripture: scriptures.length ? scriptures : null,
      lane_type: data.lane_type,
      starts_at,
      ends_at: data.ends_at || null,
    }).select('lane_id').single();
    if (error) return { error: friendlyLaneError(error, data.title.trim()) };
    if (!lane) return { error: 'Path could not be created. Please try again.' };
    return { id: lane.lane_id };
  });


export const updateLane = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    z.object({
      id: z.string().uuid(),
      title: z.string().min(1).max(80),
      description: z.string().max(300).optional().nullable(),
      notes: z.string().max(500).optional().nullable(),
      support_scripture: z.array(z.string().max(800)).max(3).optional(),
      ends_at: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().nullable(),
    }),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { data: current } = await supabase.from('lanes').select('created_at, ends_at, title, description')
      .eq('lane_id', data.id).eq('user_id', userId).maybeSingle();
    if (!current) return { error: 'Path not found.' };
    if (pathIdentityChanged(current, data)) {
      const [{ count, error: historyError }, watchmen] = await Promise.all([
        supabase.from('checkins').select('checkin_id', { count: 'exact', head: true }).eq('lane_id', data.id),
        activeWatchmen(data.id),
      ]);
      if (historyError || !pathIdentityEditable(current.created_at, count ?? 0, watchmen.length)) {
        return { error: 'The Path name and description are locked. Notes and Scripture can still be updated.' };
      }
    }
    const nextEnd = data.ends_at || null;
    if (nextEnd !== (current.ends_at ?? null) && !endDateEditable(current.created_at)) {
      return { error: 'The end date is locked. Finish the course set before you.' };
    }
    const scriptures = (data.support_scripture ?? []).map((s) => s.trim()).filter(Boolean);
    const { error } = await supabase.from('lanes').update({
      title: data.title.trim(),
      description: data.description?.trim() || null,
      notes: data.notes?.trim() || null,
      support_scripture: scriptures.length ? scriptures : null,
      ends_at: nextEnd,
    }).eq('lane_id', data.id).eq('user_id', userId);
    if (error) return { error: friendlyLaneError(error, data.title.trim()) };
    return { success: true };
  });

/** Extend a completed course on the same Path; Watchmen stay on the wall. */
export const extendCompletedLane = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({
    id: z.string().uuid(),
    ends_at: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),
    confirmed: z.literal(true),
  }))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const denied = await requireAccess(supabase as any, userId);
    if (denied) return denied;
    const { today } = await userDay(supabase, userId);
    const { data: lane } = await supabase.from('lanes').select('title, status, ends_at')
      .eq('lane_id', data.id).eq('user_id', userId).maybeSingle();
    if (!lane) return { error: 'Path not found.' };
    if (!courseComplete(lane.ends_at, today)) return { error: 'Only a completed course can be extended.' };
    if (!validExtension(data.ends_at, today)) return { error: 'Choose a new end date after today.' };
    if (lane.status !== 'active') {
      const { count } = await supabase.from('lanes').select('lane_id', { count: 'exact', head: true })
        .eq('user_id', userId).eq('status', 'active');
      if ((count ?? 0) >= 10) return { error: 'You already have 10 active paths. Archive one first.' };
    }
    const { error } = await supabase.from('lanes').update({ status: 'active', ends_at: data.ends_at })
      .eq('lane_id', data.id).eq('user_id', userId);
    if (error) return { error: error.message };
    const { data: prof } = await supabaseAdmin.from('profiles').select('first_name').eq('user_id', userId).maybeSingle();
    const name = (prof as any)?.first_name || 'The person you watch';
    const body = `${name} completed the course on "${lane.title}" and extended it${data.ends_at ? ` to ${data.ends_at}` : ' with no end date'}. You remain on the wall.`;
    for (const w of await activeWatchmen(data.id)) {
      if (!w.watchman_id) continue;
      await supabaseAdmin.from('notifications').insert({
        lane_id: data.id, partner_id: w.watchman_id, type: 'path_status',
        status: 'sent', message_content: body, sent_at: new Date().toISOString(),
      });
      try { await sendPushToUser(w.watchman_id, { title: 'Course extended', body, url: '/partner' }); } catch {}
    }
    return { success: true };
  });


export const updateLaneStatus = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({
    id: z.string().uuid(),
    status: z.enum(['active', 'paused', 'archived']),
    reason: z.string().max(500).optional().nullable(),
    confirmed: z.boolean().optional(),
  }))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { data: lane } = await supabase.from('lanes').select('title, status, ends_at').eq('lane_id', data.id).eq('user_id', userId).single();
    if (!lane) return { error: 'Path not found.' };
    const { today } = await userDay(supabase, userId);
    if (data.status === 'archived' && courseComplete(lane.ends_at, today) && !data.confirmed) return { error: 'Confirm before archiving this completed course.' };
    if (data.status === 'active') {
      if (courseComplete(lane.ends_at, today)) return { error: 'This course has ended. Extend it with a new end date to continue.' };
      const denied = await requireAccess(supabase as any, userId);
      if (denied) return denied;
      if (lane.status !== 'active') {
        const { count } = await supabase.from('lanes').select('lane_id', { count: 'exact', head: true }).eq('user_id', userId).eq('status', 'active');
        if ((count ?? 0) >= 10) return { error: 'You already have 10 active Paths. Archive one first.' };
      }
    }
    const reason = data.reason?.trim() || '';
    if ((data.status === 'paused' || data.status === 'archived') && !reason) {
      return { error: 'A short reason is required — your watchman will see it.' };
    }
    const { error } = await supabase.from('lanes').update({ status: data.status }).eq('lane_id', data.id).eq('user_id', userId);
    if (error) return { error: error.message };
    if (data.status === 'paused' || data.status === 'archived') {
      const verb = data.status === 'paused' ? 'paused' : 'archived';
      const body = `This path was ${verb}. Reason given: "${reason}"`;
      for (const w of await activeWatchmen(data.id)) {
        if (!w.watchman_id) continue;
        await supabaseAdmin.from('notifications').insert({
          lane_id: data.id, partner_id: w.watchman_id, type: 'path_status',
          status: 'sent', message_content: body, sent_at: new Date().toISOString(),
        });
        try {
          await sendPushToUser(w.watchman_id, {
            title: `Path ${verb} — ${lane?.title}`,
            body,
            url: '/partner',
          });
        } catch {}
      }
    }
    return { success: true };
  });

export const deleteLane = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({ id: z.string().uuid(), reason: z.string().max(500).optional().nullable() }))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { data: lane } = await supabase.from('lanes').select('created_at, title').eq('lane_id', data.id).eq('user_id', userId).single();
    if (!lane) return { error: 'Path not found.' };
    // Delete is only available while no watchman is locked in — nobody to notify.
    const { count: chkCount } = await supabase.from('checkins').select('checkin_id', { count: 'exact', head: true }).eq('lane_id', data.id);
    const watchCount = (await activeWatchmen(data.id)).length;
    if (!pathDeletable(lane.created_at, chkCount ?? 0, watchCount)) {
      return { error: 'This path is past its 30-minute window. Archive it instead.' };
    }

    const { error } = await supabase.from('lanes').delete().eq('lane_id', data.id).eq('user_id', userId);
    if (error) return { error: error.message };
    return { success: true };
  });

/** Bring an archived path back onto the walk, subject to the active-path cap. */
export const reactivateLane = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({ id: z.string().uuid() }))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const denied = await requireAccess(supabase as any, userId);
    if (denied) return denied;
    const { data: lane } = await supabase.from('lanes').select('lane_id, status, ends_at')
      .eq('lane_id', data.id).eq('user_id', userId).maybeSingle();
    if (!lane || lane.status !== 'archived') return { error: 'Path not found in your archive.' };
    const { today } = await userDay(supabase, userId);
    if (courseComplete(lane.ends_at, today)) return { error: 'This course has ended. Open its history and extend it with a new end date.' };
    const { count } = await supabase.from('lanes').select('lane_id', { count: 'exact', head: true })
      .eq('user_id', userId).eq('status', 'active');
    if ((count ?? 0) >= 10) {
      return { error: 'You already have 10 active paths. Archive one before bringing this back.' };
    }
    const { error } = await supabase.from('lanes').update({ status: 'active' })
      .eq('lane_id', data.id).eq('user_id', userId);
    if (error) return { error: error.message };
    return { success: true };
  });

/** Permanently remove an archived path and everything recorded on it. */
export const deleteArchivedLane = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({ id: z.string().uuid() }))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { data: lane } = await supabase.from('lanes').select('lane_id, status')
      .eq('lane_id', data.id).eq('user_id', userId).maybeSingle();
    if (!lane || lane.status !== 'archived') return { error: 'Only archived paths can be deleted.' };
    // Check-ins, alerts, watchman seats and encouragements cascade with the row.
    const { error } = await supabase.from('lanes').delete().eq('lane_id', data.id).eq('user_id', userId);
    if (error) return { error: error.message };
    return { success: true };
  });



// ===== Check-in =====

export const getDashboard = createServerFn({ method: 'GET' })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context;
    const { tz, today } = await userDay(supabase, userId);
    const [{ data: profile }, { data: allLanes }, { data: todayChks }, { data: unreadRows }] = await Promise.all([
      supabase.from('profiles').select('first_name, gender').eq('user_id', userId).single(),
      supabase.from('lanes').select('lane_id, title, status, lane_type, description, starts_at, created_at, ends_at').eq('user_id', userId).eq('status', 'active'),
      supabase.from('checkins').select('lane_id, status').eq('user_id', userId).eq('checkin_date', today),
      supabase.from('encouragements').select('id, lane_id, body, created_at, watchman_id').eq('owner_id', userId).is('read_at', null).is('hidden_at', null).order('created_at', { ascending: false }),
    ]);
    // Finished courses leave the daily roll call and surface as a debrief instead.
    const lanes = (allLanes ?? []).filter((l) => !courseComplete(l.ends_at, today));
    const finished = (allLanes ?? []).filter((l) => courseComplete(l.ends_at, today));
    let completedCourses: { lane_id: string; title: string; ends_at: string; held: number; breached: number; silent: number; sabbath: number }[] = [];
    if (finished.length) {
      const { data: rows } = await supabase.from('checkins').select('lane_id, status')
        .eq('user_id', userId).in('lane_id', finished.map((l) => l.lane_id));
      completedCourses = finished.map((l) => ({
        lane_id: l.lane_id, title: l.title, ends_at: l.ends_at as string,
        ...courseTally((rows ?? []).filter((r) => r.lane_id === l.lane_id).map((r) => r.status)),
      }));
    }
    // Which paths hold the unread words — so the banner can point at one.
    const unreadByPath = new Map<string, number>();
    for (const r of (unreadRows ?? []) as any[]) {
      unreadByPath.set(r.lane_id, (unreadByPath.get(r.lane_id) ?? 0) + 1);
    }
    const titles = new Map((lanes ?? []).map((l) => [l.lane_id, l.title]));

    // Per-path momentum + watchman seats for the dashboard cards.
    const ids = (lanes ?? []).map((l) => l.lane_id);
    const standingByLane: Record<string, number> = {};
    const seatsByLane: Record<string, { active: number; pending: number }> = {};
    // Prior two days per Path; today's pip comes from todayCheckins so it moves with each tap.
    const priorByLane: Record<string, Record<string, string>> = {};
    if (ids.length) {
      const [d2, d1] = trailDates(today);
      const { data: priorRows } = await supabase.from('checkins').select('lane_id, checkin_date, status')
        .eq('user_id', userId).in('lane_id', ids).in('checkin_date', [d2, d1]);
      for (const r of priorRows ?? []) (priorByLane[r.lane_id] ??= {})[r.checkin_date] = r.status;
    }
    if (ids.length) {
      const { tz } = await userDay(supabase, userId);
      const createdBy = new Map((lanes ?? []).map((l) => [l.lane_id, pathStartDate(l, tz)]));
      const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
      const [{ data: held }, { data: seats }, { data: invites }] = await Promise.all([
        supabase.from('checkins').select('lane_id, checkin_date').eq('user_id', userId).eq('status', 'completed').in('lane_id', ids),
        supabaseAdmin.from('path_watchmen').select('path_id').in('path_id', ids).eq('status', 'active'),
        supabase.from('lane_invites').select('lane_id').in('lane_id', ids).eq('status', 'pending').gt('expires_at', new Date().toISOString()),
      ]);
      for (const id of ids) { standingByLane[id] = 0; seatsByLane[id] = { active: 0, pending: 0 }; }
      for (const c of held ?? []) {
        const from = createdBy.get(c.lane_id);
        if (!from || c.checkin_date >= from) standingByLane[c.lane_id] = (standingByLane[c.lane_id] ?? 0) + 1;
      }
      for (const s of seats ?? []) seatsByLane[s.path_id].active++;
      for (const i of invites ?? []) seatsByLane[i.lane_id].pending++;
    }
    return {
      profile: profile ?? null,
      lanes: (lanes ?? []).map((l) => ({ ...l, upcoming: !pathIsDue(l, today, tz) })),
      today,
      todayCheckins: todayChks ?? [],
      standingByLane,
      seatsByLane,
      priorByLane,
      completedCourses,
      graceOpen: localHour(tz) < 10,
      tz,
      unreadEncouragements: unreadRows?.length ?? 0,
      unreadPaths: [...unreadByPath.entries()].map(([lane_id, count]) => ({
        lane_id, count, title: titles.get(lane_id) ?? 'a path',
      })),
      unreadWords: await (async () => {
        const rows = (unreadRows ?? []) as any[];
        if (!rows.length) return [];
        const wIds = [...new Set(rows.map((r) => r.watchman_id).filter(Boolean))];
        const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
        const { data: profs } = wIds.length
          ? await supabaseAdmin.from('profiles').select('user_id, first_name').in('user_id', wIds)
          : { data: [] as any[] };
        const nm = new Map((profs ?? []).map((p: any) => [p.user_id, p.first_name]));
        return rows.map((r) => ({
          id: r.id as string, lane_id: r.lane_id as string, body: r.body as string, created_at: r.created_at as string,
          from_name: (nm.get(r.watchman_id) as string) || 'Your watchman',
        }));
      })(),
    };
  });

/** Small, cheap poll used by the nav to show an unread-encouragement dot. */
export const getUnreadEncouragementCount = createServerFn({ method: 'GET' })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context;
    const { count } = await supabase.from('encouragements')
      .select('id', { count: 'exact', head: true }).eq('owner_id', userId).is('read_at', null).is('hidden_at', null);
    return { count: count ?? 0 };
  });

export const getCheckinPage = createServerFn({ method: 'GET' })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context;
    const { tz, today, yesterday: yest } = await userDay(supabase, userId);
    const { data: allLanes } = await supabase.from('lanes')
      .select('lane_id, title, description, lane_type, created_at, starts_at, ends_at').eq('user_id', userId).eq('status', 'active');
    // A finished course owes nothing today; its last day may still be owed as yesterday.
    const lanes = (allLanes ?? []).filter((l) => !l.ends_at || l.ends_at >= yest);
    const ids = (lanes ?? []).map((l) => l.lane_id);
    const { data: chks } = ids.length
      ? await supabase.from('checkins').select('lane_id, checkin_date, status, completion_time')
        .eq('user_id', userId).in('checkin_date', [today, yest]).in('lane_id', ids)
      : { data: [] };

    // Catch-up is derived from the ABSENCE of yesterday's entry, not from a
    // "missed" row — that row is only written by the 10 AM sweep, so before
    // 10 AM the grace window is open with nothing to show otherwise.
    const yestRows = new Set((chks ?? []).filter((c) => c.checkin_date === yest).map((c) => c.lane_id));
    const catchUp = (lanes ?? [])
      .filter((l) => !yestRows.has(l.lane_id) && pathIsDue(l, yest, tz))
      .map((l) => l.lane_id);
    const graceOpen = localHour(tz) < 10;

    return { lanes: (lanes ?? []).filter((l) => onCheckinRoster(l.ends_at, today, yest, pathIsDue(l, today, tz), pathIsDue(l, yest, tz))), upcomingCount: (lanes ?? []).filter((l) => !pathIsDue(l, today, tz)).length, checkins: chks ?? [], today, yesterday: yest, catchUp, graceOpen };
  });

export const logComplete = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({ laneId: z.string().uuid() }))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const denied = await requireAccess(supabase as any, userId);
    if (denied) return denied;
    const { today } = await userDay(supabase, userId);
    const { data: lane } = await supabase.from('lanes').select('starts_at').eq('lane_id', data.laneId).eq('user_id', userId).eq('status', 'active').maybeSingle();
    if (!lane) return { error: 'Path not found or inactive.' };
    if (lane.starts_at && today < lane.starts_at) return { error: 'This Path has not started yet.' };
    const { error } = await supabase.from('checkins').upsert(
      { lane_id: data.laneId, user_id: userId, checkin_date: today, status: 'completed', completion_time: new Date().toISOString() },
      { onConflict: 'lane_id,checkin_date' },
    );
    if (error) return { error: error.message };
    return { success: true };
  });

export const revertComplete = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({ laneId: z.string().uuid(), forDay: z.enum(['today', 'yesterday']).optional() }))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { today, yesterday } = await userDay(supabase, userId);
    // Undo the day the page asked for; without it, fall back to the newest.
    const days = data.forDay === 'yesterday' ? [yesterday]
      : data.forDay === 'today' ? [today]
      : [today, yesterday];
    const { data: rows } = await supabase.from('checkins')
      .select('checkin_id, completion_time, checkin_date').eq('lane_id', data.laneId).eq('user_id', userId)
      .in('checkin_date', days).in('status', ['completed', 'skipped'])
      .order('checkin_date', { ascending: false });
    const c = (rows ?? [])[0];
    if (!c) return { error: 'Nothing to undo.' };
    const ageMin = (Date.now() - new Date(c.completion_time!).getTime()) / 60000;
    if (ageMin > 30) return { error: 'Check-ins can only be undone within 30 minutes.' };
    await supabase.from('checkins').delete().eq('checkin_id', c.checkin_id);
    return { success: true };
  });

export const submitCheckin = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({
    laneId: z.string().uuid(),
    response: z.enum(['aligned', 'breach']),
    explanation: z.string().max(1000).optional().nullable(),
    forDay: z.enum(['today', 'yesterday']).optional(),
  }))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const denied = await requireAccess(supabase as any, userId);
    if (denied) return denied;
    if (data.response === 'breach' && !data.explanation?.trim()) return { error: 'Explanation required when reporting a breach.' };
    if (data.response === 'breach' && (data.explanation ?? '').trim().length < 5) {
      return { error: 'Write at least a few words about what happened.' };
    }
    const { data: lane } = await supabase.from('lanes').select('lane_id, title, starts_at')
      .eq('lane_id', data.laneId).eq('user_id', userId).eq('status', 'active').single();
    if (!lane) return { error: 'Path not found or inactive.' };
    const { today, yesterday } = await userDay(supabase, userId);
    // The page says which day it is answering for; fall back to the old
    // behaviour (a written "missed" row means yesterday is the open one).
    let target = today;
    if (data.forDay === 'yesterday') {
      target = yesterday;
    } else if (!data.forDay) {
      const { data: missedY } = await supabase.from('checkins').select('checkin_id')
        .eq('lane_id', data.laneId).eq('checkin_date', yesterday).eq('status', 'missed').maybeSingle();
      if (missedY) target = yesterday;
    }
    if (lane.starts_at && target < lane.starts_at) return { error: 'This Path has not started for that day.' };
    const { data: chk, error } = await supabase.from('checkins').upsert({
      lane_id: data.laneId, user_id: userId, checkin_date: target,
      status: data.response === 'aligned' ? 'completed' : 'breached',
      completion_time: new Date().toISOString(),
      breach_explanation: data.response === 'breach' ? data.explanation : null,
    }, { onConflict: 'lane_id,checkin_date' }).select('checkin_id').single();
    if (error) return { error: error.message };
    if (data.response === 'breach' && chk) {
      await triggerBreachAlert({
        checkinId: chk.checkin_id, laneId: data.laneId, laneTitle: lane.title, userId,
      });
    }

    return { success: true };
  });

/** Confess a breach on a Flee Path already logged "Held". One-way; yesterday closes at 10 AM local. */
export const declareLateBreach = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({
    laneId: z.string().uuid(),
    forDay: z.enum(['today', 'yesterday']),
    explanation: z.string().max(1000),
  }))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const denied = await requireAccess(supabase as any, userId);
    if (denied) return denied;
    if (data.explanation.trim().length < 5) return { error: 'Write at least a few words about what happened.' };
    const { data: lane } = await supabase.from('lanes').select('lane_id, title, lane_type')
      .eq('lane_id', data.laneId).eq('user_id', userId).eq('status', 'active').single();
    if (!lane) return { error: 'Path not found or inactive.' };
    if (lane.lane_type !== 'avoid') return { error: 'Only Flee Paths can declare a breach after logging.' };
    const { tz, today, yesterday } = await userDay(supabase, userId);
    if (data.forDay === 'yesterday' && localHour(tz) >= 10) return { error: "Yesterday's record closed at 10 AM." };
    const target = data.forDay === 'yesterday' ? yesterday : today;
    const { data: chk, error } = await supabase.from('checkins')
      .update({ status: 'breached', breach_explanation: data.explanation.trim(), completion_time: new Date().toISOString() })
      .eq('lane_id', data.laneId).eq('user_id', userId).eq('checkin_date', target).eq('status', 'completed')
      .select('checkin_id').maybeSingle();
    if (error) return { error: error.message };
    if (!chk) return { error: 'No Held record to confess on.' };
    await triggerBreachAlert({ checkinId: chk.checkin_id, laneId: data.laneId, laneTitle: lane.title, userId, late: true });
    return { success: true };
  });

export const skipCheckin = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({ laneId: z.string().uuid(), forDay: z.enum(['today', 'yesterday']).optional() }))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const denied = await requireAccess(supabase as any, userId);
    if (denied) return denied;
    const { data: lane } = await supabase.from('lanes').select('lane_id, title, lane_type, starts_at')
      .eq('lane_id', data.laneId).eq('user_id', userId).eq('status', 'active').single();
    if (!lane) return { error: 'Path not found.' };
    // Flee Paths never rest — there is no Sabbath from fleeing sin.
    if (lane.lane_type === 'avoid') return { error: 'A Flee Path has no Sabbath — every day counts.' };
    const { today, yesterday } = await userDay(supabase, userId);
    // The page says which day it is skipping; default to today. Writing the
    // right date is what makes the 30-minute Undo find the row afterwards.
    const target = data.forDay === 'yesterday' ? yesterday : today;
    if (lane.starts_at && target < lane.starts_at) return { error: 'This Path has not started for that day.' };
    const { error } = await supabase.from('checkins').upsert({
      lane_id: data.laneId, user_id: userId, checkin_date: target,
      status: 'skipped', completion_time: new Date().toISOString(),
    }, { onConflict: 'lane_id,checkin_date' });
    if (error) return { error: error.message };
    await notifyPartnerSkip({ laneId: data.laneId, laneTitle: lane.title, userId });

    return { success: true };
  });

// ===== Partner view =====
export const getPartnerView = createServerFn({ method: 'GET' })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context;
    const { today } = await userDay(supabase, userId);

    // Source of truth is path_watchmen — a second watchman has no lanes.partner_id.
    const myPathIds = await watchedPathIds(userId);
    const { data: lanes } = myPathIds.length
      ? await supabase.from('lanes')
        .select('lane_id, title, description, notes, status, created_at, starts_at, user_id')
        .in('lane_id', myPathIds).order('status').order('created_at', { ascending: false })
      : { data: [] as any[] };

    // My own seat on each path carries the relationship label.
    const { data: mySeats } = myPathIds.length
      ? await supabaseAdmin.from('path_watchmen')
        .select('path_id, relationship').eq('watchman_id', userId).eq('status', 'active')
      : { data: [] as any[] };
    const relByPath = new Map((mySeats ?? []).map((s: any) => [s.path_id, s.relationship]));

    const userIds = [...new Set((lanes ?? []).map((l) => l.user_id))];
    const ownerTimezones = new Map<string, string>();
    const ownerEmails = new Map<string, { email: string; phone: string | null; first_name: string | null; last_name: string | null; avatar_url: string | null }>();
    if (userIds.length) {
      const { data: ps } = await supabaseAdmin.from('profiles').select('user_id, email, phone, first_name, last_name, avatar_url, timezone').in('user_id', userIds);
      for (const p of ps ?? []) ownerTimezones.set(p.user_id, p.timezone || DEFAULT_TZ);
      // Phone numbers go only to a Watchman holding an active seat on an active Path of that member.
      const { data: seatRows } = await supabaseAdmin.from('path_watchmen')
        .select('path_id').eq('watchman_id', userId).eq('status', 'active');
      const seatSet = new Set((seatRows ?? []).map((r: any) => r.path_id));
      const phoneOwners = new Set((lanes ?? [])
        .filter((l: any) => l.status === 'active' && seatSet.has(l.lane_id) && l.user_id !== userId)
        .map((l: any) => l.user_id));
      for (const p of (ps ?? []) as any[]) ownerEmails.set(p.user_id, { email: p.email, phone: phoneOwners.has(p.user_id) ? p.phone : null, first_name: p.first_name, last_name: p.last_name, avatar_url: p.avatar_url ?? null });
    }
    // Owners whose free month lapsed are resting — the watchman sees a quiet
    // label, never anything about money.
    const restingOwners = new Set<string>();
    await Promise.all(
      userIds.map(async (id) => {
        const { data: ok, error } = await supabaseAdmin.rpc('has_access', { _user_id: id });
        if (!error && ok !== true) restingOwners.add(id);
      }),
    );
    const laneIds = (lanes ?? []).map((l) => l.lane_id);
    const { data: todayChks } = laneIds.length
      ? await supabase.from('checkins')
        .select('checkin_id, lane_id, status, breach_explanation, completion_time')
        .in('lane_id', laneIds).eq('checkin_date', today)
      : { data: [] };
    const { data: history } = laneIds.length
      ? await supabase.from('checkins').select('checkin_id, lane_id, checkin_date, status, breach_explanation, completion_time').in('lane_id', laneIds).order('checkin_date', { ascending: false })
      : { data: [] };

    // The most recent breach/silent day per path — what an encouragement answers.
    const latestAlert = new Map<string, { checkin_id: string; checkin_date: string; status: string; label: string }>();
    for (const c of (history ?? []) as any[]) {
      if (latestAlert.has(c.lane_id)) continue;
      if (c.status !== 'breached' && c.status !== 'missed') continue;
      const label = alertContextLabel(c.checkin_date, c.status);
      if (label) latestAlert.set(c.lane_id, { checkin_id: c.checkin_id, checkin_date: c.checkin_date, status: c.status, label });
    }

    const unansweredByPath = new Map<string, { notification_id: string; type: string; message_content: string | null; created_at: string; checkin_id: string | null }[]>();
    let alertCursor: string | null = null;
    if (laneIds.length) for (;;) {
      let query = supabase.from('notifications').select('notification_id, lane_id, type, message_content, created_at, checkin_id')
        .eq('partner_id', userId).in('lane_id', laneIds).in('type', ['missed_checkin', 'breach_report'])
        .is('reached_out_at', null).order('notification_id').limit(100);
      if (alertCursor) query = query.gt('notification_id', alertCursor);
      const { data: page, error } = await query;
      if (error) throw new Error('Unable to load unanswered alerts. Please try again.');
      if (!page?.length) break;
      for (const row of page) {
        const group = unansweredByPath.get(row.lane_id) ?? [];
        group.push(row); unansweredByPath.set(row.lane_id, group);
      }
      alertCursor = page[page.length - 1]!.notification_id;
    }

    for (const group of unansweredByPath.values()) group.sort((a, b) => a.created_at.localeCompare(b.created_at));

    const { data: notifications } = await supabase.from('notifications')
      .select('notification_id, type, status, message_content, sent_at, lane_id, checkin_id')
      .eq('partner_id', userId).in('type', ['missed_checkin', 'breach_report']).order('sent_at', { ascending: false }).limit(20);
    // Late confessions are marked in the stored alert text; the Watch card needs it for today's row too.
    const todayBreachIds = ((todayChks ?? []) as any[]).filter((c) => c.status === 'breached').map((c) => c.checkin_id);
    const { data: lateRows } = todayBreachIds.length
      ? await supabase.from('notifications').select('checkin_id, message_content')
        .eq('partner_id', userId).eq('type', 'breach_report').in('checkin_id', todayBreachIds)
      : { data: [] as any[] };
    const lateCheckinIds = new Set(((lateRows ?? []) as any[])
      .filter((n) => isLateBreachMessage(n.message_content)).map((n) => n.checkin_id));
    const { data: closureRows, error: closureError } = await supabase.from('notifications')
      .select('notification_id, message_content, sent_at, created_at')
      .eq('partner_id', userId).eq('type', 'watchman_removed')
      .is('acknowledged_at', null).order('created_at', { ascending: false });
    if (closureError) throw new Error('Unable to load Watch ended notices. Please try again.');
    const { count: ownLaneCount } = await supabase.from('lanes').select('lane_id', { count: 'exact', head: true })
      .eq('user_id', userId).eq('status', 'active');
    const { count: myEncouragementCount } = await supabase.from('encouragements')
      .select('id', { count: 'exact', head: true }).eq('watchman_id', userId);
    const { data: sentEncouragementRows } = await supabase.from('encouragements')
      .select('id, body, created_at, lane_id, checkin_id')
      .eq('watchman_id', userId).order('created_at', { ascending: false }).limit(5);
    const laneTitles = new Map((lanes ?? []).map((l) => [l.lane_id, l.title]));
    // Alert lines are rebuilt from the CURRENT owner name and path title —
    // stored text froze whatever the name was the day the alert fired.
    const laneOwner = new Map((lanes ?? []).map((l) => [l.lane_id, l.user_id]));
    const alertHistory = (notifications ?? []).map((n: any) => {
      const title = laneTitles.get(n.lane_id);
      const prof = ownerEmails.get(laneOwner.get(n.lane_id) ?? '');
      const who = watchmanAlertName(prof);
      let line: string | null = null;
      if (title && who) {
        if (n.type === 'missed_checkin') line = `${who} has gone silent on "${title}" two days running. Reach out.`;
        else if (n.type === 'breach_report') line = breachAlertCopy(who, title, isLateBreachMessage(n.message_content)).line;
      }
      return { ...n, late: n.type === 'breach_report' && isLateBreachMessage(n.message_content), message_content: line ?? n.message_content };
    });
    const chkById = new Map(((history ?? []) as any[]).map((c) => [c.checkin_id, c]));
    const sentEncouragements = (sentEncouragementRows ?? []).map((e: any) => {
      const c = e.checkin_id ? chkById.get(e.checkin_id) : null;
      return {
        ...e,
        lane_title: laneTitles.get(e.lane_id) ?? 'Path',
        context: c ? alertContextLabel(c.checkin_date, c.status) : null,
      };
    });
    const { data: profile } = await supabase.from('profiles')
      .select('dismissed_watchman_prompt').eq('user_id', userId).maybeSingle();
    return {
      lanes: (lanes ?? []).map((l) => ({
        ...l,
        partner_relationship: relByPath.get(l.lane_id) ?? null,
        today: localDate(ownerTimezones.get(l.user_id) ?? DEFAULT_TZ),
        upcoming: !pathIsDue(l, localDate(ownerTimezones.get(l.user_id) ?? DEFAULT_TZ), ownerTimezones.get(l.user_id) ?? DEFAULT_TZ),
        owner: ownerEmails.get(l.user_id) ?? null,
        latestAlert: latestAlert.get(l.lane_id) ?? null,
        unansweredAlerts: unansweredByPath.get(l.lane_id) ?? [],
        unansweredCheckin: chkById.get((unansweredByPath.get(l.lane_id) ?? []).map((a: any) => a.checkin_id).find(Boolean)) ?? null,
        resting: restingOwners.has(l.user_id),
      })),
      todayCheckins: ((todayChks ?? []) as any[]).map((c) => ({ ...c, late: lateCheckinIds.has(c.checkin_id) })), history: history ?? [],
      notifications: alertHistory,
      closureNotices: (closureRows ?? []).map((n) => ({ ...n, ...removalNotice(n.message_content) })),
      showNudge: (ownLaneCount ?? 0) === 0,
      myActiveLaneCount: ownLaneCount ?? 0,
      myEncouragementCount: myEncouragementCount ?? 0,
      sentEncouragements,
      dismissedWatchmanPrompt: !!profile?.dismissed_watchman_prompt,
    };
  });

export const sendEncouragement = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({
    laneId: z.string().uuid(),
    body: z.string().min(1).max(280),
    checkinId: z.string().uuid().optional().nullable(),
  }))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    if (!(await isActiveWatchman(data.laneId, userId))) {
      return { error: 'You are not an active watchman on this path.' };
    }
    const { data: lane } = await supabaseAdmin.from('lanes')
      .select('lane_id, user_id, title, status')
      .eq('lane_id', data.laneId).maybeSingle();
    if (!lane || lane.status !== 'active') return { error: 'You are not an active watchman on this path.' };

    // Only accept an alert reference that really belongs to this path.
    let checkinId: string | null = null;
    if (data.checkinId) {
      const { data: c } = await supabaseAdmin.from('checkins')
        .select('checkin_id').eq('checkin_id', data.checkinId).eq('lane_id', data.laneId).maybeSingle();
      checkinId = c?.checkin_id ?? null;
    }

    const body = data.body.trim();
    const { error } = await supabase.from('encouragements').insert({
      watchman_id: userId, lane_id: data.laneId, owner_id: lane.user_id, body, checkin_id: checkinId,
    });
    if (error) return { error: error.message };
    // Mirror to notifications so the owner sees it in-app.
    await supabaseAdmin.from('notifications').insert({
      lane_id: data.laneId, partner_id: lane.user_id, type: 'encouragement',
      status: 'sent', message_content: body, sent_at: new Date().toISOString(),
    });
    try {
      await sendPushToUser(lane.user_id, {
        title: `Encouragement — ${lane.title}`,
        body,
        url: `/paths/${data.laneId}`,
      });
    } catch {}
    return { success: true };
  });


// ===== Settings =====
export const getSettings = createServerFn({ method: 'GET' })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context;
    const { data: profile } = await supabase.from('profiles')
      .select('email, first_name, last_name, phone, timezone, timezone_auto, bedtime, gender, deletion_requested_at, deletion_reason, avatar_url').eq('user_id', userId).single();
    const { data: archived } = await supabase.from('lanes')
      .select('lane_id, title, created_at, ends_at').eq('user_id', userId).eq('status', 'archived').order('created_at', { ascending: false });
    return { profile: profile ?? null, archivedLanes: archived ?? [] };
  });

// ===== VAPID public key for client =====
export const getVapidPublicKey = createServerFn({ method: 'GET' }).handler(async () => {
  return { key: process.env.VAPID_PUBLIC_KEY || '' };
});

// ===== Admin =====
async function assertAdmin(userId: string) {
  const { data } = await supabaseAdmin.from('user_roles').select('role').eq('user_id', userId).eq('role', 'admin').maybeSingle();
  if (!data) throw new Error('Forbidden');
}

export const getAdminOverview = createServerFn({ method: 'GET' })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertAdmin(context.userId);
    const today = localDate(DEFAULT_TZ);
    let weekAgoStr = today;
    for (let i = 0; i < 7; i++) weekAgoStr = prevDay(weekAgoStr);
    const [users, lanes, doneT, missT, brT, failed, newWeek] = await Promise.all([
      supabaseAdmin.from('profiles').select('*', { count: 'exact', head: true }).eq('status', 'active'),
      supabaseAdmin.from('lanes').select('*', { count: 'exact', head: true }).eq('status', 'active'),
      supabaseAdmin.from('checkins').select('*', { count: 'exact', head: true }).eq('checkin_date', today).eq('status', 'completed'),
      supabaseAdmin.from('checkins').select('*', { count: 'exact', head: true }).eq('checkin_date', today).eq('status', 'missed'),
      supabaseAdmin.from('checkins').select('*', { count: 'exact', head: true }).eq('checkin_date', today).eq('status', 'breached'),
      supabaseAdmin.from('notifications').select('*', { count: 'exact', head: true }).eq('status', 'failed'),
      supabaseAdmin.from('profiles').select('*', { count: 'exact', head: true }).gte('created_at', weekAgoStr),
    ]);
    return {
      totalUsers: users.count ?? 0, activeLanes: lanes.count ?? 0,
      todayCheckins: doneT.count ?? 0, todayMissed: missT.count ?? 0, todayBreaches: brT.count ?? 0,
      failedNotifs: failed.count ?? 0, newUsersWeek: newWeek.count ?? 0,
    };
  });

export const getAdminUsers = createServerFn({ method: 'GET' })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertAdmin(context.userId);
    const { data } = await supabaseAdmin.from('profiles')
      .select('user_id, email, status, created_at, last_active, timezone')
      .order('created_at', { ascending: false });
    return { users: data ?? [] };
  });

export const setUserStatus = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({ user_id: z.string().uuid(), status: z.enum(['active', 'suspended']) }))
  .handler(async ({ data, context }) => {
    await assertAdmin(context.userId);
    await supabaseAdmin.from('profiles').update({ status: data.status }).eq('user_id', data.user_id);
    return { ok: true };
  });

export const isAdmin = createServerFn({ method: 'GET' })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data } = await supabaseAdmin.from('user_roles').select('role').eq('user_id', context.userId).eq('role', 'admin').maybeSingle();
    return { admin: !!data };
  });

export const markEncouragementsRead = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({ ids: z.array(z.string().uuid()).max(20) }))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    if (!data.ids.length) return { success: true };
    await supabase.from('encouragements')
      .update({ read_at: new Date().toISOString() })
      .in('id', data.ids).eq('owner_id', userId).is('read_at', null);
    return { success: true };
  });

export const setEncouragementVisibility = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({ id: z.string().uuid(), hidden: z.boolean() }))
  .handler(async ({ data, context }) => {
    const { data: row, error } = await context.supabase.from('encouragements')
      .update({ hidden_at: data.hidden ? new Date().toISOString() : null })
      .eq('id', data.id).eq('owner_id', context.userId).select('id').maybeSingle();
    if (error || !row) throw new Error("Couldn't update this encouragement. Please try again.");
    return { success: true };
  });

// Acknowledgment changes only the caller's removal notice, not delivery state.
export const acknowledgeWatchmanRemoval = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({ notificationId: z.string().uuid() }))
  .handler(async ({ data, context }) => {
    const { error } = await context.supabase.from('notifications')
      .update({ acknowledged_at: new Date().toISOString() })
      .eq('notification_id', data.notificationId).eq('partner_id', context.userId)
      .eq('type', 'watchman_removed').is('acknowledged_at', null);
    if (error) throw new Error("Couldn't dismiss this notice. Please try again.");
    return { success: true };
  });
