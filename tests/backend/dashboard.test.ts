import { describe, expect, it } from 'vitest';
import {
  buildRecentActivity,
  computeAchievements,
  computeConsistencyStreak,
  computeDailyProgress,
  computeDashboardOverviewData,
  computeSkillsProgress,
  computeWeeklyFocus,
  computeWeeklyPerformance,
  getWeekdayShort,
  shiftDateKey,
  toLocalDateKey,
  type DashboardAchievementRow,
  type DashboardFocusSessionInput,
  type DashboardGoalInput,
  type DashboardMissionInput,
  type DashboardObjectiveInput,
  type DashboardPointTxRow,
  type DashboardSkillInput,
} from '../../src/server/lib/dashboard.ts';

function makeObjective(overrides: Partial<DashboardObjectiveInput> = {}): DashboardObjectiveInput {
  const now = new Date('2026-05-10T10:00:00.000Z');
  return {
    id: overrides.id ?? 'obj-1',
    missionId: overrides.missionId ?? null,
    skillId: overrides.skillId ?? null,
    title: overrides.title ?? 'Solve graphs problem',
    description: overrides.description ?? '',
    status: overrides.status ?? 'NOT_STARTED',
    priority: overrides.priority ?? 'medium',
    estimatedMinutes: overrides.estimatedMinutes ?? 30,
    actualMinutes: overrides.actualMinutes ?? 0,
    dueDate: overrides.dueDate ?? null,
    notes: overrides.notes ?? '',
    completedAt: overrides.completedAt ?? null,
    createdAt: overrides.createdAt ?? now,
    updatedAt: overrides.updatedAt ?? now,
  };
}

function makeFocus(overrides: Partial<DashboardFocusSessionInput> = {}): DashboardFocusSessionInput {
  const startedAt = overrides.startedAt ?? new Date('2026-05-10T09:00:00.000Z');
  return {
    id: overrides.id ?? 'focus-1',
    objectiveId: overrides.objectiveId ?? null,
    durationMinutes: overrides.durationMinutes ?? 45,
    startedAt,
    completedAt: overrides.completedAt !== undefined ? overrides.completedAt : new Date('2026-05-10T09:45:00.000Z'),
  };
}

describe('Dashboard timezone helpers', () => {
  it('converts UTC timestamps across positive, zero, and negative offsets', () => {
    const midnightUtc = new Date('2026-05-10T01:30:00.000Z');
    // UTC (0) => 2026-05-10
    expect(toLocalDateKey(midnightUtc, 0)).toBe('2026-05-10');
    // UTC-5 (getTimezoneOffset = +300) => 2026-05-09 20:30
    expect(toLocalDateKey(midnightUtc, 300)).toBe('2026-05-09');
    // UTC+5:30 (getTimezoneOffset = -330) => 2026-05-10 07:00
    expect(toLocalDateKey(midnightUtc, -330)).toBe('2026-05-10');

    const lateUtc = new Date('2026-05-10T22:00:00.000Z');
    // UTC+5:30 => next day 2026-05-11 03:30
    expect(toLocalDateKey(lateUtc, -330)).toBe('2026-05-11');
  });

  it('shifts date keys cleanly across month boundaries and computes weekday shorts', () => {
    expect(shiftDateKey('2026-05-01', -1)).toBe('2026-04-30');
    expect(shiftDateKey('2026-04-30', 1)).toBe('2026-05-01');
    expect(getWeekdayShort('2026-05-10')).toBe('Sun');
    expect(getWeekdayShort('2026-05-11')).toBe('Mon');
  });
});

