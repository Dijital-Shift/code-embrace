import { createFileRoute, Link, useBlocker } from "@tanstack/react-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useId, useRef, useState } from "react";
import { isEncouragementPending, scheduleEncouragementSend } from "@/lib/encouragement-send";
import { Undo2, Send, Phone, MessageSquare, ChevronUp, ChevronDown, ShieldAlert } from "lucide-react";
import { contactHaptic, revealWatchmanAlert, silenceIncidentRange, watchmanAlertName } from "@/lib/watchman-alert";
import { getPartnerView, sendEncouragement, dismissWatchmanPrompt, acknowledgeWatchmanRemoval } from "@/lib/api.functions";
import { AppLayout } from "@/components/AppLayout";
import { WatchmanResponseActions } from "@/components/WatchmanResponseActions";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { statusLabel } from "@/lib/status";
import { WatchmanPushPrompt } from "@/components/WatchmanPushPrompt";
import { ClaimInviteCard } from "@/components/ClaimInviteCard";
import { WatchRequests } from "@/components/WatchRequests";
import { RoleBriefing } from "@/components/RoleBriefing";
import { partnerOptions } from "@/lib/app-page-queries";
import { useAuth } from "@/lib/auth";
import { EMPTY_RESTING_MEMORY, dismissReturned, nextRestingMemory, parseRestingMemory, type RestingMemory } from "@/lib/resting-watch";


