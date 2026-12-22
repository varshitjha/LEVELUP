import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildCompletePayload,
  computeSessionDurationMinutes,
  formatElapsedClock,
  getElapsedMs,
  isValidActiveFocusDraft,
  pauseTimerDraft,
  resumeTimerDraft,
  startTimerDraft,
} from './focusTimer.ts';

test('start -> pause -> resume tracks active elapsed time accurately', () => {
  const start = 1_700_000_000_000;
  const running = startTimerDraft({
    id: '11111111-1111-4111-8111-111111111111',
    userId: 'user-1',
    nowMs: start,
    objectiveId: 'obj-1',
    skillId: 'skill-1',
  });

  // 10 minutes elapsed while running
  assert.equal(getElapsedMs(running, start + 600_000), 600_000);

  // Pause at 10m; 20m pass while paused (must NOT count)
  const paused = pauseTimerDraft(running, start + 600_000);
  assert.equal(paused.status, 'paused');
  assert.equal(getElapsedMs(paused, start + 1_800_000), 600_000);

  // Resume at 30m wall-clock; run for 15 more minutes => 25m total
  const resumed = resumeTimerDraft(paused, start + 1_800_000);
  assert.equal(resumed.status, 'running');
  assert.equal(getElapsedMs(resumed, start + 2_700_000), 1_500_000);

  const payload = buildCompletePayload(resumed, start + 2_700_000);
  assert.ok(payload);
  assert.equal(payload.durationMinutes, 25);
  assert.equal(payload.objectiveId, 'obj-1');
  assert.equal(payload.skillId, 'skill-1');
  assert.equal(payload.id, running.id);
});

test('computeSessionDurationMinutes rejects sub-30s interrupted starts and rounds accurately', () => {
  assert.equal(computeSessionDurationMinutes(0), 0);
  assert.equal(computeSessionDurationMinutes(12_000), 0);
  assert.equal(computeSessionDurationMinutes(29_999), 0);
  assert.equal(computeSessionDurationMinutes(30_000), 1);
  assert.equal(computeSessionDurationMinutes(90_000), 2);
  assert.equal(computeSessionDurationMinutes(25 * 60_000 + 20_000), 25);
  assert.equal(computeSessionDurationMinutes(25 * 60_000 + 30_000), 26);
  assert.equal(computeSessionDurationMinutes(900 * 60_000), 720);
});

test('formatElapsedClock formats MM:SS and HH:MM:SS cleanly', () => {
  assert.equal(formatElapsedClock(0), '00:00');
  assert.equal(formatElapsedClock(65_000), '01:05');
  assert.equal(formatElapsedClock(3_599_000), '59:59');
  assert.equal(formatElapsedClock(3_661_000), '01:01:01');
});

test('isValidActiveFocusDraft enforces user isolation and valid structure', () => {
  const valid = startTimerDraft({
    id: '22222222-2222-4222-8222-222222222222',
    userId: 'user-a',
    nowMs: 1_700_000_000_000,
    objectiveId: null,
    skillId: null,
  });

  assert.equal(isValidActiveFocusDraft(valid, 'user-a'), true);
  assert.equal(isValidActiveFocusDraft(valid, 'user-b'), false);
  assert.equal(isValidActiveFocusDraft({ ...valid, status: 'paused', runningSinceMs: 123 }, 'user-a'), false);
  assert.equal(isValidActiveFocusDraft({ ...valid, accumulatedMs: -5 }, 'user-a'), false);
  assert.equal(isValidActiveFocusDraft(null, 'user-a'), false);
});
