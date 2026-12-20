import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { EMPTY_RESTING_MEMORY, dismissReturned, nextRestingMemory, parseRestingMemory } from "./resting-watch";

describe("resting watch memory", () => {
  const resting = { lane_id: "a", status: "active", resting: true };
  const live = { lane_id: "a", status: "active", resting: false };

  it("remembers a resting Path without announcing anything", () => {
    assert.deepEqual(nextRestingMemory(EMPTY_RESTING_MEMORY, [resting]), { resting: ["a"], returned: [] });
  });
  it("announces a Path that was resting and is live again", () => {
    const seen = nextRestingMemory(EMPTY_RESTING_MEMORY, [resting]);
    assert.deepEqual(nextRestingMemory(seen, [live]), { resting: [], returned: ["a"] });
  });
  it("keeps the announcement until dismissed, then never repeats it", () => {
    let m = nextRestingMemory(nextRestingMemory(EMPTY_RESTING_MEMORY, [resting]), [live]);
    m = nextRestingMemory(m, [live]);
    assert.deepEqual(m.returned, ["a"]);
    m = nextRestingMemory(dismissReturned(m, "a"), [live]);
    assert.deepEqual(m.returned, []);
  });
  it("never announces a Path that was always live", () => {
    assert.deepEqual(nextRestingMemory(EMPTY_RESTING_MEMORY, [live]).returned, []);
  });
  it("stays silent when a resting Path is archived or removed", () => {
    const seen = nextRestingMemory(EMPTY_RESTING_MEMORY, [resting]);
    assert.deepEqual(nextRestingMemory(seen, [{ lane_id: "a", status: "archived", resting: false }]).returned, []);
    assert.deepEqual(nextRestingMemory(seen, []).returned, []);
  });
  it("survives corrupt stored data", () => {
    assert.deepEqual(parseRestingMemory("{bad"), EMPTY_RESTING_MEMORY);
    assert.deepEqual(parseRestingMemory('{"resting":["a",3]}'), { resting: ["a"], returned: [] });
  });
});
