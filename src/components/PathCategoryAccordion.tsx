import { useRef, useState, useLayoutEffect, useEffect } from "react";
import { PATH_CATEGORIES, PATH_TEMPLATES, type PathTemplate } from "@/lib/path-templates";
import { searchPaths } from "@/lib/path-discovery";
import { Search, X } from "lucide-react";
import { Button } from "@/components/ui/button";

const CAT_KEY = "kp-library-cat";

/** Forget the last opened category so a fresh visit lands on the top of the Library. */
export function resetLibraryCategory(): void {
  try { sessionStorage.removeItem(CAT_KEY); } catch { /* storage unavailable */ }
}

/** Bottom edge of any sticky/fixed header pinned to the top of the viewport. */
function topChromeBottom(): number {
  let bottom = 0;
  document.querySelectorAll("header").forEach((h) => {
    const pos = getComputedStyle(h).position;
    if (pos !== "sticky" && pos !== "fixed") return;
    const r = h.getBoundingClientRect();
    if (r.top <= 1 && r.bottom > 0) bottom = Math.max(bottom, r.bottom);
  });
  return bottom;
}

/**
 * Category selector for path templates: every category visible in a sticky
 * grid; tapping one reveals its Paths directly beneath the grid.
 */
export function PathCategoryAccordion({
  renderCard,
}: {
  renderCard: (template: PathTemplate) => React.ReactNode;
}) {
  const [openCat, setOpenCat] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const gridRef = useRef<HTMLDivElement | null>(null);
  const contentRef = useRef<HTMLDivElement | null>(null);
  const pendingScroll = useRef(false);
  const [stickyTop, setStickyTop] = useState(0);

  // Pin the grid directly beneath whatever header the page has (public or member shell).
  useEffect(() => {
    const measure = () => setStickyTop(topChromeBottom());
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, []);

  useEffect(() => {
    try {
      const saved = sessionStorage.getItem(CAT_KEY);
      if (saved && PATH_CATEGORIES.includes(saved as never)) setOpenCat(saved);
    } catch {}
  }, []);

  useEffect(() => {
    try {
      if (openCat) sessionStorage.setItem(CAT_KEY, openCat);
      else sessionStorage.removeItem(CAT_KEY);
    } catch {}
  }, [openCat]);

  useLayoutEffect(() => {
    if (!pendingScroll.current || !openCat) return;
    pendingScroll.current = false;
    requestAnimationFrame(() => {
      const content = contentRef.current;
      const grid = gridRef.current;
      if (!content || !grid) return;
      const chrome = topChromeBottom();
      const pinned = getComputedStyle(grid).position === "sticky";
      // Mobile releases the grid (it flows with the page), so only the header covers content.
      const cover = pinned ? chrome + grid.offsetHeight : chrome;
      const y = content.getBoundingClientRect().top + window.scrollY - cover - 12;
      window.scrollTo({ top: Math.max(0, y), behavior: "smooth" });
    });
  }, [openCat]);

  function select(cat: string) {
    setOpenCat((cur) => {
      const next = cur === cat ? null : cat;
      if (next) pendingScroll.current = true;
      return next;
    });
  }

  const items = openCat ? PATH_TEMPLATES.filter((t) => t.category === openCat) : [];
  const searching = query.trim().length > 0;
  const results = searching ? searchPaths(query) : items;

  return (
    <div>
      <div className="relative mb-3">
        <Search className="absolute left-3 top-3.5 size-4 text-primary" aria-hidden="true" />
        <input type="search" aria-label="Search Paths" placeholder="Search Paths: alcohol, prayer, weed…" value={query} onChange={(e) => setQuery(e.target.value)} className="min-h-12 w-full rounded-md border border-action-gold-edge bg-card pl-10 pr-12 text-sm text-foreground placeholder:text-sm placeholder:text-stone [&::-webkit-search-cancel-button]:appearance-none" />
        {query && <Button variant="ghost" size="icon" aria-label="Clear search" className="absolute right-1 top-1 size-10 text-stone" onClick={() => setQuery("")}><X /></Button>}
      </div>
      {!searching && <>
      <div
        ref={gridRef}
        className="kp-cat-sticky z-20 -mx-4 px-4 pt-3 pb-3 grid grid-cols-2 md:grid-cols-4 gap-2 bg-background/90 backdrop-blur border-b border-border"
        style={{
          top: stickyTop,
        }}
      >
        {PATH_CATEGORIES.map((cat) => {
          const count = PATH_TEMPLATES.filter((t) => t.category === cat).length;
          if (count === 0) return null;
          const active = openCat === cat;
          return (
            <Button
              key={cat}
              type="button"
              onClick={() => select(cat)}
              aria-pressed={active}
              variant="outline"
              className={`h-auto flex items-center justify-between gap-2 px-3 py-2.5 rounded-lg border text-left transition-colors ${active ? "border-primary bg-accent text-parchment" : "border-border bg-card text-stone"}`}
            >
              <span
                className="text-xs font-medium whitespace-normal"
              >
                {cat}
              </span>
              <span
                className="text-xs tabular-nums shrink-0 text-primary"
              >
                {count}
              </span>
            </Button>
          );
        })}
      </div>
      </>}

      {searching || openCat ? (
        <div ref={contentRef} className="mt-4">
          <p aria-live="polite" className="text-xs text-primary font-semibold mb-3">
            {searching ? "Search results" : openCat} · {results.length} {results.length === 1 ? "Path" : "Paths"}
          </p>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {results.map((t) => renderCard(t))}
          </div>
          {results.length === 0 && <p className="py-5 text-sm text-stone">No matching Paths. Try another word or clear the search.</p>}
        </div>
      ) : (
        <p className="mt-4 text-xs text-stone text-center">Tap a category to see its Paths.</p>
      )}
    </div>
  );
}
