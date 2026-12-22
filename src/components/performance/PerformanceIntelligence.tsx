import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  CheckCircle2,
  ChevronRight,
  Flag,
  Network,
  RefreshCw,
  Timer,
} from 'lucide-react';
import { formatMinutesToHours, formatReadableDate } from '../../lib/metrics';
import type { ModuleId } from '../../types/domain';
import { ApiClientError, missionControlApi } from '../mission-control/api';
import { AuthGate } from '../mission-control/AuthGate';
import type {
  AuthUserDto,
  MissionControlTab,
  SelectedEntity,
} from '../mission-control/types';
import { Button, EmptyState, ProgressBar, SectionHeader } from '../ui/Primitives';
import type {
  PerformanceActivityEntryDto,
  PerformanceAnalyticsDto,
  PerformanceDailyPointDto,
  PerformanceRangeDays,
  PerformanceWeeklyPointDto,
} from './types';

interface PerformanceIntelligenceProps {
  authState: 'checking' | 'unauthenticated' | 'authenticated';
  user: AuthUserDto | null;
  todayKey: string;
  dataVersion: number;
  onAuthenticated: (user: AuthUserDto) => void;
  onSessionExpired: () => void;
  onSelectEntity: (entity: SelectedEntity) => void;
  onNavigateModule: (moduleId: ModuleId, focusTab?: MissionControlTab) => void;
}

type TrendMode = 'daily' | 'weekly' | 'focus' | 'cumulative';
type ActivityTab = 'all' | 'objectives' | 'missions' | 'skills' | 'focus';

const RANGE_OPTIONS: PerformanceRangeDays[] = [7, 14, 30];

