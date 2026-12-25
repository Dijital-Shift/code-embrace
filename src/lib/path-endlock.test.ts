import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { endDateEditable, courseComplete, onCheckinRoster, validExtension, pathDeletable, courseExtensionDate } from "./path-endlock";

describe("path end-date lock", () => {
  const created = "2026-10-21T12:00:00Z";
  it("end date editable within 30 minutes of creation", () => {
    assert.equal(endDateEditable(created, new Date("2026-10-21T12:29:00Z")), true);
  });
  it("end date locked after 30 minutes", () => {
    assert.equal(endDateEditable(created, new Date("2026-10-21T12:30:00Z")), false);
  });
  it("course is complete only after its end date passes", () => {
    assert.equal(courseComplete("2026-10-20", "2026-10-21"), true);
    assert.equal(courseComplete("2026-10-21", "2026-10-21"), false);
  });
  it("final day can still be answered the next morning, then the Path leaves Check-In", () => {
    assert.equal(onCheckinRoster("2026-10-20", "2026-10-21", "2026-10-20", true, true), true);
    assert.equal(onCheckinRoster("2026-10-19", "2026-10-21", "2026-10-20", true, true), false);
    assert.equal(onCheckinRoster("2026-10-21", "2026-10-21", "2026-10-20", true, true), true);
    assert.equal(onCheckinRoster(null, "2026-10-21", "2026-10-20", false, true), false);
  });
  it("extension must be future or open-ended", () => {
    assert.equal(validExtension("2026-10-21", "2026-10-21"), false);
    assert.equal(validExtension("2026-11-20", "2026-10-21"), true);
    assert.equal(validExtension(null, "2026-10-21"), true);
  });
});

describe("pathDeletable", () => {
  const created = "2026-10-21T12:00:00Z";
  it("allows delete within 30 minutes with no history", () => {
    assert.equal(pathDeletable(created, 0, 0, new Date("2026-10-21T12:29:00Z")), true);
  });
  it("blocks delete after 30 minutes", () => {
    assert.equal(pathDeletable(created, 0, 0, new Date("2026-10-21T12:30:00Z")), false);
  });
  it("blocks delete once a check-in exists", () => {
    assert.equal(pathDeletable(created, 1, 0, new Date("2026-10-21T12:05:00Z")), false);
  });
  it("blocks delete with a Watchman", () => {
    assert.equal(pathDeletable(created, 0, 1, new Date("2026-10-21T12:05:00Z")), false);
  });
});

describe('confirmed course extension dates', () => {
  it('30 days from the current local day', () => { assert.equal(courseExtensionDate('2026-12-25', 30), '2027-01-24'); });
  it('60 days from the current local day across year boundary', () => { assert.equal(courseExtensionDate('2026-12-25', 60), '2027-02-23'); });
});
