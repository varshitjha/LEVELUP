import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeAverageSkillCompletion,
  computeGoalChain,
  computeMissionProgress,
  computeSkillCompletion,
  computeStreakDays,
  computeTodayProgress,
  computeUpcomingDeadlines,
  computeWeeklyFocusSummary,
  computeWeeklyPerformance,
  evaluateAchievements,
  formatMinutesToHours,
  formatRelativeDeadline,
  transitionTaskStatus,
} from './metrics';
import type { ActivityLog, FocusSession, Goal, LevelUpState, Milestone, Mission, Skill, Task } from '../types/domain';

const TODAY = '2026-12-18';

function makeTask(overrides: Partial<Task>): Task {
  return {
    id: 't-1',
    userId: 'u-1',
    title: 'Sample objective',
    description: '',
    type: 'daily',
    category: 'Engineering',
    priority: 'medium',
    status: 'pending',
    deadline: TODAY,
    scheduledDate: TODAY,
    estimatedMinutes: 45,
    actualMinutes: 0,
    notes: '',
    createdAt: '2026-12-18T08:00:00Z',
    ...overrides,
  };
}

test('computeTodayProgress calculates counts, percentages, and minutes accurately', () => {
  const tasks: Task[] = [
    makeTask({ id: '1', status: 'completed', estimatedMinutes: 45, actualMinutes: 50 }),
    makeTask({ id: '2', status: 'pending', estimatedMinutes: 60 }),
    makeTask({ id: '3', status: 'pending', estimatedMinutes: 30 }),
    makeTask({ id: '4', scheduledDate: '2026-12-17', status: 'completed', estimatedMinutes: 40 }),
  ];

  const result = computeTodayProgress(tasks, TODAY);
  assert.equal(result.total, 3);
  assert.equal(result.completed, 1);
  assert.equal(result.pending, 2);
  assert.equal(result.percentage, 33);
  assert.equal(result.estimatedMinutesRemaining, 90);
  assert.equal(result.actualMinutesCompleted, 50);
});

test('computeStreakDays counts consecutive days ending today or yesterday', () => {
  const logs: ActivityLog[] = [
    { id: '1', userId: 'u-1', date: '2026-12-18', eventType: 'task-completed', entityId: 'a', summary: '', createdAt: '' },
    { id: '2', userId: 'u-1', date: '2026-12-17', eventType: 'focus-completed', entityId: 'b', summary: '', createdAt: '' },
    { id: '3', userId: 'u-1', date: '2026-12-16', eventType: 'task-completed', entityId: 'c', summary: '', createdAt: '' },
    { id: '4', userId: 'u-1', date: '2026-12-14', eventType: 'task-completed', entityId: 'd', summary: '', createdAt: '' },
  ];
  assert.equal(computeStreakDays(logs, TODAY), 3);

  const withoutToday = logs.filter((l) => l.date !== TODAY);
  assert.equal(computeStreakDays(withoutToday, TODAY), 2);
});

test('computeWeeklyPerformance returns 7 days ending today with focus minutes', () => {
  const tasks: Task[] = [
    makeTask({ id: '1', scheduledDate: '2026-12-18', status: 'completed' }),
    makeTask({ id: '2', scheduledDate: '2026-12-18', status: 'pending' }),
    makeTask({ id: '3', scheduledDate: '2026-12-12', status: 'completed' }),
  ];
  const sessions: FocusSession[] = [
    { id: 's1', userId: 'u-1', durationMinutes: 50, breakMinutes: 10, date: '2026-12-18', completedAt: '', completed: true },
    { id: 's2', userId: 'u-1', durationMinutes: 25, breakMinutes: 5, date: '2026-12-18', completedAt: '', completed: false },
  ];
  const series = computeWeeklyPerformance(tasks, sessions, TODAY);
  assert.equal(series.length, 7);
  assert.equal(series[0].date, '2026-12-12');
  assert.equal(series[0].completed, 1);
  assert.equal(series[6].date, TODAY);
  assert.equal(series[6].isToday, true);
  assert.equal(series[6].completed, 1);
  assert.equal(series[6].planned, 2);
  assert.equal(series[6].focusMinutes, 50);
});

test('computeWeeklyFocusSummary sums completed sessions inside 7-day window', () => {
  const sessions: FocusSession[] = [
    { id: '1', userId: 'u-1', durationMinutes: 90, breakMinutes: 15, date: '2026-12-18', completedAt: '', completed: true },
    { id: '2', userId: 'u-1', durationMinutes: 60, breakMinutes: 10, date: '2026-12-12', completedAt: '', completed: true },
    { id: '3', userId: 'u-1', durationMinutes: 120, breakMinutes: 20, date: '2026-12-10', completedAt: '', completed: true },
  ];
  const summary = computeWeeklyFocusSummary(sessions, TODAY);
  assert.equal(summary.totalMinutes, 150);
  assert.equal(summary.totalHours, 2.5);
  assert.equal(summary.todayMinutes, 90);
  assert.equal(summary.sessionCount, 2);
});

test('computeSkillCompletion weights exercises, assessments, and projects strictly', () => {
  const skill: Skill = {
    id: 'sk-1',
    userId: 'u-1',
    pathName: 'SDE',
    name: 'Data Structures & Algorithms',
    description: '',
    currentLevel: 5,
    maxLevel: 10,
    completedExercises: 50,
    totalExercises: 100, // 0.5 * 45 = 22.5
    assessmentScoreAvg: 80, // 0.8 * 30 = 24
    completedProjects: 1,
    totalProjects: 2, // 0.5 * 25 = 12.5
    revisionCount: 12,
    lastPracticedDate: TODAY,
  };
  assert.equal(computeSkillCompletion(skill), 59);
  assert.equal(computeAverageSkillCompletion([skill]), 59);
});

