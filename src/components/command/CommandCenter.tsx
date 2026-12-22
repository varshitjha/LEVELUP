import { useState } from 'react';
import {
  Activity,
  Award,
  ChevronDown,
  ChevronRight,
  Lock,
  Plus,
  RefreshCw,
} from 'lucide-react';
import { MetricStrip } from './MetricStrip';
import { TodayObjectivesPanel } from './TodayObjectivesPanel';
import { WeeklyPerformanceChart } from './WeeklyPerformanceChart';
import { Button, EmptyState, ProgressBar, SectionHeader } from '../ui/Primitives';
import { formatReadableDate, formatRelativeDeadline } from '../../lib/metrics';
import { STATUS_LABELS, STATUS_TONE } from '../mission-control/types';
import type { ModuleId } from '../../types/domain';
import type {
  DashboardObjectiveDto,
  DashboardOverviewDto,
  DashboardUiPreferences,
} from './types';

interface CommandCenterProps {
  overview: DashboardOverviewDto | null;
  loading: boolean;
  error: string | null;
  todayKey: string;
  preferences: DashboardUiPreferences;
  togglingObjectiveId: string | null;
  onRetry: () => void;
  onToggleObjective: (objective: DashboardObjectiveDto) => void;
  onSelectObjective: (objectiveId: string) => void;
  onOpenNewObjective: () => void;
  onNavigateModule: (moduleId: ModuleId, focusTab?: 'objectives' | 'goals' | 'missions' | 'skills') => void;
}

