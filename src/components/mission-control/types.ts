export type WorkStatus =
  | 'NOT_STARTED'
  | 'IN_PROGRESS'
  | 'COMPLETED'
  | 'ON_HOLD'
  | 'CANCELLED';

export type Priority = 'low' | 'medium' | 'high' | 'critical';

export const WORK_STATUSES: readonly WorkStatus[] = [
  'NOT_STARTED',
  'IN_PROGRESS',
  'COMPLETED',
  'ON_HOLD',
  'CANCELLED',
];

export const PRIORITIES: readonly Priority[] = ['low', 'medium', 'high', 'critical'];

export const SKILL_CATEGORIES: readonly string[] = [
  'Programming',
  'Data Structures',
  'Artificial Intelligence',
  'Machine Learning',
  'Mathematics',
  'Backend Development',
  'Frontend Development',
  'Database Engineering',
  'System Design',
  'Communication',
  'Custom',
];

export const STATUS_LABELS: Record<WorkStatus, string> = {
  NOT_STARTED: 'Not Started',
  IN_PROGRESS: 'In Progress',
  COMPLETED: 'Completed',
  ON_HOLD: 'On Hold',
  CANCELLED: 'Cancelled',
};

export const STATUS_TONE: Record<WorkStatus, string> = {
  NOT_STARTED: 'text-[#A0A8B8] border-[#2F3647] bg-[#171B24]',
  IN_PROGRESS: 'text-[#60A5FA] border-[#3B82F6]/35 bg-[#3B82F6]/10',
  COMPLETED: 'text-[#34B37E] border-[#34B37E]/35 bg-[#34B37E]/10',
  ON_HOLD: 'text-[#D99B3D] border-[#D99B3D]/35 bg-[#D99B3D]/10',
  CANCELLED: 'text-[#70798C] border-[#232836] bg-[#131720]',
};

export const PRIORITY_LABELS: Record<Priority, string> = {
  low: 'Low',
  medium: 'Medium',
  high: 'High',
  critical: 'Critical',
};

export interface MissionProgress {
  totalObjectives: number;
  activeObjectives: number;
  completedObjectives: number;
  completionPercent: number;
}

export interface GoalProgress {
  totalMissions: number;
  activeMissions: number;
  completedMissions: number;
  completionPercent: number;
}

export interface AuthUserDto {
  id: string;
  name: string;
  email: string;
  track: string;
  role: string;
  pointsBalance: number;
  emailVerified: boolean;
  createdAt: string;
}

export interface GoalDto {
  id: string;
  title: string;
  description: string;
  status: WorkStatus;
  priority: Priority;
  targetDate: string | null;
  progress: GoalProgress;
  createdAt: string;
  updatedAt: string;
}

export interface MissionDto {
  id: string;
  goalId: string | null;
  goalTitle: string | null;
  title: string;
  description: string;
  status: WorkStatus;
  priority: Priority;
  startDate: string | null;
  dueDate: string | null;
  progress: MissionProgress;
  createdAt: string;
  updatedAt: string;
}

export interface SkillDto {
  id: string;
  name: string;
  category: string;
  description: string;
  objectiveCount: number;
  completedObjectiveCount: number;
  pendingObjectiveCount: number;
  progressPercent: number | null;
  createdAt: string;
  updatedAt: string;
}

export interface ObjectiveDto {
  id: string;
  missionId: string | null;
  missionTitle: string | null;
  goalId: string | null;
  goalTitle: string | null;
  skillId: string | null;
  skillName: string | null;
  title: string;
  description: string;
  status: WorkStatus;
  priority: Priority;
  estimatedMinutes: number;
  actualMinutes: number;
  dueDate: string | null;
  notes: string;
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface GoalDetailDto extends GoalDto {
  missions: MissionDto[];
}

export interface MissionDetailDto extends MissionDto {
  objectives: ObjectiveDto[];
}

export interface SkillDetailDto extends SkillDto {
  objectives: ObjectiveDto[];
}

export interface MissionControlSummaryDto {
  goals: { total: number; byStatus: Record<WorkStatus, number> };
  missions: { total: number; byStatus: Record<WorkStatus, number> };
  skills: { total: number };
  objectives: {
    total: number;
    active: number;
    completed: number;
    overdue: number;
    completionPercent: number;
    totalEstimatedMinutes: number;
    totalActualMinutes: number;
    byStatus: Record<WorkStatus, number>;
    byPriority: Record<Priority, number>;
  };
  pointsBalance: number;
  skillBreakdown: Array<{
    id: string;
    name: string;
    category: string;
    totalObjectives: number;
    completedObjectives: number;
  }>;
}

export type MissionControlTab = 'objectives' | 'goals' | 'missions' | 'skills';

export type SelectedEntity =
  | { type: 'goal'; id: string }
  | { type: 'mission'; id: string }
  | { type: 'skill'; id: string }
  | { type: 'objective'; id: string };