export const Route = createFileRoute("/partner")({
  validateSearch: (search: Record<string, unknown>): { alerts?: boolean } =>
    search["alerts"] === true ? { alerts: true } : {},
  head: () => ({ meta: [
    { title: "Watchman — Kingdom Protocol" },
    { name: "description", content: "Review your Watchman assignments and accountability alerts." },
    { property: "og:title", content: "Watchman — Kingdom Protocol" },
    { property: "og:description", content: "Review your Watchman assignments and accountability alerts." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
  ] }),
  component: () => <AppLayout><Partner /></AppLayout>,
});

function Partner() {
  const { alerts } = Route.useSearch();
  const fn = useServerFn(getPartnerView);
  const sendFn = useServerFn(sendEncouragement);
  const dismissFn = useServerFn(dismissWatchmanPrompt);
  const acknowledgeFn = useServerFn(acknowledgeWatchmanRemoval);
  const qc = useQueryClient();
  const { data, isLoading } = useQuery(partnerOptions(fn));
  

  const dismissMut = useMutation({
    mutationFn: () => dismissFn(),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["partner"] }),
  });

  const acknowledgeMut = useMutation({
    mutationFn: (notificationId: string) => acknowledgeFn({ data: { notificationId } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["partner"] }),
    onError: (e) => toast.error(e.message),
  });

  // Resting Paths stay off the daily roster; this device remembers them so a return is announced once.
  const { user } = useAuth();
  const memoryKey = user ? `kp:resting-watch:${user.id}` : null;
  const [memory, setMemory] = useState<RestingMemory>(EMPTY_RESTING_MEMORY);
  const [showResting, setShowResting] = useState(false);
  const saveMemory = (next: RestingMemory) => {
    setMemory(next);
    if (memoryKey) { try { localStorage.setItem(memoryKey, JSON.stringify(next)); } catch {} }
  };
  const laneSignature = (data?.lanes ?? []).map((l) => `${l.lane_id}:${l.status}:${l.resting ? 1 : 0}`).join("|");
  useEffect(() => {
    if (!memoryKey || !data) return;
    let stored = EMPTY_RESTING_MEMORY;
    try { stored = parseRestingMemory(localStorage.getItem(memoryKey)); } catch {}
    const next = nextRestingMemory(stored, data.lanes);
    setMemory(next);
    try { localStorage.setItem(memoryKey, JSON.stringify(next)); } catch {}
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [memoryKey, laneSignature]);

  if (isLoading) return <p className="text-[#9e968a]">Loading…</p>;
  const lanes = data?.lanes ?? [];
  const todayCheckins = data?.todayCheckins ?? [];
  const notifications = data?.notifications ?? [];
  const today = new Map(todayCheckins.map((c) => [c.lane_id, c]));
  const active = lanes.filter((l) => l.status === "active");
  const inactive = lanes.filter((l) => l.status !== "active");
  const statusColor: Record<string, string> = { completed: "#4ade80", breached: "#f87171", missed: "#f59e0b", pending: "#333", skipped: "#c9a84c" };

  // A watchman can hold several paths. Only the ones actually asking for a
  // response open by default; the rest stay one quiet line each.
  const needsYou = active.filter((l) => {
    if (l.resting) return false;
    return (l.unansweredAlerts ?? []).length > 0;
  });
  const resting = active.filter((l) => l.resting);
  const quiet = active.filter((l) => !needsYou.includes(l) && !l.resting);
  const returned = active.filter((l) => !l.resting && memory.returned.includes(l.lane_id));

  const showMicroPrompt =
    (data?.myEncouragementCount ?? 0) >= 1 &&
    (data?.myActiveLaneCount ?? 0) === 0 &&
    !data?.dismissedWatchmanPrompt;

  return (
    <div>
      {/* A named request is the one thing waiting on this Watchman; it leads the page. */}
      <WatchRequests />
      <RoleBriefing role="watchman" />
      {(data?.closureNotices ?? []).map((notice) => (
        <article key={notice.notification_id} className="mb-6 rounded-lg border border-primary/40 bg-card p-5">
          <p className="text-xs uppercase font-semibold text-primary mb-2">Watch ended</p>
          <p className="text-sm text-foreground leading-relaxed break-words">{notice.message}</p>
          {notice.reason && <div className="mt-4 border-l-2 border-primary/40 pl-3">
            <p className="text-xs text-muted-foreground mb-1">Their reason</p>
            <p className="text-sm text-foreground whitespace-pre-wrap break-words">{notice.reason}</p>
          </div>}
          <Button variant="outline" size="sm" className="mt-4" disabled={acknowledgeMut.isPending}
            onClick={() => acknowledgeMut.mutate(notice.notification_id)}>
            {acknowledgeMut.isPending && acknowledgeMut.variables === notice.notification_id ? 'Dismissing…' : 'Understood'}
          </Button>
        </article>
      ))}
      {returned.map((lane) => (
        <article key={lane.lane_id} className="mb-6 rounded-lg border border-primary/40 bg-card p-5">
          <p className="text-xs uppercase font-semibold text-primary mb-2">Back on the wall</p>
          <p className="text-sm text-foreground leading-relaxed break-words">
            <span className="font-semibold">{watchmanAlertName(lane.owner)}</span> has picked <span className="font-semibold">{lane.title}</span> back up. Your watch is live again.
          </p>
          <Button variant="outline" size="sm" className="mt-4" onClick={() => saveMemory(dismissReturned(memory, lane.lane_id))}>Understood</Button>
        </article>
      ))}
      <WatchmanPushPrompt presentation={alerts ? "setup" : "daily"} />

      <div className="mb-8">
        <div className="flex justify-between items-start">
          <div><p className="text-[0.65rem] uppercase tracking-[0.28em] text-[#c2af80] mb-2">The Watch</p><h2 className="text-3xl tracking-wide text-[#f3e6c4] mb-2" style={{ fontFamily: "Cinzel, serif" }}>Your Assignments</h2></div>
        </div>
        <p className="text-[#a8a094] text-sm">Alerts stay here until you confirm reaching out. Call, text, or speak to them, then tap I reached out.</p>
        {lanes.length > 0 && (
          <p className="text-[0.7rem] text-[#c9a84c] mt-2">Tap a path to send encouragement.</p>
        )}
      </div>

      <ClaimInviteCard />

      {showMicroPrompt && (
        <div className="p-5 rounded-xl border border-[#c9a84c]/50 mb-6" style={{ background: "linear-gradient(135deg, #1a1408 0%, #0a0800 100%)" }}>
          <p className="font-semibold mb-1 text-[#c9a84c]">You just held someone up.</p>
          <p className="text-xs text-[#c2af80] mb-3">The watch goes both ways — start your own path when you're ready.</p>
          <div className="flex gap-2">
            <Link to="/paths/new" className="inline-block px-4 py-2 bg-[#c9a84c] text-black rounded-md text-xs font-bold">Start a path</Link>
            <button onClick={() => dismissMut.mutate()} className="text-xs text-[#a8a094] px-3 py-2">Not now</button>
          </div>
        </div>
      )}

      {active.length > 0 && !showMicroPrompt && (data?.myActiveLaneCount ?? 0) === 0 && (
        <div className="p-5 rounded-xl border border-[#2a2000] mb-8" style={{ background: "#0a0800" }}>
          <p className="font-semibold mb-1 text-[#c9a84c]">You're holding someone up. Who's holding you?</p>
          <p className="text-xs text-[#a8a094] mb-3">The watch goes both ways. Start your own path when you're ready — no rush.</p>
          <Link to="/paths/new" className="inline-block px-5 py-2 bg-[#c9a84c] text-black rounded-md text-xs font-bold">Start a path of your own</Link>
        </div>
      )}

      {lanes.length === 0 && (
        <div className="text-center pt-12">
          <p className="text-[#9e968a] text-sm mb-4">No paths assigned to you yet.</p>
          <Link to="/paths/new" className="inline-block px-5 py-2 bg-[#c9a84c] text-black rounded-md text-xs font-bold">Set up your own</Link>
        </div>
      )}

      {needsYou.length > 0 && (
        <section className="mb-10">
          <p className="text-[0.65rem] text-[#f87171] uppercase tracking-[0.22em] mb-3 font-semibold pb-2 border-b border-[#f87171]/20">Needs you ({needsYou.length})</p>
          <div className="flex flex-col gap-3">
            {needsYou.map((lane) => (
              <AssignmentCard
                key={lane.lane_id} lane={lane} checkin={today.get(lane.lane_id)} statusColor={statusColor}
                defaultOpen sendFn={sendFn} onSent={() => qc.invalidateQueries({ queryKey: ["partner"] })}
              />
            ))}
          </div>
        </section>
      )}

      {quiet.length > 0 && (
        <section className="mb-10">
          <p className="text-[0.65rem] text-[#c9a84c] uppercase tracking-[0.22em] mb-3 font-semibold pb-2 border-b border-[#c9a84c]/20">Other Paths ({quiet.length})</p>
          <div className="flex flex-col gap-1.5">
            {quiet.map((lane) => (
              <AssignmentCard
                key={lane.lane_id} lane={lane} checkin={today.get(lane.lane_id)} statusColor={statusColor}
                sendFn={sendFn} onSent={() => qc.invalidateQueries({ queryKey: ["partner"] })}
              />
            ))}
          </div>
        </section>
      )}

      {inactive.length > 0 && (
        <section className="mb-10">
          <p className="text-[0.65rem] text-[#a8a094] uppercase tracking-wider mb-3 font-semibold">Inactive</p>
          <div className="flex flex-col gap-3">
            {inactive.map((lane) => (
              <div key={lane.lane_id} className="p-4 rounded-lg border border-[#1a1a1a] opacity-60" style={{ background: "#0d0d0d" }}>
                <div className="flex justify-between items-center gap-3">
                  <p className="font-semibold text-sm truncate">{lane.title}</p>
                  <span className="text-[0.6rem] uppercase tracking-wider px-2 py-0.5 rounded border border-[#2a2518] text-[#948d80] shrink-0">{lane.status === "archived" ? "Archived" : "Paused"}</span>
                </div>
                <p className="text-xs text-muted-foreground">{watchmanAlertName(lane.owner)}</p>
                <WatchmanResponseActions laneId={lane.lane_id} title={lane.title} alerts={[]} />
              </div>
            ))}
          </div>
        </section>
      )}

      {(data?.sentEncouragements ?? []).length > 0 && (
        <section className="mb-10">
          <p className="text-[0.65rem] text-[#a8a094] uppercase tracking-wider mb-3 font-semibold">Recent encouragements sent</p>
          <div className="flex flex-col gap-3">
            {(data?.sentEncouragements ?? []).slice(0, 3).map((e: any) => (
              <div key={e.id} className="p-4 rounded-lg border border-[#2a2518]" style={{ background: "#161210" }}>
                <div className="flex justify-between items-center mb-1.5 gap-3">
                  <span className="text-xs font-semibold text-[#c9a84c] truncate">{e.lane_title}</span>
                  <span className="text-[0.7rem] text-[#a8a094] shrink-0">
                    {new Date(e.created_at).toLocaleDateString("en-US", { month: "short", day: "numeric" })}
                  </span>
                </div>
                {e.context && (
                  <p className="text-[0.65rem] uppercase tracking-wider text-[#c9a84c] font-semibold mb-1">{e.context}</p>
                )}
                <p className="text-xs text-[#ded8cc] leading-relaxed whitespace-pre-wrap">{e.body}</p>

              </div>
            ))}
          </div>
        </section>
      )}


      {notifications.length > 0 && (
        <section>
          <div className="flex items-baseline justify-between gap-3 mb-3">
            <p className="text-[0.65rem] text-[#a8a094] uppercase tracking-wider font-semibold">Alert History</p>
            <p className="text-[0.7rem] text-[#948d80]">
              <span className="text-[#f59e0b] font-semibold">{notifications.filter((n) => n.type !== "breach_report").length} silent</span>
              <span className="mx-1.5">·</span>
              <span className="text-[#f87171] font-semibold">{notifications.filter((n) => n.type === "breach_report").length} breach</span>
            </p>
          </div>
          <div className="flex flex-col gap-1.5">
            {groupAlerts(notifications, lanes).map((g) => (
              <AlertGroup key={g.key} group={g} />
            ))}
          </div>
        </section>
      )}

      {resting.length > 0 && (
        <section className="mt-10">
          <button
            type="button"
            aria-expanded={showResting}
            aria-controls="resting-paths"
            onClick={() => setShowResting((v) => !v)}
            className="flex min-h-11 w-full items-center justify-between gap-3 rounded-lg border border-[#2a2418] px-4 py-2 text-left"
          >
            <span className="text-[0.65rem] text-[#948d80] uppercase tracking-[0.22em] font-semibold">
              Resting · {resting.length} {resting.length === 1 ? "Path" : "Paths"}
            </span>
            {showResting ? <ChevronUp className="h-4 w-4 shrink-0 text-[#948d80]" aria-hidden="true" /> : <ChevronDown className="h-4 w-4 shrink-0 text-[#948d80]" aria-hidden="true" />}
          </button>
          {showResting && (
            <div id="resting-paths" className="mt-3">
              <p className="text-[0.7rem] text-[#7d776c] mb-3">Their account is paused for now. No alerts until they pick it back up — you'll see a notice here when they do.</p>
              <div className="flex flex-col gap-1.5">
                {resting.map((lane) => (
                  <AssignmentCard
                    key={lane.lane_id} lane={lane} checkin={today.get(lane.lane_id)} statusColor={statusColor}
                    sendFn={sendFn} onSent={() => qc.invalidateQueries({ queryKey: ["partner"] })}
                  />
                ))}
              </div>
            </div>
          )}
        </section>
      )}
    </div>
  );
}