describe('computeDailyProgress', () => {
  it('returns zeroed metrics when no objectives are scheduled today', () => {
    const result = computeDailyProgress(
      [makeObjective({ id: 'o1', dueDate: '2026-05-11', status: 'NOT_STARTED' })],
      '2026-05-10'
    );
    expect(result).toEqual({
      date: '2026-05-10',
      total: 0,
      completed: 0,
      pending: 0,
      percentage: 0,
      estimatedMinutesRemaining: 0,
    });
  });

  it('counts completed vs pending scheduled today and excludes CANCELLED', () => {
    const result = computeDailyProgress(
      [
        makeObjective({ id: 'o1', dueDate: '2026-05-10', status: 'COMPLETED', estimatedMinutes: 45 }),
        makeObjective({ id: 'o2', dueDate: '2026-05-10', status: 'IN_PROGRESS', estimatedMinutes: 60 }),
        makeObjective({ id: 'o3', dueDate: '2026-05-10', status: 'NOT_STARTED', estimatedMinutes: 30 }),
        makeObjective({ id: 'o4', dueDate: '2026-05-10', status: 'CANCELLED', estimatedMinutes: 90 }),
      ],
      '2026-05-10'
    );
    expect(result).toEqual({
      date: '2026-05-10',
      total: 3,
      completed: 1,
      pending: 2,
      percentage: 33,
      estimatedMinutesRemaining: 90,
    });
  });
});

describe('computeConsistencyStreak', () => {
  it('returns zero when there are no completed objectives or focus sessions', () => {
    const result = computeConsistencyStreak(
      [makeObjective({ status: 'IN_PROGRESS', completedAt: null })],
      [makeFocus({ completedAt: null, durationMinutes: 30 })],
      '2026-05-10',
      0
    );
    expect(result).toEqual({
      currentStreakDays: 0,
      activeToday: false,
      totalActiveDays: 0,
      lastActiveDate: null,
    });
  });

  it('counts consecutive active days from objectives and focus sessions ending today', () => {
    const result = computeConsistencyStreak(
      [
        makeObjective({
          id: 'o1',
          status: 'COMPLETED',
          completedAt: new Date('2026-05-10T08:00:00.000Z'),
        }),
        makeObjective({
          id: 'o2',
          status: 'COMPLETED',
          completedAt: new Date('2026-05-08T12:00:00.000Z'),
        }),
        // Earlier isolated day separated by gap on May 7
        makeObjective({
          id: 'o3',
          status: 'COMPLETED',
          completedAt: new Date('2026-05-06T12:00:00.000Z'),
        }),
      ],
      [
        makeFocus({
          id: 'f1',
          completedAt: new Date('2026-05-09T14:00:00.000Z'),
          durationMinutes: 25,
        }),
      ],
      '2026-05-10',
      0
    );
    expect(result).toEqual({
      currentStreakDays: 3,
      activeToday: true,
      totalActiveDays: 4,
      lastActiveDate: '2026-05-10',
    });
  });

  it('keeps streak alive when active yesterday but not yet today', () => {
    const result = computeConsistencyStreak(
      [
        makeObjective({
          id: 'o1',
          status: 'COMPLETED',
          completedAt: new Date('2026-05-09T15:00:00.000Z'),
        }),
        makeObjective({
          id: 'o2',
          status: 'COMPLETED',
          completedAt: new Date('2026-05-08T15:00:00.000Z'),
        }),
      ],
      [],
      '2026-05-10',
      0
    );
    expect(result).toEqual({
      currentStreakDays: 2,
      activeToday: false,
      totalActiveDays: 2,
      lastActiveDate: '2026-05-09',
    });
  });

  it('breaks streak when last activity was two or more days ago', () => {
    const result = computeConsistencyStreak(
      [
        makeObjective({
          id: 'o1',
          status: 'COMPLETED',
          completedAt: new Date('2026-05-08T15:00:00.000Z'),
        }),
      ],
      [],
      '2026-05-10',
      0
    );
    expect(result.currentStreakDays).toBe(0);
    expect(result.totalActiveDays).toBe(1);
    expect(result.lastActiveDate).toBe('2026-05-08');
  });
});

