import { describe, expect, it } from 'vitest';
import {
  computeGoalCompletion,
  computeMissionCompletion,
  computeSkillCompletion,
  isDateOverdue,
} from '../../src/server/lib/progress.ts';

describe('Mission Control progress engine', () => {
  it('computes mission completion excluding CANCELLED objectives', () => {
    const result = computeMissionCompletion('IN_PROGRESS', [
      { status: 'COMPLETED' },
      { status: 'COMPLETED' },
      { status: 'IN_PROGRESS' },
      { status: 'CANCELLED' },
    ]);

    expect(result).toEqual({
      totalObjectives: 4,
      activeObjectives: 3,
      completedObjectives: 2,
      completionPercent: 67,
    });
  });

  it('returns 100% for empty completed mission and 0% for empty open mission', () => {
    expect(computeMissionCompletion('COMPLETED', []).completionPercent).toBe(100);
    expect(computeMissionCompletion('NOT_STARTED', []).completionPercent).toBe(0);
    expect(computeMissionCompletion('IN_PROGRESS', [{ status: 'CANCELLED' }]).completionPercent).toBe(0);
    expect(computeMissionCompletion('COMPLETED', [{ status: 'CANCELLED' }]).completionPercent).toBe(100);
  });

  it('computes goal completion as rounded average of active missions', () => {
    const result = computeGoalCompletion('IN_PROGRESS', [
      { status: 'COMPLETED', completionPercent: 100 },
      { status: 'IN_PROGRESS', completionPercent: 50 },
      { status: 'NOT_STARTED', completionPercent: 0 },
      { status: 'CANCELLED', completionPercent: 100 },
    ]);

    expect(result).toEqual({
      totalMissions: 4,
      activeMissions: 3,
      completedMissions: 1,
      completionPercent: 50,
    });
  });

  it('returns 100% for empty completed goal and 0% for empty open goal', () => {
    expect(computeGoalCompletion('COMPLETED', []).completionPercent).toBe(100);
    expect(computeGoalCompletion('ON_HOLD', []).completionPercent).toBe(0);
  });

  it('flags overdue dates strictly for active items before today', () => {
    expect(isDateOverdue('2026-01-01', 'NOT_STARTED', '2026-01-02')).toBe(true);
    expect(isDateOverdue('2026-01-02', 'IN_PROGRESS', '2026-01-02')).toBe(false);
    expect(isDateOverdue('2026-01-01', 'COMPLETED', '2026-01-02')).toBe(false);
    expect(isDateOverdue('2026-01-01', 'CANCELLED', '2026-01-02')).toBe(false);
    expect(isDateOverdue(null, 'NOT_STARTED', '2026-01-02')).toBe(false);
  });

  it('computes skill completion excluding CANCELLED and returns null when no active objectives exist', () => {
    expect(computeSkillCompletion([])).toEqual({
      totalObjectives: 0,
      completedObjectives: 0,
      pendingObjectives: 0,
      cancelledObjectives: 0,
      progressPercent: null,
      hasData: false,
    });

    expect(computeSkillCompletion([{ status: 'CANCELLED' }])).toEqual({
      totalObjectives: 0,
      completedObjectives: 0,
      pendingObjectives: 0,
      cancelledObjectives: 1,
      progressPercent: null,
      hasData: false,
    });

    expect(
      computeSkillCompletion([
        { status: 'COMPLETED' },
        { status: 'IN_PROGRESS' },
        { status: 'NOT_STARTED' },
        { status: 'ON_HOLD' },
        { status: 'CANCELLED' },
      ])
    ).toEqual({
      totalObjectives: 4,
      completedObjectives: 1,
      pendingObjectives: 3,
      cancelledObjectives: 1,
      progressPercent: 25,
      hasData: true,
    });
  });
});