export function CommandCenter({
  overview,
  loading,
  error,
  todayKey,
  preferences,
  togglingObjectiveId,
  onRetry,
  onToggleObjective,
  onSelectObjective,
  onOpenNewObjective,
  onNavigateModule,
}: CommandCenterProps) {
  const [expandedAchievementId, setExpandedAchievementId] = useState<string | null>(null);

  if (loading && !overview) {
    return (
      <div className="space-y-6" aria-busy="true" aria-label="Loading dashboard">
        <div className="h-14 rounded-lg bg-[#12151C] border border-[#232836] animate-pulse" />
        <div className="h-36 rounded-lg bg-[#12151C] border border-[#232836] animate-pulse" />
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
          <div className="xl:col-span-7 h-72 rounded-lg bg-[#12151C] border border-[#232836] animate-pulse" />
          <div className="xl:col-span-5 h-72 rounded-lg bg-[#12151C] border border-[#232836] animate-pulse" />
        </div>
      </div>
    );
  }

  if (error && !overview) {
    return (
      <div className="max-w-lg mx-auto py-16 text-center space-y-4">
        <div
          role="alert"
          className="px-5 py-4 rounded-lg border border-[#DC6262]/40 bg-[#DC6262]/10 text-[13.5px] text-[#F08A8A]"
        >
          {error}
        </div>
        <Button variant="secondary" size="sm" onClick={onRetry}>
          <RefreshCw className="w-4 h-4" />
          Retry loading dashboard
        </Button>
      </div>
    );
  }

  if (!overview) return null;

  const unlockedCount = overview.achievements.filter((a) => a.unlocked).length;
  const recentAchievements = overview.achievements.slice(0, 4);

  return (
    <div className="space-y-6">
      {/* Compact Workspace Intro */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 className="text-[24px] sm:text-[26px] font-display font-semibold tracking-[-0.02em] text-[#ECEFF4] leading-tight">
            Command Center
          </h1>
          <p className="mt-1 text-[13.5px] text-[#70798C]">
            {overview.user.name} · Build skills. Complete missions. Measure your growth.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[12.5px] font-mono tabular-nums text-[#70798C]">
          <span className="whitespace-nowrap">
            {overview.summary.activeMissions} active {overview.summary.activeMissions === 1 ? 'mission' : 'missions'}
          </span>
          <span className="hidden sm:inline" aria-hidden="true">·</span>
          <span className="whitespace-nowrap">
            {unlockedCount}/{overview.achievements.length} achievements
          </span>
          <span className="hidden sm:inline" aria-hidden="true">·</span>
          <span className="whitespace-nowrap text-[#34B37E]">
            {overview.summary.totalPoints} pts
          </span>
          {overview.summary.overdueObjectives > 0 ? (
            <>
              <span className="hidden sm:inline" aria-hidden="true">·</span>
              <span className="whitespace-nowrap text-[#E57373]">
                {overview.summary.overdueObjectives} overdue
              </span>
            </>
          ) : null}
        </div>
      </div>

      {error ? (
        <div
          role="alert"
          className="px-4 py-2.5 rounded-md border border-[#DC6262]/40 bg-[#DC6262]/10 text-[13px] text-[#F08A8A] flex items-center justify-between gap-3"
        >
          <span>{error}</span>
          <Button variant="ghost" size="sm" onClick={onRetry}>
            Retry
          </Button>
        </div>
      ) : null}

      {/* Full-width Architectural KPI Strip */}
      <MetricStrip
        dailyProgress={overview.dailyProgress}
        consistency={overview.consistency}
        weeklyFocus={overview.weeklyFocus}
        weeklyFocusTargetHours={preferences.weeklyFocusTargetHours}
        avgSkillProgress={overview.skillsOverview.averageProgressPercent}
        trackedSkills={overview.skillsOverview.trackedSkills}
        totalSkills={overview.skillsOverview.totalSkills}
      />

      {/* Main 12-col Asymmetric Workspace Grid */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Primary Column (7 cols) */}
        <div className="xl:col-span-7 space-y-6 min-w-0">
          <TodayObjectivesPanel
            objectives={overview.todayObjectives}
            dailyTarget={preferences.dailyObjectiveTarget}
            togglingId={togglingObjectiveId}
            onToggleObjective={onToggleObjective}
            onSelectObjective={onSelectObjective}
            onOpenNewObjective={onOpenNewObjective}
          />

          <WeeklyPerformanceChart data={overview.weeklyPerformance} />

          {/* Recent Activity */}
          <section
            aria-label="Recent activity"
            className="rounded-lg bg-[#12151C] border border-[#232836] p-5"
          >
            <SectionHeader
              title="Recent activity"
              meta="Latest completions, points, missions, and goals"
            />
            {overview.recentActivity.length === 0 ? (
              <p className="py-6 text-[13px] text-[#70798C]">No recorded activity yet.</p>
            ) : (
              <ul className="divide-y divide-[#232836] mt-1">
                {overview.recentActivity.map((item) => (
                  <li key={item.id} className="py-3 flex items-center justify-between gap-3">
                    <div className="flex items-start gap-2.5 min-w-0">
                      <Activity className="w-3.5 h-3.5 text-[#60A5FA] shrink-0 mt-1" />
                      <div className="min-w-0">
                        <p className="text-[13px] text-[#ECEFF4] truncate">{item.title}</p>
                        <p className="text-[11.5px] text-[#70798C] capitalize">{item.detail}</p>
                      </div>
                    </div>
                    <span className="text-[11.5px] font-mono tabular-nums text-[#566075] shrink-0">
                      {formatReadableDate(item.occurredAt.slice(0, 10))}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>

        {/* Context Column (5 cols) */}
        <div className="xl:col-span-5 space-y-6 min-w-0">
          {/* Active Missions */}
          <section
            aria-label="Active missions"
            className="rounded-lg bg-[#12151C] border border-[#232836] p-5"
          >
            <SectionHeader
              title="Active missions"
              meta="Progress from linked objectives"
              action={
                <button
                  type="button"
                  onClick={() => onNavigateModule('mission-control', 'missions')}
                  className="text-[12px] font-medium text-[#60A5FA] hover:text-[#93C5FD] transition-colors cursor-pointer whitespace-nowrap"
                >
                  Open module
                </button>
              }
            />
            {overview.activeMissions.length === 0 ? (
              <EmptyState
                title="No active missions yet"
                description="Group related objectives under a mission to track real completion progress."
                action={
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => onNavigateModule('mission-control', 'missions')}
                  >
                    <Plus className="w-4 h-4" />
                    <span>Create your first mission</span>
                  </Button>
                }
              />
            ) : (
              <ul className="divide-y divide-[#232836] mt-1">
                {overview.activeMissions.map((mission) => {
                  const deadlineLabel = mission.dueDate
                    ? formatRelativeDeadline(mission.dueDate, todayKey).label
                    : 'No target date';
                  return (
                    <li key={mission.id} className="py-4 first:pt-3.5 last:pb-1 space-y-2.5">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="text-[14px] font-medium text-[#ECEFF4] leading-snug truncate">
                              {mission.title}
                            </p>
                            <span
                              className={`text-[10.5px] font-medium px-1.5 py-0.5 rounded border ${STATUS_TONE[mission.status]}`}
                            >
                              {STATUS_LABELS[mission.status]}
                            </span>
                          </div>
                          {mission.description ? (
                            <p className="mt-0.5 text-[12px] text-[#A0A8B8] truncate">
                              {mission.description}
                            </p>
                          ) : null}
                          <p className="mt-0.5 text-[12px] text-[#70798C] truncate">
                            {mission.goalTitle ?? 'Unlinked mission'} · {deadlineLabel}
                          </p>
                        </div>
                        <span className="font-mono tabular-nums text-[13px] font-medium text-[#ECEFF4] shrink-0">
                          {mission.progressPercent}%
                        </span>
                      </div>
                      <ProgressBar
                        value={mission.progressPercent}
                        tone={mission.progressPercent === 100 ? 'success' : 'accent'}
                        label={`${mission.title} progress`}
                      />
                      <p className="text-[11.5px] font-mono tabular-nums text-[#70798C]">
                        {mission.completedObjectives}/{mission.activeObjectives} objectives complete
                      </p>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          {/* Upcoming Deadlines */}
          <section
            aria-label="Upcoming deadlines"
            className="rounded-lg bg-[#12151C] border border-[#232836] p-5"
          >
            <SectionHeader
              title="Upcoming deadlines"
              meta="Active objectives sorted by due date, then priority"
            />
            {overview.upcomingDeadlines.length === 0 ? (
              <p className="py-6 text-[13px] text-[#70798C]">No pending deadlines.</p>
            ) : (
              <ul className="divide-y divide-[#232836] mt-1">
                {overview.upcomingDeadlines.map((obj) => {
                  const info = formatRelativeDeadline(obj.dueDate!, todayKey);
                  const toneClass =
                    info.tone === 'overdue'
                      ? 'text-[#E57373]'
                      : info.tone === 'today'
                      ? 'text-[#D99B3D]'
                      : info.tone === 'soon'
                      ? 'text-[#A0A8B8]'
                      : 'text-[#70798C]';
                  return (
                    <li key={obj.id}>
                      <button
                        type="button"
                        onClick={() => onSelectObjective(obj.id)}
                        className="w-full py-3 flex items-center justify-between gap-3 text-left group cursor-pointer"
                      >
                        <div className="min-w-0">
                          <p className="text-[13.5px] font-medium text-[#ECEFF4] group-hover:text-[#60A5FA] truncate transition-colors">
                            {obj.title}
                          </p>
                          <p className="mt-0.5 text-[12px] text-[#70798C] truncate">
                            {obj.skillName ?? obj.missionTitle ?? 'Objective'} ·{' '}
                            <span className={`${toneClass} font-medium`}>{info.label}</span>
                          </p>
                        </div>
                        <ChevronRight className="w-4 h-4 text-[#4B5568] group-hover:text-[#A0A8B8] shrink-0" />
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          {/* Skill Progression Overview */}
          <section
            aria-label="Skill progression overview"
            className="rounded-lg bg-[#12151C] border border-[#232836] p-5"
          >
            <SectionHeader
              title="Skill progression"
              meta="Calculated strictly from completed linked objectives"
              action={
                <button
                  type="button"
                  onClick={() => onNavigateModule('mission-control', 'skills')}
                  className="text-[12px] font-medium text-[#60A5FA] hover:text-[#93C5FD] transition-colors cursor-pointer whitespace-nowrap"
                >
                  Manage skills
                </button>
              }
            />
            {overview.skillsProgress.length === 0 ? (
              <p className="py-6 text-[13px] text-[#70798C]">
                No skills created yet. Add skills in Mission Control to track progress.
              </p>
            ) : (
              <ul className="space-y-4 mt-4">
                {overview.skillsProgress.map((skill) => (
                  <li key={skill.id} className="space-y-1.5">
                    <div className="flex items-baseline justify-between gap-3">
                      <span className="text-[13.5px] font-medium text-[#ECEFF4] truncate">
                        {skill.name}
                      </span>
                      <span className="text-[12px] font-mono tabular-nums text-[#A0A8B8] shrink-0">
                        {skill.progressPercent !== null ? `${skill.progressPercent}%` : '—'}
                      </span>
                    </div>
                    <ProgressBar
                      value={skill.progressPercent ?? 0}
                      tone={
                        skill.progressPercent !== null && skill.progressPercent >= 75
                          ? 'success'
                          : skill.hasData
                          ? 'accent'
                          : 'muted'
                      }
                      label={`${skill.name} progression`}
                    />
                    <p className="text-[11.5px] text-[#70798C] font-mono tabular-nums">
                      {skill.hasData
                        ? `${skill.completedObjectives}/${skill.totalObjectives} objectives completed · ${skill.category}`
                        : `Not enough data yet · ${skill.category}`}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* Recent Achievements */}
          <section
            aria-label="Recent achievements"
            className="rounded-lg bg-[#12151C] border border-[#232836] p-5"
          >
            <SectionHeader
              title="Recent achievements"
              meta={`${unlockedCount} of ${overview.achievements.length} milestones reached`}
              action={
                <button
                  type="button"
                  onClick={() => onNavigateModule('achievements')}
                  className="text-[12px] font-medium text-[#60A5FA] hover:text-[#93C5FD] transition-colors cursor-pointer whitespace-nowrap"
                >
                  View all
                </button>
              }
            />
            {overview.achievements.length > 0 ? (
              <div className="mt-3 space-y-2 pb-3 border-b border-[#232836]">
                <div className="flex items-center justify-between gap-2 text-[12px] font-mono tabular-nums text-[#70798C]">
                  <span>
                    {overview.achievementsOverview?.recentlyUnlocked
                      ? `Latest: ${overview.achievementsOverview.recentlyUnlocked.title}`
                      : 'Progress to next milestone'}
                  </span>
                  <span className="text-[#ECEFF4]">
                    {overview.achievementsOverview?.progressPercent ??
                      Math.round((unlockedCount / overview.achievements.length) * 100)}
                    %
                  </span>
                </div>
                <ProgressBar
                  value={
                    overview.achievementsOverview?.progressPercent ??
                    Math.round((unlockedCount / overview.achievements.length) * 100)
                  }
                  tone={unlockedCount > 0 ? 'success' : 'accent'}
                  label="Overall achievement progress"
                />
              </div>
            ) : null}
            <ul className="divide-y divide-[#232836] mt-1">
              {recentAchievements.map((ach) => {
                const expanded = expandedAchievementId === ach.key;
                return (
                  <li key={ach.key}>
                    <button
                      type="button"
                      aria-expanded={expanded}
                      onClick={() => setExpandedAchievementId(expanded ? null : ach.key)}
                      className="w-full py-3 text-left group cursor-pointer"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-start gap-2.5 min-w-0">
                          {ach.unlocked ? (
                            <Award className="w-4 h-4 text-[#34B37E] shrink-0 mt-0.5" />
                          ) : (
                            <Lock className="w-4 h-4 text-[#566075] shrink-0 mt-0.5" />
                          )}
                          <div className="min-w-0">
                            <p
                              className={`text-[13.5px] font-medium leading-snug ${
                                ach.unlocked ? 'text-[#ECEFF4]' : 'text-[#A0A8B8]'
                              }`}
                            >
                              {ach.title}
                            </p>
                            <p className="mt-0.5 text-[12px] text-[#70798C]">
                              {ach.unlocked && ach.unlockedAt
                                ? `Unlocked ${formatReadableDate(ach.unlockedAt.slice(0, 10))} · +${ach.pointsReward} pts`
                                : `${ach.currentValue}/${ach.targetValue} (${ach.progressPercent}%) · +${ach.pointsReward} pts`}
                            </p>
                          </div>
                        </div>
                        <ChevronDown
                          className={`w-4 h-4 text-[#566075] shrink-0 mt-0.5 transition-transform duration-150 ${
                            expanded ? 'rotate-180' : ''
                          }`}
                        />
                      </div>
                      {expanded ? (
                        <div className="mt-2.5 pl-6 text-[12.5px] text-[#A0A8B8] leading-relaxed">
                          <p>{ach.description}</p>
                          <p className="mt-1 text-[12px] text-[#70798C]">
                            Condition: {ach.unlockCondition}
                          </p>
                        </div>
                      ) : null}
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        </div>
      </div>
    </div>
  );
}
