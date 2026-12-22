import { randomUUID } from 'node:crypto';
import type {
  StudyPlanItemRecord,
  StudyPlanSkillFocusRecord,
} from '../../db/schema.ts';
import { AppError } from '../middleware/error-handler.ts';
import {
  computeSkillCompletion,
  type Priority,
  type WorkStatus,
} from './progress.ts';

export interface PlannerGoalRow {
  id: string;
  title: string;
  status: WorkStatus;
  priority: Priority;
  targetDate: string | null;
}

export interface PlannerMissionRow {
  id: string;
  goalId: string | null;
  title: string;
  status: WorkStatus;
  priority: Priority;
  dueDate: string | null;
}

export interface PlannerSkillRow {
  id: string;
  name: string;
  category: string;
}

export interface PlannerObjectiveRow {
  id: string;
  missionId: string | null;
  skillId: string | null;
  title: string;
  status: WorkStatus;
  priority: Priority;
  estimatedMinutes: number;
  actualMinutes: number;
  dueDate: string | null;
}

export interface PlannerFocusSessionRow {
  durationMinutes: number;
  startedAt: Date;
  completedAt: Date | null;
}

export interface PlannerUserSnapshot {
  goals: PlannerGoalRow[];
  missions: PlannerMissionRow[];
  skills: PlannerSkillRow[];
  objectives: PlannerObjectiveRow[];
  focusSessions: PlannerFocusSessionRow[];
  unlockedAchievementsCount: number;
}

export interface StudyPlanConfig {
  planDate: string; // YYYY-MM-DD
  startTime: string; // HH:MM (24h)
  availableMinutes: number;
  includeBreaks: boolean;
}

export interface RankedObjectiveCandidate {
  objectiveId: string;
  title: string;
  status: WorkStatus;
  priority: Priority;
  estimatedMinutes: number;
  remainingMinutes: number;
  dueDate: string | null;
  missionId: string | null;
  missionTitle: string | null;
  missionPriority: Priority | null;
  skillId: string | null;
  skillName: string | null;
  skillProgressPercent: number | null;
  priorityScore: number;
  scoreReasons: string[];
}

export interface PlannerContext {
  config: StudyPlanConfig;
  candidates: RankedObjectiveCandidate[];
  skillFocus: StudyPlanSkillFocusRecord[];
  stats: {
    pendingObjectives: number;
    activeMissions: number;
    activeGoals: number;
    trackedSkills: number;
    recentFocusMinutes7d: number;
    recentFocusSessions7d: number;
    unlockedAchievements: number;
  };
}

export interface RawAiPlanItem {
  type: 'study' | 'break';
  objectiveId?: string | null;
  title?: string;
  allocatedMinutes: number;
  reason?: string;
}

export interface RawAiPlanOutput {
  summary?: string;
  items: RawAiPlanItem[];
}

export interface NormalizedStudyPlanDraft {
  summary: string;
  items: StudyPlanItemRecord[];
  skillFocus: StudyPlanSkillFocusRecord[];
  totalPlannedMinutes: number;
  studyMinutes: number;
  breakMinutes: number;
}

const MIN_AVAILABLE_MINUTES = 15;
const MAX_AVAILABLE_MINUTES = 720;
const MIN_STUDY_BLOCK_MINUTES = 5;
const MAX_STUDY_BLOCK_MINUTES = 240;
const MIN_BREAK_MINUTES = 5;
const MAX_BREAK_MINUTES = 60;
const MINUTES_PER_DAY = 24 * 60;

const OBJECTIVE_PRIORITY_SCORE: Record<Priority, number> = {
  critical: 40,
  high: 30,
  medium: 18,
  low: 8,
};

const MISSION_PRIORITY_SCORE: Record<Priority, number> = {
  critical: 20,
  high: 14,
  medium: 8,
  low: 3,
};

const TIME_REGEX = /^([01]\d|2[0-3]):([0-5]\d)$/;
const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

export function parseTimeToMinutes(hhmm: string): number {
  const match = TIME_REGEX.exec(hhmm.trim());
  if (!match) {
    throw new AppError(400, 'INVALID_START_TIME', 'Start time must use 24-hour HH:MM format.');
  }
  return Number(match[1]) * 60 + Number(match[2]);
}

export function formatMinutesToTime(totalMinutes: number): string {
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
}