/**
 * One watched path. Urgent ones render expanded; quiet ones collapse to a
 * single line so watching several people stays readable.
 */
export function AssignmentCard({ lane, checkin, statusColor, defaultOpen = false, sendFn, onSent }: {
  lane: any; checkin: any; statusColor: Record<string, string>; defaultOpen?: boolean; sendFn: any; onSent: () => void;
}) {
  const c = lane.unansweredCheckin ?? checkin;
  const [open, setOpen] = useState(defaultOpen);
  const [sending, setSending] = useState(false);
  const detailsId = useId();
  const todayLabel = lane.upcoming ? 'Starts tomorrow' : c ? statusLabel(c.status) : "Open";
  const todayCol = c ? statusColor[c.status] ?? "#333" : "#948d80";
  const needsContact = (lane.unansweredAlerts ?? []).length > 0;
  const phone = lane.owner?.phone;
  const rel = lane.partner_relationship as string | null | undefined;

  return (
    <div className="kp-watch-card rounded-lg border border-action-gold-edge overflow-hidden">
      <Button variant="ghost"
        type="button" disabled={sending} aria-expanded={open} aria-controls={detailsId} onClick={() => setOpen((v) => !v)}
        className="kp-watch-header w-full flex justify-between items-center gap-3 text-left px-4 py-3 rounded-none"
      >
        <div className="min-w-0 flex items-center gap-3">
          {lane.owner?.avatar_url && (
            <img
              src={lane.owner.avatar_url} alt=""
              className="w-9 h-9 rounded-full object-cover shrink-0 border border-[#c9a84c]/40"
            />
          )}
          <div className="min-w-0">
            <p className="font-semibold text-sm truncate">{lane.title}</p>
            <p className="text-xs text-[#948d80] truncate">
              {rel && <span className="text-[#c9a84c] font-semibold">{rel} · </span>}
              {watchmanAlertName(lane.owner)}
            </p>
          </div>
        </div>
        <div className="text-right shrink-0">
          <p className="text-xs font-semibold" style={{ color: lane.resting ? "#948d80" : todayCol }}>
            {lane.resting ? "Resting" : todayLabel}
          </p>
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-primary mt-1">
            {open ? <ChevronUp aria-hidden="true" className="size-4" /> : <ChevronDown aria-hidden="true" className="size-4" />}
            {open ? "Hide details" : "Encourage"}
          </span>
        </div>
      </Button>

      {open && (
        <div id={detailsId} className="px-4 pt-4 pb-4">
          {lane.resting && (
            <p className="text-xs text-[#948d80] mb-3 leading-relaxed">
              This path is resting. Their history is all still here — you just won't get alerts
              until they pick it back up.
            </p>
          )}
          {lane.notes && (
            <div className="mb-3 pl-2.5 border-l-2 border-[#c9a84c]/50">
              <p className="text-[0.6rem] uppercase tracking-wider text-[#c9a84c] font-semibold mb-0.5">Notes from them</p>
              <p className="text-xs text-[#ded8cc] whitespace-pre-wrap">{lane.notes}</p>
            </div>
          )}
          {c?.status === "breached" && c.breach_explanation && (
            <div className="kp-watch-explanation py-3 pl-3 pr-2 mb-4">
              <p className="text-xs text-destructive font-semibold mb-2 flex items-center gap-2"><ShieldAlert className="size-4 shrink-0" aria-hidden="true" />{c.late ? "Breach declared after check-in:" : "Breach explanation:"}</p>
              {c.late && <p className="text-xs text-muted-foreground mb-2 leading-relaxed">They first logged this day as Held. Ask what happened after they checked in.</p>}
              <p className="text-sm text-secondary-foreground leading-relaxed whitespace-pre-wrap break-words">{c.breach_explanation}</p>
            </div>
          )}
          {needsContact && phone && (
            <div className="my-5">
              <div className="grid grid-cols-2 gap-5">
                <Button asChild variant="pathEdit" className="kp-watch-call w-full font-semibold"><a href={`tel:${phone}`} onClick={contactHaptic}><Phone aria-hidden="true" />Call</a></Button>
                <Button asChild variant="pathEdit" className="w-full font-semibold"><a href={`sms:${phone}`} onClick={contactHaptic}><MessageSquare aria-hidden="true" />Text</a></Button>
              </div>
              <p className="text-xs text-muted-foreground mt-3 text-center break-words">{phone}</p>
            </div>
          )}
          {needsContact && !phone && <p className="text-xs text-[#9e968a] mb-3">No phone number on file — reach out another way.</p>}
          <WatchmanResponseActions laneId={lane.lane_id} title={lane.title} alerts={lane.unansweredAlerts ?? []} disabled={sending} />
          <EncourageBox laneId={lane.lane_id} title={lane.title} phone={needsContact ? phone : null} send={sendFn} alert={lane.latestAlert ?? null} onSent={onSent} onPendingChange={setSending} />
        </div>
      )}
    </div>
  );
}

