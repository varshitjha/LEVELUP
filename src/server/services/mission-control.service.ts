import { AppError } from '../middleware/error-handler.ts';
import {
  PRIORITY_RANK,
  computeGoalCompletion,
  computeMissionCompletion,
  computeSkillCompletion,
  isDateOverdue,
  type Priority,
  type WorkStatus,
} from '../lib/progress.ts';
import type {
  GoalRow,
  MissionControlRepository,
  MissionRow,
  ObjectiveRow,
  SkillRow,
} from '../repositories/mission-control.repository.ts';
import type {
  CreateGoalInput,
  CreateMissionInput,
  CreateObjectiveInput,
  CreateSkillInput,
  GoalQuery,
  MissionQuery,
  ObjectiveQuery,
  SkillQuery,
  UpdateGoalInput,
  UpdateMissionInput,
  UpdateObjectiveInput,
  UpdateSkillInput,
} from '../schemas/mission-control.schema.ts';

function toTodayKey(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function compareNullableDates(a: string | null, b: string | null, dir: number): number {
  if (a === b) return 0;
  if (a === null) return 1;
  if (b === null) return -1;
  return a.localeCompare(b) * dir;
}

function serializeGoal(row: GoalRow, missionSummaries: Array<{ status: WorkStatus; completionPercent: number }>) {
  const progress = computeGoalCompletion(row.status, missionSummaries);
  return {
    id: row.id,
    title: row.title,
    description: row.description,
    status: row.status,
    priority: row.priority,
    targetDate: row.targetDate,
    progress,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function serializeMission(
  row: MissionRow,
  goalTitle: string | null,
  objectiveStatuses: Array<{ status: WorkStatus }>
) {
  const progress = computeMissionCompletion(row.status, objectiveStatuses);
  return {
    id: row.id,
    goalId: row.goalId,
    goalTitle,
    title: row.title,
    description: row.description,
    status: row.status,
    priority: row.priority,
    startDate: row.startDate,
    dueDate: row.dueDate,
    progress,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function serializeSkill(row: SkillRow, linkedObjectives: ReadonlyArray<{ status: WorkStatus }>) {
  const progress = computeSkillCompletion(linkedObjectives);
  return {
    id: row.id,
    name: row.name,
    category: row.category,
    description: row.description,
    objectiveCount: progress.totalObjectives,
    completedObjectiveCount: progress.completedObjectives,
    pendingObjectiveCount: progress.pendingObjectives,
    progressPercent: progress.progressPercent,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function serializeObjective(
  row: ObjectiveRow,
  mission: MissionRow | undefined,
  goal: GoalRow | undefined,
  skill: SkillRow | undefined
) {
  return {
    id: row.id,
    missionId: row.missionId,
    missionTitle: mission?.title ?? null,
    goalId: goal?.id ?? null,
    goalTitle: goal?.title ?? null,
    skillId: row.skillId,
    skillName: skill?.name ?? null,
    title: row.title,
    description: row.description,
    status: row.status,
    priority: row.priority,
    estimatedMinutes: row.estimatedMinutes,
    actualMinutes: row.actualMinutes,
    dueDate: row.dueDate,
    notes: row.notes,
    completedAt: row.completedAt ? row.completedAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function countByStatus(items: ReadonlyArray<{ status: WorkStatus }>): Record<WorkStatus, number> {
  const counts: Record<WorkStatus, number> = {
    NOT_STARTED: 0,
    IN_PROGRESS: 0,
    COMPLETED: 0,
    ON_HOLD: 0,
    CANCELLED: 0,
  };
  for (const item of items) {
    counts[item.status]++;
  }
  return counts;
}

export function createMissionControlService(repo: MissionControlRepository) {
  async function assertGoalOwnership(userId: string, goalId: string | null | undefined): Promise<void> {
    if (!goalId) return;
    const goal = await repo.findGoalById(userId, goalId);
    if (!goal) {
      throw new AppError(404, 'GOAL_NOT_FOUND', 'Referenced goal was not found.');
    }
  }

  async function assertMissionOwnership(
    userId: string,
    missionId: string | null | undefined
  ): Promise<void> {
    if (!missionId) return;
    const mission = await repo.findMissionById(userId, missionId);
    if (!mission) {
      throw new AppError(404, 'MISSION_NOT_FOUND', 'Referenced mission was not found.');
    }
  }

  async function assertSkillOwnership(userId: string, skillId: string | null | undefined): Promise<void> {
    if (!skillId) return;
    const skill = await repo.findSkillById(userId, skillId);
    if (!skill) {
      throw new AppError(404, 'SKILL_NOT_FOUND', 'Referenced skill was not found.');
    }
  }

  return {
    // -----------------------------------------------------------------------
    // Goals
    // -----------------------------------------------------------------------
    async listGoals(userId: string, query: GoalQuery) {
      const [allGoals, allMissions, allObjectives] = await Promise.all([
        repo.listGoals(userId),
        repo.listMissions(userId),
        repo.listObjectives(userId),
      ]);

      const objByMission = new Map<string, ObjectiveRow[]>();
      for (const obj of allObjectives) {
        if (!obj.missionId) continue;
        const arr = objByMission.get(obj.missionId) ?? [];
        arr.push(obj);
        objByMission.set(obj.missionId, arr);
      }

      const missionsByGoal = new Map<string, Array<{ status: WorkStatus; completionPercent: number }>>();
      for (const mission of allMissions) {
        if (!mission.goalId) continue;
        const mp = computeMissionCompletion(mission.status, objByMission.get(mission.id) ?? []);
        const arr = missionsByGoal.get(mission.goalId) ?? [];
        arr.push({ status: mission.status, completionPercent: mp.completionPercent });
        missionsByGoal.set(mission.goalId, arr);
      }

      const search = query.search?.toLowerCase();
      let filtered = allGoals.filter((g) => {
        if (query.status && g.status !== query.status) return false;
        if (query.priority && g.priority !== query.priority) return false;
        if (
          search &&
          !g.title.toLowerCase().includes(search) &&
          !g.description.toLowerCase().includes(search)
        ) {
          return false;
        }
        return true;
      });

      const sort = query.sort ?? 'createdAt';
      const dir = query.order === 'asc' ? 1 : -1;
      filtered = [...filtered].sort((a, b) => {
        if (sort === 'priority') return (PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority]) * dir;
        if (sort === 'targetDate') return compareNullableDates(a.targetDate, b.targetDate, dir);
        return (a.createdAt.getTime() - b.createdAt.getTime()) * dir;
      });

      return filtered.map((g) => serializeGoal(g, missionsByGoal.get(g.id) ?? []));
    },

    async getGoalDetail(userId: string, goalId: string) {
      const [goal, allMissions, allObjectives] = await Promise.all([
        repo.findGoalById(userId, goalId),
        repo.listMissions(userId),
        repo.listObjectives(userId),
      ]);
      if (!goal) throw new AppError(404, 'GOAL_NOT_FOUND', 'Goal not found.');

      const connectedMissions = allMissions.filter((m) => m.goalId === goalId);
      const serializedMissions = connectedMissions.map((m) =>
        serializeMission(
          m,
          goal.title,
          allObjectives.filter((o) => o.missionId === m.id)
        )
      );

      return {
        ...serializeGoal(
          goal,
          serializedMissions.map((m) => ({
            status: m.status,
            completionPercent: m.progress.completionPercent,
          }))
        ),
        missions: serializedMissions,
      };
    },

    async createGoal(userId: string, input: CreateGoalInput) {
      const row = await repo.createGoal(userId, input);
      return serializeGoal(row, []);
    },

    async updateGoal(userId: string, goalId: string, patch: UpdateGoalInput) {
      const updated = await repo.updateGoal(userId, goalId, patch);
      if (!updated) throw new AppError(404, 'GOAL_NOT_FOUND', 'Goal not found.');
      return this.getGoalDetail(userId, updated.id);
    },

    async deleteGoal(userId: string, goalId: string) {
      const result = await repo.deleteGoalIfNoMissions(userId, goalId);
      if (result.status === 'not_found') {
        throw new AppError(404, 'GOAL_NOT_FOUND', 'Goal not found.');
      }
      if (result.status === 'has_dependents') {
        throw new AppError(
          409,
          'GOAL_HAS_MISSIONS',
          `Cannot delete goal while ${result.dependentCount} mission(s) are linked to it. Reassign or delete those missions first.`
        );
      }
      return { deleted: true, id: goalId };
    },

    // -----------------------------------------------------------------------
    // Missions
    // -----------------------------------------------------------------------
    async listMissions(userId: string, query: MissionQuery) {
      const [allGoals, allMissions, allObjectives] = await Promise.all([
        repo.listGoals(userId),
        repo.listMissions(userId),
        repo.listObjectives(userId),
      ]);

      const goalById = new Map(allGoals.map((g) => [g.id, g]));
      const objByMission = new Map<string, ObjectiveRow[]>();
      for (const obj of allObjectives) {
        if (!obj.missionId) continue;
        const arr = objByMission.get(obj.missionId) ?? [];
        arr.push(obj);
        objByMission.set(obj.missionId, arr);
      }

      const search = query.search?.toLowerCase();
      let filtered = allMissions.filter((m) => {
        if (query.status && m.status !== query.status) return false;
        if (query.priority && m.priority !== query.priority) return false;
        if (query.goalId && m.goalId !== query.goalId) return false;
        if (
          search &&
          !m.title.toLowerCase().includes(search) &&
          !m.description.toLowerCase().includes(search)
        ) {
          return false;
        }
        return true;
      });

      const sort = query.sort ?? 'createdAt';
      const dir = query.order === 'asc' ? 1 : -1;
      filtered = [...filtered].sort((a, b) => {
        if (sort === 'priority') return (PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority]) * dir;
        if (sort === 'dueDate') return compareNullableDates(a.dueDate, b.dueDate, dir);
        return (a.createdAt.getTime() - b.createdAt.getTime()) * dir;
      });

      return filtered.map((m) =>
        serializeMission(
          m,
          m.goalId ? goalById.get(m.goalId)?.title ?? null : null,
          objByMission.get(m.id) ?? []
        )
      );
    },

    async getMissionDetail(userId: string, missionId: string) {
      const [mission, allGoals, allSkills, allObjectives] = await Promise.all([
        repo.findMissionById(userId, missionId),
        repo.listGoals(userId),
        repo.listSkills(userId),
        repo.listObjectives(userId),
      ]);
      if (!mission) throw new AppError(404, 'MISSION_NOT_FOUND', 'Mission not found.');

      const goal = mission.goalId ? allGoals.find((g) => g.id === mission.goalId) : undefined;
      const skillById = new Map(allSkills.map((s) => [s.id, s]));
      const linkedObjectives = allObjectives.filter((o) => o.missionId === missionId);

      return {
        ...serializeMission(mission, goal?.title ?? null, linkedObjectives),
        objectives: linkedObjectives.map((o) =>
          serializeObjective(o, mission, goal, o.skillId ? skillById.get(o.skillId) : undefined)
        ),
      };
    },

    async createMission(userId: string, input: CreateMissionInput) {
      await assertGoalOwnership(userId, input.goalId);
      const created = await repo.createMission(userId, input);
      return this.getMissionDetail(userId, created.id);
    },

    async updateMission(userId: string, missionId: string, patch: UpdateMissionInput) {
      const existing = await repo.findMissionById(userId, missionId);
      if (!existing) throw new AppError(404, 'MISSION_NOT_FOUND', 'Mission not found.');
      if (patch.goalId !== undefined) {
        await assertGoalOwnership(userId, patch.goalId);
      }
      const nextStart = patch.startDate !== undefined ? patch.startDate : existing.startDate;
      const nextDue = patch.dueDate !== undefined ? patch.dueDate : existing.dueDate;
      if (nextStart && nextDue && nextDue < nextStart) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Due date cannot be earlier than start date.');
      }

      const updated = await repo.updateMission(userId, missionId, patch);
      if (!updated) throw new AppError(404, 'MISSION_NOT_FOUND', 'Mission not found.');
      return this.getMissionDetail(userId, updated.id);
    },

    async deleteMission(userId: string, missionId: string) {
      const result = await repo.deleteMissionIfNoObjectives(userId, missionId);
      if (result.status === 'not_found') {
        throw new AppError(404, 'MISSION_NOT_FOUND', 'Mission not found.');
      }
      if (result.status === 'has_dependents') {
        throw new AppError(
          409,
          'MISSION_HAS_OBJECTIVES',
          `Cannot delete mission while ${result.dependentCount} objective(s) are linked to it. Reassign or delete those objectives first.`
        );
      }
      return { deleted: true, id: missionId };
    },

    // -----------------------------------------------------------------------
    // Skills
    // -----------------------------------------------------------------------
    async listSkills(userId: string, query: SkillQuery) {
      const [allSkills, allObjectives] = await Promise.all([
        repo.listSkills(userId),
        repo.listObjectives(userId),
      ]);

      const objectivesBySkill = new Map<string, ObjectiveRow[]>();
      for (const obj of allObjectives) {
        if (!obj.skillId) continue;
        const arr = objectivesBySkill.get(obj.skillId) ?? [];
        arr.push(obj);
        objectivesBySkill.set(obj.skillId, arr);
      }

      const search = query.search?.toLowerCase();
      let filtered = allSkills.filter((s) => {
        if (query.category && s.category.toLowerCase() !== query.category.toLowerCase()) return false;
        if (
          search &&
          !s.name.toLowerCase().includes(search) &&
          !s.category.toLowerCase().includes(search) &&
          !s.description.toLowerCase().includes(search)
        ) {
          return false;
        }
        return true;
      });

      const sort = query.sort ?? 'name';
      const dir = query.order === 'desc' ? -1 : 1;
      filtered = [...filtered].sort((a, b) => {
        if (sort === 'category') return a.category.localeCompare(b.category) * dir;
        if (sort === 'createdAt') return (a.createdAt.getTime() - b.createdAt.getTime()) * dir;
        return a.name.localeCompare(b.name) * dir;
      });

      return filtered.map((s) => serializeSkill(s, objectivesBySkill.get(s.id) ?? []));
    },

    async getSkillDetail(userId: string, skillId: string) {
      const [skill, allMissions, allGoals, allObjectives] = await Promise.all([
        repo.findSkillById(userId, skillId),
        repo.listMissions(userId),
        repo.listGoals(userId),
        repo.listObjectives(userId),
      ]);
      if (!skill) throw new AppError(404, 'SKILL_NOT_FOUND', 'Skill not found.');

      const missionById = new Map(allMissions.map((m) => [m.id, m]));
      const goalById = new Map(allGoals.map((g) => [g.id, g]));
      const linked = allObjectives.filter((o) => o.skillId === skillId);

      return {
        ...serializeSkill(skill, linked),
        objectives: linked.map((o) => {
          const m = o.missionId ? missionById.get(o.missionId) : undefined;
          const g = m?.goalId ? goalById.get(m.goalId) : undefined;
          return serializeObjective(o, m, g, skill);
        }),
      };
    },

    async createSkill(userId: string, input: CreateSkillInput) {
      const existing = await repo.listSkills(userId);
      if (existing.some((s) => s.name.toLowerCase() === input.name.toLowerCase())) {
        throw new AppError(409, 'SKILL_EXISTS', `Skill "${input.name}" already exists.`);
      }
      try {
        const row = await repo.createSkill(userId, input);
        return serializeSkill(row, []);
      } catch (error) {
        if (error instanceof Error && error.message === 'UNIQUE_SKILL_CONFLICT') {
          throw new AppError(409, 'SKILL_EXISTS', `Skill "${input.name}" already exists.`);
        }
        throw error;
      }
    },

    async updateSkill(userId: string, skillId: string, patch: UpdateSkillInput) {
      if (patch.name !== undefined) {
        const existing = await repo.listSkills(userId);
        const lower = patch.name.toLowerCase();
        if (existing.some((s) => s.id !== skillId && s.name.toLowerCase() === lower)) {
          throw new AppError(409, 'SKILL_EXISTS', `Skill "${patch.name}" already exists.`);
        }
      }
      try {
        const updated = await repo.updateSkill(userId, skillId, patch);
        if (!updated) throw new AppError(404, 'SKILL_NOT_FOUND', 'Skill not found.');
        return this.getSkillDetail(userId, updated.id);
      } catch (error) {
        if (error instanceof Error && error.message === 'UNIQUE_SKILL_CONFLICT') {
          throw new AppError(409, 'SKILL_EXISTS', `Skill "${patch.name}" already exists.`);
        }
        throw error;
      }
    },

    async deleteSkill(userId: string, skillId: string) {
      const res = await repo.deleteSkillAndUnlink(userId, skillId);
      if (res.status === 'not_found') {
        throw new AppError(404, 'SKILL_NOT_FOUND', 'Skill not found.');
      }
      return { deleted: true, id: skillId, unlinkedObjectives: res.unlinkedObjectives };
    },

    // -----------------------------------------------------------------------
    // Objectives
    // -----------------------------------------------------------------------
    async listObjectives(userId: string, query: ObjectiveQuery) {
      const [allGoals, allMissions, allSkills, allObjectives] = await Promise.all([
        repo.listGoals(userId),
        repo.listMissions(userId),
        repo.listSkills(userId),
        repo.listObjectives(userId),
      ]);

      const goalById = new Map(allGoals.map((g) => [g.id, g]));
      const missionById = new Map(allMissions.map((m) => [m.id, m]));
      const skillById = new Map(allSkills.map((s) => [s.id, s]));

      const search = query.search?.toLowerCase();
      let filtered = allObjectives.filter((o) => {
        if (query.status && o.status !== query.status) return false;
        if (query.priority && o.priority !== query.priority) return false;
        if (query.missionId && o.missionId !== query.missionId) return false;
        if (query.skillId && o.skillId !== query.skillId) return false;
        if (
          search &&
          !o.title.toLowerCase().includes(search) &&
          !o.description.toLowerCase().includes(search) &&
          !o.notes.toLowerCase().includes(search)
        ) {
          return false;
        }
        return true;
      });

      const sort = query.sort ?? 'createdAt';
      const dir = query.order === 'asc' ? 1 : -1;
      filtered = [...filtered].sort((a, b) => {
        if (sort === 'priority') return (PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority]) * dir;
        if (sort === 'dueDate') return compareNullableDates(a.dueDate, b.dueDate, dir);
        return (a.createdAt.getTime() - b.createdAt.getTime()) * dir;
      });

      return filtered.map((o) => {
        const mission = o.missionId ? missionById.get(o.missionId) : undefined;
        const goal = mission?.goalId ? goalById.get(mission.goalId) : undefined;
        const skill = o.skillId ? skillById.get(o.skillId) : undefined;
        return serializeObjective(o, mission, goal, skill);
      });
    },

    async getObjectiveDetail(userId: string, objectiveId: string) {
      const [obj, allGoals, allMissions, allSkills] = await Promise.all([
        repo.findObjectiveById(userId, objectiveId),
        repo.listGoals(userId),
        repo.listMissions(userId),
        repo.listSkills(userId),
      ]);
      if (!obj) throw new AppError(404, 'OBJECTIVE_NOT_FOUND', 'Objective not found.');

      const mission = obj.missionId ? allMissions.find((m) => m.id === obj.missionId) : undefined;
      const goal = mission?.goalId ? allGoals.find((g) => g.id === mission.goalId) : undefined;
      const skill = obj.skillId ? allSkills.find((s) => s.id === obj.skillId) : undefined;

      return serializeObjective(obj, mission, goal, skill);
    },

    async createObjective(userId: string, input: CreateObjectiveInput) {
      await Promise.all([
        assertMissionOwnership(userId, input.missionId),
        assertSkillOwnership(userId, input.skillId),
      ]);

      const completedAt = input.status === 'COMPLETED' ? new Date() : null;
      const created = await repo.createObjective(userId, { ...input, completedAt });
      return this.getObjectiveDetail(userId, created.id);
    },

    async updateObjective(userId: string, objectiveId: string, patch: UpdateObjectiveInput) {
      const existing = await repo.findObjectiveById(userId, objectiveId);
      if (!existing) throw new AppError(404, 'OBJECTIVE_NOT_FOUND', 'Objective not found.');

      await Promise.all([
        patch.missionId !== undefined ? assertMissionOwnership(userId, patch.missionId) : Promise.resolve(),
        patch.skillId !== undefined ? assertSkillOwnership(userId, patch.skillId) : Promise.resolve(),
      ]);

      let completedAt: Date | null | undefined;
      if (patch.status === 'COMPLETED' && existing.status !== 'COMPLETED') {
        completedAt = new Date();
      } else if (patch.status && patch.status !== 'COMPLETED' && existing.status === 'COMPLETED') {
        completedAt = null;
      }

      const updated = await repo.updateObjective(userId, objectiveId, {
        ...patch,
        ...(completedAt !== undefined ? { completedAt } : {}),
      });
      if (!updated) throw new AppError(404, 'OBJECTIVE_NOT_FOUND', 'Objective not found.');
      return this.getObjectiveDetail(userId, updated.id);
    },

    async completeObjective(userId: string, objectiveId: string) {
      const res = await repo.completeObjectiveTx(userId, objectiveId);
      if (!res) throw new AppError(404, 'OBJECTIVE_NOT_FOUND', 'Objective not found.');
      const detail = await this.getObjectiveDetail(userId, objectiveId);
      return {
        objective: detail,
        pointsAwarded: res.pointsAwarded,
        pointsBalance: res.pointsBalance,
        achievementsUnlocked: (res.achievementsUnlocked ?? []).map((a) => ({
          id: a.id,
          key: a.key,
          title: a.title,
          category: a.category,
          pointsReward: a.pointsReward,
          unlockedAt: a.unlockedAt.toISOString(),
        })),
      };
    },

    async reopenObjective(
      userId: string,
      objectiveId: string,
      nextStatus: 'NOT_STARTED' | 'IN_PROGRESS' = 'IN_PROGRESS'
    ) {
      const updated = await repo.reopenObjectiveTx(userId, objectiveId, nextStatus);
      if (!updated) throw new AppError(404, 'OBJECTIVE_NOT_FOUND', 'Objective not found.');
      return this.getObjectiveDetail(userId, objectiveId);
    },

    async deleteObjective(userId: string, objectiveId: string) {
      const deleted = await repo.deleteObjectiveTx(userId, objectiveId);
      if (!deleted) throw new AppError(404, 'OBJECTIVE_NOT_FOUND', 'Objective not found.');
      return { deleted: true, id: objectiveId };
    },

    // -----------------------------------------------------------------------
    // Backend-Driven Analytics Summary
    // -----------------------------------------------------------------------
    async getSummary(userId: string) {
      const todayKey = toTodayKey();
      const [allGoals, allMissions, allSkills, allObjectives, pointsBalance] = await Promise.all([
        repo.listGoals(userId),
        repo.listMissions(userId),
        repo.listSkills(userId),
        repo.listObjectives(userId),
        repo.getUserPointsBalance(userId),
      ]);

      const activeObjectives = allObjectives.filter((o) => o.status !== 'CANCELLED');
      const completedObjectives = activeObjectives.filter((o) => o.status === 'COMPLETED').length;
      const completionPercent =
        activeObjectives.length > 0
          ? Math.round((completedObjectives / activeObjectives.length) * 100)
          : 0;

      const overdueObjectives = allObjectives.filter((o) =>
        isDateOverdue(o.dueDate, o.status, todayKey)
      ).length;

      const totalEstimatedMinutes = activeObjectives.reduce((s, o) => s + o.estimatedMinutes, 0);
      const totalActualMinutes = allObjectives.reduce((s, o) => s + o.actualMinutes, 0);

      const priorityBreakdown: Record<Priority, number> = {
        low: 0,
        medium: 0,
        high: 0,
        critical: 0,
      };
      for (const obj of activeObjectives) {
        priorityBreakdown[obj.priority]++;
      }

      const skillBreakdown = allSkills
        .map((skill) => {
          const linked = allObjectives.filter((o) => o.skillId === skill.id && o.status !== 'CANCELLED');
          const done = linked.filter((o) => o.status === 'COMPLETED').length;
          return {
            id: skill.id,
            name: skill.name,
            category: skill.category,
            totalObjectives: linked.length,
            completedObjectives: done,
          };
        })
        .sort((a, b) => b.totalObjectives - a.totalObjectives);

      return {
        goals: { total: allGoals.length, byStatus: countByStatus(allGoals) },
        missions: { total: allMissions.length, byStatus: countByStatus(allMissions) },
        skills: { total: allSkills.length },
        objectives: {
          total: allObjectives.length,
          active: activeObjectives.length,
          completed: completedObjectives,
          overdue: overdueObjectives,
          completionPercent,
          totalEstimatedMinutes,
          totalActualMinutes,
          byStatus: countByStatus(allObjectives),
          byPriority: priorityBreakdown,
        },
        pointsBalance,
        skillBreakdown,
      };
    },
  };
}

export type MissionControlService = ReturnType<typeof createMissionControlService>;
