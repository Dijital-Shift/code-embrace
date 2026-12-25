import { test } from 'node:test';
import assert from 'node:assert/strict';
import { responseClock } from './watchman-response';
const alert = { response_started_at: '2026-12-25T00:00:00Z', reached_out_at: null, reminder_sent_at: null, owner_notified_at: null };
test('breach/silence response clock reminds at 12h, not before', () => {
  assert.deepEqual(responseClock(alert, new Date('2026-12-25T11:59:59Z')), { remind: false, notifyOwner: false });
  assert.deepEqual(responseClock(alert, new Date('2026-12-25T12:00:00Z')), { remind: true, notifyOwner: false });
});
test('owner notice becomes due at 24h from initial alert', () => {
  assert.equal(responseClock(alert, new Date('2026-12-25T23:59:59Z')).notifyOwner, false);
  assert.equal(responseClock(alert, new Date('2026-12-26T00:00:00Z')).notifyOwner, true);
});
test('explicit contact attempt stops this incident clock', () => {
  assert.deepEqual(responseClock({ ...alert, reached_out_at: '2026-12-25T01:00:00Z' }, new Date('2026-12-28T00:00:00Z')), { remind: false, notifyOwner: false });
});
test('legacy alerts do not trigger retrospective escalation', () => {
  assert.deepEqual(responseClock({ ...alert, response_started_at: null }, new Date('2027-01-01T00:00:00Z')), { remind: false, notifyOwner: false });
});
test('sent reminder and saved owner notice do not repeat; new incident does', () => {
  const now = new Date('2026-12-26T01:00:00Z');
  assert.deepEqual(responseClock({ ...alert, reminder_sent_at: '2026-12-25T12:00:00Z', owner_notified_at: '2026-12-26T00:00:00Z' }, now), { remind: false, notifyOwner: false });
  assert.deepEqual(responseClock(alert, now), { remind: true, notifyOwner: true });
});