export function EncourageBox({ laneId, title, phone, send, onSent, alert, onPendingChange }: { laneId: string; title: string; phone?: string | null; send: any; onSent: () => void; alert?: { checkin_id: string; label: string } | null; onPendingChange?: (pending: boolean) => void }) {
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [linked, setLinked] = useState(true);

  const attach = !!alert && linked;
  const [queued, setQueued] = useState(false);
  const cancelRef = useRef<(() => void) | null>(null);
  const sendingRef = useRef(false);
  useEffect(() => () => cancelRef.current?.(), []);
  const pending = isEncouragementPending(queued, busy);
  useEffect(() => { onPendingChange?.(pending); }, [pending, onPendingChange]);
  useBlocker({
    shouldBlockFn: () => {
      if (!sendingRef.current) return false;
      toast.info("Your encouragement is still sending. Wait for confirmation, or use Undo Send during the countdown.");
      return true;
    },
    enableBeforeUnload: () => sendingRef.current,
  });

  function undoSend() {
    cancelRef.current?.(); cancelRef.current = null;
    sendingRef.current = false; setQueued(false);
  }

  const smsHref = phone ? `sms:${phone}${/iPhone|iPad|Mac/.test(typeof navigator !== "undefined" ? navigator.userAgent : "") ? "&" : "?"}body=${encodeURIComponent(body.trim())}` : null;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!body.trim() || sendingRef.current) return;
    sendingRef.current = true; setQueued(true); setErr(null);
    const payload = { laneId, body: body.trim(), checkinId: attach ? alert?.checkin_id ?? null : null };
    cancelRef.current = scheduleEncouragementSend(() => {
      cancelRef.current = null; setQueued(false); setBusy(true);
      void send({ data: payload }).then((r: any) => {
        if (r?.error) { setErr(r.error); return; }
        setBody(""); setSent(true);
        setTimeout(() => setSent(false), 2500);
        onSent();
      }).catch(() => setErr("Couldn't send. Your words are still here—try again."))
        .finally(() => { sendingRef.current = false; setBusy(false); });
    });
  }

  return (
    <form onSubmit={submit} className="mt-2 pt-3 border-t border-[#1a1a1a]">
      <p className="text-[0.6rem] uppercase tracking-wider text-[#a8a094] font-semibold mb-2">Send encouragement</p>
      {alert && (
        <label className="flex items-center gap-2 mb-2 cursor-pointer">
          <input type="checkbox" checked={linked} onChange={(e) => setLinked(e.target.checked)} className="accent-[#c9a84c]" />
          <span className="text-[0.7rem] text-[#c9a84c] font-semibold">{alert.label}</span>
        </label>
      )}
      <textarea
        value={body}
        onChange={(e) => setBody(e.target.value.slice(0, 280))}
        rows={2}
        placeholder="A personal word of strength, prayer, or Scripture."
        disabled={queued || busy}
        className="w-full px-3 py-2 text-base bg-[#0a0800] border border-[#2a2518] rounded text-white outline-none resize-none"
      />


      <div className="flex justify-between items-center mt-2 gap-2">
        <span className="text-[0.65rem] text-[#948d80]">{body.length}/280</span>
        <span className="flex-1" />
        {smsHref && body.trim() && (
          <Button asChild variant="pathEdit" size="sm"><a href={smsHref} onClick={contactHaptic}><MessageSquare aria-hidden="true" />Text it</a></Button>
        )}
        <Button size="sm" disabled={busy || queued || !body.trim()}><Send />
          {busy ? "Sending…" : sent ? "Sent" : "Send in app"}
        </Button>
      </div>
      {queued && <div role="status" className="mt-2 flex items-center justify-between gap-2 text-xs text-primary"><span>Sending in 5 seconds…</span><Button type="button" variant="outline" size="sm" onClick={undoSend}><Undo2 />Undo Send</Button></div>}
      {err && <p role="alert" className="text-destructive text-[0.7rem] mt-1">{err}</p>}
    </form>
  );
}