function diffDaysIso(fromDateKey: string, toDateKey: string): number {
  const fromMs = Date.parse(`${fromDateKey}T00:00:00Z`);
  const toMs = Date.parse(`${toDateKey}T00:00:00Z`);
  return Math.round((toMs - fromMs) / 86_400_000);
}

export function validateScheduleConfig(config: StudyPlanConfig): void {
  if (!DATE_REGEX.test(config.planDate)) {
    throw new AppError(400, 'INVALID_PLAN_DATE', 'Planning date must use YYYY-MM-DD format.');
  }
  const parsedDate = Date.parse(`${config.planDate}T00:00:00Z`);
  if (Number.isNaN(parsedDate)) {
    throw new AppError(400, 'INVALID_PLAN_DATE', 'Planning date is not a valid calendar date.');
  }

  const startMins = parseTimeToMinutes(config.startTime);

  if (
    !Number.isInteger(config.availableMinutes) ||
    config.availableMinutes < MIN_AVAILABLE_MINUTES ||
    config.availableMinutes > MAX_AVAILABLE_MINUTES
  ) {
    throw new AppError(
      400,
      'UNREALISTIC_SCHEDULE',
      `Available study time must be between ${MIN_AVAILABLE_MINUTES} and ${MAX_AVAILABLE_MINUTES} minutes.`
    );
  }

  if (startMins + config.availableMinutes > MINUTES_PER_DAY) {
    throw new AppError(
      400,
      'UNREALISTIC_SCHEDULE',
      'Planned study window extends past midnight. Choose an earlier start time or fewer minutes.'
    );
  }
}

export function buildSkillFocusList(
  skills: readonly PlannerSkillRow[],
  objectives: readonly PlannerObjectiveRow[]
): StudyPlanSkillFocusRecord[] {
  const objectivesBySkill = new Map<string, PlannerObjectiveRow[]>();
  for (const obj of objectives) {
    if (!obj.skillId) continue;
    const list = objectivesBySkill.get(obj.skillId) ?? [];
    list.push(obj);
    objectivesBySkill.set(obj.skillId, list);
  }

  const focus: StudyPlanSkillFocusRecord[] = [];
  for (const skill of skills) {
    const linked = objectivesBySkill.get(skill.id) ?? [];
    const progress = computeSkillCompletion(linked);
    if (progress.pendingObjectives === 0) continue;

    let reason: string;
    if (progress.progressPercent === 0) {
      reason = `0% complete with ${progress.pendingObjectives} pending objective${progress.pendingObjectives === 1 ? '' : 's'}`;
    } else if (progress.progressPercent !== null && progress.progressPercent < 50) {
      reason = `Low completion (${progress.progressPercent}%) with ${progress.pendingObjectives} pending`;
    } else {
      reason = `${progress.progressPercent ?? 0}% complete, ${progress.pendingObjectives} remaining`;
    }

    focus.push({
      skillId: skill.id,
      skillName: skill.name,
      category: skill.category,
      progressPercent: progress.progressPercent,
      pendingObjectives: progress.pendingObjectives,
      totalObjectives: progress.totalObjectives,
      reason,
    });
  }

  focus.sort((a, b) => {
    const aPct = a.progressPercent ?? -1;
    const bPct = b.progressPercent ?? -1;
    if (aPct !== bPct) return aPct - bPct;
    if (b.pendingObjectives !== a.pendingObjectives) return b.pendingObjectives - a.pendingObjectives;
    return a.skillName.localeCompare(b.skillName);
  });

  return focus;
}

