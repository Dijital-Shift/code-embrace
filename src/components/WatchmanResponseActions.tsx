import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { StepDownWatchmanDialog } from './StepDownWatchmanDialog';
import { confirmWatchmanContact, stepDownWatchman } from '@/lib/watchman-response.functions';

export function WatchmanResponseActions({ laneId, title, alerts, disabled = false }: {
  laneId: string; title: string; alerts: { notification_id: string; type: string; created_at: string }[]; disabled?: boolean;
}) {
  const [leaving, setLeaving] = useState(false);
  const contactFn = useServerFn(confirmWatchmanContact);
  const leaveFn = useServerFn(stepDownWatchman);
  const qc = useQueryClient();
  const refresh = () => { for (const key of ['partner', 'dashboard', 'lanes', 'settings', 'watchman-owner-notices']) void qc.invalidateQueries({ queryKey: [key] }); };
  const contact = useMutation({ mutationFn: (notificationId: string) => contactFn({ data: { notificationId } }), onSuccess: refresh, onError: (e) => toast.error(e.message) });
  const leave = useMutation({ mutationFn: (reason: string) => leaveFn({ data: { laneId, reason, confirmed: true } }), onSuccess: refresh });
  return <div className="mt-4 border-t border-border pt-4">
    {alerts.length > 0 && <>
      <p className="text-xs text-stone mb-2">After calling, texting, or speaking to them, confirm your contact attempt. Their reply and the outcome remain separate.</p>
      <div className="flex flex-col gap-2">
        {alerts.map((alert) => <div key={alert.notification_id} className="flex items-center justify-between gap-3">
          <p className="text-xs text-parchment">{alert.type === 'breach_report' ? 'Breach' : 'Silence'} · {new Date(alert.created_at).toLocaleDateString()}</p>
          <Button variant="pathEdit" size="sm" disabled={disabled || contact.isPending || leave.isPending} onClick={() => contact.mutate(alert.notification_id)}>I reached out</Button>
        </div>)}
      </div>
    </>}
    <Button variant="ghost" size="sm" className="text-stone mt-3" disabled={disabled || contact.isPending || leave.isPending} onClick={() => setLeaving(true)}>Step down from this Path</Button>
    {leaving && <StepDownWatchmanDialog title={title} onClose={() => setLeaving(false)} onConfirm={async (reason) => { await leave.mutateAsync(reason); toast.success('You stepped down. Your reason is saved for them.'); }} />}
  </div>;
}