type AlertItem = { notification_id: string; type: string; sent_at: string | null; message_content: string | null; lane_id: string | null; late?: boolean };
type AlertGroupData = { key: string; title: string; who: string | null; silent: number; breach: number; last: string | null; items: AlertItem[] };

/** One line per path instead of a wall of near-identical alert cards. */
function groupAlerts(notifications: any[], lanes: any[]): AlertGroupData[] {
  const meta = new Map(lanes.map((l: any) => [l.lane_id, l]));
  const groups = new Map<string, AlertGroupData>();
  for (const n of notifications as AlertItem[]) {
    const key = n.lane_id ?? "other";
    const lane = n.lane_id ? meta.get(n.lane_id) : null;
    let g = groups.get(key);
    if (!g) {
      g = {
        key,
        title: lane?.title ?? "Path",
        who: lane ? watchmanAlertName(lane.owner) : null,
        silent: 0, breach: 0, last: null, items: [],
      };
      groups.set(key, g);
    }
    if (n.type === "breach_report") g.breach++; else g.silent++;
    if (!g.last && n.sent_at) g.last = n.sent_at;
    g.items.push(n);
  }
  return [...groups.values()];
}

export function AlertGroup({ group }: { group: AlertGroupData }) {
  const [open, setOpen] = useState(false);
  const detailsId = useId();
  const detailsRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const frame = requestAnimationFrame(() => revealWatchmanAlert(detailsRef.current));
    return () => cancelAnimationFrame(frame);
  }, [open]);
  const parts: string[] = [];
  if (group.silent) parts.push(`${group.silent} silent`);
  if (group.breach) parts.push(`${group.breach} breach`);
  const lastLabel = group.last
    ? new Date(group.last).toLocaleDateString("en-US", { month: "short", day: "numeric" })
    : null;

  return (
    <div className="kp-watch-card rounded-lg border border-action-stone-edge overflow-hidden">
      <Button variant="ghost" type="button" aria-expanded={open} aria-controls={detailsId} onClick={() => setOpen((v) => !v)} className="kp-watch-header rounded-none w-full flex justify-between items-center gap-3 text-left px-4 py-3">
        <div className="min-w-0">
          <p className="text-sm text-[#ded8cc] truncate">
            {group.title}{group.who ? <span className="text-[#948d80]"> · {group.who}</span> : null}
          </p>
          <p className="text-[0.7rem] text-[#948d80]">
            {parts.join(", ")}{lastLabel ? ` — last ${lastLabel}` : ""}
          </p>
        </div>
        <span className="text-xs text-primary font-semibold shrink-0 inline-flex items-center gap-1.5">{open ? <ChevronUp aria-hidden="true" /> : <ChevronDown aria-hidden="true" />}{open ? "Hide" : "Open"}</span>
      </Button>

      {open && <div id={detailsId} ref={detailsRef}><IncidentList items={group.items} /></div>}
    </div>
  );
}

