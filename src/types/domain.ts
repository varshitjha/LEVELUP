export type ModuleId =
  | 'command-center'
  | 'mission-control'
  | 'skill-engine'
  | 'performance'
  | 'achievements'
  | 'focus-studio'
  | 'rewards'
  | 'ai-planner';

export type TaskType = 'daily' | 'weekly' | 'milestone' | 'one-time';
export type TaskPriority = 'low' | 'medium' | 'high' | 'critical';
export type TaskStatus = 'pending' | 'in-progress' | 'completed';

export interface UserPreferences {
  dailyFocusTargetMinutes: number;
  weeklyFocusTargetHours: number;
  dailyObjectiveTarget: number;
  notificationsEnabled: boolean;
  theme: 'graphite-dark';
}

export interface UserProfile {
  id: string;
  name: string;
  email: string;
  track: string;
  timezone: string;
  pointsBalance: number;
  preferences: UserPreferences;
}

export interface Goal {
  id: string;
  userId: string;
  title: string;
  description: string;
  category: string;
  targetDate: string; // YYYY-MM-DD
  status: 'active' | 'completed' | 'paused';
  createdAt: string;
}

export interface Skill {
  id: string;
  userId: string;
  pathName: string; // e.g. 'SDE', 'AI Engineering'
  name: string;
  description: string;
  currentLevel: number; // 1..10
  maxLevel: number;
  completedExercises: number;
  totalExercises: number;
  assessmentScoreAvg: number; // 0..100
  completedProjects: number;
  totalProjects: number;
  revisionCount: number;
  lastPracticedDate: string; // YYYY-MM-DD
}

export interface SkillPrerequisite {
  skillId: string;
  prerequisiteSkillId: string;
}

export interface Mission {
  id: string;
  userId: string;
  goalId: string;
  title: string;
  description: string;
  category: string;
  deadline: string; // YYYY-MM-DD
  status: 'active' | 'completed';
}

export interface Milestone {
  id: string;
  missionId: string;
  title: string;
  dueDate: string; // YYYY-MM-DD
  completed: boolean;
  completedAt?: string;
}

export interface Task {
  id: string;
  userId: string;
  title: string;
  description: string;
  type: TaskType;
  category: string;
  priority: TaskPriority;
  status: TaskStatus;
  deadline: string; // YYYY-MM-DD
  scheduledDate: string; // YYYY-MM-DD
  estimatedMinutes: number;
  actualMinutes: number;
  skillId?: string;
  missionId?: string;
  goalId?: string;
  notes: string;
  createdAt: string;
  completedAt?: string;
}

export interface FocusSession {
  id: string;
  userId: string;
  taskId?: string;
  durationMinutes: number;
  breakMinutes: number;
  date: string; // YYYY-MM-DD
  completedAt: string;
  completed: boolean;
}

export interface Achievement {
  id: string;
  userId: string;
  key: string;
  title: string;
  description: string;
  unlockCondition: string;
  category: string;
  currentValue: number;
  targetValue: number;
  unlockedAt?: string;
}

export interface Reward {
  id: string;
  userId: string;
  title: string;
  description: string;
  costPoints: number;
  redemptionCount: number;
}

export interface PointTransaction {
  id: string;
  userId: string;
  sourceType: 'task-complete' | 'milestone-complete' | 'focus-session' | 'reward-redeem';
  sourceId: string;
  pointsDelta: number;
  description: string;
  createdAt: string;
}

export interface ActivityLog {
  id: string;
  userId: string;
  date: string; // YYYY-MM-DD
  eventType: 'task-completed' | 'task-reopened' | 'task-created' | 'focus-completed' | 'achievement-unlocked';
  entityId: string;
  summary: string;
  createdAt: string;
}

export interface LevelUpState {
  version: number;
  user: UserProfile;
  goals: Goal[];
  skills: Skill[];
  skillPrerequisites: SkillPrerequisite[];
  missions: Mission[];
  milestones: Milestone[];
  tasks: Task[];
  focusSessions: FocusSession[];
  achievements: Achievement[];
  rewards: Reward[];
  pointTransactions: PointTransaction[];
  activityLogs: ActivityLog[];
}

export interface GoalChain {
  goal?: Goal;
  mission?: Mission;
  skill?: Skill;
  task: Task;
}

export interface NewObjectiveInput {
  title: string;
  description: string;
  category: string;
  priority: TaskPriority;
  estimatedMinutes: number;
  deadline: string;
  skillId?: string;
  missionId?: string;
  notes?: string;
}
