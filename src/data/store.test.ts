import assert from 'node:assert/strict';
import test from 'node:test';
import { buildSeedState } from './seed';
import { deleteTask, isValidState, toggleTaskCompletion } from './store';

const TEST_TODAY = '2026-12-18';

test('isValidState accepts clean seed state', () => {
  const seed = buildSeedState(TEST_TODAY);
  assert.equal(isValidState(seed), true);
});

test('isValidState rejects partial, malformed, or wrong-version payloads', () => {
  const seed = buildSeedState(TEST_TODAY);

  assert.equal(isValidState(null), false);
  assert.equal(isValidState('not-an-object'), false);
  assert.equal(isValidState({ version: 1, tasks: [] }), false);
  assert.equal(isValidState({ ...seed, version: 2 }), false);

  const missingPrefs = {
    ...seed,
    user: { ...seed.user, preferences: undefined },
  };
  assert.equal(isValidState(missingPrefs), false);

  const nonFinitePoints = {
    ...seed,
    user: { ...seed.user, pointsBalance: Number.NaN },
  };
  assert.equal(isValidState(nonFinitePoints), false);

  const missingArray = { ...seed, focusSessions: undefined };
  assert.equal(isValidState(missingArray), false);
});

test('buildSeedState reconciles pointTransactions sum with pointsBalance and enforces unique IDs', () => {
  const seed = buildSeedState(TEST_TODAY);
  const ledgerSum = seed.pointTransactions.reduce(
    (sum, entry) => sum + entry.pointsDelta,
    0
  );
  assert.equal(ledgerSum, seed.user.pointsBalance);

  const collections: Array<[string, Array<{ id: string }>]> = [
    ['goals', seed.goals],
    ['skills', seed.skills],
    ['missions', seed.missions],
    ['milestones', seed.milestones],
    ['tasks', seed.tasks],
    ['focusSessions', seed.focusSessions],
    ['achievements', seed.achievements],
    ['rewards', seed.rewards],
    ['pointTransactions', seed.pointTransactions],
    ['activityLogs', seed.activityLogs],
  ];

  for (const [name, items] of collections) {
    const ids = items.map((item) => item.id);
    assert.equal(
      new Set(ids).size,
      ids.length,
      `Duplicate ID detected in ${name}`
    );
  }
});

test('deleteTask removes task and unlinks referencing focusSessions without deleting sessions', () => {
  const seed = buildSeedState(TEST_TODAY);
  const targetTaskId = 'task-today-1';
  const beforeSessionCount = seed.focusSessions.length;
  assert.ok(seed.focusSessions.some((s) => s.taskId === targetTaskId));

  const next = deleteTask(seed, targetTaskId);

  assert.equal(next.tasks.some((t) => t.id === targetTaskId), false);
  assert.equal(next.focusSessions.length, beforeSessionCount);
  assert.equal(next.focusSessions.some((s) => s.taskId === targetTaskId), false);
  const unlinkedSession = next.focusSessions.find((s) => s.id === 'fs-12');
  assert.ok(unlinkedSession);
  assert.equal(unlinkedSession.taskId, undefined);
});

test('toggleTaskCompletion awards points once per task even across reopen and re-complete', () => {
  const seed = buildSeedState(TEST_TODAY);
  const pendingTask = seed.tasks.find((t) => t.status === 'pending' && t.priority === 'critical');
  assert.ok(pendingTask);

  const afterComplete = toggleTaskCompletion(seed, pendingTask.id);
  const txAfterFirst = afterComplete.pointTransactions.filter(
    (pt) => pt.sourceType === 'task-complete' && pt.sourceId === pendingTask.id
  );
  assert.equal(txAfterFirst.length, 1);
  assert.equal(afterComplete.user.pointsBalance, seed.user.pointsBalance + 50);

  const afterReopen = toggleTaskCompletion(afterComplete, pendingTask.id);
  const afterSecondComplete = toggleTaskCompletion(afterReopen, pendingTask.id);
  const txAfterSecond = afterSecondComplete.pointTransactions.filter(
    (pt) => pt.sourceType === 'task-complete' && pt.sourceId === pendingTask.id
  );
  assert.equal(txAfterSecond.length, 1);
  assert.equal(afterSecondComplete.user.pointsBalance, afterComplete.user.pointsBalance);
});

test('toggleTaskCompletion generates unique point transaction IDs for distinct tasks', () => {
  const seed = buildSeedState(TEST_TODAY);
  const pendingTasks = seed.tasks.filter((t) => t.status === 'pending').slice(0, 3);
  assert.equal(pendingTasks.length, 3);

  let current = seed;
  for (const task of pendingTasks) {
    current = toggleTaskCompletion(current, task.id);
  }

  const ptIds = current.pointTransactions.map((pt) => pt.id);
  assert.equal(new Set(ptIds).size, ptIds.length);
});
