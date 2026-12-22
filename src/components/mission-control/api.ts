import { apiFetch } from '../../lib/firebase';
import type { DashboardOverviewDto } from '../command/types';
import type { AchievementsResponseDto } from '../achievements/types';
import type { FocusSessionDto, SaveFocusSessionInput } from '../focus/types';
import type { PerformanceAnalyticsDto, PerformanceRangeDays } from '../performance/types';
import type {
  GenerateStudyPlanInput,
  StudyPlanDto,
  StudyPlannerCurrentResponseDto,
  UpdateStudyPlanInput,
} from '../planner/types';
import type {
  AuthUserDto,
  GoalDetailDto,
  GoalDto,
  MissionControlSummaryDto,
  MissionDetailDto,
  MissionDto,
  ObjectiveDto,
  Priority,
  SkillDetailDto,
  SkillDto,
  WorkStatus,
} from './types';

export interface ApiErrorDetail {
  field?: string;
  message: string;
}

export class ApiClientError extends Error {
  status: number;
  code: string;
  details: ApiErrorDetail[];

  constructor(status: number, code: string, message: string, details: ApiErrorDetail[] = []) {
    super(message);
    this.name = 'ApiClientError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

interface Envelope<T> {
  success: boolean;
  data?: T;
  error?: {
    code?: string;
    message?: string;
    details?: ApiErrorDetail[];
  };
}

async function requestJson<T>(url: string, init: RequestInit = {}): Promise<T> {
  const response = await apiFetch(url, init);
  let payload: Envelope<T> | null = null;
  try {
    payload = (await response.json()) as Envelope<T>;
  } catch {
    payload = null;
  }

  if (!response.ok || !payload?.success) {
    const code = payload?.error?.code ?? 'REQUEST_FAILED';
    const message = payload?.error?.message ?? `Request failed (${response.status}).`;
    const details = Array.isArray(payload?.error?.details) ? payload.error.details : [];
    throw new ApiClientError(response.status, code, message, details);
  }

  return payload.data as T;
}

function buildQuery(params: Record<string, string | undefined>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value && value.trim()) {
      search.set(key, value.trim());
    }
  }
  const qs = search.toString();
  return qs ? `?${qs}` : '';
}

