import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQueryClient } from "@tanstack/react-query";
import { createLane } from "@/lib/api.functions";
import { useAuth } from "@/lib/auth";
import { FIRST_PATH_IDS, needsFirstPath } from "@/lib/path-discovery";
import { PATH_TEMPLATES } from "@/lib/path-templates";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";

export function FirstPathIntake({ titles, onVisibilityChange }: { titles: string[]; onVisibilityChange: (visible: boolean) => void }) {
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState("");
  const guard = useRef(false);
  const create = useServerFn(createLane);
  const qc = useQueryClient();
  const navigate = useNavigate();
  const key = user ? `kp-first-path-v1:${user.id}` : null;
  const signature = JSON.stringify(titles);

  useEffect(() => {
    if (!user || !key) return;
    let dismissed = false;
    try { dismissed = localStorage.getItem(key) === "done"; } catch {}
    const visible = !dismissed && needsFirstPath(user.created_at, JSON.parse(signature) as string[], Date.now());
    setOpen(visible);
    onVisibilityChange(visible);
  }, [key, user?.created_at, signature, onVisibilityChange]);

  function close() {
    if (guard.current) return;
    if (key) try { localStorage.setItem(key, "done"); } catch {}
    setOpen(false);
    onVisibilityChange(false);
  }

  async function pick(id: string) {
    const template = PATH_TEMPLATES.find((t) => t.id === id);
    if (!template || guard.current) return;
    guard.current = true;
    setBusy(id); setError("");
    try {
      const result = await create({ data: { title: template.title, description: template.description, notes: null, lane_type: template.lane_type, support_scripture: template.support_scripture, ends_at: null } });
      if ("error" in result && result.error) { setError(result.error); return; }
      if (!("id" in result) || !result.id) { setError("Could not create your Path. Try again."); return; }
      if (key) try { localStorage.setItem(key, "done"); } catch {}
      await Promise.all([qc.invalidateQueries({ queryKey: ["dashboard"] }), qc.invalidateQueries({ queryKey: ["lanes"] }), qc.invalidateQueries({ queryKey: ["checkin"] })]);
      setOpen(false); onVisibilityChange(false);
      await navigate({ to: "/paths/$id", params: { id: result.id }, search: { newlyCreated: true } });
    } catch { setError("Could not create your Path. Try again."); }
    finally { guard.current = false; setBusy(null); }
  }

  return <Dialog open={open} onOpenChange={(next) => { if (!next) close(); }}>
    <DialogContent className="max-h-[88dvh] overflow-y-auto border-action-gold-edge bg-background text-foreground" onEscapeKeyDown={(e) => { if (guard.current) e.preventDefault(); }} onPointerDownOutside={(e) => e.preventDefault()}>
      <DialogHeader>
        <img src="/kingdom-protocol-logo.png" alt="" className="mx-auto size-14 object-contain" />
        <DialogTitle className="kp-briefing-title text-xl text-parchment">What do you want to work on?</DialogTitle>
        <DialogDescription className="text-stone">Choose one Path to begin.</DialogDescription>
      </DialogHeader>
      {(["avoid", "complete"] as const).map((type) => <section key={type}>
        <h3 className={`mb-2 text-sm font-semibold ${type === "avoid" ? "text-destructive" : "text-history-held"}`}>{type === "avoid" ? "Flee · Something to stop" : "Pursue · Something to do"}</h3>
        <div className="grid grid-cols-2 gap-2">
          {PATH_TEMPLATES.filter((t) => FIRST_PATH_IDS.includes(t.id) && t.lane_type === type).map((t) => <Button key={t.id} variant="outline" disabled={busy !== null} className="h-auto min-h-12 whitespace-normal px-3 py-2 text-sm" onClick={() => void pick(t.id)}>{busy === t.id ? "Creating…" : t.title}</Button>)}
        </div>
      </section>)}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
        <Button variant="link" disabled={busy !== null} asChild><Link to="/paths/library" onClick={(e) => { if (guard.current) e.preventDefault(); else close(); }}>See all Paths</Link></Button>
        <Button variant="ghost" disabled={busy !== null} onClick={close}>Not now</Button>
      </div>
    </DialogContent>
  </Dialog>;
}