export function scorePendingObjective(
  obj: PlannerObjectiveRow,
  mission: PlannerMissionRow | undefined,
  skill: PlannerSkillRow | undefined,
  skillProgressPercent: number | null,
  planDate: string
): { score: number; reasons: string[] } {
  let score = 0;
  const reasons: string[] = [];

  // 1. Deadline urgency (never invent deadlines)
  if (obj.dueDate) {
    const deltaDays = diffDaysIso(planDate, obj.dueDate);
    if (deltaDays < 0) {
      score += 45;
      reasons.push(`Overdue (${Math.abs(deltaDays)}d)`);
    } else if (deltaDays === 0) {
      score += 35;
      reasons.push('Due on plan date');
    } else if (deltaDays <= 3) {
      score += 24;
      reasons.push(`Due in ${deltaDays}d`);
    } else if (deltaDays <= 7) {
      score += 12;
      reasons.push(`Due in ${deltaDays}d`);
    }
  }

  // 2. Objective priority
  score += OBJECTIVE_PRIORITY_SCORE[obj.priority];
  reasons.push(`${obj.priority} priority`);

  // 3. Mission importance
  if (mission) {
    score += MISSION_PRIORITY_SCORE[mission.priority];
    if (mission.priority === 'critical' || mission.priority === 'high') {
      reasons.push(`${mission.priority}-priority mission`);
    }
  }

  // 4. Pending status (in-progress work gets continuity boost)
  if (obj.status === 'IN_PROGRESS') {
    score += 12;
    reasons.push('In progress');
  } else {
    score += 6;
  }

  // 5. Skill development need (reuses computeSkillCompletion)
  if (skill && skillProgressPercent !== null) {
    if (skillProgressPercent < 40) {
      score += 16;
      reasons.push(`${skill.name} needs attention (${skillProgressPercent}%)`);
    } else if (skillProgressPercent < 70) {
      score += 10;
      reasons.push(`Builds ${skill.name} (${skillProgressPercent}%)`);
    } else if (skillProgressPercent < 100) {
      score += 4;
    }
  }

  return { score, reasons };
}

export function buildPlannerContext(
  snapshot: PlannerUserSnapshot,
  config: StudyPlanConfig,
  now: Date = new Date()
): PlannerContext {
  const missionMap = new Map(snapshot.missions.map((m) => [m.id, m]));
  const skillMap = new Map(snapshot.skills.map((s) => [s.id, s]));
  const skillFocus = buildSkillFocusList(snapshot.skills, snapshot.objectives);
  const skillProgressMap = new Map(skillFocus.map((sf) => [sf.skillId, sf.progressPercent]));

  // Only plan active pending objectives (NOT_STARTED or IN_PROGRESS).
  // Never auto-plan COMPLETED, CANCELLED, or ON_HOLD items.
  const candidates: RankedObjectiveCandidate[] = snapshot.objectives
    .filter((obj) => obj.status === 'NOT_STARTED' || obj.status === 'IN_PROGRESS')
    .map((obj) => {
      const mission = obj.missionId ? missionMap.get(obj.missionId) : undefined;
      const skill = obj.skillId ? skillMap.get(obj.skillId) : undefined;
      const skillProgressPercent = obj.skillId ? (skillProgressMap.get(obj.skillId) ?? null) : null;
      const { score, reasons } = scorePendingObjective(
        obj,
        mission,
        skill,
        skillProgressPercent,
        config.planDate
      );
      const estimated = Math.max(5, obj.estimatedMinutes || 30);
      const remaining = Math.max(5, estimated - Math.max(0, obj.actualMinutes || 0));

      return {
        objectiveId: obj.id,
        title: obj.title,
        status: obj.status,
        priority: obj.priority,
        estimatedMinutes: estimated,
        remainingMinutes: remaining,
        dueDate: obj.dueDate,
        missionId: mission?.id ?? null,
        missionTitle: mission?.title ?? null,
        missionPriority: mission?.priority ?? null,
        skillId: skill?.id ?? null,
        skillName: skill?.name ?? null,
        skillProgressPercent,
        priorityScore: score,
        scoreReasons: reasons,
      };
    })
    .sort((a, b) => {
      if (b.priorityScore !== a.priorityScore) return b.priorityScore - a.priorityScore;
      if (a.dueDate && b.dueDate && a.dueDate !== b.dueDate) return a.dueDate.localeCompare(b.dueDate);
      if (a.dueDate && !b.dueDate) return -1;
      if (!a.dueDate && b.dueDate) return 1;
      return a.title.localeCompare(b.title);
    });

  const sevenDaysAgoMs = now.getTime() - 7 * 86_400_000;
  let recentFocusMinutes7d = 0;
  let recentFocusSessions7d = 0;
  for (const session of snapshot.focusSessions) {
    if (session.startedAt.getTime() >= sevenDaysAgoMs) {
      recentFocusMinutes7d += Math.max(0, session.durationMinutes);
      recentFocusSessions7d += 1;
    }
  }

  return {
    config,
    candidates,
    skillFocus,
    stats: {
      pendingObjectives: candidates.length,
      activeMissions: snapshot.missions.filter(
        (m) => m.status === 'NOT_STARTED' || m.status === 'IN_PROGRESS'
      ).length,
      activeGoals: snapshot.goals.filter(
        (g) => g.status === 'NOT_STARTED' || g.status === 'IN_PROGRESS'
      ).length,
      trackedSkills: snapshot.skills.length,
      recentFocusMinutes7d,
      recentFocusSessions7d,
      unlockedAchievements: snapshot.unlockedAchievementsCount,
    },
  };
}

