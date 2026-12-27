import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { StepDownWatchmanDialog } from './StepDownWatchmanDialog';
import { confirmWatchmanContact, stepDownWatchman } from '@/lib/watchman-response.functions';
import { confirmDisplayedAlerts } from '@/lib/watch-week';

export function WatchmanResponseActions({ laneId, title, alerts, disabled = false }: {
  laneId: string; title: string; alerts: { notification_id: string; type: string; created_at: string }[]; disabled?: boolean;
}) {
  const [leaving, setLeaving] = useState(false);
  const contactFn = useServerFn(confirmWatchmanContact);
  const leaveFn = useServerFn(stepDownWatchman);
  const qc = useQueryClient();
  const refresh = () => { for (const key of ['partner', 'dashboard', 'lanes', 'settings', 'watchman-owner-notices']) void qc.invalidateQueries({ queryKey: [key] }); };
  const contact = useMutation({ mutationFn: () => confirmDisplayedAlerts(alerts, (notificationId) => contactFn({ data: { notificationId } })), onSuccess: () => { refresh(); toast.success('Contact attempt saved.'); }, onError: (e) => { refresh(); toast.error(e.message); } });
  const leave = useMutation({ mutationFn: (reason: string) => leaveFn({ data: { laneId, reason, confirmed: true } }), onSuccess: refresh });
  return <div className="mt-4 border-t border-border pt-4">
    {alerts.length > 0 && <>
      <div className="flex items-center justify-between gap-3">
        <p className="text-xs text-parchment">{alerts.some((alert) => alert.type === 'breach_report') ? 'Breach' : 'Silence'} · Awaiting contact</p>
        <Button variant="pathEdit" size="sm" disabled={disabled || contact.isPending || leave.isPending} onClick={() => contact.mutate()}>{contact.isPending ? 'Saving…' : 'I reached out'}</Button>
      </div>
      <p className="text-xs text-stone mt-2">Confirm after calling, texting, or speaking to them. Covers the open alerts on this Path.</p>
    </>}
    <Button variant="ghost" size="sm" className="text-stone mt-3" disabled={disabled || contact.isPending || leave.isPending} onClick={() => setLeaving(true)}>Step down from this Path</Button>
    {leaving && <StepDownWatchmanDialog title={title} onClose={() => setLeaving(false)} onConfirm={async (reason) => { await leave.mutateAsync(reason); toast.success('You stepped down. Your reason is saved for them.'); }} />}
  </div>;
}
