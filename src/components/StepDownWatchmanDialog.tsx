import { useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { removalReasonSchema, MIN_REMOVAL_REASON } from '@/lib/watchman-removal';

export function StepDownWatchmanDialog({ title, onClose, onConfirm }: { title: string; onClose: () => void; onConfirm: (reason: string) => Promise<void> }) {
  const [reason, setReason] = useState('');
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const inFlight = useRef(false);
  const cancel = useRef<HTMLButtonElement>(null);
  const valid = removalReasonSchema.safeParse(reason).success;
  async function submit() {
    if (!valid || inFlight.current) return;
    if (!confirming) { setConfirming(true); return; }
    inFlight.current = true; setBusy(true); setError('');
    try { await onConfirm(removalReasonSchema.parse(reason)); onClose(); }
    catch (e) { setError(e instanceof Error ? e.message : "Couldn't step down. Try again."); setConfirming(false); }
    finally { inFlight.current = false; setBusy(false); }
  }
  return <Dialog open onOpenChange={(open) => { if (!open && !inFlight.current) onClose(); }}>
    <DialogContent className="kp-removal-dialog w-[calc(100%-2rem)] max-w-md rounded-lg border-primary/30 bg-card max-h-[90dvh] overflow-y-auto"
      onOpenAutoFocus={(e) => { e.preventDefault(); cancel.current?.focus({ preventScroll: true }); }}
      onEscapeKeyDown={(e) => { if (inFlight.current) e.preventDefault(); }} onInteractOutside={(e) => { if (inFlight.current) e.preventDefault(); }}>
      <DialogTitle className="pr-6">Step down from {title}?</DialogTitle>
      <DialogDescription>They will see your reason. Their Path and history stay intact; your access and alerts for this Path end.</DialogDescription>
      <div>
        <label htmlFor="step-down-reason" className="block text-xs font-semibold text-primary mb-2">Your reason</label>
        <textarea id="step-down-reason" value={reason} disabled={busy} maxLength={500} rows={3} aria-describedby="step-down-guidance"
          onChange={(e) => { setReason(e.target.value); setConfirming(false); setError(''); }}
          className="w-full rounded-md border border-border bg-muted p-3 text-base text-foreground resize-none" />
        <p id="step-down-guidance" className="text-xs text-muted-foreground mt-2">{valid ? 'Your reason will be shared exactly as written.' : `${reason.trim().length} / ${MIN_REMOVAL_REASON} characters minimum`}</p>
      </div>
      {confirming && <p className="text-sm text-parchment">Confirm that you are ending this assignment.</p>}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <div className="grid grid-cols-2 gap-2">
        <Button ref={cancel} variant="secondary" className="min-h-12 h-auto whitespace-normal" disabled={busy} onClick={onClose}>Keep watching</Button>
        <Button variant={confirming ? 'destructive' : 'outline'} className="min-h-12 h-auto whitespace-normal" disabled={!valid || busy} onClick={submit}>{busy ? 'Stepping down…' : confirming ? 'Confirm step down' : 'Step down'}</Button>
      </div>
    </DialogContent>
  </Dialog>;
}
