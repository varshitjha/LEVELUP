import { describe, expect, it } from 'vitest';
import {
  ACHIEVEMENT_CATALOG,
  buildAchievementHistory,
  buildAchievementList,
  buildAchievementOverviewSummary,
  computeAchievementMetrics,
  computeLongestObjectiveStreakDays,
  findEligibleNewAchievements,
  type AchievementObjectiveInput,
} from '../../src/server/lib/achievements.ts';

function obj(overrides: Partial<AchievementObjectiveInput> = {}): AchievementObjectiveInput {
  return {
    id: overrides.id ?? 'o1',
    skillId: overrides.skillId ?? null,
    status: overrides.status ?? 'COMPLETED',
    completedAt:
      overrides.completedAt !== undefined
        ? overrides.completedAt
        : new Date('2026-12-10T12:00:00.000Z'),
  };
}

describe('Achievement Engine catalogue & pure logic', () => {
  it('defines a minimal, valid catalogue strictly across the four core categories', () => {
    const keys = new Set<string>();
    const categories = new Set<string>();
    for (const def of ACHIEVEMENT_CATALOG) {
      expect(keys.has(def.key)).toBe(false);
      keys.add(def.key);
      categories.add(def.category);
      expect(def.targetValue).toBeGreaterThan(0);
      expect(def.pointsReward).toBeGreaterThan(0);
    }
    expect([...categories].sort()).toEqual(['focus', 'missions', 'objectives', 'skills']);
    expect(ACHIEVEMENT_CATALOG).toHaveLength(9);
  });

  it('computes longest consecutive objective completion streak and ignores focus sessions', () => {
    expect(computeLongestObjectiveStreakDays([])).toBe(0);

    const streak = computeLongestObjectiveStreakDays([
      obj({ id: '1', completedAt: new Date('2026-12-01T10:00:00.000Z') }),
      obj({ id: '2', completedAt: new Date('2026-12-02T10:00:00.000Z') }),
      // gap on Dec 3
      obj({ id: '3', completedAt: new Date('2026-12-04T08:00:00.000Z') }),
      obj({ id: '4', completedAt: new Date('2026-12-04T20:00:00.000Z') }), // same day deduped
      obj({ id: '5', completedAt: new Date('2026-12-05T10:00:00.000Z') }),
      obj({ id: '6', completedAt: new Date('2026-12-06T10:00:00.000Z') }),
      obj({ id: '7', status: 'IN_PROGRESS', completedAt: null }),
    ]);
    expect(streak).toBe(3);
  });

  it('evaluates all four category metrics accurately including skill mastery >= 3 active objectives', () => {
    const metrics = computeAchievementMetrics({
      objectives: [
        obj({ id: 'o1', skillId: 's1', completedAt: new Date('2026-12-10T10:00:00.000Z') }),
        obj({ id: 'o2', skillId: 's1', completedAt: new Date('2026-12-11T10:00:00.000Z') }),
        obj({ id: 'o3', skillId: 's1', completedAt: new Date('2026-12-12T10:00:00.000Z') }),
        // Cancelled objective does not block mastery
        obj({ id: 'o4', skillId: 's1', status: 'CANCELLED', completedAt: null }),
        // Skill s2 only has 2 active completed objectives -> not mastered yet
        obj({ id: 'o5', skillId: 's2' }),
        obj({ id: 'o6', skillId: 's2' }),
        // Deleted skill reference ignored
        obj({ id: 'o7', skillId: 'missing-skill' }),
      ],
      missions: [
        { id: 'm1', status: 'COMPLETED' },
        { id: 'm2', status: 'IN_PROGRESS' },
      ],
      skills: [{ id: 's1' }, { id: 's2' }],
      focusSessions: [
        { id: 'f1', durationMinutes: 300, completedAt: new Date('2026-12-12T12:00:00.000Z') },
        { id: 'f2', durationMinutes: 300, completedAt: new Date('2026-12-12T18:00:00.000Z') },
        { id: 'f3', durationMinutes: 45, completedAt: null }, // incomplete ignored
      ],
    });

    expect(metrics).toEqual({
      completedObjectives: 6,
      longestObjectiveStreakDays: 3,
      completedMissions: 1,
      completedSkillObjectives: 5,
      masteredSkills: 1,
      completedFocusSessions: 2,
      totalFocusMinutes: 600,
    });

    const eligible = findEligibleNewAchievements(metrics, new Set(['first_objective']));
    const eligibleKeys = eligible.map((e) => e.key).sort();
    expect(eligibleKeys).toEqual([
      'first_focus_session',
      'first_mission',
      'first_skill_progress',
      'focus_600',
      'skill_mastery',
      'streak_3_objectives',
    ]);
  });

  it('marks unlocked strictly from persisted rows and computes honest overview & history', () => {
    const metrics = computeAchievementMetrics({
      objectives: [obj({ id: 'o1', skillId: 's1' })],
      missions: [],
      skills: [{ id: 's1' }],
      focusSessions: [{ id: 'f1', durationMinutes: 45, completedAt: new Date('2026-12-12T12:00:00.000Z') }],
    });

    const unlockedAt = new Date('2026-12-12T12:05:00.000Z');
    const items = buildAchievementList({
      metrics,
      storedRows: [
        { id: 'row-1', achievementType: 'first_objective', unlockedAt },
      ],
    });

    const firstObj = items.find((i) => i.key === 'first_objective')!;
    const firstFocus = items.find((i) => i.key === 'first_focus_session')!;
    expect(firstObj.unlocked).toBe(true);
    expect(firstObj.unlockedAt).toBe(unlockedAt.toISOString());
    expect(firstFocus.unlocked).toBe(false);
    expect(firstFocus.unlockedAt).toBeNull();

    const summary = buildAchievementOverviewSummary(items);
    expect(summary.total).toBe(9);
    expect(summary.unlocked).toBe(1);
    expect(summary.locked).toBe(8);
    expect(summary.pointsEarnedFromAchievements).toBe(25);
    expect(summary.recentlyUnlocked?.key).toBe('first_objective');

    const history = buildAchievementHistory([
      { id: 'row-1', achievementType: 'first_objective', unlockedAt },
      { id: 'row-unknown', achievementType: 'legacy_removed_key', unlockedAt },
    ]);
    expect(history).toHaveLength(1);
    expect(history[0]?.key).toBe('first_objective');
  });
});
