import { createFileRoute, useNavigate, Link } from "@tanstack/react-router";
import { useState, useEffect } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { createLane, getPathStartOptions } from "@/lib/api.functions";
import { AppLayout } from "@/components/AppLayout";
import { AccessGate } from "@/components/AccessBanner";
import { getPathTemplate } from "@/lib/path-templates";
import { PathTemplateCard } from "@/components/PathTemplateCard";
import { PathCategoryAccordion } from "@/components/PathCategoryAccordion";
import { ScriptureFields, AutoTextarea, DateField } from "@/components/ScriptureFields";
import { SubpageHeader } from "@/components/SubpageHeader";
import { Button } from "@/components/ui/button";

type LaneNewSearch = { template?: string };

export const Route = createFileRoute("/paths/new")({
  validateSearch: (search: Record<string, unknown>): LaneNewSearch => ({
    template: typeof search.template === "string" ? search.template : undefined,
  }),
  head: () => ({ meta: [
    { title: "New Path — Kingdom Protocol" },
    { name: "description", content: "Create a scripture-backed Pursue or Flee Path." },
    { property: "og:title", content: "New Path — Kingdom Protocol" },
    { property: "og:description", content: "Create a scripture-backed Pursue or Flee Path." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
  ] }),
  component: () => <AppLayout><AccessGate action="Creating a new path"><NewLane /></AccessGate></AppLayout>,
});

function NewLane() {
  const { template: templateId } = Route.useSearch();
  const navigate = useNavigate();
  const fn = useServerFn(createLane);
  const qc = useQueryClient();
  const startFn = useServerFn(getPathStartOptions);
  const { data: startOptions } = useQuery({ queryKey: ['path-start-options'], queryFn: () => startFn(), staleTime: 0, refetchInterval: 60_000 });
  const [startChoice, setStartChoice] = useState<'today' | 'tomorrow' | null>(null);
  const selectedStart = startChoice ?? startOptions?.defaultStart ?? 'tomorrow';
  const selectedStartDate = selectedStart === 'tomorrow' ? startOptions?.tomorrow : startOptions?.today;

  const tpl = templateId ? getPathTemplate(templateId) : undefined;

  // Discovery comes first unless arriving with a selected template.
  const [tab, setTab] = useState<"library" | "custom">(
    tpl ? "custom" : "library",
  );

  // If we land with a template id, prefill + show custom form.
  useEffect(() => {
    if (tpl) setTab("custom");
  }, [tpl]);

  const [laneType, setLaneType] = useState<"avoid" | "complete">(tpl?.lane_type ?? "avoid");
  const [title, setTitle] = useState(tpl?.title ?? "");
  const [description, setDescription] = useState(tpl?.description ?? "");
  const [notes, setNotes] = useState("");
  const [s1, setS1] = useState(tpl?.support_scripture[0] ?? "");
  const [s2, setS2] = useState(tpl?.support_scripture[1] ?? "");
  const [s3, setS3] = useState(tpl?.support_scripture[2] ?? "");
  const [endsAt, setEndsAt] = useState<string>("");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);


  // When the template search param changes, re-prefill the form.
  useEffect(() => {
    if (!tpl) return;
    setLaneType(tpl.lane_type);
    setTitle(tpl.title);
    setDescription(tpl.description);
    setS1(tpl.support_scripture[0] ?? "");
    setS2(tpl.support_scripture[1] ?? "");
    setS3(tpl.support_scripture[2] ?? "");
  }, [templateId]);

  function clearTemplate() {
    navigate({ to: "/paths/new", search: {}, replace: true });
    setTitle("");
    setDescription("");
    setNotes("");
    setS1(""); setS2(""); setS3("");
    setEndsAt("");
  }


  function pickTemplate(id: string) {
    navigate({ to: "/paths/new", search: { template: id }, replace: true });
    setTab("custom");
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setErr(null);
    setBusy(true);
    const support = [s1, s2, s3].map((s) => s.trim()).filter(Boolean);
    try {
    const result = await fn({
      data: {
        title: title.trim(),
        description: description.trim() || null,
        notes: notes.trim() || null,
        lane_type: laneType,
        start: startChoice ?? undefined,
        support_scripture: support,
        ends_at: endsAt || null,
      },
    });

    setBusy(false);
    if ("error" in result && result.error) {
      setErr(result.error);
      return;
    }
    if ("id" in result && result.id) {
      await Promise.all([qc.invalidateQueries({ queryKey: ['lanes'] }), qc.invalidateQueries({ queryKey: ['dashboard'] }), qc.invalidateQueries({ queryKey: ['checkin'] })]);
      navigate({ to: "/paths/$id", params: { id: result.id }, search: { newlyCreated: true } as any });
    } else {
      navigate({ to: "/paths" });
    }
    } catch {
      setErr('Could not create the Path. Please try again.');
    } finally {
      setBusy(false);
    }
  }

  const inputCls = "px-4 py-3 bg-card border border-border rounded-md text-foreground outline-none w-full";

  return (
    <div>
      <SubpageHeader title="New Path" link={{ to: "/paths" }} />

      {/* Tabs */}
      <div className="grid grid-cols-2 gap-2 mb-6 p-1 rounded-lg border border-border bg-card">
        {(["library", "custom"] as const).map((t) => (
          <Button
            key={t}
            type="button"
            onClick={() => setTab(t)}
            variant={tab === t ? "default" : "ghost"}
            aria-pressed={tab === t}
            className="min-h-11 px-3 py-2 text-xs font-semibold whitespace-normal"
          >
            {t === "library" ? "Pick from library" : "Custom path"}
          </Button>
        ))}
      </div>

      {tab === "library" ? (
        <div className="flex flex-col gap-8">
          <p className="text-sm text-[#b8b0a4] max-w-xl">
            Choose one Path. Its Scripture and boundary are already filled in.
          </p>
          <PathCategoryAccordion
            renderCard={(t) => (
              <PathTemplateCard
                key={t.id}
                template={t}
                variant="condensed"
                onSelect={pickTemplate}
              />
            )}
          />
        </div>
      ) : (
        <form onSubmit={submit} className="flex flex-col gap-6">
          {tpl && (
            <div className="flex items-center justify-between gap-3 p-3 rounded-md border border-[#c9a84c]/40" style={{ background: "#1a1508" }}>
              <p className="text-xs text-[#c9a84c]">
                Starting from library: <strong>{tpl.title}</strong>
              </p>
              <Button variant="link" type="button" onClick={clearTemplate} className="text-xs text-stone">
                Clear template
              </Button>
            </div>
          )}

          <div className="flex flex-col gap-2">
            <label className="text-sm font-semibold text-[#ded8cc]">Path Type</label>
            <div className="flex gap-3">
              {(["avoid", "complete"] as const).map((t) => {
                const locked = !!tpl && laneType !== t;
                return (
                  <Button
                    key={t}
                    type="button"
                    disabled={!!tpl}
                    onClick={() => setLaneType(t)}
                    variant="outline"
                    aria-pressed={laneType === t}
                    className={`h-auto min-h-24 flex-1 items-start flex flex-col gap-1 p-3.5 text-left whitespace-normal disabled:cursor-not-allowed ${laneType === t ? (t === "complete" ? "border-history-held bg-history-held/10 text-history-held" : "border-destructive bg-destructive/10 text-destructive") : "border-border bg-card text-stone"} ${locked ? "opacity-40" : ""}`}
                  >
                    <strong>{t === "avoid" ? "Flee" : "Pursue"}</strong>
                    <span className="text-[0.8rem] font-normal text-[#9e968a]">
                      {t === "avoid" ? "Something you don't want to do" : "Something you want to do"}
                    </span>
                  </Button>
                );
              })}
            </div>
            {tpl && <p className="text-[0.8rem] text-[#9e968a]">Set by the library path. To choose your own, clear the template.</p>}
          </div>

          <div className="border-y border-action-gold-edge bg-action-edit px-4 py-3 text-sm text-stone">
            <p><strong className="text-parchment">One habit per Path.</strong> Keep drinking and pornography on separate Paths.</p>
            <p className="mt-1"><strong className="text-parchment">One daily answer.</strong> Did you uphold this specific commitment?</p>
          </div>
          <div className="flex flex-col gap-2">
            <label className="text-sm font-semibold text-[#ded8cc]">Path name</label>
            <input required maxLength={80} value={title} onChange={(e) => setTitle(e.target.value)}
              placeholder={laneType === "avoid" ? "e.g. No Drunkenness" : "e.g. Daily Exercise"} className={inputCls} />
          </div>

          <div className="flex flex-col gap-2">
            <label className="text-sm font-semibold text-[#ded8cc]">Description <span className="text-[#948d80]">(optional)</span></label>
            <AutoTextarea maxLength={300} value={description} onChange={setDescription} placeholder="Define what counts as keeping this one commitment." />
          </div>

          <div className="flex flex-col gap-2">
            <label className="text-sm font-semibold text-[#ded8cc]">
              Boundary notes <span className="text-[#948d80]">(optional — your Watchmen see these)</span>
            </label>
            <AutoTextarea maxLength={500} value={notes} onChange={setNotes} placeholder="e.g. 'Exercise means a 20-minute walk or workout.'" />
            <p className="text-sm text-stone">Clarify this Path’s boundary—not a list of other struggles.</p>
          </div>

          <ScriptureFields values={[s1, s2, s3]} setValues={[setS1, setS2, setS3]} title={title} description={description} />

          <fieldset className="flex flex-col gap-2">
            <legend className="text-sm font-semibold text-parchment mb-2">Starts</legend>
            <div className="grid grid-cols-2 gap-3" role="group" aria-label="Path start day">
              {(['today', 'tomorrow'] as const).map((choice) => {
                const date = choice === 'today' ? startOptions?.today : startOptions?.tomorrow;
                return <Button key={choice} type="button" variant={selectedStart === choice ? 'default' : 'outline'}
                  aria-pressed={selectedStart === choice} disabled={!startOptions}
                  onClick={() => setStartChoice(choice)} className="h-auto min-h-16 flex-col gap-1 whitespace-normal py-3">
                  <span className="font-semibold">{choice === 'today' ? 'Today' : 'Tomorrow'}</span>
                  {date && <span className="text-xs">{new Date(date + 'T12:00:00Z').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' })}</span>}
                </Button>;
              })}
            </div>
            <p className="text-xs text-stone">{selectedStart === 'tomorrow' ? 'Your first check-in will be tomorrow. Nothing is owed tonight.' : 'Today counts as your first day, including tonight’s check-in.'}</p>
          </fieldset>

          <div className="flex flex-col gap-2">
            <label className="text-sm font-semibold text-[#ded8cc]">Ends on <span className="text-[#948d80]">(optional)</span></label>
            <DateField value={endsAt} onChange={setEndsAt} min={selectedStartDate} />
            <p className="text-[0.8rem] text-[#9e968a]">Leave empty for ongoing. Set a date for a fast or any path with a finish line.</p>
          </div>


          <div className="p-4 rounded-md border border-[#2a2518]" style={{ background: "#161210" }}>
            <p className="text-sm text-[#ded8cc] font-semibold mb-1">Watchmen come next</p>
            <p className="text-xs text-[#a8a094]">After you create the path, you can invite up to two watchmen — private links, accepted in one tap.</p>
          </div>

          {err && <p className="text-red-400 text-sm">{err}</p>}

          <Button disabled={busy || !startOptions} type="submit" className="h-auto py-3.5 font-semibold">
            {busy ? "Creating…" : "Create Path"}
          </Button>
        </form>
      )}
    </div>
  );
}