test('computeMissionProgress combines tasks and milestones', () => {
  const mission: Mission = {
    id: 'm-1',
    userId: 'u-1',
    goalId: 'g-1',
    title: 'Master Sheet',
    description: '',
    category: 'SDE',
    deadline: '2027-01-15',
    status: 'active',
  };
  const tasks: Task[] = [
    makeTask({ id: 't1', missionId: 'm-1', status: 'completed' }),
    makeTask({ id: 't2', missionId: 'm-1', status: 'pending' }),
  ];
  const milestones: Milestone[] = [
    { id: 'ms1', missionId: 'm-1', title: 'Arrays', dueDate: TODAY, completed: true },
    { id: 'ms2', missionId: 'm-1', title: 'Graphs', dueDate: '2027-01-05', completed: false },
  ];
  const p = computeMissionProgress(mission, tasks, milestones);
  assert.equal(p.completedItems, 2);
  assert.equal(p.totalItems, 4);
  assert.equal(p.percentage, 50);
  assert.equal(p.completedMilestones, 1);
});

test('computeGoalChain links task -> skill -> mission -> goal', () => {
  const goals: Goal[] = [{ id: 'g-1', userId: 'u-1', title: 'SDE Ready', description: '', category: 'Career', targetDate: '2027-03-01', status: 'active', createdAt: '' }];
  const missions: Mission[] = [{ id: 'm-1', userId: 'u-1', goalId: 'g-1', title: 'Striver 180', description: '', category: 'DSA', deadline: '2027-01-20', status: 'active' }];
  const skills: Skill[] = [{ id: 'sk-1', userId: 'u-1', pathName: 'SDE', name: 'DSA', description: '', currentLevel: 6, maxLevel: 10, completedExercises: 40, totalExercises: 80, assessmentScoreAvg: 82, completedProjects: 1, totalProjects: 2, revisionCount: 8, lastPracticedDate: TODAY }];
  const task = makeTask({ skillId: 'sk-1', missionId: 'm-1' });
  const chain = computeGoalChain(task, skills, missions, goals);
  assert.equal(chain.skill?.name, 'DSA');
  assert.equal(chain.mission?.title, 'Striver 180');
  assert.equal(chain.goal?.title, 'SDE Ready');
});

test('transitionTaskStatus sets and clears completion timestamps', () => {
  const pending = makeTask({ status: 'pending', estimatedMinutes: 40, actualMinutes: 0 });
  const done = transitionTaskStatus(pending, 'completed', '2026-12-18T12:00:00Z');
  assert.equal(done.status, 'completed');
  assert.equal(done.completedAt, '2026-12-18T12:00:00Z');
  assert.equal(done.actualMinutes, 40);

  const reopened = transitionTaskStatus(done, 'pending', '2026-12-18T12:05:00Z');
  assert.equal(reopened.status, 'pending');
  assert.equal(reopened.completedAt, undefined);
});

test('computeUpcomingDeadlines sorts by date then priority and excludes completed', () => {
  const tasks: Task[] = [
    makeTask({ id: 'a', deadline: '2026-12-20', priority: 'low' }),
    makeTask({ id: 'b', deadline: '2026-12-18', priority: 'medium' }),
    makeTask({ id: 'c', deadline: '2026-12-18', priority: 'critical' }),
    makeTask({ id: 'd', deadline: '2026-12-17', priority: 'high', status: 'completed' }),
  ];
  const upcoming = computeUpcomingDeadlines(tasks, 5);
  assert.deepEqual(upcoming.map((t) => t.id), ['c', 'b', 'a']);
});

test('formatRelativeDeadline and formatMinutesToHours return human-readable strings', () => {
  assert.equal(formatRelativeDeadline('2026-12-17', TODAY).tone, 'overdue');
  assert.equal(formatRelativeDeadline('2026-12-18', TODAY).label, 'Due today');
  assert.equal(formatRelativeDeadline('2026-12-19', TODAY).label, 'Due tomorrow');
  assert.equal(formatMinutesToHours(45), '45m');
  assert.equal(formatMinutesToHours(120), '2h');
  assert.equal(formatMinutesToHours(155), '2h 35m');
});

test('evaluateAchievements unlocks daily sweep when all today tasks are completed', () => {
  const state = {
    version: 1,
    user: { id: 'u-1', name: 'Test', email: '', track: '', timezone: '', pointsBalance: 0, preferences: { dailyFocusTargetMinutes: 120, weeklyFocusTargetHours: 14, dailyObjectiveTarget: 5, notificationsEnabled: true, theme: 'graphite-dark' } },
    goals: [],
    skills: [],
    skillPrerequisites: [],
    missions: [],
    milestones: [],
    tasks: [makeTask({ id: '1', status: 'completed' })],
    focusSessions: [],
    achievements: [
      { id: 'a-1', userId: 'u-1', key: 'daily-sweep', title: 'Daily Sweep', description: '', unlockCondition: '', category: 'Consistency', currentValue: 0, targetValue: 1 },
    ],
    rewards: [],
    pointTransactions: [],
    activityLogs: [],
  } as LevelUpState;

  const updated = evaluateAchievements(state, TODAY, '2026-12-18T14:00:00Z');
  assert.equal(updated[0].currentValue, 1);
  assert.equal(updated[0].unlockedAt, '2026-12-18T14:00:00Z');
});
