/** Client-safe memory of which watched Paths went quiet, so a return can be announced once. */
export type RestingMemory = { resting: string[]; returned: string[] };
type WatchedLane = { lane_id: string; status: string; resting?: boolean | null };

export const EMPTY_RESTING_MEMORY: RestingMemory = { resting: [], returned: [] };

/**
 * A Path counts as returned only if this device saw it resting and it is now live again.
 * Paths that were removed, paused or archived drop out silently.
 */
export function nextRestingMemory(prev: RestingMemory, lanes: WatchedLane[]): RestingMemory {
  const active = lanes.filter((l) => l.status === "active");
  const resting = active.filter((l) => l.resting).map((l) => l.lane_id);
  const live = new Set(active.filter((l) => !l.resting).map((l) => l.lane_id));
  const returned = [...new Set([...prev.returned, ...prev.resting])].filter((id) => live.has(id));
  return { resting, returned };
}

export function dismissReturned(prev: RestingMemory, laneId: string): RestingMemory {
  return { resting: prev.resting, returned: prev.returned.filter((id) => id !== laneId) };
}

export function parseRestingMemory(raw: string | null): RestingMemory {
  if (!raw) return EMPTY_RESTING_MEMORY;
  try {
    const v = JSON.parse(raw) as Partial<RestingMemory> | null;
    const list = (x: unknown) => (Array.isArray(x) ? x.filter((i): i is string => typeof i === "string") : []);
    return { resting: list(v?.resting), returned: list(v?.returned) };
  } catch {
    return EMPTY_RESTING_MEMORY;
  }
}