type Incident = { key: string; kind: "breach" | "silent"; start: Date; end: Date; count: number; items: AlertItem[] };

/** Back-to-back alerts of the same kind (within ~36h) become one incident. */
function batchIncidents(items: AlertItem[]): Incident[] {
  const sorted = items
    .filter((n) => n.sent_at)
    .flatMap((n) => n.sent_at ? [{ n, t: new Date(n.sent_at) }] : [])
    .sort((a, b) => b.t.getTime() - a.t.getTime());
  const out: Incident[] = [];
  for (const { n, t } of sorted) {
    const kind = n.type === "breach_report" ? "breach" : "silent";
    const cur = out[out.length - 1];
    if (cur && cur.kind === kind && cur.start.getTime() - t.getTime() <= 36 * 3600_000) {
      cur.start = t; cur.count++; cur.items.push(n);
    } else {
      out.push({ key: n.notification_id, kind, start: t, end: t, count: 1, items: [n] });
    }
  }
  // Include the private first silent day before the earliest alert, preserving
  // the accumulated span for multi-alert incidents as well as isolated alerts.
  for (const inc of out) {
    if (inc.kind === "silent") inc.start = silenceIncidentRange(inc.count, inc.start).start;
  }
  return out;
}

function IncidentList({ items }: { items: AlertItem[] }) {
  const [showAll, setShowAll] = useState(false);
  const incidents = batchIncidents(items);
  const visible = showAll ? incidents : incidents.slice(0, 3);
  const fmt = (d: Date) => d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
  return (
    <div className="px-4 pb-3 flex flex-col gap-1.5">
      {visible.map((i) => {
        const breach = i.kind === "breach";
        const range = fmt(i.start) === fmt(i.end) ? fmt(i.end) : `${fmt(i.start)} – ${fmt(i.end)}`;
        const lateCount = i.items.filter((n) => n.late).length;
        const label = breach
          ? (i.count > 1
            ? `${i.count} breaches${lateCount ? ` · ${lateCount} after check-in` : ""}`
            : lateCount ? "Breach · after check-in" : "Breach")
          : `Silent · ${i.count + 1} days`;
        return (
          <div key={i.key} className="flex justify-between items-center gap-3 px-3 py-2 rounded-md border border-[#2a2518]" style={{ background: "#0d0b06" }}>
            <span className="flex items-center gap-2 min-w-0">
              <span className="w-1.5 h-1.5 rounded-full shrink-0" style={{ background: breach ? "#f87171" : "#f59e0b" }} />
              <span className="text-xs font-semibold truncate" style={{ color: breach ? "#f87171" : "#f59e0b" }}>{label}</span>
            </span>
            <span className="text-[0.7rem] text-[#948d80] shrink-0">{range}</span>
          </div>
        );
      })}
      {incidents.length > 3 && (
        <button type="button" onClick={() => setShowAll((v) => !v)} className="text-[0.7rem] text-[#c9a84c] self-start mt-1">
          {showAll ? "Show fewer" : `Show ${incidents.length - 3} earlier`}
        </button>
      )}
    </div>
  );
}
