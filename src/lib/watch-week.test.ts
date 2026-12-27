import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildWatchWeek, confirmDisplayedAlerts } from './watch-week';

test('Watch shows exactly seven dates, oldest first, ending in the supplied local day', () => {
  assert.deepEqual(buildWatchWeek('2026-12-26', []).map((d) => d.date), ['2026-12-20', '2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24', '2026-12-25', '2026-12-26']);
});
test('recorded silence stays amber and distinct from breach; missing reports are neutral', () => {
  const week = buildWatchWeek('2026-12-26', [{ checkin_date: '2026-12-24', status: 'missed' }, { checkin_date: '2026-12-25', status: 'breached' }, { checkin_date: '2026-12-26', status: 'completed' }]);
  assert.deepEqual(week.slice(-3).map((d) => d.mark), ['missed', 'breached', 'completed']);
  assert.equal(week[0]!.label, 'Unreported');
});
test('pre-start days owe nothing and today without a report stays open', () => {
  const week = buildWatchWeek('2026-12-26', [], '2026-12-25');
  assert.equal(week[0]!.mark, 'none');
  assert.equal(week[6]!.label, 'Open');
});
test('one contact action confirms every displayed alert exactly once, never another incident', async () => {
  const seen: string[] = [];
  await confirmDisplayedAlerts([{ notification_id: 'a' }, { notification_id: 'b' }, { notification_id: 'a' }], async (id) => { seen.push(id); });
  assert.deepEqual(seen, ['a', 'b']);
});
test('a failed confirmation stops and reports failure rather than claiming all alerts cleared', async () => {
  const seen: string[] = [];
  await assert.rejects(confirmDisplayedAlerts([{ notification_id: 'a' }, { notification_id: 'b' }], async (id) => { seen.push(id); throw new Error('failed'); }), /failed/);
  assert.deepEqual(seen, ['a']);
});