export const missionControlApi = {
  // Auth
  async getMe(): Promise<{ user: AuthUserDto; authMethod: string }> {
    return requestJson('/api/auth/me');
  },
  async login(input: { email: string; password: string }): Promise<{ user: AuthUserDto }> {
    return requestJson('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  },
  async register(input: {
    name: string;
    email: string;
    password: string;
    track?: string;
  }): Promise<{ user: AuthUserDto }> {
    return requestJson('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  },
  async logout(): Promise<{ loggedOut: boolean }> {
    return requestJson('/api/auth/logout', { method: 'POST' });
  },

  // Summary & unified dashboard overview
  async getSummary(): Promise<MissionControlSummaryDto> {
    return requestJson('/api/mission-control/summary');
  },
  async getDashboardOverview(params: {
    today: string;
    tzOffsetMinutes: number;
  }): Promise<DashboardOverviewDto> {
    const qs = buildQuery({
      today: params.today,
      tzOffsetMinutes: String(params.tzOffsetMinutes),
    });
    return requestJson(`/api/dashboard/overview${qs}`);
  },
  async getPerformanceAnalytics(params: {
    today: string;
    tzOffsetMinutes: number;
    days: PerformanceRangeDays;
  }): Promise<PerformanceAnalyticsDto> {
    const qs = buildQuery({
      today: params.today,
      tzOffsetMinutes: String(params.tzOffsetMinutes),
      days: String(params.days),
    });
    return requestJson(`/api/performance/analytics${qs}`);
  },

  // Goals
  async listGoals(params: {
    search?: string;
    status?: WorkStatus | '';
    priority?: Priority | '';
    sort?: 'priority' | 'createdAt' | 'targetDate';
    order?: 'asc' | 'desc';
  } = {}): Promise<GoalDto[]> {
    const data = await requestJson<{ goals: GoalDto[] }>(`/api/goals${buildQuery(params)}`);
    return data.goals;
  },
  async getGoal(id: string): Promise<GoalDetailDto> {
    const data = await requestJson<{ goal: GoalDetailDto }>(`/api/goals/${encodeURIComponent(id)}`);
    return data.goal;
  },
  async createGoal(input: {
    title: string;
    description?: string;
    status?: WorkStatus;
    priority?: Priority;
    targetDate?: string | null;
  }): Promise<GoalDto> {
    const data = await requestJson<{ goal: GoalDto }>('/api/goals', {
      method: 'POST',
      body: JSON.stringify(input),
    });
    return data.goal;
  },
  async updateGoal(
    id: string,
    patch: Partial<{
      title: string;
      description: string;
      status: WorkStatus;
      priority: Priority;
      targetDate: string | null;
    }>
  ): Promise<GoalDetailDto> {
    const data = await requestJson<{ goal: GoalDetailDto }>(`/api/goals/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
    return data.goal;
  },
  async deleteGoal(id: string): Promise<{ deleted: boolean; id: string }> {
    return requestJson(`/api/goals/${encodeURIComponent(id)}`, { method: 'DELETE' });
  },

  // Missions
  async listMissions(params: {
    search?: string;
    status?: WorkStatus | '';
    priority?: Priority | '';
    goalId?: string;
    sort?: 'priority' | 'createdAt' | 'dueDate';
    order?: 'asc' | 'desc';
  } = {}): Promise<MissionDto[]> {
    const data = await requestJson<{ missions: MissionDto[] }>(`/api/missions${buildQuery(params)}`);
    return data.missions;
  },
  async getMission(id: string): Promise<MissionDetailDto> {
    const data = await requestJson<{ mission: MissionDetailDto }>(
      `/api/missions/${encodeURIComponent(id)}`
    );
    return data.mission;
  },
  async createMission(input: {
    title: string;
    description?: string;
    goalId?: string | null;
    status?: WorkStatus;
    priority?: Priority;
    startDate?: string | null;
    dueDate?: string | null;
  }): Promise<MissionDetailDto> {
    const data = await requestJson<{ mission: MissionDetailDto }>('/api/missions', {
      method: 'POST',
      body: JSON.stringify(input),
    });
    return data.mission;
  },
  async updateMission(
    id: string,
    patch: Partial<{
      title: string;
      description: string;
      goalId: string | null;
      status: WorkStatus;
      priority: Priority;
      startDate: string | null;
      dueDate: string | null;
    }>
  ): Promise<MissionDetailDto> {
    const data = await requestJson<{ mission: MissionDetailDto }>(
      `/api/missions/${encodeURIComponent(id)}`,
      {
        method: 'PATCH',
        body: JSON.stringify(patch),
      }
    );
    return data.mission;
  },
  async deleteMission(id: string): Promise<{ deleted: boolean; id: string }> {
    return requestJson(`/api/missions/${encodeURIComponent(id)}`, { method: 'DELETE' });
  },

  // Skills
  async listSkills(params: {
    search?: string;
    category?: string;
    sort?: 'name' | 'category' | 'createdAt';
    order?: 'asc' | 'desc';
  } = {}): Promise<SkillDto[]> {
    const data = await requestJson<{ skills: SkillDto[] }>(`/api/skills${buildQuery(params)}`);
    return data.skills;
  },
  async getSkill(id: string): Promise<SkillDetailDto> {
    const data = await requestJson<{ skill: SkillDetailDto }>(
      `/api/skills/${encodeURIComponent(id)}`
    );
    return data.skill;
  },
  async createSkill(input: {
    name: string;
    category: string;
    description?: string;
  }): Promise<SkillDto> {
    const data = await requestJson<{ skill: SkillDto }>('/api/skills', {
      method: 'POST',
      body: JSON.stringify(input),
    });
    return data.skill;
  },
  async updateSkill(
    id: string,
    patch: Partial<{ name: string; category: string; description: string }>
  ): Promise<SkillDetailDto> {
    const data = await requestJson<{ skill: SkillDetailDto }>(
      `/api/skills/${encodeURIComponent(id)}`,
      {
        method: 'PATCH',
        body: JSON.stringify(patch),
      }
    );
    return data.skill;
  },
  async deleteSkill(id: string): Promise<{ deleted: boolean; id: string; unlinkedObjectives: number }> {
    return requestJson(`/api/skills/${encodeURIComponent(id)}`, { method: 'DELETE' });
  },

  // Objectives
  async listObjectives(params: {
    search?: string;
    status?: WorkStatus | '';
    priority?: Priority | '';
    missionId?: string;
    skillId?: string;
    sort?: 'priority' | 'createdAt' | 'dueDate';
    order?: 'asc' | 'desc';
  } = {}): Promise<ObjectiveDto[]> {
    const data = await requestJson<{ objectives: ObjectiveDto[] }>(
      `/api/objectives${buildQuery(params)}`
    );
    return data.objectives;
  },
  async getObjective(id: string): Promise<ObjectiveDto> {
    const data = await requestJson<{ objective: ObjectiveDto }>(
      `/api/objectives/${encodeURIComponent(id)}`
    );
    return data.objective;
  },
  async createObjective(input: {
    title: string;
    description?: string;
    missionId?: string | null;
    skillId?: string | null;
    status?: WorkStatus;
    priority?: Priority;
    estimatedMinutes?: number;
    actualMinutes?: number;
    dueDate?: string | null;
    notes?: string;
  }): Promise<ObjectiveDto> {
    const data = await requestJson<{ objective: ObjectiveDto }>('/api/objectives', {
      method: 'POST',
      body: JSON.stringify(input),
    });
    return data.objective;
  },
  async updateObjective(
    id: string,
    patch: Partial<{
      title: string;
      description: string;
      missionId: string | null;
      skillId: string | null;
      status: WorkStatus;
      priority: Priority;
      estimatedMinutes: number;
      actualMinutes: number;
      dueDate: string | null;
      notes: string;
    }>
  ): Promise<ObjectiveDto> {
    const data = await requestJson<{ objective: ObjectiveDto }>(
      `/api/objectives/${encodeURIComponent(id)}`,
      {
        method: 'PATCH',
        body: JSON.stringify(patch),
      }
    );
    return data.objective;
  },
  async completeObjective(
    id: string
  ): Promise<{ objective: ObjectiveDto; pointsAwarded: number; pointsBalance: number }> {
    return requestJson(`/api/objectives/${encodeURIComponent(id)}/complete`, { method: 'POST' });
  },
  async reopenObjective(
    id: string,
    status: 'NOT_STARTED' | 'IN_PROGRESS' = 'IN_PROGRESS'
  ): Promise<ObjectiveDto> {
    const data = await requestJson<{ objective: ObjectiveDto }>(
      `/api/objectives/${encodeURIComponent(id)}/reopen`,
      {
        method: 'POST',
        body: JSON.stringify({ status }),
      }
    );
    return data.objective;
  },
  async deleteObjective(id: string): Promise<{ deleted: boolean; id: string }> {
    return requestJson(`/api/objectives/${encodeURIComponent(id)}`, { method: 'DELETE' });
  },

  // Focus Studio
  async listFocusSessions(limit = 50): Promise<FocusSessionDto[]> {
    const qs = buildQuery({ limit: String(limit) });
    const data = await requestJson<{ sessions: FocusSessionDto[] }>(`/api/focus-sessions${qs}`);
    return data.sessions;
  },
  async recordFocusSession(
    input: SaveFocusSessionInput
  ): Promise<{ session: FocusSessionDto; duplicate: boolean }> {
    return requestJson('/api/focus-sessions', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  },

  // Achievements
  async getAchievements(params: {
    category?: 'objectives' | 'missions' | 'skills' | 'focus';
    status?: 'unlocked' | 'locked';
    tzOffsetMinutes?: number;
  } = {}): Promise<AchievementsResponseDto> {
    const qs = buildQuery({
      category: params.category,
      status: params.status,
      tzOffsetMinutes:
        params.tzOffsetMinutes !== undefined ? String(params.tzOffsetMinutes) : undefined,
    });
    return requestJson(`/api/achievements${qs}`);
  },

  // AI Study Planner
  async listStudyPlans(): Promise<StudyPlanDto[]> {
    const data = await requestJson<{ plans: StudyPlanDto[] }>('/api/study-plans');
    return data.plans;
  },
  async getCurrentStudyPlan(date: string): Promise<StudyPlannerCurrentResponseDto> {
    const qs = buildQuery({ date });
    return requestJson(`/api/study-plans/current${qs}`);
  },
  async generateStudyPlan(input: GenerateStudyPlanInput): Promise<StudyPlanDto> {
    const data = await requestJson<{ plan: StudyPlanDto }>('/api/study-plans/generate', {
      method: 'POST',
      body: JSON.stringify(input),
    });
    return data.plan;
  },
  async updateStudyPlan(id: string, input: UpdateStudyPlanInput): Promise<StudyPlanDto> {
    const data = await requestJson<{ plan: StudyPlanDto }>(
      `/api/study-plans/${encodeURIComponent(id)}`,
      {
        method: 'PATCH',
        body: JSON.stringify(input),
      }
    );
    return data.plan;
  },
  async deleteStudyPlan(id: string): Promise<{ deleted: boolean; id: string }> {
    return requestJson(`/api/study-plans/${encodeURIComponent(id)}`, { method: 'DELETE' });
  },
};
