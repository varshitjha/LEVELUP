import type {
  StudyPlanItemRecord,
  StudyPlanSkillFocusRecord,
} from '../../db/schema.ts';
import {
  generateStudyPlanWithGemini,
  type StudyPlanAiGenerator,
} from '../lib/gemini.ts';
import {
  buildPlannerContext,
  buildSyncedPlanSummary,
  computePlanTotals,
  validateAndNormalizeAiPlan,
  validateEditedPlanItems,
  validateScheduleConfig,
  type StudyPlanConfig,
} from '../lib/study-planner.ts';
import { AppError } from '../middleware/error-handler.ts';
import type {
  StoredStudyPlanRecord,
  StudyPlannerRepository,
  StudyPlanStatus,
} from '../repositories/study-planner.repository.ts';
import type {
  GenerateStudyPlanInput,
  UpdateStudyPlanInput,
} from '../schemas/study-planner.schema.ts';

export interface StudyPlanDto {
  id: string;
  planDate: string;
  status: StudyPlanStatus;
  startTime: string;
  availableMinutes: number;
  includeBreaks: boolean;
  summary: string;
  items: StudyPlanItemRecord[];
  skillFocus: StudyPlanSkillFocusRecord[];
  totalPlannedMinutes: number;
  studyMinutes: number;
  breakMinutes: number;
  studyCount: number;
  completedCount: number;
  createdAt: string;
  updatedAt: string;
  acceptedAt: string | null;
}

export interface StudyPlannerContextSummaryDto {
  pendingObjectives: number;
  activeMissions: number;
  activeGoals: number;
  trackedSkills: number;
  recentFocusMinutes7d: number;
  recentFocusSessions7d: number;
  unlockedAchievements: number;
  skillsNeedingAttention: StudyPlanSkillFocusRecord[];
  topCandidates: Array<{
    objectiveId: string;
    title: string;
    priority: 'low' | 'medium' | 'high' | 'critical';
    dueDate: string | null;
    estimatedMinutes: number;
    missionTitle: string | null;
    skillName: string | null;
    priorityScore: number;
  }>;
}

export interface StudyPlannerCurrentResponseDto {
  planDate: string;
  plan: StudyPlanDto | null;
  context: StudyPlannerContextSummaryDto;
}

export interface StudyPlannerService {
  listPlans(userId: string): Promise<StudyPlanDto[]>;
  getCurrent(userId: string, planDate: string): Promise<StudyPlannerCurrentResponseDto>;
  generateDraft(userId: string, input: GenerateStudyPlanInput): Promise<StudyPlanDto>;
  updatePlan(userId: string, id: string, input: UpdateStudyPlanInput): Promise<StudyPlanDto>;
  deletePlan(userId: string, id: string): Promise<{ deleted: boolean; id: string }>;
}

function toDto(record: StoredStudyPlanRecord): StudyPlanDto {
  const totals = computePlanTotals(record.items);
  return {
    id: record.id,
    planDate: record.planDate,
    status: record.status,
    startTime: record.startTime,
    availableMinutes: record.availableMinutes,
    includeBreaks: record.includeBreaks,
    summary: record.summary,
    items: record.items,
    skillFocus: record.skillFocus,
    totalPlannedMinutes: totals.totalPlannedMinutes,
    studyMinutes: totals.studyMinutes,
    breakMinutes: totals.breakMinutes,
    studyCount: totals.studyCount,
    completedCount: totals.completedCount,
    createdAt: record.createdAt.toISOString(),
    updatedAt: record.updatedAt.toISOString(),
    acceptedAt: record.acceptedAt ? record.acceptedAt.toISOString() : null,
  };
}

