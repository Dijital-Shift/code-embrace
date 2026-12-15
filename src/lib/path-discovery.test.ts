import { test } from "node:test";
import assert from "node:assert/strict";
import { searchPaths, needsFirstPath, FIRST_PATH_IDS } from "./path-discovery";

test("alc finds No Drunkenness without choosing a category", () => {
  assert.ok(searchPaths("alc").some((t) => t.id === "no-drunkenness"));
});
test("weed finds No Cannabis and prayer finds the prayer Path", () => {
  assert.ok(searchPaths("weed").some((t) => t.id === "no-cannabis"));
  assert.ok(searchPaths("prayer").some((t) => t.id === "pray-three-times-daily"));
});
test("intake offers a choice only to new members with no Paths", () => {
  const now = Date.parse("2026-12-02T06:15:00Z");
  assert.equal(needsFirstPath("2026-12-02T06:00:00Z", [], now), true);
  assert.equal(needsFirstPath("2026-12-02T06:00:00Z", ["Send Scripture"], now), false);
  assert.equal(needsFirstPath("2026-12-02T06:00:00Z", ["Send Scripture", "No Drunkenness"], now), false);
  assert.equal(needsFirstPath("2026-10-16T06:00:00Z", ["Send Scripture"], now), false);
  assert.equal(needsFirstPath("2026-10-16T06:00:00Z", [], now), false);
});
test("Send Scripture is a voluntary first choice and a searchable Library Path", () => {
  assert.ok(FIRST_PATH_IDS.includes("send-scripture"));
  assert.ok(searchPaths("Send Scripture").some((t) => t.id === "send-scripture"));
});