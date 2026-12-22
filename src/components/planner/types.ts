export type StudyPlanStatus = 'DRAFT' | 'ACCEPTED';

export interface StudyPlanItemDto {
  id: string;
  objectiveId: string | null;
  title: string;
  missionTitle: string | null;
  skillId: string | null;
  skillName: string | null;
  priority: 'low' | 'medium' | 'high' | 'critical' | null;
  startTime: string;
  endTime: string;
  allocatedMinutes: number;
  type: 'study' | 'break';
  reason: string;
  completed: boolean;
}

export interface StudyPlanSkillFocusDto {
  skillId: string;
  skillName: string;
  category: string;
  progressPercent: number | null;
  pendingObjectives: number;
  totalObjectives: number;
  reason: string;
}

export interface StudyPlanDto {
  id: string;
  planDate: string;
  status: StudyPlanStatus;
  startTime: string;
  availableMinutes: number;
  includeBreaks: boolean;
  summary: string;
  items: StudyPlanItemDto[];
  skillFocus: StudyPlanSkillFocusDto[];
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
  skillsNeedingAttention: StudyPlanSkillFocusDto[];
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

export interface GenerateStudyPlanInput {
  planDate: string;
  startTime: string;
  availableMinutes: number;
  includeBreaks: boolean;
}

export interface UpdateStudyPlanInput {
  items?: Array<{
    id: string;
    allocatedMinutes: number;
    completed: boolean;
  }>;
  status?: 'ACCEPTED';
}
