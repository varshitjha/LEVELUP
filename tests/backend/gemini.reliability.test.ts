import { describe, expect, it, vi } from 'vitest';
import { createGeminiStudyPlanGenerator } from '../../src/server/lib/gemini.ts';
import {
  buildPlannerContext,
  type PlannerUserSnapshot,
} from '../../src/server/lib/study-planner.ts';

function makeContext() {
  const snapshot: PlannerUserSnapshot = {
    goals: [],
    missions: [],
    skills: [{ id: 's1', name: 'SQL', category: 'Backend' }],
    objectives: [
      {
        id: 'obj-1',
        missionId: null,
        skillId: 's1',
        title: 'Tune query plans',
        status: 'IN_PROGRESS',
        priority: 'high',
        estimatedMinutes: 40,
        actualMinutes: 0,
        dueDate: '2026-12-19',
      },
    ],
    focusSessions: [],
    unlockedAchievementsCount: 0,
  };
  return buildPlannerContext(snapshot, {
    planDate: '2026-12-19',
    startTime: '09:00',
    availableMinutes: 90,
    includeBreaks: false,
  });
}

describe('Gemini AI Study Planner reliability', () => {
  it('throws 503 AI_NOT_CONFIGURED when GEMINI_API_KEY is missing', async () => {
    const gen = createGeminiStudyPlanGenerator({
      apiKeyProvider: () => undefined,
      callModel: vi.fn(),
    });
    await expect(gen(makeContext())).rejects.toMatchObject({
      statusCode: 503,
      code: 'AI_NOT_CONFIGURED',
    });
  });

  it('throws 504 AI_TIMEOUT when the upstream Gemini call hangs past timeoutMs', async () => {
    const callModel = vi.fn(() => new Promise<{ output_text?: string }>(() => {}));
    const gen = createGeminiStudyPlanGenerator({
      apiKeyProvider: () => 'test-key-placeholder',
      timeoutMs: 30,
      callModel,
    });
    await expect(gen(makeContext())).rejects.toMatchObject({
      statusCode: 504,
      code: 'AI_TIMEOUT',
    });
    expect(callModel).toHaveBeenCalledTimes(1);
  });

  it('retries once on transient 503 upstream failure and succeeds', async () => {
    const callModel = vi
      .fn()
      .mockRejectedValueOnce(Object.assign(new Error('Service Unavailable'), { status: 503 }))
      .mockResolvedValueOnce({
        output_text: JSON.stringify({
          summary: 'Recovered plan',
          items: [{ type: 'study', objectiveId: 'obj-1', allocatedMinutes: 40, reason: 'Due today' }],
        }),
      });
    const gen = createGeminiStudyPlanGenerator({
      apiKeyProvider: () => 'test-key-placeholder',
      timeoutMs: 2000,
      callModel,
    });

    const result = await gen(makeContext());
    expect(result.summary).toBe('Recovered plan');
    expect(callModel).toHaveBeenCalledTimes(2);
  });

  it('throws 503 AI_UNAVAILABLE on non-retryable upstream failure', async () => {
    const callModel = vi
      .fn()
      .mockRejectedValue(Object.assign(new Error('Bad API key'), { status: 401 }));
    const gen = createGeminiStudyPlanGenerator({
      apiKeyProvider: () => 'test-key-placeholder',
      timeoutMs: 2000,
      callModel,
    });

    await expect(gen(makeContext())).rejects.toMatchObject({
      statusCode: 503,
      code: 'AI_UNAVAILABLE',
    });
    expect(callModel).toHaveBeenCalledTimes(1);
  });

  it('throws 502 AI_INVALID_RESPONSE on empty or invalid JSON output', async () => {
    const emptyGen = createGeminiStudyPlanGenerator({
      apiKeyProvider: () => 'test-key-placeholder',
      callModel: vi.fn().mockResolvedValue({ output_text: '   ' }),
    });
    await expect(emptyGen(makeContext())).rejects.toMatchObject({
      statusCode: 502,
      code: 'AI_INVALID_RESPONSE',
    });

    const badJsonGen = createGeminiStudyPlanGenerator({
      apiKeyProvider: () => 'test-key-placeholder',
      callModel: vi.fn().mockResolvedValue({ output_text: '{not valid json' }),
    });
    await expect(badJsonGen(makeContext())).rejects.toMatchObject({
      statusCode: 502,
      code: 'AI_INVALID_RESPONSE',
    });
  });
});