/**
 * Builds the minimal sanitized JSON payload sent to the AI model.
 * Explicitly excludes email, userId, passwordHash, and firebaseUid.
 */
export function buildSanitizedAiPayload(context: PlannerContext) {
  return {
    planDate: context.config.planDate,
    startTime: context.config.startTime,
    availableMinutes: context.config.availableMinutes,
    includeBreaks: context.config.includeBreaks,
    recentFocusMinutes7d: context.stats.recentFocusMinutes7d,
    skillsNeedingAttention: context.skillFocus.slice(0, 6).map((sf) => ({
      skillName: sf.skillName,
      category: sf.category,
      progressPercent: sf.progressPercent,
      pendingObjectives: sf.pendingObjectives,
    })),
    pendingObjectives: context.candidates.slice(0, 20).map((c) => ({
      objectiveId: c.objectiveId,
      title: c.title,
      status: c.status,
      priority: c.priority,
      remainingMinutes: c.remainingMinutes,
      estimatedMinutes: c.estimatedMinutes,
      dueDate: c.dueDate,
      missionTitle: c.missionTitle,
      missionPriority: c.missionPriority,
      skillName: c.skillName,
      skillProgressPercent: c.skillProgressPercent,
      priorityScore: c.priorityScore,
      reasons: c.scoreReasons,
    })),
  };
}

