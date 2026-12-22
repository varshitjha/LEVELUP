import { buildSeedState } from './seed';
import {
  evaluateAchievements,
  formatDateKey,
  transitionTaskStatus,
} from '../lib/metrics';
import type { LevelUpState, NewObjectiveInput, Task } from '../types/domain';

const STORAGE_KEY = 'levelup.state.v1';

function isValidState(value: unknown): value is LevelUpState {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as Record<string, unknown>;
  if (candidate.version !== 1) return false;

  const user = candidate.user as Record<string, unknown> | undefined;
  if (!user || typeof user !== 'object') return false;
  if (
    typeof user.id !== 'string' ||
    typeof user.name !== 'string' ||
    typeof user.track !== 'string' ||
    typeof user.pointsBalance !== 'number' ||
    !Number.isFinite(user.pointsBalance)
  ) {
    return false;
  }

  const prefs = user.preferences as Record<string, unknown> | undefined;
  if (!prefs || typeof prefs !== 'object') return false;
  if (
    typeof prefs.dailyObjectiveTarget !== 'number' ||
    !Number.isFinite(prefs.dailyObjectiveTarget) ||
    typeof prefs.weeklyFocusTargetHours !== 'number' ||
    !Number.isFinite(prefs.weeklyFocusTargetHours) ||
    typeof prefs.dailyFocusTargetMinutes !== 'number' ||
    typeof prefs.notificationsEnabled !== 'boolean'
  ) {
    return false;
  }

  const requiredArrays = [
    'goals',
    'skills',
    'skillPrerequisites',
    'missions',
    'milestones',
    'tasks',
    'focusSessions',
    'achievements',
    'rewards',
    'pointTransactions',
    'activityLogs',
  ];

  return requiredArrays.every((key) => Array.isArray(candidate[key]));
}

export { isValidState };

export function loadState(): LevelUpState {
  const todayKey = formatDateKey(new Date());
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return buildSeedState(todayKey);
    }
    const parsed: unknown = JSON.parse(raw);
    if (!isValidState(parsed)) {
      const fresh = buildSeedState(todayKey);
      saveState(fresh);
      return fresh;
    }
    return parsed;
  } catch {
    return buildSeedState(todayKey);
  }
}

export function saveState(state: LevelUpState): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota or private browsing write failures.
  }
}

export function resetState(): LevelUpState {
  const fresh = buildSeedState(formatDateKey(new Date()));
  saveState(fresh);
  return fresh;
}

export function toggleTaskCompletion(state: LevelUpState, taskId: string): LevelUpState {
  const target = state.tasks.find((t) => t.id === taskId);
  if (!target) return state;

  const now = new Date();
  const nowIso = now.toISOString();
  const todayKey = formatDateKey(now);
  const nextStatus = target.status === 'completed' ? 'pending' : 'completed';
  const updatedTask = transitionTaskStatus(target, nextStatus, nowIso);

  const tasks = state.tasks.map((t) => (t.id === taskId ? updatedTask : t));
  const activityLogs = [...state.activityLogs];
  const pointTransactions = [...state.pointTransactions];
  let pointsBalance = state.user.pointsBalance;

  if (nextStatus === 'completed') {
    activityLogs.unshift({
      id: `act-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      userId: state.user.id,
      date: todayKey,
      eventType: 'task-completed',
      entityId: target.id,
      summary: `Completed: ${target.title}`,
      createdAt: nowIso,
    });

    // Prevent duplicate point award transactions for the same task
    const alreadyAwarded = pointTransactions.some(
      (pt) => pt.sourceType === 'task-complete' && pt.sourceId === target.id
    );
    if (!alreadyAwarded) {
      const rewardPts = target.priority === 'critical' ? 50 : target.priority === 'high' ? 40 : 25;
      pointTransactions.unshift({
        id: `pt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        userId: state.user.id,
        sourceType: 'task-complete',
        sourceId: target.id,
        pointsDelta: rewardPts,
        description: `Completed: ${target.title}`,
        createdAt: nowIso,
      });
      pointsBalance += rewardPts;
    }
  } else {
    activityLogs.unshift({
      id: `act-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      userId: state.user.id,
      date: todayKey,
      eventType: 'task-reopened',
      entityId: target.id,
      summary: `Reopened: ${target.title}`,
      createdAt: nowIso,
    });
  }

  const nextState: LevelUpState = {
    ...state,
    user: { ...state.user, pointsBalance },
    tasks,
    activityLogs,
    pointTransactions,
  };

  return {
    ...nextState,
    achievements: evaluateAchievements(nextState, todayKey, nowIso),
  };
}

export function addDailyObjective(state: LevelUpState, input: NewObjectiveInput): LevelUpState {
  const now = new Date();
  const nowIso = now.toISOString();
  const todayKey = formatDateKey(now);
  const linkedMission = input.missionId
    ? state.missions.find((m) => m.id === input.missionId)
    : undefined;

  const newTask: Task = {
    id: `task-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    userId: state.user.id,
    title: input.title.trim(),
    description: input.description.trim(),
    type: 'daily',
    category: input.category.trim() || 'Engineering',
    priority: input.priority,
    status: 'pending',
    deadline: input.deadline || todayKey,
    scheduledDate: todayKey,
    estimatedMinutes: Math.max(10, Math.round(input.estimatedMinutes)),
    actualMinutes: 0,
    skillId: input.skillId || undefined,
    missionId: input.missionId || undefined,
    goalId: linkedMission?.goalId,
    notes: (input.notes ?? '').trim(),
    createdAt: nowIso,
  };

  const nextState: LevelUpState = {
    ...state,
    tasks: [newTask, ...state.tasks],
    activityLogs: [
      {
        id: `act-${Date.now()}-add`,
        userId: state.user.id,
        date: todayKey,
        eventType: 'task-created',
        entityId: newTask.id,
        summary: `Added objective: ${newTask.title}`,
        createdAt: nowIso,
      },
      ...state.activityLogs,
    ],
  };

  return {
    ...nextState,
    achievements: evaluateAchievements(nextState, todayKey, nowIso),
  };
}

export function updateTaskDetails(
  state: LevelUpState,
  taskId: string,
  patch: Partial<Pick<Task, 'notes' | 'actualMinutes' | 'priority' | 'deadline'>>
): LevelUpState {
  return {
    ...state,
    tasks: state.tasks.map((t) => (t.id === taskId ? { ...t, ...patch } : t)),
  };
}

export function deleteTask(state: LevelUpState, taskId: string): LevelUpState {
  const now = new Date();
  const todayKey = formatDateKey(now);
  const nextState: LevelUpState = {
    ...state,
    tasks: state.tasks.filter((t) => t.id !== taskId),
    focusSessions: state.focusSessions.map((session) =>
      session.taskId === taskId ? { ...session, taskId: undefined } : session
    ),
  };
  return {
    ...nextState,
    achievements: evaluateAchievements(nextState, todayKey, now.toISOString()),
  };
}
