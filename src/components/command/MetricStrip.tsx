import { ProgressBar } from '../ui/Primitives';
import { formatMinutesToHours } from '../../lib/metrics';
import type {
  ConsistencyDto,
  DailyProgressDto,
  WeeklyFocusDto,
} from './types';

interface MetricStripProps {
  dailyProgress: DailyProgressDto;
  consistency: ConsistencyDto;
  weeklyFocus: WeeklyFocusDto;
  weeklyFocusTargetHours: number;
  avgSkillProgress: number | null;
  trackedSkills: number;
  totalSkills: number;
}

export function MetricStrip({
  dailyProgress,
  consistency,
  weeklyFocus,
  weeklyFocusTargetHours,
  avgSkillProgress,
  trackedSkills,
  totalSkills,
}: MetricStripProps) {
  const focusTargetMinutes = Math.max(60, weeklyFocusTargetHours * 60);
  const focusTargetPct = weeklyFocus.hasData
    ? Math.min(100, Math.round((weeklyFocus.totalMinutes / focusTargetMinutes) * 100))
    : 0;

  return (
    <section
      aria-label="Key progress metrics"
      className="rounded-lg bg-[#12151C] border border-[#232836] grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4"
    >
      {/* 1. Today's Completion */}
      <div className="p-5 flex flex-col justify-between gap-3 border-b xl:border-b-0 sm:border-r border-[#232836]">
        <div className="flex items-baseline justify-between gap-2">
          <span className="text-[12.5px] font-medium text-[#A0A8B8]">Today’s completion</span>
          <span className="text-[12px] font-mono tabular-nums text-[#70798C]">
            {dailyProgress.completed}/{dailyProgress.total}
          </span>
        </div>
        <div>
          <div className="text-[30px] leading-none font-display font-semibold tracking-[-0.03em] tabular-nums text-[#ECEFF4]">
            {dailyProgress.total > 0 ? `${dailyProgress.percentage}%` : '—'}
          </div>
          <div className="mt-3">
            <ProgressBar
              value={dailyProgress.total > 0 ? dailyProgress.percentage : 0}
              tone={dailyProgress.percentage === 100 && dailyProgress.total > 0 ? 'success' : 'accent'}
              label="Today's completion percentage"
            />
          </div>
          <p className="mt-2 text-[12px] text-[#70798C] tabular-nums whitespace-nowrap truncate">
            {dailyProgress.pending > 0
              ? `${formatMinutesToHours(dailyProgress.estimatedMinutesRemaining)} remaining today`
              : dailyProgress.total > 0
              ? 'All scheduled objectives complete'
              : 'No objectives scheduled today'}
          </p>
        </div>
      </div>

      {/* 2. Consistency Streak */}
      <div className="p-5 flex flex-col justify-between gap-3 border-b xl:border-b-0 xl:border-r border-[#232836]">
        <div className="flex items-baseline justify-between gap-2">
          <span className="text-[12.5px] font-medium text-[#A0A8B8]">Consistency streak</span>
          <span
            className={`text-[12px] font-medium ${
              consistency.currentStreakDays > 0 ? 'text-[#34B37E]' : 'text-[#70798C]'
            }`}
          >
            {consistency.activeToday
              ? 'Active today'
              : consistency.currentStreakDays > 0
              ? 'Active'
              : 'Not started'}
          </span>
        </div>
        <div>
          <div className="flex items-baseline gap-1.5">
            <span className="text-[30px] leading-none font-display font-semibold tracking-[-0.03em] tabular-nums text-[#ECEFF4]">
              {consistency.currentStreakDays}
            </span>
            <span className="text-[13px] text-[#70798C]">
              {consistency.currentStreakDays === 1 ? 'day' : 'days'}
            </span>
          </div>
          <div className="mt-3">
            <ProgressBar
              value={Math.min(100, Math.round((consistency.currentStreakDays / 7) * 100))}
              tone={consistency.currentStreakDays >= 7 ? 'success' : 'accent'}
              label="Streak progress toward 7-day milestone"
            />
          </div>
          <p className="mt-2 text-[12px] text-[#70798C] whitespace-nowrap truncate">
            {consistency.currentStreakDays === 0
              ? 'Start your streak'
              : consistency.currentStreakDays >= 7
              ? `${consistency.totalActiveDays} active days recorded`
              : 'Target: 7 consecutive days'}
          </p>
        </div>
      </div>

      {/* 3. Weekly Focus Hours */}
      <div className="p-5 flex flex-col justify-between gap-3 border-b sm:border-b-0 sm:border-r border-[#232836]">
        <div className="flex items-baseline justify-between gap-2">
          <span className="text-[12.5px] font-medium text-[#A0A8B8]">Weekly focus</span>
          <span className="text-[12px] font-mono tabular-nums text-[#70798C]">
            Target {weeklyFocusTargetHours}h
          </span>
        </div>
        <div>
          <div className="text-[30px] leading-none font-display font-semibold tracking-[-0.03em] tabular-nums text-[#ECEFF4]">
            {weeklyFocus.hasData ? formatMinutesToHours(weeklyFocus.totalMinutes) : '—'}
          </div>
          <div className="mt-3">
            <ProgressBar
              value={focusTargetPct}
              tone={focusTargetPct >= 100 ? 'success' : 'muted'}
              label="Weekly focus target progress"
            />
          </div>
          <p className="mt-2 text-[12px] text-[#70798C] tabular-nums whitespace-nowrap truncate">
            {weeklyFocus.hasData
              ? `${weeklyFocus.sessionCount} ${weeklyFocus.sessionCount === 1 ? 'session' : 'sessions'} · ${formatMinutesToHours(weeklyFocus.todayMinutes)} today`
              : 'No focus sessions recorded'}
          </p>
        </div>
      </div>

      {/* 4. Skill Progression */}
      <div className="p-5 flex flex-col justify-between gap-3">
        <div className="flex items-baseline justify-between gap-2">
          <span className="text-[12.5px] font-medium text-[#A0A8B8]">Skill progression</span>
          <span className="text-[12px] font-mono tabular-nums text-[#70798C]">
            {totalSkills} {totalSkills === 1 ? 'skill' : 'skills'}
          </span>
        </div>
        <div>
          <div className="text-[30px] leading-none font-display font-semibold tracking-[-0.03em] tabular-nums text-[#ECEFF4]">
            {avgSkillProgress !== null ? `${avgSkillProgress}%` : '—'}
          </div>
          <div className="mt-3">
            <ProgressBar
              value={avgSkillProgress ?? 0}
              tone={avgSkillProgress !== null && avgSkillProgress >= 75 ? 'success' : 'muted'}
              label="Average skill progression"
            />
          </div>
          <p className="mt-2 text-[12px] text-[#70798C] whitespace-nowrap truncate">
            {avgSkillProgress !== null
              ? `From ${trackedSkills} linked ${trackedSkills === 1 ? 'skill' : 'skills'}`
              : 'Not enough data yet'}
          </p>
        </div>
      </div>
    </section>
  );
}
