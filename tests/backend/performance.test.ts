import { describe, expect, it } from 'vitest';
import { computePerformanceAnalytics } from '../../src/server/lib/performance.ts';

describe('computePerformanceAnalytics', () => {
  it('returns honest empty state with null completion and no fabricated activity', () => {
    const result = computePerformanceAnalytics({
      goals: [],
      missions: [],
      skills: [],
      objectives: [],
      focusSessions: [],
      todayKey: '2026-12-18',
      tzOffsetMinutes: 0,
      days: 14,
    });

    expect(result.overview).toEqual({
      totalObjectives: 0,
      completedObjectives: 0,
      pendingObjectives: 0,
      cancelledObjectives: 0,
      overallCompletionPercent: null,
      totalMissions: 0,
      activeMissions: 0,
      completedMissions: 0,
    });
    expect(result.consistency.currentStreakDays).toBe(0);
    expect(result.trends.days).toBe(14);
    expect(result.trends.daily).toHaveLength(14);
    expect(result.trends.weekly).toHaveLength(4);
    expect(result.trends.totals).toEqual({
      completedInRange: 0,
      plannedInRange: 0,
      focusMinutesInRange: 0,
      activeDaysInRange: 0,
      hasActivity: false,
    });
    expect(result.skills).toEqual({
      totalSkills: 0,
      trackedSkills: 0,
      averageProgressPercent: null,
      items: [],
      strongest: [],
      needsAttention: [],
    });
    expect(result.activity).toEqual({
      timeline: [],
      completedObjectives: [],
      updatedMissions: [],
      skills: [],
      focusSessions: [],
    });
    expect(result.focusHistory).toEqual([]);
    expect(result.meta.source).toBe('postgresql');
  });

  it('excludes CANCELLED objectives/missions and calculates skill strongest vs needsAttention accurately', () => {
    const t1 = new Date('2026-12-18T10:00:00.000Z');
    const t2 = new Date('2026-12-17T14:00:00.000Z');
    const t3 = new Date('2026-12-16T09:00:00.000Z');

    const result = computePerformanceAnalytics({
      goals: [
        {
          id: 'g1',
          title: 'Staff Readiness',
          status: 'IN_PROGRESS',
          targetDate: '2026-12-31',
          createdAt: t3,
        },
      ],
      missions: [
        {
          id: 'm1',
          goalId: 'g1',
          title: 'Active Mission',
          description: '',
          status: 'IN_PROGRESS',
          priority: 'high',
          startDate: '2026-12-01',
          dueDate: '2026-12-30',
          createdAt: t3,
          updatedAt: t2,
        },
        {
          id: 'm2',
          goalId: 'g1',
          title: 'Done Mission',
          description: '',
          status: 'COMPLETED',
          priority: 'medium',
          startDate: null,
          dueDate: null,
          createdAt: t3,
          updatedAt: t1,
        },
        {
          id: 'm3',
          goalId: null,
          title: 'Cancelled Mission',
          description: '',
          status: 'CANCELLED',
          priority: 'low',
          startDate: null,
          dueDate: null,
          createdAt: t3,
          updatedAt: t3,
        },
      ],
      skills: [
        { id: 's-mastered', name: 'SQL', category: 'Databases', description: '', updatedAt: t1 },
        { id: 's-mid', name: 'Algorithms', category: 'DSA', description: '', updatedAt: t2 },
        { id: 's-empty', name: 'Rust', category: 'Systems', description: '', updatedAt: t3 },
      ],
      objectives: [
        {
          id: 'o1',
          missionId: 'm1',
          skillId: 's-mastered',
          title: 'Tune query plans',
          description: '',
          status: 'COMPLETED',
          priority: 'high',
          estimatedMinutes: 45,
          actualMinutes: 45,
          dueDate: '2026-12-18',
          notes: '',
          completedAt: t1,
          createdAt: t3,
          updatedAt: t1,
        },
        {
          id: 'o2',
          missionId: 'm1',
          skillId: 's-mastered',
          title: 'Cancelled SQL task',
          description: '',
          status: 'CANCELLED',
          priority: 'low',
          estimatedMinutes: 15,
          actualMinutes: 0,
          dueDate: '2026-12-18',
          notes: '',
          completedAt: null,
          createdAt: t3,
          updatedAt: t3,
        },
        {
          id: 'o3',
          missionId: 'm1',
          skillId: 's-mid',
          title: 'Binary search drills',
          description: '',
          status: 'COMPLETED',
          priority: 'medium',
          estimatedMinutes: 30,
          actualMinutes: 30,
          dueDate: '2026-12-17',
          notes: '',
          completedAt: t2,
          createdAt: t3,
          updatedAt: t2,
        },
        {
          id: 'o4',
          missionId: 'm1',
          skillId: 's-mid',
          title: 'Graph DP set',
          description: '',
          status: 'IN_PROGRESS',
          priority: 'high',
          estimatedMinutes: 60,
          actualMinutes: 0,
          dueDate: '2026-12-18',
          notes: '',
          completedAt: null,
          createdAt: t3,
          updatedAt: t3,
        },
      ],
      focusSessions: [
        { id: 'f1', objectiveId: 'o1', durationMinutes: 50, startedAt: t1, completedAt: t1 },
      ],
      todayKey: '2026-12-18',
      tzOffsetMinutes: 0,
      days: 7,
    });

    // Overview excludes cancelled objectives and cancelled mission
    expect(result.overview).toEqual({
      totalObjectives: 3,
      completedObjectives: 2,
      pendingObjectives: 1,
      cancelledObjectives: 1,
      overallCompletionPercent: 67,
      totalMissions: 2,
      activeMissions: 1,
      completedMissions: 1,
    });

    // Trends (7-day window)
    expect(result.trends.daily).toHaveLength(7);
    expect(result.trends.totals).toEqual({
      completedInRange: 2,
      plannedInRange: 3,
      focusMinutesInRange: 50,
      activeDaysInRange: 2,
      hasActivity: true,
    });
    expect(result.consistency.currentStreakDays).toBe(2);

    // Current week bucket captures Dec 12..18
    const currentWeek = result.trends.weekly[3]!;
    expect(currentWeek.isCurrentWeek).toBe(true);
    expect(currentWeek.completed).toBe(2);
    expect(currentWeek.planned).toBe(3);
    expect(currentWeek.focusMinutes).toBe(50);

    // Skill analytics: SQL is 100%, Algorithms is 50%, Rust has no linked active objectives
    expect(result.skills.totalSkills).toBe(3);
    expect(result.skills.trackedSkills).toBe(2);
    expect(result.skills.averageProgressPercent).toBe(75);
    expect(result.skills.strongest.map((s) => [s.name, s.progressPercent])).toEqual([
      ['SQL', 100],
      ['Algorithms', 50],
    ]);
    // 100% SQL skill must NOT appear in needsAttention; unlinked Rust must NOT appear either
    expect(result.skills.needsAttention.map((s) => [s.name, s.progressPercent])).toEqual([
      ['Algorithms', 50],
    ]);

    // A 0% linked skill must NOT appear in strongest
    const zeroOnly = computePerformanceAnalytics({
      goals: [],
      missions: [],
      skills: [{ id: 's-zero', name: 'Go', category: 'Backend', description: '', updatedAt: t1 }],
      objectives: [
        {
          id: 'o-zero',
          missionId: null,
          skillId: 's-zero',
          title: 'Read Go spec',
          description: '',
          status: 'NOT_STARTED',
          priority: 'medium',
          estimatedMinutes: 30,
          actualMinutes: 0,
          dueDate: '2026-12-18',
          notes: '',
          completedAt: null,
          createdAt: t1,
          updatedAt: t1,
        },
      ],
      focusSessions: [],
      todayKey: '2026-12-18',
      tzOffsetMinutes: 0,
      days: 7,
    });
    expect(zeroOnly.skills.strongest).toEqual([]);
    expect(zeroOnly.skills.needsAttention.map((s) => s.name)).toEqual(['Go']);

    // Activity history sorted strictly by real timestamps desc
    expect(result.activity.completedObjectives.map((e) => e.entityId)).toEqual(['o1', 'o3']);
    expect(result.activity.updatedMissions[0]?.entityId).toBe('m2');
    expect(result.activity.skills.map((e) => e.entityId)).toEqual([
      's-mastered',
      's-mid',
      's-empty',
    ]);
    expect(result.activity.focusSessions).toHaveLength(1);
    expect(result.focusHistory[0]).toMatchObject({
      id: 'f1',
      durationMinutes: 50,
      objectiveId: 'o1',
      objectiveTitle: 'Tune query plans',
      skillId: 's-mastered',
      skillName: 'SQL',
    });
    expect(result.activity.timeline[0]?.occurredAt).toBe(t1.toISOString());
  });

  it('respects timezone offset when bucketing completion timestamps across midnight', () => {
    // 2026-12-18T01:30:00Z is 2026-12-18 07:00 in UTC+05:30 (tzOffsetMinutes = -330)
    // and 2026-12-17 17:30 in UTC-08:00 (tzOffsetMinutes = 480)
    const completedAt = new Date('2026-12-18T01:30:00.000Z');
    const base = {
      goals: [],
      missions: [],
      skills: [],
      objectives: [
        {
          id: 'o-tz',
          missionId: null,
          skillId: null,
          title: 'TZ check',
          description: '',
          status: 'COMPLETED' as const,
          priority: 'medium' as const,
          estimatedMinutes: 30,
          actualMinutes: 30,
          dueDate: '2026-12-18',
          notes: '',
          completedAt,
          createdAt: completedAt,
          updatedAt: completedAt,
        },
      ],
      focusSessions: [],
      todayKey: '2026-12-18',
      days: 7 as const,
    };

    const ist = computePerformanceAnalytics({ ...base, tzOffsetMinutes: -330 });
    expect(ist.trends.daily.find((d) => d.date === '2026-12-18')?.completed).toBe(1);
    expect(ist.trends.daily.find((d) => d.date === '2026-12-17')?.completed).toBe(0);

    const pst = computePerformanceAnalytics({ ...base, tzOffsetMinutes: 480 });
    expect(pst.trends.daily.find((d) => d.date === '2026-12-17')?.completed).toBe(1);
    expect(pst.trends.daily.find((d) => d.date === '2026-12-18')?.completed).toBe(0);
  });

  it('supports 30-day rolling window cleanly', () => {
    const result = computePerformanceAnalytics({
      goals: [],
      missions: [],
      skills: [],
      objectives: [],
      focusSessions: [],
      todayKey: '2026-12-18',
      tzOffsetMinutes: 0,
      days: 30,
    });
    expect(result.trends.days).toBe(30);
    expect(result.trends.daily).toHaveLength(30);
    expect(result.trends.daily[29]?.date).toBe('2026-12-18');
    expect(result.trends.daily[29]?.isToday).toBe(true);
    expect(result.trends.daily[0]?.date).toBe('2026-11-19');
  });
});