describe('computeWeeklyFocus', () => {
  it('reports hasData=false when no completed positive-duration sessions exist in window', () => {
    const result = computeWeeklyFocus(
      [
        makeFocus({ id: 'f1', completedAt: null, durationMinutes: 50 }),
        makeFocus({ id: 'f2', completedAt: new Date('2026-05-01T10:00:00.000Z'), durationMinutes: 40 }),
        makeFocus({ id: 'f3', completedAt: new Date('2026-05-10T10:00:00.000Z'), durationMinutes: 0 }),
      ],
      '2026-05-10',
      0
    );
    expect(result).toEqual({
      totalMinutes: 0,
      todayMinutes: 0,
      sessionCount: 0,
      hasData: false,
    });
  });

  it('sums sessions strictly within the rolling 7-day window (today-6 .. today)', () => {
    const result = computeWeeklyFocus(
      [
        // Outside window (7 days ago)
        makeFocus({ id: 'f-old', completedAt: new Date('2026-05-03T23:59:59.000Z'), durationMinutes: 90 }),
        // Exact start of window (6 days ago)
        makeFocus({ id: 'f-start', completedAt: new Date('2026-05-04T00:00:00.000Z'), durationMinutes: 30 }),
        // Today
        makeFocus({ id: 'f-today', completedAt: new Date('2026-05-10T09:00:00.000Z'), durationMinutes: 45 }),
      ],
      '2026-05-10',
      0
    );
    expect(result).toEqual({
      totalMinutes: 75,
      todayMinutes: 45,
      sessionCount: 2,
      hasData: true,
    });
  });
});

describe('computeWeeklyPerformance', () => {
  it('returns 7 rolling day entries with planned, completed, and focus minutes', () => {
    const series = computeWeeklyPerformance(
      [
        makeObjective({ id: 'o1', dueDate: '2026-05-04', status: 'NOT_STARTED' }),
        makeObjective({
          id: 'o2',
          dueDate: '2026-05-10',
          status: 'COMPLETED',
          completedAt: new Date('2026-05-10T11:00:00.000Z'),
        }),
        makeObjective({ id: 'o3', dueDate: '2026-05-10', status: 'CANCELLED' }),
      ],
      [makeFocus({ id: 'f1', completedAt: new Date('2026-05-10T12:00:00.000Z'), durationMinutes: 50 })],
      '2026-05-10',
      0
    );
    expect(series).toHaveLength(7);
    expect(series[0]).toMatchObject({ date: '2026-05-04', planned: 1, completed: 0, focusMinutes: 0, isToday: false });
    expect(series[6]).toMatchObject({ date: '2026-05-10', planned: 1, completed: 1, focusMinutes: 50, isToday: true });
  });
});

describe('computeSkillsProgress', () => {
  it('returns null progressPercent for skills with zero linked active objectives', () => {
    const skills: DashboardSkillInput[] = [
      { id: 's1', name: 'Algorithms', category: 'CS', description: '' },
      { id: 's2', name: 'System Design', category: 'Architecture', description: '' },
    ];
    const objectives: DashboardObjectiveInput[] = [
      makeObjective({ id: 'o1', skillId: 's1', status: 'COMPLETED' }),
      makeObjective({ id: 'o2', skillId: 's1', status: 'IN_PROGRESS' }),
      makeObjective({ id: 'o3', skillId: 's2', status: 'CANCELLED' }),
    ];

    const result = computeSkillsProgress(skills, objectives);
    expect(result.trackedCount).toBe(1);
    expect(result.averageProgressPercent).toBe(50);
    expect(result.items[0]).toMatchObject({ id: 's1', progressPercent: 50, hasData: true, completedObjectives: 1, totalObjectives: 2 });
    expect(result.items[1]).toMatchObject({ id: 's2', progressPercent: null, hasData: false, completedObjectives: 0, totalObjectives: 0 });
  });
});

