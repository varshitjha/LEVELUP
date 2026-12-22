import { describe, expect, it } from 'vitest';
import {
  buildPlannerContext,
  buildSanitizedAiPayload,
  buildSyncedPlanSummary,
  validateAndNormalizeAiPlan,
  validateEditedPlanItems,
  validateScheduleConfig,
  type PlannerUserSnapshot,
  type StudyPlanConfig,
} from '../../src/server/lib/study-planner.ts';

const baseConfig: StudyPlanConfig = {
  planDate: '2026-12-19',
  startTime: '09:00',
  availableMinutes: 120,
  includeBreaks: false,
};

function makeSnapshot(): PlannerUserSnapshot {
  return {
    goals: [{ id: 'g1', title: 'Ship V2', status: 'IN_PROGRESS', priority: 'high', targetDate: null }],
    missions: [
      { id: 'm1', goalId: 'g1', title: 'Backend Reliability', status: 'IN_PROGRESS', priority: 'critical', dueDate: '2026-12-20' },
      { id: 'm2', goalId: 'g1', title: 'Polish Docs', status: 'NOT_STARTED', priority: 'low', dueDate: null },
    ],
    skills: [
      { id: 's1', name: 'PostgreSQL', category: 'Backend' },
      { id: 's2', name: 'Testing', category: 'Quality' },
    ],
    objectives: [
      {
        id: 'obj-1',
        missionId: 'm1',
        skillId: 's1',
        title: 'Add query indexes',
        status: 'IN_PROGRESS',
        priority: 'high',
        estimatedMinutes: 45,
        actualMinutes: 0,
        dueDate: '2026-12-19',
      },
      {
        id: 'obj-2',
        missionId: 'm2',
        skillId: 's2',
        title: 'Write smoke tests',
        status: 'NOT_STARTED',
        priority: 'medium',
        estimatedMinutes: 40,
        actualMinutes: 0,
        dueDate: null,
      },
      {
        id: 'obj-done',
        missionId: 'm1',
        skillId: 's1',
        title: 'Already completed',
        status: 'COMPLETED',
        priority: 'critical',
        estimatedMinutes: 30,
        actualMinutes: 30,
        dueDate: '2026-12-18',
      },
      {
        id: 'obj-cancelled',
        missionId: 'm1',
        skillId: 's2',
        title: 'Cancelled task',
        status: 'CANCELLED',
        priority: 'high',
        estimatedMinutes: 30,
        actualMinutes: 0,
        dueDate: '2026-12-18',
      },
    ],
    focusSessions: [
      { durationMinutes: 50, startedAt: new Date('2026-12-18T12:00:00Z'), completedAt: new Date('2026-12-18T12:50:00Z') },
    ],
    unlockedAchievementsCount: 2,
  };
}