export function validateAndNormalizeAiPlan(
  raw: RawAiPlanOutput,
  context: PlannerContext
): NormalizedStudyPlanDraft {
  validateScheduleConfig(context.config);

  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.items) || raw.items.length === 0) {
    throw new AppError(
      502,
      'AI_INVALID_RESPONSE',
      'The AI planner returned an empty or malformed schedule.'
    );
  }

  const candidateMap = new Map(context.candidates.map((c) => [c.objectiveId, c]));
  const seenObjectives = new Set<string>();
  const startCursorInit = parseTimeToMinutes(context.config.startTime);
  let cursor = startCursorInit;
  let studyMinutes = 0;
  let breakMinutes = 0;
  let studyCount = 0;
  const items: StudyPlanItemRecord[] = [];

  for (const rawItem of raw.items) {
    if (!rawItem || typeof rawItem !== 'object') {
      throw new AppError(502, 'AI_INVALID_RESPONSE', 'The AI planner returned an invalid plan entry.');
    }

    const allocated = rawItem.allocatedMinutes;
    if (!Number.isInteger(allocated) || allocated <= 0) {
      throw new AppError(
        502,
        'AI_INVALID_RESPONSE',
        'The AI planner returned a zero or negative duration.'
      );
    }

    if (rawItem.type === 'break') {
      if (!context.config.includeBreaks) {
        throw new AppError(
          502,
          'AI_INVALID_RESPONSE',
          'The AI planner included breaks even though breaks were disabled.'
        );
      }
      if (allocated < MIN_BREAK_MINUTES || allocated > MAX_BREAK_MINUTES) {
        throw new AppError(
          502,
          'AI_INVALID_RESPONSE',
          `Break durations must be between ${MIN_BREAK_MINUTES} and ${MAX_BREAK_MINUTES} minutes.`
        );
      }
      const endCursor = cursor + allocated;
      if (endCursor > MINUTES_PER_DAY) {
        throw new AppError(502, 'AI_INVALID_RESPONSE', 'Generated schedule extends past midnight.');
      }
      items.push({
        id: randomUUID(),
        objectiveId: null,
        title: typeof rawItem.title === 'string' && rawItem.title.trim() ? rawItem.title.trim().slice(0, 80) : 'Short break',
        missionTitle: null,
        skillId: null,
        skillName: null,
        priority: null,
        startTime: formatMinutesToTime(cursor),
        endTime: formatMinutesToTime(endCursor),
        allocatedMinutes: allocated,
        type: 'break',
        reason: typeof rawItem.reason === 'string' && rawItem.reason.trim() ? rawItem.reason.trim().slice(0, 160) : 'Recovery between study blocks',
        completed: false,
      });
      cursor = endCursor;
      breakMinutes += allocated;
      continue;
    }

    if (rawItem.type !== 'study') {
      throw new AppError(502, 'AI_INVALID_RESPONSE', 'The AI planner returned an unknown block type.');
    }

    if (allocated < MIN_STUDY_BLOCK_MINUTES || allocated > MAX_STUDY_BLOCK_MINUTES) {
      throw new AppError(
        502,
        'AI_INVALID_RESPONSE',
        `Study block durations must be between ${MIN_STUDY_BLOCK_MINUTES} and ${MAX_STUDY_BLOCK_MINUTES} minutes.`
      );
    }

    const objectiveId = typeof rawItem.objectiveId === 'string' ? rawItem.objectiveId.trim() : '';
    const candidate = candidateMap.get(objectiveId);
    if (!candidate) {
      throw new AppError(
        502,
        'AI_INVALID_RESPONSE',
        'The AI planner referenced an objective that is not in your pending Mission Control list.'
      );
    }
    if (seenObjectives.has(objectiveId)) {
      throw new AppError(
        502,
        'AI_INVALID_RESPONSE',
        'The AI planner duplicated an objective in the same daily schedule.'
      );
    }
    seenObjectives.add(objectiveId);

    const endCursor = cursor + allocated;
    if (endCursor > MINUTES_PER_DAY) {
      throw new AppError(502, 'AI_INVALID_RESPONSE', 'Generated schedule extends past midnight.');
    }

    // Hydrate title, mission, skill, priority strictly from PostgreSQL records
    items.push({
      id: randomUUID(),
      objectiveId: candidate.objectiveId,
      title: candidate.title,
      missionTitle: candidate.missionTitle,
      skillId: candidate.skillId,
      skillName: candidate.skillName,
      priority: candidate.priority,
      startTime: formatMinutesToTime(cursor),
      endTime: formatMinutesToTime(endCursor),
      allocatedMinutes: allocated,
      type: 'study',
      reason:
        typeof rawItem.reason === 'string' && rawItem.reason.trim()
          ? rawItem.reason.trim().slice(0, 180)
          : candidate.scoreReasons.slice(0, 3).join(' · '),
      completed: false,
    });

    cursor = endCursor;
    studyMinutes += allocated;
    studyCount += 1;
  }

  const totalPlannedMinutes = studyMinutes + breakMinutes;
  if (studyCount === 0) {
    throw new AppError(
      502,
      'AI_INVALID_RESPONSE',
      'The AI planner did not include any valid pending objectives.'
    );
  }
  if (totalPlannedMinutes > context.config.availableMinutes) {
    throw new AppError(
      502,
      'AI_INVALID_RESPONSE',
      `Generated plan (${totalPlannedMinutes}m) exceeds available study time (${context.config.availableMinutes}m).`
    );
  }

  const summary =
    typeof raw.summary === 'string' && raw.summary.trim()
      ? raw.summary.trim().slice(0, 320)
      : `Focused ${totalPlannedMinutes}-minute plan covering ${studyCount} pending objective${studyCount === 1 ? '' : 's'}.`;

  return {
    summary,
    items,
    skillFocus: context.skillFocus.slice(0, 6),
    totalPlannedMinutes,
    studyMinutes,
    breakMinutes,
  };
}

export interface PlanItemEditInput {
  id: string;
  allocatedMinutes: number;
  completed: boolean;
}