function formatActivityTimestamp(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

function mapActivityToEntity(entry: PerformanceActivityEntryDto): SelectedEntity | null {
  if (entry.type === 'objective_completed') {
    return { type: 'objective', id: entry.entityId };
  }
  if (entry.type === 'mission_updated') {
    return { type: 'mission', id: entry.entityId };
  }
  if (entry.type === 'skill_updated') {
    return { type: 'skill', id: entry.entityId };
  }
  return null;
}

function ActivityIcon({ type }: { type: PerformanceActivityEntryDto['type'] }) {
  if (type === 'objective_completed') {
    return <CheckCircle2 className="w-4 h-4 text-[#34B37E] shrink-0" aria-hidden="true" />;
  }
  if (type === 'mission_updated') {
    return <Flag className="w-4 h-4 text-[#3B82F6] shrink-0" aria-hidden="true" />;
  }
  if (type === 'focus_completed') {
    return <Timer className="w-4 h-4 text-[#60A5FA] shrink-0" aria-hidden="true" />;
  }
  return <Network className="w-4 h-4 text-[#A0A8B8] shrink-0" aria-hidden="true" />;
}

export function PerformanceIntelligence({
  authState,
  user,
  todayKey,
  dataVersion,
  onAuthenticated,
  onSessionExpired,
  onSelectEntity,
  onNavigateModule,
}: PerformanceIntelligenceProps) {
  const [rangeDays, setRangeDays] = useState<PerformanceRangeDays>(14);
  const [trendMode, setTrendMode] = useState<TrendMode>('daily');
  const [activityTab, setActivityTab] = useState<ActivityTab>('all');

  const [analytics, setAnalytics] = useState<PerformanceAnalyticsDto | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const analyticsReqIdRef = useRef(0);

  const loadAnalytics = useCallback(async () => {
    if (authState !== 'authenticated') return;
    const reqId = ++analyticsReqIdRef.current;
    setLoading(true);
    setError(null);
    try {
      const tzOffsetMinutes = new Date().getTimezoneOffset();
      const res = await missionControlApi.getPerformanceAnalytics({
        today: todayKey,
        tzOffsetMinutes,
        days: rangeDays,
      });
      if (reqId !== analyticsReqIdRef.current) return;
      setAnalytics(res);
    } catch (err) {
      if (reqId !== analyticsReqIdRef.current) return;
      if (err instanceof ApiClientError && err.status === 401) {
        onSessionExpired();
      } else {
        setError(
          err instanceof ApiClientError
            ? err.message
            : 'Unable to load performance analytics.'
        );
      }
    } finally {
      if (reqId === analyticsReqIdRef.current) {
        setLoading(false);
      }
    }
  }, [authState, todayKey, rangeDays, onSessionExpired]);

  useEffect(() => {
    void loadAnalytics();
  }, [loadAnalytics, dataVersion]);

  const cumulativeSeries = useMemo(() => {
    if (!analytics) return [];
    let running = 0;
    return analytics.trends.daily.map((point) => {
      running += point.completed;
      return {
        ...point,
        cumulativeCompleted: running,
      };
    });
  }, [analytics]);

  const hasWeeklyActivity = useMemo(() => {
    if (!analytics) return false;
    return analytics.trends.weekly.some(
      (w) => w.planned > 0 || w.completed > 0 || w.focusMinutes > 0
    );
  }, [analytics]);

  const activityItems = useMemo(() => {
    if (!analytics) return [];
    if (activityTab === 'objectives') return analytics.activity.completedObjectives;
    if (activityTab === 'missions') return analytics.activity.updatedMissions;
    if (activityTab === 'skills') return analytics.activity.skills;
    if (activityTab === 'focus') return analytics.activity.focusSessions;
    return analytics.activity.timeline;
  }, [analytics, activityTab]);

  if (authState === 'checking') {
    return (
      <div className="py-16 text-center text-[13.5px] text-[#70798C]">
        Checking session…
      </div>
    );
  }

  if (authState === 'unauthenticated' || !user) {
    return <AuthGate onAuthenticated={onAuthenticated} />;
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-5 border-b border-[#232836]">
        <div>
          <h1 className="font-display text-[24px] sm:text-[26px] font-semibold tracking-[-0.02em] text-[#ECEFF4] leading-tight">
            Performance
          </h1>
          <p className="mt-1 text-[13.5px] text-[#70798C]">
            Measured from your recorded objectives, missions, and skills.
          </p>
        </div>
        <div
          role="group"
          aria-label="Date range"
          className="inline-flex items-center p-0.5 rounded-md bg-[#11151C] border border-[#232836] self-start sm:self-auto"
        >
          {RANGE_OPTIONS.map((days) => (
            <button
              key={days}
              type="button"
              onClick={() => setRangeDays(days)}
              aria-pressed={rangeDays === days}
              className={`px-3 py-1.5 text-[12.5px] font-mono tabular-nums font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
                rangeDays === days
                  ? 'bg-[#1C212C] text-[#ECEFF4]'
                  : 'text-[#70798C] hover:text-[#A0A8B8]'
              }`}
            >
              {days}d
            </button>
          ))}
        </div>
      </div>

      {/* Error banner */}
      {error ? (
        <div
          role="alert"
          className="px-4 py-2.5 rounded-md border border-[#DC6262]/40 bg-[#DC6262]/10 text-[13px] text-[#F08A8A] flex items-center justify-between gap-3"
        >
          <span>{error}</span>
          <Button variant="ghost" size="sm" onClick={() => void loadAnalytics()}>
            <RefreshCw className="w-3.5 h-3.5" />
            Retry
          </Button>
        </div>
      ) : null}

      {/* Initial loading skeleton */}
      {loading && !analytics ? (
        <div className="space-y-6" aria-busy="true">
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
            {[0, 1, 2, 3].map((idx) => (
              <div
                key={idx}
                className="h-28 rounded-lg bg-[#11151C] border border-[#232836] animate-pulse"
              />
            ))}
          </div>
          <div className="h-[320px] rounded-lg bg-[#11151C] border border-[#232836] animate-pulse" />
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
            <div className="xl:col-span-7 h-64 rounded-lg bg-[#11151C] border border-[#232836] animate-pulse" />
            <div className="xl:col-span-5 h-64 rounded-lg bg-[#11151C] border border-[#232836] animate-pulse" />
          </div>
        </div>
      ) : analytics ? (
        <>
          {/* A. Progress Overview */}
          <section
            aria-label="Progress overview"
            className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3"
          >
            <div className="p-4 rounded-lg bg-[#11151C] border border-[#232836]">
              <p className="text-[11.5px] font-medium text-[#70798C]">Overall completion</p>
              <p className="mt-1.5 text-[24px] font-mono font-semibold tabular-nums text-[#ECEFF4]">
                {analytics.overview.overallCompletionPercent !== null
                  ? `${analytics.overview.overallCompletionPercent}%`
                  : '—'}
              </p>
              <p className="mt-1 text-[11.5px] text-[#566075] font-mono tabular-nums">
                {analytics.overview.totalObjectives > 0
                  ? `${analytics.overview.completedObjectives}/${analytics.overview.totalObjectives} completed · ${analytics.overview.pendingObjectives} pending`
                  : 'No active objectives yet'}
              </p>
            </div>

            <div className="p-4 rounded-lg bg-[#11151C] border border-[#232836]">
              <p className="text-[11.5px] font-medium text-[#70798C]">Missions</p>
              <p className="mt-1.5 text-[24px] font-mono font-semibold tabular-nums text-[#ECEFF4]">
                {analytics.overview.completedMissions}
                <span className="text-[16px] text-[#566075] font-normal">
                  {' '}
                  / {analytics.overview.totalMissions}
                </span>
              </p>
              <p className="mt-1 text-[11.5px] text-[#566075]">
                {analytics.overview.totalMissions > 0
                  ? `${analytics.overview.activeMissions} active · ${analytics.overview.completedMissions} completed`
                  : 'No missions created yet'}
              </p>
            </div>

            <div className="p-4 rounded-lg bg-[#11151C] border border-[#232836]">
              <p className="text-[11.5px] font-medium text-[#70798C]">Consistency streak</p>
              <p className="mt-1.5 text-[24px] font-mono font-semibold tabular-nums text-[#ECEFF4]">
                {analytics.consistency.currentStreakDays}{' '}
                <span className="text-[14px] font-sans font-normal text-[#70798C]">
                  {analytics.consistency.currentStreakDays === 1 ? 'day' : 'days'}
                </span>
              </p>
              <p className="mt-1 text-[11.5px] text-[#566075]">
                {analytics.consistency.currentStreakDays > 0
                  ? `${analytics.trends.totals.activeDaysInRange} active ${
                      analytics.trends.totals.activeDaysInRange === 1 ? 'day' : 'days'
                    } in last ${analytics.trends.days}d`
                  : 'Start your streak'}
              </p>
            </div>

            <div className="p-4 rounded-lg bg-[#11151C] border border-[#232836]">
              <p className="text-[11.5px] font-medium text-[#70798C]">Tracked skills</p>
              <p className="mt-1.5 text-[24px] font-mono font-semibold tabular-nums text-[#ECEFF4]">
                {analytics.skills.trackedSkills}
                <span className="text-[16px] text-[#566075] font-normal">
                  {' '}
                  / {analytics.skills.totalSkills}
                </span>
              </p>
              <p className="mt-1 text-[11.5px] text-[#566075]">
                {analytics.skills.averageProgressPercent !== null
                  ? `${analytics.skills.averageProgressPercent}% average progress`
                  : 'Not enough data'}
              </p>
            </div>
          </section>

          {/* B. Productivity Trends */}
          <section
            aria-label="Productivity trends"
            className="rounded-lg bg-[#12151C] border border-[#232836] p-5"
          >
            <SectionHeader
              title="Productivity trends"
              meta={
                trendMode === 'weekly'
                  ? 'Completed and scheduled objectives across the last 4 rolling weeks'
                  : trendMode === 'focus'
                  ? `Recorded focus duration over the last ${analytics.trends.days} days`
                  : trendMode === 'cumulative'
                  ? `Running total of completed objectives over the last ${analytics.trends.days} days`
                  : `Daily objective completions over the last ${analytics.trends.days} days`
              }
              action={
                <div
                  role="tablist"
                  aria-label="Trend view"
                  className="inline-flex items-center p-0.5 rounded-md bg-[#0B0D11] border border-[#232836]"
                >
                  {(
                    [
                      ['daily', 'Daily'],
                      ['weekly', 'Weekly'],
                      ['focus', 'Focus'],
                      ['cumulative', 'Over time'],
                    ] as const
                  ).map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      role="tab"
                      aria-selected={trendMode === id}
                      onClick={() => setTrendMode(id)}
                      className={`px-2.5 py-1 text-[12px] font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
                        trendMode === id
                          ? 'bg-[#1C212C] text-[#ECEFF4]'
                          : 'text-[#70798C] hover:text-[#A0A8B8]'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              }
            />

            {(trendMode === 'focus' && analytics.trends.totals.focusMinutesInRange === 0) ? (
              <EmptyState
                title="No focus sessions recorded in this window"
                description="Start and save a session in Focus Studio to track your real daily focus duration."
                action={
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => onNavigateModule('focus-studio')}
                  >
                    Open Focus Studio
                  </Button>
                }
              />
            ) : (trendMode !== 'weekly' && trendMode !== 'focus' && !analytics.trends.totals.hasActivity) ||
            (trendMode === 'weekly' && !hasWeeklyActivity) ? (
              <EmptyState
                title="No recorded activity in this window"
                description="Schedule objectives with due dates or mark objectives complete to generate real productivity trends."
                action={
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => onNavigateModule('mission-control', 'objectives')}
                  >
                    Open Mission Control
                  </Button>
                }
              />
            ) : (
              <>
                <div className="mt-5 h-[248px] w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    {trendMode === 'daily' ? (
                      <BarChart
                        data={analytics.trends.daily}
                        margin={{ top: 8, right: 8, left: -24, bottom: 0 }}
                        barGap={3}
                      >
                        <CartesianGrid stroke="#232836" strokeDasharray="3 3" vertical={false} />
                        <XAxis
                          dataKey="label"
                          axisLine={false}
                          tickLine={false}
                          interval="preserveStartEnd"
                          minTickGap={28}
                          padding={{ left: 6, right: 6 }}
                          tick={{
                            fill: '#70798C',
                            fontSize: 11.5,
                            fontFamily: 'JetBrains Mono, monospace',
                          }}
                          dy={8}
                        />
                        <YAxis
                          axisLine={false}
                          tickLine={false}
                          allowDecimals={false}
                          domain={[0, 'dataMax + 1']}
                          tick={{
                            fill: '#70798C',
                            fontSize: 11.5,
                            fontFamily: 'JetBrains Mono, monospace',
                          }}
                        />
                        <Tooltip
                          cursor={{ fill: 'rgba(255, 255, 255, 0.03)' }}
                          content={({ active, payload }) => {
                            if (!active || !payload || payload.length === 0) return null;
                            const pt = payload[0].payload as PerformanceDailyPointDto;
                            return (
                              <div className="rounded-md bg-[#171B24] border border-[#2F3647] px-3 py-2 text-[12px] shadow-lg">
                                <p className="font-medium text-[#ECEFF4]">
                                  {formatReadableDate(pt.date)}
                                  {pt.isToday ? ' (Today)' : ''}
                                </p>
                                <p className="mt-1 font-mono tabular-nums text-[#A0A8B8]">
                                  {pt.completed} completed / {pt.planned} scheduled
                                </p>
                                {pt.focusMinutes > 0 ? (
                                  <p className="mt-0.5 font-mono tabular-nums text-[#70798C]">
                                    {formatMinutesToHours(pt.focusMinutes)} focused
                                  </p>
                                ) : null}
                              </div>
                            );
                          }}
                        />
                        <Bar
                          dataKey="planned"
                          name="Scheduled"
                          radius={[3, 3, 0, 0]}
                          maxBarSize={20}
                          fill="#2C3446"
                          isAnimationActive={false}
                        />
                        <Bar
                          dataKey="completed"
                          name="Completed"
                          radius={[3, 3, 0, 0]}
                          maxBarSize={20}
                          isAnimationActive={false}
                        >
                          {analytics.trends.daily.map((entry) => (
                            <Cell
                              key={entry.date}
                              fill={
                                entry.isToday
                                  ? '#3B82F6'
                                  : entry.completed >= entry.planned && entry.completed > 0
                                  ? '#34B37E'
                                  : '#4E7CD6'
                              }
                            />
                          ))}
                        </Bar>
                      </BarChart>
                    ) : trendMode === 'weekly' ? (
                      <BarChart
                        data={analytics.trends.weekly}
                        margin={{ top: 8, right: 8, left: -24, bottom: 0 }}
                        barGap={6}
                      >
                        <CartesianGrid stroke="#232836" strokeDasharray="3 3" vertical={false} />
                        <XAxis
                          dataKey="label"
                          axisLine={false}
                          tickLine={false}
                          interval="preserveStartEnd"
                          minTickGap={20}
                          padding={{ left: 6, right: 6 }}
                          tick={{
                            fill: '#70798C',
                            fontSize: 12,
                            fontFamily: 'JetBrains Mono, monospace',
                          }}
                          dy={8}
                        />
                        <YAxis
                          axisLine={false}
                          tickLine={false}
                          allowDecimals={false}
                          domain={[0, 'dataMax + 1']}
                          tick={{
                            fill: '#70798C',
                            fontSize: 11.5,
                            fontFamily: 'JetBrains Mono, monospace',
                          }}
                        />
                        <Tooltip
                          cursor={{ fill: 'rgba(255, 255, 255, 0.03)' }}
                          content={({ active, payload }) => {
                            if (!active || !payload || payload.length === 0) return null;
                            const pt = payload[0].payload as PerformanceWeeklyPointDto;
                            return (
                              <div className="rounded-md bg-[#171B24] border border-[#2F3647] px-3 py-2 text-[12px] shadow-lg">
                                <p className="font-medium text-[#ECEFF4]">
                                  {formatReadableDate(pt.weekStart)} – {formatReadableDate(pt.weekEnd)}
                                  {pt.isCurrentWeek ? ' (Current)' : ''}
                                </p>
                                <p className="mt-1 font-mono tabular-nums text-[#A0A8B8]">
                                  {pt.completed} completed / {pt.planned} scheduled
                                </p>
                                {pt.focusMinutes > 0 ? (
                                  <p className="mt-0.5 font-mono tabular-nums text-[#70798C]">
                                    {formatMinutesToHours(pt.focusMinutes)} focused
                                  </p>
                                ) : null}
                              </div>
                            );
                          }}
                        />
                        <Bar
                          dataKey="planned"
                          name="Scheduled"
                          radius={[3, 3, 0, 0]}
                          maxBarSize={28}
                          fill="#2C3446"
                          isAnimationActive={false}
                        />
                        <Bar
                          dataKey="completed"
                          name="Completed"
                          radius={[3, 3, 0, 0]}
                          maxBarSize={28}
                          isAnimationActive={false}
                        >
                          {analytics.trends.weekly.map((entry) => (
                            <Cell
                              key={entry.weekStart}
                              fill={
                                entry.isCurrentWeek
                                  ? '#3B82F6'
                                  : entry.completed >= entry.planned && entry.completed > 0
                                  ? '#34B37E'
                                  : '#4E7CD6'
                              }
                            />
                          ))}
                        </Bar>
                      </BarChart>
                    ) : trendMode === 'focus' ? (
                      <BarChart
                        data={analytics.trends.daily}
                        margin={{ top: 8, right: 8, left: -16, bottom: 0 }}
                      >
                        <CartesianGrid stroke="#232836" strokeDasharray="3 3" vertical={false} />
                        <XAxis
                          dataKey="label"
                          axisLine={false}
                          tickLine={false}
                          interval="preserveStartEnd"
                          minTickGap={28}
                          padding={{ left: 6, right: 6 }}
                          tick={{
                            fill: '#70798C',
                            fontSize: 11.5,
                            fontFamily: 'JetBrains Mono, monospace',
                          }}
                          dy={8}
                        />
                        <YAxis
                          axisLine={false}
                          tickLine={false}
                          allowDecimals={false}
                          tick={{
                            fill: '#70798C',
                            fontSize: 11.5,
                            fontFamily: 'JetBrains Mono, monospace',
                          }}
                          tickFormatter={(val: number) => `${val}m`}
                        />
                        <Tooltip
                          cursor={{ fill: 'rgba(255, 255, 255, 0.03)' }}
                          content={({ active, payload }) => {
                            if (!active || !payload || payload.length === 0) return null;
                            const pt = payload[0].payload as PerformanceDailyPointDto;
                            return (
                              <div className="rounded-md bg-[#171B24] border border-[#2F3647] px-3 py-2 text-[12px] shadow-lg">
                                <p className="font-medium text-[#ECEFF4]">
                                  {formatReadableDate(pt.date)}
                                  {pt.isToday ? ' (Today)' : ''}
                                </p>
                                <p className="mt-1 font-mono tabular-nums text-[#60A5FA]">
                                  {formatMinutesToHours(pt.focusMinutes)} focused
                                </p>
                              </div>
                            );
                          }}
                        />
                        <Bar
                          dataKey="focusMinutes"
                          name="Focus minutes"
                          radius={[3, 3, 0, 0]}
                          maxBarSize={24}
                          isAnimationActive={false}
                        >
                          {analytics.trends.daily.map((entry) => (
                            <Cell
                              key={entry.date}
                              fill={entry.isToday ? '#3B82F6' : '#4E7CD6'}
                            />
                          ))}
                        </Bar>
                      </BarChart>
                    ) : (
                      <AreaChart
                        data={cumulativeSeries}
                        margin={{ top: 8, right: 12, left: -24, bottom: 0 }}
                      >
                        <defs>
                          <linearGradient id="perfCumulativeFill" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="5%" stopColor="#3B82F6" stopOpacity={0.28} />
                            <stop offset="95%" stopColor="#3B82F6" stopOpacity={0} />
                          </linearGradient>
                        </defs>
                        <CartesianGrid stroke="#232836" strokeDasharray="3 3" vertical={false} />
                        <XAxis
                          dataKey="label"
                          axisLine={false}
                          tickLine={false}
                          interval="preserveStartEnd"
                          minTickGap={28}
                          padding={{ left: 6, right: 6 }}
                          tick={{
                            fill: '#70798C',
                            fontSize: 11.5,
                            fontFamily: 'JetBrains Mono, monospace',
                          }}
                          dy={8}
                        />
                        <YAxis
                          axisLine={false}
                          tickLine={false}
                          allowDecimals={false}
                          domain={[0, 'dataMax + 1']}
                          tick={{
                            fill: '#70798C',
                            fontSize: 11.5,
                            fontFamily: 'JetBrains Mono, monospace',
                          }}
                        />
                        <Tooltip
                          cursor={{ stroke: '#2F3647' }}
                          content={({ active, payload }) => {
                            if (!active || !payload || payload.length === 0) return null;
                            const pt = payload[0].payload as PerformanceDailyPointDto & {
                              cumulativeCompleted: number;
                            };
                            return (
                              <div className="rounded-md bg-[#171B24] border border-[#2F3647] px-3 py-2 text-[12px] shadow-lg">
                                <p className="font-medium text-[#ECEFF4]">
                                  {formatReadableDate(pt.date)}
                                  {pt.isToday ? ' (Today)' : ''}
                                </p>
                                <p className="mt-1 font-mono tabular-nums text-[#60A5FA]">
                                  {pt.cumulativeCompleted} completed in window
                                </p>
                                <p className="mt-0.5 font-mono tabular-nums text-[#70798C]">
                                  +{pt.completed} on this day
                                </p>
                              </div>
                            );
                          }}
                        />
                        <Area
                          type="monotone"
                          dataKey="cumulativeCompleted"
                          stroke="#3B82F6"
                          strokeWidth={2}
                          fill="url(#perfCumulativeFill)"
                          isAnimationActive={false}
                        />
                      </AreaChart>
                    )}
                  </ResponsiveContainer>
                </div>

                <div className="mt-4 pt-3 border-t border-[#232836] flex flex-wrap items-center justify-between gap-3 text-[12px] text-[#70798C]">
                  <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
                    {trendMode === 'cumulative' ? (
                      <span className="inline-flex items-center gap-2">
                        <span className="w-2.5 h-2.5 rounded-[2px] bg-[#3B82F6]" aria-hidden="true" />
                        Cumulative completed objectives
                      </span>
                    ) : trendMode === 'focus' ? (
                      <span className="inline-flex items-center gap-2">
                        <span className="w-2.5 h-2.5 rounded-[2px] bg-[#3B82F6]" aria-hidden="true" />
                        Completed focus minutes (highlights today)
                      </span>
                    ) : (
                      <>
                        <span className="inline-flex items-center gap-2">
                          <span className="w-2.5 h-2.5 rounded-[2px] bg-[#2C3446]" aria-hidden="true" />
                          Scheduled
                        </span>
                        <span className="inline-flex items-center gap-2">
                          <span className="w-2.5 h-2.5 rounded-[2px] bg-[#34B37E]" aria-hidden="true" />
                          Target met
                        </span>
                        <span className="inline-flex items-center gap-2">
                          <span className="w-2.5 h-2.5 rounded-[2px] bg-[#3B82F6]" aria-hidden="true" />
                          {trendMode === 'weekly' ? 'Current week' : 'Today'}
                        </span>
                      </>
                    )}
                  </div>
                  <p className="font-mono tabular-nums text-[#A0A8B8]">
                    {analytics.trends.totals.completedInRange} completed ·{' '}
                    {analytics.trends.totals.plannedInRange} scheduled
                    {analytics.trends.totals.focusMinutesInRange > 0
                      ? ` · ${formatMinutesToHours(analytics.trends.totals.focusMinutesInRange)} focus`
                      : ''}
                  </p>
                </div>
              </>
            )}
          </section>

          {/* C. Skill Analytics */}
          <section aria-label="Skill analytics" className="grid grid-cols-1 xl:grid-cols-12 gap-4">
            <div className="xl:col-span-7 rounded-lg bg-[#12151C] border border-[#232836] p-5">
              <SectionHeader
                title="Skill progress"
                meta={`${analytics.skills.trackedSkills} of ${analytics.skills.totalSkills} skills linked to active objectives`}
                action={
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => onNavigateModule('skill-engine')}
                  >
                    Skill Engine
                    <ChevronRight className="w-3.5 h-3.5" />
                  </Button>
                }
              />

              {analytics.skills.items.length === 0 ? (
                <EmptyState
                  title="No skills tracked yet"
                  description="Create skills and link objectives to them in Mission Control or Skill Engine."
                  action={
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => onNavigateModule('skill-engine')}
                    >
                      Open Skill Engine
                    </Button>
                  }
                />
              ) : (
                <ul className="mt-4 divide-y divide-[#232836]">
                  {analytics.skills.items.map((skill) => (
                    <li key={skill.id}>
                      <button
                        type="button"
                        onClick={() => onSelectEntity({ type: 'skill', id: skill.id })}
                        className="w-full py-3.5 text-left group cursor-pointer focus:outline-none"
                      >
                        <div className="flex items-baseline justify-between gap-3">
                          <div className="min-w-0">
                            <p className="text-[13.5px] font-medium text-[#ECEFF4] group-hover:text-[#60A5FA] transition-colors truncate">
                              {skill.name}
                            </p>
                            <p className="mt-0.5 text-[11.5px] text-[#70798C] truncate">
                              {skill.category}
                              {skill.hasData
                                ? ` · ${skill.completedObjectives}/${skill.totalObjectives} completed`
                                : ' · Not enough data'}
                            </p>
                          </div>
                          <span className="font-mono tabular-nums text-[13px] font-medium text-[#ECEFF4] shrink-0">
                            {skill.hasData && skill.progressPercent !== null
                              ? `${skill.progressPercent}%`
                              : '—'}
                          </span>
                        </div>
                        <div className="mt-2">
                          <ProgressBar
                            value={skill.progressPercent ?? 0}
                            tone={
                              skill.hasData && (skill.progressPercent ?? 0) >= 75
                                ? 'success'
                                : skill.hasData
                                ? 'accent'
                                : 'muted'
                            }
                            label={`${skill.name} progress`}
                          />
                        </div>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="xl:col-span-5 space-y-4">
              {/* Strongest skills */}
              <div className="rounded-lg bg-[#12151C] border border-[#232836] p-5">
                <SectionHeader
                  title="Strongest skills"
                  meta="Highest completion among linked skills"
                />
                {analytics.skills.strongest.length === 0 ? (
                  <p className="mt-4 text-[13px] text-[#70798C]">
                    Complete linked objectives to highlight your strongest skills.
                  </p>
                ) : (
                  <ul className="mt-3 divide-y divide-[#232836]">
                    {analytics.skills.strongest.map((skill) => (
                      <li key={skill.id}>
                        <button
                          type="button"
                          onClick={() => onSelectEntity({ type: 'skill', id: skill.id })}
                          className="w-full py-2.5 flex items-center justify-between gap-3 text-left group cursor-pointer"
                        >
                          <div className="min-w-0">
                            <p className="text-[13.5px] font-medium text-[#ECEFF4] group-hover:text-[#60A5FA] transition-colors truncate">
                              {skill.name}
                            </p>
                            <p className="text-[11.5px] text-[#70798C] font-mono tabular-nums">
                              {skill.completedObjectives}/{skill.totalObjectives} objectives
                            </p>
                          </div>
                          <span className="font-mono tabular-nums text-[13.5px] font-medium text-[#34B37E] shrink-0">
                            {skill.progressPercent}%
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              {/* Needs attention */}
              <div className="rounded-lg bg-[#12151C] border border-[#232836] p-5">
                <SectionHeader
                  title="Needs attention"
                  meta="Linked skills below 100% completion"
                />
                {analytics.skills.needsAttention.length === 0 ? (
                  <p className="mt-4 text-[13px] text-[#70798C]">
                    {analytics.skills.trackedSkills === 0
                      ? 'Not enough data yet. Link objectives to start tracking progress.'
                      : 'All tracked skills are currently at 100%.'}
                  </p>
                ) : (
                  <ul className="mt-3 divide-y divide-[#232836]">
                    {analytics.skills.needsAttention.map((skill) => (
                      <li key={skill.id}>
                        <button
                          type="button"
                          onClick={() => onSelectEntity({ type: 'skill', id: skill.id })}
                          className="w-full py-2.5 flex items-center justify-between gap-3 text-left group cursor-pointer"
                        >
                          <div className="min-w-0">
                            <p className="text-[13.5px] font-medium text-[#ECEFF4] group-hover:text-[#60A5FA] transition-colors truncate">
                              {skill.name}
                            </p>
                            <p className="text-[11.5px] text-[#70798C] font-mono tabular-nums">
                              {skill.pendingObjectives} pending
                            </p>
                          </div>
                          <span className="font-mono tabular-nums text-[13.5px] font-medium text-[#D99B3D] shrink-0">
                            {skill.progressPercent}%
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          </section>

          {/* D. Activity History */}
          <section
            aria-label="Activity history"
            className="rounded-lg bg-[#12151C] border border-[#232836] p-5"
          >
            <SectionHeader
              title="Activity history"
              meta="Recent completions and updates from your workspace records"
              action={
                <div
                  role="tablist"
                  aria-label="Activity filter"
                  className="inline-flex items-center p-0.5 rounded-md bg-[#0B0D11] border border-[#232836]"
                >
                  {(
                    [
                      ['all', 'All'],
                      ['objectives', 'Objectives'],
                      ['missions', 'Missions'],
                      ['skills', 'Skills'],
                      ['focus', 'Focus'],
                    ] as const
                  ).map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      role="tab"
                      aria-selected={activityTab === id}
                      onClick={() => setActivityTab(id)}
                      className={`px-2.5 py-1 text-[12px] font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
                        activityTab === id
                          ? 'bg-[#1C212C] text-[#ECEFF4]'
                          : 'text-[#70798C] hover:text-[#A0A8B8]'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              }
            />

            {activityItems.length === 0 ? (
              <EmptyState
                title="No activity recorded yet"
                description={
                  activityTab === 'objectives'
                    ? 'Completed objectives will appear here with their exact completion time.'
                    : activityTab === 'missions'
                    ? 'Mission updates will appear here as you create or update missions.'
                    : activityTab === 'skills'
                    ? 'Skill updates will appear here as you create or edit skills.'
                    : activityTab === 'focus'
                    ? 'Completed focus sessions from Focus Studio will appear here.'
                    : 'Complete objectives, log focus sessions, or update missions and skills to build your activity log.'
                }
              />
            ) : (
              <ul className="mt-3 divide-y divide-[#232836]">
                {activityItems.map((entry) => (
                  <li key={entry.id}>
                    <button
                      type="button"
                      onClick={() => {
                        const entity = mapActivityToEntity(entry);
                        if (entity) {
                          onSelectEntity(entity);
                        } else {
                          onNavigateModule('focus-studio');
                        }
                      }}
                      className="w-full py-3 flex items-center justify-between gap-4 text-left group cursor-pointer"
                    >
                      <div className="flex items-start gap-3 min-w-0">
                        <div className="mt-0.5">
                          <ActivityIcon type={entry.type} />
                        </div>
                        <div className="min-w-0">
                          <p className="text-[13.5px] font-medium text-[#ECEFF4] group-hover:text-[#60A5FA] transition-colors truncate">
                            {entry.title}
                          </p>
                          <p className="mt-0.5 text-[12px] text-[#70798C] truncate">
                            {entry.type === 'objective_completed'
                              ? 'Completed'
                              : entry.type === 'mission_updated'
                              ? 'Mission updated'
                              : entry.type === 'focus_completed'
                              ? 'Focus session'
                              : 'Skill updated'}
                            {entry.detail ? ` · ${entry.detail}` : ''}
                          </p>
                        </div>
                      </div>
                      <span className="text-[11.5px] font-mono tabular-nums text-[#566075] whitespace-nowrap shrink-0">
                        {formatActivityTimestamp(entry.occurredAt)}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      ) : null}
    </div>
  );
}