describe('Study Planner domain logic', () => {
  it('ranks pending objectives using deadlines, priority, mission importance, status, and skill need', () => {
    const context = buildPlannerContext(makeSnapshot(), baseConfig, new Date('2026-12-19T08:00:00Z'));

    // Excludes COMPLETED and CANCELLED
    expect(context.candidates.map((c) => c.objectiveId)).toEqual(['obj-1', 'obj-2']);
    expect(context.candidates[0]!.priorityScore).toBeGreaterThan(context.candidates[1]!.priorityScore);

    // Testing has 0/1 (0%) complete, PostgreSQL has 1/2 (50%) complete -> Testing ranks first in skillFocus
    expect(context.skillFocus.map((s) => s.skillId)).toEqual(['s2', 's1']);
    expect(context.skillFocus[0]!.progressPercent).toBe(0);
    expect(context.skillFocus[1]!.progressPercent).toBe(50);

    // Sanitized payload excludes sensitive identity fields
    const payload = buildSanitizedAiPayload(context);
    expect(JSON.stringify(payload)).not.toContain('email');
    expect(JSON.stringify(payload)).not.toContain('passwordHash');
    expect(payload.pendingObjectives).toHaveLength(2);
  });

  it('rejects unrealistic schedule configurations', () => {
    expect(() => validateScheduleConfig({ ...baseConfig, availableMinutes: 10 })).toThrow();
    expect(() => validateScheduleConfig({ ...baseConfig, availableMinutes: 800 })).toThrow();
    expect(() => validateScheduleConfig({ ...baseConfig, startTime: '23:30', availableMinutes: 60 })).toThrow();
    expect(() => validateScheduleConfig({ ...baseConfig, startTime: '25:00' })).toThrow();
  });

  it('validates and hydrates AI plans strictly from user PostgreSQL records', () => {
    const context = buildPlannerContext(makeSnapshot(), { ...baseConfig, includeBreaks: true });
    const draft = validateAndNormalizeAiPlan(
      {
        summary: 'Focus on PostgreSQL indexes first, then testing.',
        items: [
          { type: 'study', objectiveId: 'obj-1', allocatedMinutes: 45, reason: 'Due today' },
          { type: 'break', allocatedMinutes: 10, reason: 'Short reset' },
          { type: 'study', objectiveId: 'obj-2', allocatedMinutes: 40, reason: 'Testing skill at 0%' },
        ],
      },
      context
    );

    expect(draft.totalPlannedMinutes).toBe(95);
    expect(draft.studyMinutes).toBe(85);
    expect(draft.breakMinutes).toBe(10);
    expect(draft.items[0]!.startTime).toBe('09:00');
    expect(draft.items[0]!.endTime).toBe('09:45');
    expect(draft.items[0]!.title).toBe('Add query indexes');
    expect(draft.items[1]!.startTime).toBe('09:45');
    expect(draft.items[1]!.endTime).toBe('09:55');
    expect(draft.items[2]!.startTime).toBe('09:55');
    expect(draft.items[2]!.endTime).toBe('10:35');
    expect(draft.items.every((item) => item.completed === false)).toBe(true);
  });

  it('rejects hallucinated objective IDs, duplicates, unexpected breaks, negative durations, and over-budget plans', () => {
    const context = buildPlannerContext(makeSnapshot(), baseConfig);

    // Hallucinated objective
    expect(() =>
      validateAndNormalizeAiPlan(
        { items: [{ type: 'study', objectiveId: 'fake-id', allocatedMinutes: 30 }] },
        context
      )
    ).toThrow(/not in your pending/i);

    // Completed objective is not allowed
    expect(() =>
      validateAndNormalizeAiPlan(
        { items: [{ type: 'study', objectiveId: 'obj-done', allocatedMinutes: 30 }] },
        context
      )
    ).toThrow(/not in your pending/i);

    // Duplicate objective
    expect(() =>
      validateAndNormalizeAiPlan(
        {
          items: [
            { type: 'study', objectiveId: 'obj-1', allocatedMinutes: 30 },
            { type: 'study', objectiveId: 'obj-1', allocatedMinutes: 30 },
          ],
        },
        context
      )
    ).toThrow(/duplicated/i);

    // Breaks when includeBreaks is false
    expect(() =>
      validateAndNormalizeAiPlan(
        {
          items: [
            { type: 'study', objectiveId: 'obj-1', allocatedMinutes: 30 },
            { type: 'break', allocatedMinutes: 10 },
          ],
        },
        context
      )
    ).toThrow(/breaks were disabled/i);

    // Negative duration
    expect(() =>
      validateAndNormalizeAiPlan(
        { items: [{ type: 'study', objectiveId: 'obj-1', allocatedMinutes: -15 }] },
        context
      )
    ).toThrow(/zero or negative/i);

    // Over budget
    expect(() =>
      validateAndNormalizeAiPlan(
        {
          items: [
            { type: 'study', objectiveId: 'obj-1', allocatedMinutes: 70 },
            { type: 'study', objectiveId: 'obj-2', allocatedMinutes: 60 },
          ],
        },
        context
      )
    ).toThrow(/exceeds available/i);
  });

  it('recomputes timestamps and enforces budget on edited plan items', () => {
    const context = buildPlannerContext(makeSnapshot(), baseConfig);
    const draft = validateAndNormalizeAiPlan(
      {
        items: [
          { type: 'study', objectiveId: 'obj-1', allocatedMinutes: 45 },
          { type: 'study', objectiveId: 'obj-2', allocatedMinutes: 40 },
        ],
      },
      context
    );

    const updated = validateEditedPlanItems('09:00', 120, draft.items, [
      { id: draft.items[0]!.id, allocatedMinutes: 60, completed: true },
      { id: draft.items[1]!.id, allocatedMinutes: 50, completed: false },
    ]);
    expect(updated[0]!.endTime).toBe('10:00');
    expect(updated[0]!.completed).toBe(true);
    expect(updated[1]!.startTime).toBe('10:00');
    expect(updated[1]!.endTime).toBe('10:50');

    // Exceeds budget
    expect(() =>
      validateEditedPlanItems('09:00', 120, draft.items, [
        { id: draft.items[0]!.id, allocatedMinutes: 80, completed: false },
        { id: draft.items[1]!.id, allocatedMinutes: 60, completed: false },
      ])
    ).toThrow(/exceeds available/i);

    // Empty plan rejected
    expect(() => validateEditedPlanItems('09:00', 120, draft.items, [])).toThrow(/at least one/i);
  });

  it('builds synchronized plan summaries across edits, breaks, completions, acceptance, and empty items', () => {
    expect(buildSyncedPlanSummary([], 120, 'DRAFT')).toBe('No blocks currently scheduled.');

    const context = buildPlannerContext(makeSnapshot(), { ...baseConfig, includeBreaks: true });
    const draft = validateAndNormalizeAiPlan(
      {
        summary: 'Original AI summary',
        items: [
          { type: 'study', objectiveId: 'obj-1', allocatedMinutes: 45 },
          { type: 'break', allocatedMinutes: 15 },
          { type: 'study', objectiveId: 'obj-2', allocatedMinutes: 40 },
        ],
      },
      context
    );

    const edited = validateEditedPlanItems('09:00', 120, draft.items, [
      { id: draft.items[0]!.id, allocatedMinutes: 60, completed: true },
      { id: draft.items[1]!.id, allocatedMinutes: 15, completed: false },
    ]);

    expect(buildSyncedPlanSummary(edited, 120, 'DRAFT')).toBe(
      'Scheduled 75m (60m study, 15m break) across 1 objective (1/1 done) covering PostgreSQL. 45m unallocated.'
    );

    const fullAccepted = validateEditedPlanItems('09:00', 120, draft.items, [
      { id: draft.items[0]!.id, allocatedMinutes: 60, completed: true },
      { id: draft.items[2]!.id, allocatedMinutes: 60, completed: false },
    ]);

    expect(buildSyncedPlanSummary(fullAccepted, 120, 'ACCEPTED')).toBe(
      'Accepted 120m across 2 objectives (1/2 done) covering PostgreSQL and Testing. Full time budget allocated.'
    );
  });
});
