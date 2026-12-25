import { createFileRoute } from '@tanstack/react-router';
import { authenticateCronRequest } from '@/integrations/supabase/cron-auth';
import { followUpWatchmanAlerts } from '@/lib/watchman-response.server';

export const Route = createFileRoute('/api/public/hooks/watchman-response')({
  server: { handlers: { POST: async ({ request }) => {
    const denied = await authenticateCronRequest(request);
    if (denied) return denied;
    const result = await followUpWatchmanAlerts();
    return Response.json({ ok: true, ...result });
  } } },
});
