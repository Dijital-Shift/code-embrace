import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { removalReasonSchema } from './watchman-removal';
import { OWNER_NOTICE_TYPES, ownerNoticeParts } from './watchman-response';

export const confirmWatchmanContact = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({ notificationId: z.string().uuid() }))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
    const { data: alert, error } = await context.supabase.from('notifications').select('lane_id, type').eq('notification_id', data.notificationId).eq('partner_id', context.userId).maybeSingle();
    if (error || !alert || !['breach_report', 'missed_checkin'].includes(alert.type)) throw new Error('Alert not found.');
    const { data: seat } = await supabaseAdmin.from('path_watchmen').select('id').eq('path_id', alert.lane_id).eq('watchman_id', context.userId).eq('status', 'active').maybeSingle();
    if (!seat) throw new Error('You are no longer watching this Path.');
    const { error: updateError } = await supabaseAdmin.from('notifications').update({ reached_out_at: new Date().toISOString() })
      .eq('notification_id', data.notificationId).eq('partner_id', context.userId).is('reached_out_at', null);
    if (updateError) throw new Error("Couldn't confirm your contact attempt. Try again.");
    return { success: true };
  });

export const stepDownWatchman = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({ laneId: z.string().uuid(), reason: removalReasonSchema, confirmed: z.literal(true) }))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
    const { data: noticeId, error } = await supabaseAdmin.rpc('step_down_watchman', { _watchman_id: context.userId, _path_id: data.laneId, _reason: data.reason });
    if (error) throw new Error("Couldn't step down. Your assignment is unchanged; refresh and try again.");
    const { data: notice } = await supabaseAdmin.from('notifications').select('partner_id, message_content').eq('notification_id', noticeId).single();
    if (notice) {
      const { pushSafely } = await import('./watchman-response.server');
      await pushSafely(notice.partner_id, { title: 'Watchman stepped down', body: ownerNoticeParts(notice.message_content).message, url: '/dashboard' });
    }
    return { success: true };
  });

export const getWatchmanOwnerNotices = createServerFn({ method: 'GET' })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data, error } = await context.supabase.from('notifications')
      .select('notification_id, lane_id, type, message_content, created_at')
      .eq('partner_id', context.userId).in('type', [...OWNER_NOTICE_TYPES]).is('acknowledged_at', null)
      .order('created_at', { ascending: false }).limit(50);
    if (error) throw new Error("Couldn't load your Watchman notices.");
    return (data ?? []).map((n) => ({ ...n, ...ownerNoticeParts(n.message_content) }));
  });

export const dismissWatchmanOwnerNotice = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({ notificationId: z.string().uuid() }))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
    const { error } = await supabaseAdmin.from('notifications').update({ acknowledged_at: new Date().toISOString() })
      .eq('notification_id', data.notificationId).eq('partner_id', context.userId).in('type', [...OWNER_NOTICE_TYPES]);
    if (error) throw new Error("Couldn't dismiss this notice. Try again.");
    return { success: true };
  });
