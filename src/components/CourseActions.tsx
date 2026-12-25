import { useRef, useState } from 'react';
import { useNavigate } from '@tanstack/react-router';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { toast } from 'sonner';
import { Button } from './ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from './ui/dialog';
import { DateField } from './ScriptureFields';
import { extendCompletedLane, updateLaneStatus } from '@/lib/api.functions';
import { courseExtensionDate, validExtension } from '@/lib/path-endlock';

export function CourseActions({ laneId, title, status, today, leaveAfterArchive = false }: {
  laneId: string; title: string; status: string; today: string; leaveAfterArchive?: boolean;
}) {
  const [action, setAction] = useState<'extend' | 'archive' | null>(null);
  const [duration, setDuration] = useState<'30' | '60' | 'custom' | 'open'>('30');
  const [custom, setCustom] = useState('');
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState('');
  const inFlight = useRef(false);
  const extend = useServerFn(extendCompletedLane);
  const archive = useServerFn(updateLaneStatus);
  const qc = useQueryClient();
  const navigate = useNavigate();
  const end = duration === 'open' ? null : duration === 'custom' ? custom : courseExtensionDate(today, duration === '30' ? 30 : 60);
  const valid = duration !== 'custom' || (!!custom && validExtension(custom, today));
  const mut = useMutation({ mutationFn: async () => {
    const result = action === 'extend' ? await extend({ data: { id: laneId, ends_at: end, confirmed: true } })
      : await archive({ data: { id: laneId, status: 'archived', reason: 'Course completed', confirmed: true } });
    if ('error' in result && result.error) throw new Error(result.error);
  } });
  function open(next: 'extend' | 'archive') { setAction(next); setConfirming(false); setError(''); }
  function close() { if (!inFlight.current) setAction(null); }
  async function submit() {
    if (inFlight.current || (action === 'extend' && !valid)) return;
    if (!confirming) { setConfirming(true); return; }
    inFlight.current = true; setError('');
    try {
      await mut.mutateAsync();
      for (const key of ['dashboard', 'lanes', 'checkin', 'settings', 'partner']) void qc.invalidateQueries({ queryKey: [key] });
      void qc.invalidateQueries({ queryKey: ['lane', laneId] });
      toast.success(action === 'extend' ? 'Course extended.' : 'Path archived. Your history is in Settings.');
      setAction(null);
      if (action === 'archive' && leaveAfterArchive) await navigate({ to: '/paths' });
    } catch (e) { setError(e instanceof Error ? e.message : 'Please try again.'); setConfirming(false); }
    finally { inFlight.current = false; }
  }
  return <div className="mt-3">
    <div className="flex flex-wrap gap-2">
      <Button variant="pathEdit" size="sm" onClick={() => open('extend')}>Extend course</Button>
      {status !== 'archived' && <Button variant="pathArchive" size="sm" onClick={() => open('archive')}>Archive completed Path</Button>}
    </div>
    {action && <Dialog open onOpenChange={(v) => { if (!v) close(); }}>
      <DialogContent className="kp-removal-dialog w-[calc(100%-2rem)] max-w-md rounded-lg border-primary/30 bg-card max-h-[90dvh] overflow-y-auto"
        onEscapeKeyDown={(e) => { if (inFlight.current) e.preventDefault(); }} onInteractOutside={(e) => { if (inFlight.current) e.preventDefault(); }}>
        <DialogTitle className="pr-6">{action === 'extend' ? 'Extend' : 'Archive'} {title}?</DialogTitle>
        <DialogDescription>{action === 'extend' ? 'Your history and assigned Watchmen stay with this Path. Confirm the new end date before it locks.' : 'This Path leaves daily Check-In. Its history stays in Settings → Archived paths.'}</DialogDescription>
        {action === 'extend' && !confirming && <>
          <div className="grid grid-cols-2 gap-2" role="group" aria-label="Extension length">
            {([['30','30 days'],['60','60 days'],['custom','Choose a date'],['open','No end date']] as const).map(([value,label]) => <Button key={value} variant={duration === value ? 'pathEdit' : 'outline'} aria-pressed={duration === value} onClick={() => { setDuration(value); setConfirming(false); }}>{label}</Button>)}
          </div>
          {duration === 'custom' && <DateField value={custom} onChange={setCustom} min={new Date(Date.parse(today+'T12:00:00Z')+86400000).toISOString().slice(0,10)} />}
        </>}
        {action === 'extend' && <p className="text-sm text-parchment">{end ? `New end date: ${end}` : 'This Path will continue with no end date.'}</p>}
        {confirming && <p className="text-sm text-primary">{action === 'extend' ? 'Confirm this extension.' : 'Confirm that you want to archive this Path.'}</p>}
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <div className="grid grid-cols-2 gap-2">
          <Button variant="secondary" disabled={mut.isPending} onClick={close}>Cancel</Button>
          <Button variant={action === 'archive' && confirming ? 'pathArchive' : 'pathEdit'} disabled={mut.isPending || (action === 'extend' && !valid)} onClick={submit}>{mut.isPending ? 'Saving…' : confirming ? action === 'extend' ? 'Confirm extension' : 'Confirm archive' : 'Continue'}</Button>
        </div>
      </DialogContent>
    </Dialog>}
  </div>;
}
