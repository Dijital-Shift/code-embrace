import { Link } from '@tanstack/react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { X } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from './ui/button';
import { getWatchmanOwnerNotices, dismissWatchmanOwnerNotice } from '@/lib/watchman-response.functions';

export function WatchmanOwnerNotices() {
  const get = useServerFn(getWatchmanOwnerNotices);
  const dismiss = useServerFn(dismissWatchmanOwnerNotice);
  const qc = useQueryClient();
  const { data } = useQuery({ queryKey: ['watchman-owner-notices'], queryFn: () => get(), staleTime: 45000 });
  const mut = useMutation({ mutationFn: (notificationId: string) => dismiss({ data: { notificationId } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['watchman-owner-notices'] }), onError: (e) => toast.error(e.message) });
  return <>{(data ?? []).map((notice) => <article key={notice.notification_id} className="relative mb-4 kp-card border-primary/40 p-4">
    <Button variant="ghost" className="absolute top-1 right-1 size-11 p-0 text-stone" aria-label="Dismiss Watchman notice" disabled={mut.isPending} onClick={() => mut.mutate(notice.notification_id)}><X className="size-4" /></Button>
    <p className="text-xs font-semibold text-primary pr-10 mb-2">{notice.type === 'watchman_stepped_down' ? 'Watchman stepped down' : notice.type === 'watchman_unreachable' ? 'Alert could not be delivered' : 'Response still unconfirmed'}</p>
    <p className="text-sm text-parchment leading-relaxed pr-6">{notice.message}</p>
    {notice.reason && <div className="mt-3 border-l-2 border-primary/40 pl-3"><p className="text-xs text-stone mb-1">Their reason</p><p className="text-sm text-parchment whitespace-pre-wrap break-words">{notice.reason}</p></div>}
    <div className="flex flex-wrap gap-x-5 gap-y-2 mt-3 text-sm">
      {notice.type !== 'watchman_stepped_down' && <Link to="/paths/$id" params={{ id: notice.lane_id }} search={{ newlyCreated: false }} hash="watchmen" className="text-stone underline underline-offset-4">Review or remove Watchman</Link>}
      <Link to="/paths/$id" params={{ id: notice.lane_id }} search={{ newlyCreated: false }} hash="watchmen" className="text-primary underline underline-offset-4">Invite someone else</Link>
    </div>
  </article>)}</>;
}