describe('computeAchievements & buildRecentActivity', () => {
  it('computes honest unlocked status strictly from stored rows and live progress', () => {
    const stored: DashboardAchievementRow[] = [
      {
        id: 'ach-1',
        achievementType: 'first_objective',
        unlockedAt: new Date('2026-05-10T10:00:00.000Z'),
      },
    ];
    const list = computeAchievements({
      objectives: [makeObjective({ status: 'COMPLETED', completedAt: new Date('2026-05-10T10:00:00.000Z') })],
      missions: [],
      skills: [],
      focusSessions: [makeFocus({ durationMinutes: 60 })],
      storedRows: stored,
    });

    const firstObj = list.find((a) => a.key === 'first_objective');
    const firstFocus = list.find((a) => a.key === 'first_focus_session');
    const focus600 = list.find((a) => a.key === 'focus_600');

    expect(firstObj?.unlocked).toBe(true);
    expect(firstObj?.unlockedAt).toBe('2026-05-10T10:00:00.000Z');
    expect(firstFocus?.unlocked).toBe(false); // never fabricated without a persisted row
    expect(firstFocus?.unlockedAt).toBeNull();
    expect(focus600?.unlocked).toBe(false);
    expect(focus600?.progressPercent).toBe(10);
  });

  it('orders recent activity newest first and caps at 8 entries', () => {
    const objectives: DashboardObjectiveInput[] = Array.from({ length: 5 }, (_, i) =>
      makeObjective({
        id: `o-${i}`,
        title: `Obj ${i}`,
        status: 'COMPLETED',
        completedAt: new Date(`2026-05-10T0${i + 1}:00:00.000Z`),
      })
    );
    const pointTransactions: DashboardPointTxRow[] = Array.from({ length: 5 }, (_, i) => ({
      id: `tx-${i}`,
      amount: 40,
      transactionType: 'task_complete',
      sourceId: `o-${i}`,
      description: `Points ${i}`,
      createdAt: new Date(`2026-05-10T1${i}:00:00.000Z`),
    }));
    const missions: DashboardMissionInput[] = [
      {
        id: 'm1',
        goalId: null,
        title: 'Launch API',
        description: '',
        status: 'IN_PROGRESS',
        priority: 'high',
        startDate: null,
        dueDate: null,
        createdAt: new Date('2026-05-09T10:00:00.000Z'),
        updatedAt: new Date('2026-05-09T10:00:00.000Z'),
      },
    ];
    const goals: DashboardGoalInput[] = [
      {
        id: 'g1',
        title: 'Become Staff Eng',
        status: 'IN_PROGRESS',
        targetDate: null,
        createdAt: new Date('2026-05-08T10:00:00.000Z'),
      },
    ];

    const activity = buildRecentActivity({ objectives, missions, goals, pointTransactions });
    expect(activity).toHaveLength(8);
    expect(activity[0]?.id).toBe('tx:tx-4');
    expect(activity[0]?.detail).toBe('+40 pts');
  });

  it('prefers ledger sum over stale user pointsBalance when transactions exist', () => {
    const overview = computeDashboardOverviewData({
      user: { id: 'u1', name: 'Riya', email: 'riya@example.com', track: 'Backend', pointsBalance: 999 },
      goals: [],
      missions: [],
      skills: [],
      objectives: [],
      focusSessions: [],
      achievements: [],
      pointTransactions: [
        {
          id: 'tx-1',
          amount: 40,
          transactionType: 'task_complete',
          sourceId: 'o-1',
          description: 'Completed objective',
          createdAt: new Date('2026-05-10T10:00:00.000Z'),
        },
      ],
      todayKey: '2026-05-10',
      tzOffsetMinutes: 0,
    });
    expect(overview.summary.totalPoints).toBe(40);
    expect(overview.meta.source).toBe('postgresql');
    expect(overview.meta.hasMilestonesTable).toBe(false);
  });
});