export function validateEditedPlanItems(
  startTime: string,
  availableMinutes: number,
  existingItems: readonly StudyPlanItemRecord[],
  edits: readonly PlanItemEditInput[]
): StudyPlanItemRecord[] {
  if (edits.length === 0) {
    throw new AppError(400, 'EMPTY_PLAN', 'A study plan must contain at least one block.');
  }

  const existingById = new Map(existingItems.map((item) => [item.id, item]));
  const seenIds = new Set<string>();
  let cursor = parseTimeToMinutes(startTime);
  let totalMinutes = 0;
  let hasStudyBlock = false;
  const nextItems: StudyPlanItemRecord[] = [];

  for (const edit of edits) {
    const base = existingById.get(edit.id);
    if (!base) {
      throw new AppError(400, 'INVALID_PLAN_ITEM', 'Cannot modify an unknown plan block.');
    }
    if (seenIds.has(edit.id)) {
      throw new AppError(400, 'DUPLICATE_PLAN_ITEM', 'Duplicate plan block IDs are not allowed.');
    }
    seenIds.add(edit.id);

    const mins = edit.allocatedMinutes;
    if (!Number.isInteger(mins) || mins <= 0) {
      throw new AppError(
        400,
        'INVALID_DURATION',
        'Every planned block must have a positive integer duration in minutes.'
      );
    }

    if (base.type === 'study') {
      if (mins < MIN_STUDY_BLOCK_MINUTES || mins > MAX_STUDY_BLOCK_MINUTES) {
        throw new AppError(
          400,
          'INVALID_DURATION',
          `Study blocks must be between ${MIN_STUDY_BLOCK_MINUTES} and ${MAX_STUDY_BLOCK_MINUTES} minutes.`
        );
      }
      hasStudyBlock = true;
    } else if (mins < MIN_BREAK_MINUTES || mins > MAX_BREAK_MINUTES) {
      throw new AppError(
        400,
        'INVALID_DURATION',
        `Break blocks must be between ${MIN_BREAK_MINUTES} and ${MAX_BREAK_MINUTES} minutes.`
      );
    }

    totalMinutes += mins;
    if (totalMinutes > availableMinutes) {
      throw new AppError(
        400,
        'TIME_BUDGET_EXCEEDED',
        `Total planned time (${totalMinutes}m) exceeds available study time (${availableMinutes}m).`
      );
    }

    const endCursor = cursor + mins;
    if (endCursor > MINUTES_PER_DAY) {
      throw new AppError(
        400,
        'UNREALISTIC_SCHEDULE',
        'Updated schedule extends past midnight.'
      );
    }

    nextItems.push({
      ...base,
      startTime: formatMinutesToTime(cursor),
      endTime: formatMinutesToTime(endCursor),
      allocatedMinutes: mins,
      completed: Boolean(edit.completed),
    });
    cursor = endCursor;
  }

  if (!hasStudyBlock) {
    throw new AppError(
      400,
      'EMPTY_PLAN',
      'Keep at least one study objective in your plan or delete the plan.'
    );
  }

  return nextItems;
}

export function computePlanTotals(items: readonly StudyPlanItemRecord[]) {
  let studyMinutes = 0;
  let breakMinutes = 0;
  let studyCount = 0;
  let completedCount = 0;
  for (const item of items) {
    if (item.type === 'break') {
      breakMinutes += item.allocatedMinutes;
    } else {
      studyMinutes += item.allocatedMinutes;
      studyCount += 1;
      if (item.completed) completedCount += 1;
    }
  }
  return {
    totalPlannedMinutes: studyMinutes + breakMinutes,
    studyMinutes,
    breakMinutes,
    studyCount,
    completedCount,
  };
}

function formatSkillList(skills: readonly string[]): string {
  if (skills.length === 0) return '';
  if (skills.length === 1) return skills[0]!;
  if (skills.length === 2) return `${skills[0]} and ${skills[1]}`;
  return `${skills.slice(0, -1).join(', ')}, and ${skills[skills.length - 1]}`;
}

export function buildSyncedPlanSummary(
  items: readonly StudyPlanItemRecord[],
  availableMinutes: number,
  status: 'DRAFT' | 'ACCEPTED'
): string {
  if (items.length === 0) {
    return 'No blocks currently scheduled.';
  }

  const totals = computePlanTotals(items);
  const remainingMinutes = Math.max(0, availableMinutes - totals.totalPlannedMinutes);
  const skills: string[] = [];
  const seenSkills = new Set<string>();
  for (const item of items) {
    if (item.type !== 'study' || !item.skillName) continue;
    const trimmed = item.skillName.trim();
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (!seenSkills.has(key)) {
      seenSkills.add(key);
      skills.push(trimmed);
    }
  }

  const prefix = status === 'ACCEPTED' ? 'Accepted' : 'Scheduled';
  const durationDetail =
    totals.breakMinutes > 0
      ? `${totals.totalPlannedMinutes}m (${totals.studyMinutes}m study, ${totals.breakMinutes}m break)`
      : `${totals.totalPlannedMinutes}m`;
  const objectiveLabel = totals.studyCount === 1 ? 'objective' : 'objectives';
  const skillText =
    skills.length > 0 ? ` covering ${formatSkillList(skills.slice(0, 4))}` : '';
  const budgetText =
    remainingMinutes === 0
      ? 'Full time budget allocated.'
      : `${remainingMinutes}m unallocated.`;

  return `${prefix} ${durationDetail} across ${totals.studyCount} ${objectiveLabel} (${totals.completedCount}/${totals.studyCount} done)${skillText}. ${budgetText}`;
}