export function createStudyPlannerService(
  repository: StudyPlannerRepository,
  aiGenerator: StudyPlanAiGenerator = generateStudyPlanWithGemini
): StudyPlannerService {
  return {
    async listPlans(userId: string): Promise<StudyPlanDto[]> {
      const plans = await repository.listByUser(userId, 14);
      return plans.map(toDto);
    },

    async getCurrent(userId: string, planDate: string): Promise<StudyPlannerCurrentResponseDto> {
      const [plan, snapshot] = await Promise.all([
        repository.findByDate(userId, planDate),
        repository.getUserSnapshot(userId),
      ]);

      const context = buildPlannerContext(snapshot, {
        planDate,
        startTime: plan?.startTime ?? '09:00',
        availableMinutes: plan?.availableMinutes ?? 120,
        includeBreaks: plan?.includeBreaks ?? false,
      });

      return {
        planDate,
        plan: plan ? toDto(plan) : null,
        context: {
          ...context.stats,
          skillsNeedingAttention: context.skillFocus.slice(0, 6),
          topCandidates: context.candidates.slice(0, 5).map((c) => ({
            objectiveId: c.objectiveId,
            title: c.title,
            priority: c.priority,
            dueDate: c.dueDate,
            estimatedMinutes: c.remainingMinutes,
            missionTitle: c.missionTitle,
            skillName: c.skillName,
            priorityScore: c.priorityScore,
          })),
        },
      };
    },

    async generateDraft(userId: string, input: GenerateStudyPlanInput): Promise<StudyPlanDto> {
      const config: StudyPlanConfig = {
        planDate: input.planDate,
        startTime: input.startTime,
        availableMinutes: input.availableMinutes,
        includeBreaks: input.includeBreaks,
      };
      validateScheduleConfig(config);

      const snapshot = await repository.getUserSnapshot(userId);
      const context = buildPlannerContext(snapshot, config);

      if (context.candidates.length === 0) {
        throw new AppError(
          400,
          'NO_PENDING_OBJECTIVES',
          'You have no pending objectives in Mission Control to schedule yet.'
        );
      }

      const rawAiPlan = await aiGenerator(context);
      const validated = validateAndNormalizeAiPlan(rawAiPlan, context);

      const saved = await repository.upsertDraftByDate({
        userId,
        planDate: config.planDate,
        startTime: config.startTime,
        availableMinutes: config.availableMinutes,
        includeBreaks: config.includeBreaks,
        summary: validated.summary,
        items: validated.items,
        skillFocus: validated.skillFocus,
      });

      return toDto(saved);
    },

    async updatePlan(
      userId: string,
      id: string,
      input: UpdateStudyPlanInput
    ): Promise<StudyPlanDto> {
      const existing = await repository.findById(userId, id);
      if (!existing) {
        throw new AppError(404, 'STUDY_PLAN_NOT_FOUND', 'Study plan not found.');
      }

      let nextItems = existing.items;
      if (input.items !== undefined) {
        nextItems = validateEditedPlanItems(
          existing.startTime,
          existing.availableMinutes,
          existing.items,
          input.items
        );
      }

      const nextStatus: StudyPlanStatus =
        input.status === 'ACCEPTED' ? 'ACCEPTED' : existing.status;
      const nextAcceptedAt =
        input.status === 'ACCEPTED' && !existing.acceptedAt
          ? new Date()
          : existing.acceptedAt;

      const shouldSyncSummary =
        input.items !== undefined || input.status === 'ACCEPTED';
      const nextSummary = shouldSyncSummary
        ? buildSyncedPlanSummary(nextItems, existing.availableMinutes, nextStatus)
        : existing.summary;

      // IMPORTANT: Updating a study plan NEVER mutates Mission Control objectives!
      const updated = await repository.updateById(userId, id, {
        items: nextItems,
        status: nextStatus,
        acceptedAt: nextAcceptedAt,
        ...(shouldSyncSummary ? { summary: nextSummary } : {}),
      });

      if (!updated) {
        throw new AppError(404, 'STUDY_PLAN_NOT_FOUND', 'Study plan not found.');
      }

      return toDto(updated);
    },

    async deletePlan(userId: string, id: string): Promise<{ deleted: boolean; id: string }> {
      const deleted = await repository.deleteById(userId, id);
      if (!deleted) {
        throw new AppError(404, 'STUDY_PLAN_NOT_FOUND', 'Study plan not found.');
      }
      return { deleted: true, id };
    },
  };
}
