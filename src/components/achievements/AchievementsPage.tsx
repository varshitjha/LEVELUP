import { useCallback, useEffect, useRef, useState } from 'react';
import { Award, CheckCircle2, Lock, RefreshCw } from 'lucide-react';
import { AuthGate } from '../mission-control/AuthGate';
import { ApiClientError, missionControlApi } from '../mission-control/api';
import type { AuthUserDto } from '../mission-control/types';
import { Button, EmptyState, ProgressBar, SectionHeader } from '../ui/Primitives';
import { formatReadableDate } from '../../lib/metrics';
import type {
  AchievementCategory,
  AchievementItemDto,
  AchievementsResponseDto,
} from './types';

interface AchievementsPageProps {
  authState: 'checking' | 'unauthenticated' | 'authenticated';
  user: AuthUserDto | null;
  dataVersion: number;
  onAuthenticated: (user: AuthUserDto) => void;
  onSessionExpired: () => void;
}

const CATEGORY_LABELS: Record<AchievementCategory, string> = {
  objectives: 'Objectives',
  missions: 'Missions',
  skills: 'Skills',
  focus: 'Focus',
};

function formatProgressText(item: AchievementItemDto): string {
  if (item.unit === 'minutes') {
    const curHrs = (item.currentValue / 60).toFixed(item.currentValue % 60 === 0 ? 0 : 1);
    const tgtHrs = Math.round(item.targetValue / 60);
    return `${item.currentValue}/${item.targetValue}m (${curHrs}/${tgtHrs}h)`;
  }
  return `${item.currentValue}/${item.targetValue} ${item.unit}`;
}

export function AchievementsPage({
  authState,
  user,
  dataVersion,
  onAuthenticated,
  onSessionExpired,
}: AchievementsPageProps) {
  const [data, setData] = useState<AchievementsResponseDto | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [categoryFilter, setCategoryFilter] = useState<'all' | AchievementCategory>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'unlocked' | 'locked'>('all');
  const reqIdRef = useRef(0);

  const loadAchievements = useCallback(async () => {
    if (authState !== 'authenticated') return;
    const reqId = ++reqIdRef.current;
    setLoading(true);
    setError(null);
    try {
      const res = await missionControlApi.getAchievements({
        tzOffsetMinutes: new Date().getTimezoneOffset(),
      });
      if (reqId !== reqIdRef.current) return;
      setData(res);
    } catch (err) {
      if (reqId !== reqIdRef.current) return;
      if (err instanceof ApiClientError && err.status === 401) {
        onSessionExpired();
      } else {
        setError(
          err instanceof ApiClientError
            ? err.message
            : 'Unable to load achievements from PostgreSQL.'
        );
      }
    } finally {
      if (reqId === reqIdRef.current) {
        setLoading(false);
      }
    }
  }, [authState, onSessionExpired]);

  useEffect(() => {
    void loadAchievements();
  }, [loadAchievements, dataVersion]);

  if (authState === 'checking') {
    return (
      <div className="py-16 text-center text-[13.5px] text-[#70798C]">
        Loading achievements…
      </div>
    );
  }

  if (authState === 'unauthenticated' || !user) {
    return <AuthGate onAuthenticated={onAuthenticated} />;
  }

  const allItems = data?.achievements ?? [];
  const filteredItems = allItems.filter((item) => {
    if (categoryFilter !== 'all' && item.category !== categoryFilter) return false;
    if (statusFilter === 'unlocked' && !item.unlocked) return false;
    if (statusFilter === 'locked' && item.unlocked) return false;
    return true;
  });

  const unlockedItems = filteredItems.filter((a) => a.unlocked);
  const lockedItems = filteredItems.filter((a) => !a.unlocked);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 className="text-[24px] sm:text-[26px] font-display font-semibold tracking-[-0.02em] text-[#ECEFF4] leading-tight">
            Achievements
          </h1>
          <p className="mt-1 text-[13.5px] text-[#70798C]">
            Verified milestones unlocked automatically from your real progress in PostgreSQL.
          </p>
        </div>
        {data ? (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[12.5px] font-mono tabular-nums text-[#70798C]">
            <span className="whitespace-nowrap text-[#ECEFF4]">
              {data.summary.unlocked}/{data.summary.total} unlocked
            </span>
            <span className="hidden sm:inline" aria-hidden="true">·</span>
            <span className="whitespace-nowrap text-[#34B37E]">
              +{data.summary.pointsEarnedFromAchievements} pts earned
            </span>
          </div>
        ) : null}
      </div>

      {loading && !data ? (
        <div className="space-y-4" aria-busy="true" aria-label="Loading achievements">
          <div className="h-28 rounded-lg bg-[#12151C] border border-[#232836] animate-pulse" />
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            <div className="h-36 rounded-lg bg-[#12151C] border border-[#232836] animate-pulse" />
            <div className="h-36 rounded-lg bg-[#12151C] border border-[#232836] animate-pulse" />
            <div className="h-36 rounded-lg bg-[#12151C] border border-[#232836] animate-pulse" />
          </div>
        </div>
      ) : null}

      {error && !data ? (
        <div className="max-w-lg mx-auto py-12 text-center space-y-4">
          <div
            role="alert"
            className="px-5 py-4 rounded-lg border border-[#DC6262]/40 bg-[#DC6262]/10 text-[13.5px] text-[#F08A8A]"
          >
            {error}
          </div>
          <Button variant="secondary" size="sm" onClick={() => void loadAchievements()}>
            <RefreshCw className="w-4 h-4" />
            Retry loading achievements
          </Button>
        </div>
      ) : null}

      {data ? (
        <>
          {/* Summary KPI Strip */}
          <section
            aria-label="Achievement summary"
            className="rounded-lg bg-[#12151C] border border-[#232836] grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-[#232836]"
          >
            <div className="p-5 space-y-2.5">
              <div className="flex items-center justify-between gap-2 text-[12px] text-[#70798C]">
                <span>Completion</span>
                <span className="font-mono tabular-nums text-[#A0A8B8]">
                  {data.summary.unlocked}/{data.summary.total}
                </span>
              </div>
              <p className="text-[28px] font-display font-semibold tracking-[-0.02em] text-[#ECEFF4] font-mono tabular-nums leading-none">
                {data.summary.progressPercent}%
              </p>
              <ProgressBar
                value={data.summary.progressPercent}
                tone={data.summary.progressPercent === 100 ? 'success' : 'accent'}
                label="Achievement completion"
              />
            </div>

            <div className="p-5 space-y-2">
              <div className="text-[12px] text-[#70798C]">Unlocked milestones</div>
              <p className="text-[28px] font-display font-semibold tracking-[-0.02em] text-[#34B37E] font-mono tabular-nums leading-none">
                {data.summary.unlocked}
              </p>
              <p className="text-[12px] text-[#70798C]">
                {data.summary.locked} locked remaining
              </p>
            </div>

            <div className="p-5 space-y-2">
              <div className="text-[12px] text-[#70798C]">Reward points earned</div>
              <p className="text-[28px] font-display font-semibold tracking-[-0.02em] text-[#ECEFF4] font-mono tabular-nums leading-none">
                {data.summary.pointsEarnedFromAchievements}
                <span className="text-[14px] font-normal text-[#566075] ml-1">
                  / {data.summary.totalPossiblePoints} pts
                </span>
              </p>
              <p className="text-[12px] text-[#70798C]">Awarded once per milestone</p>
            </div>

            <div className="p-5 space-y-2">
              <div className="text-[12px] text-[#70798C]">Recently unlocked</div>
              {data.summary.recentlyUnlocked ? (
                <>
                  <p className="text-[15px] font-medium text-[#ECEFF4] leading-snug truncate">
                    {data.summary.recentlyUnlocked.title}
                  </p>
                  <p className="text-[12px] font-mono tabular-nums text-[#34B37E]">
                    +{data.summary.recentlyUnlocked.pointsReward} pts ·{' '}
                    {formatReadableDate(data.summary.recentlyUnlocked.unlockedAt.slice(0, 10))}
                  </p>
                </>
              ) : (
                <>
                  <p className="text-[15px] font-medium text-[#A0A8B8] leading-snug">
                    None unlocked yet
                  </p>
                  <p className="text-[12px] text-[#70798C]">
                    Complete an objective or focus session
                  </p>
                </>
              )}
            </div>
          </section>

          {/* Filter Toolbar */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div
              role="tablist"
              aria-label="Achievement category filter"
              className="flex flex-wrap items-center gap-1 p-1 rounded-md bg-[#12151C] border border-[#232836]"
            >
              <button
                role="tab"
                type="button"
                aria-selected={categoryFilter === 'all'}
                onClick={() => setCategoryFilter('all')}
                className={`px-3 py-1.5 text-[12.5px] font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
                  categoryFilter === 'all'
                    ? 'bg-[#1E2430] text-[#ECEFF4]'
                    : 'text-[#70798C] hover:text-[#A0A8B8]'
                }`}
              >
                All ({data.summary.total})
              </button>
              {data.categories.map((cat) => (
                <button
                  key={cat.key}
                  role="tab"
                  type="button"
                  aria-selected={categoryFilter === cat.key}
                  onClick={() => setCategoryFilter(cat.key)}
                  className={`px-3 py-1.5 text-[12.5px] font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
                    categoryFilter === cat.key
                      ? 'bg-[#1E2430] text-[#ECEFF4]'
                      : 'text-[#70798C] hover:text-[#A0A8B8]'
                  }`}
                >
                  {cat.label} ({cat.unlocked}/{cat.total})
                </button>
              ))}
            </div>

            <div
              role="tablist"
              aria-label="Achievement status filter"
              className="flex items-center gap-1 p-1 rounded-md bg-[#12151C] border border-[#232836] self-start sm:self-auto"
            >
              {(['all', 'unlocked', 'locked'] as const).map((st) => (
                <button
                  key={st}
                  role="tab"
                  type="button"
                  aria-selected={statusFilter === st}
                  onClick={() => setStatusFilter(st)}
                  className={`px-2.5 py-1.5 text-[12px] font-medium rounded transition-colors cursor-pointer capitalize whitespace-nowrap ${
                    statusFilter === st
                      ? 'bg-[#1E2430] text-[#ECEFF4]'
                      : 'text-[#70798C] hover:text-[#A0A8B8]'
                  }`}
                >
                  {st}
                </button>
              ))}
            </div>
          </div>

          {filteredItems.length === 0 ? (
            <div className="rounded-lg bg-[#12151C] border border-[#232836] p-8">
              <EmptyState
                title={
                  statusFilter === 'unlocked'
                    ? 'No unlocked achievements in this view yet'
                    : 'No achievements match the selected filter'
                }
                description={
                  statusFilter === 'unlocked'
                    ? 'Complete real objectives, missions, linked skills, or focus sessions to earn milestones here.'
                    : 'Switch category or status filters to inspect the full achievement catalogue.'
                }
                action={
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => {
                      setCategoryFilter('all');
                      setStatusFilter('all');
                    }}
                  >
                    Show all achievements
                  </Button>
                }
              />
            </div>
          ) : (
            <div className="space-y-6">
              {/* Unlocked Grid */}
              {unlockedItems.length > 0 ? (
                <section aria-label="Unlocked achievements" className="space-y-3">
                  <div className="flex items-center justify-between">
                    <h2 className="text-[14px] font-medium text-[#ECEFF4]">
                      Unlocked ({unlockedItems.length})
                    </h2>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                    {unlockedItems.map((item) => (
                      <article
                        key={item.key}
                        className="rounded-lg bg-[#12151C] border border-[#34B37E]/30 p-5 flex flex-col justify-between gap-4"
                      >
                        <div className="space-y-2.5">
                          <div className="flex items-start justify-between gap-3">
                            <div className="flex items-start gap-2.5 min-w-0">
                              <Award className="w-4 h-4 text-[#34B37E] shrink-0 mt-0.5" />
                              <div className="min-w-0">
                                <h3 className="text-[14.5px] font-medium text-[#ECEFF4] leading-snug">
                                  {item.title}
                                </h3>
                                <p className="text-[11.5px] text-[#70798C] mt-0.5">
                                  {CATEGORY_LABELS[item.category]}
                                </p>
                              </div>
                            </div>
                            <span className="font-mono tabular-nums text-[12px] font-medium text-[#34B37E] shrink-0">
                              +{item.pointsReward} pts
                            </span>
                          </div>
                          <p className="text-[13px] text-[#A0A8B8] leading-relaxed">
                            {item.description}
                          </p>
                        </div>

                        <div className="space-y-2 pt-2 border-t border-[#232836]">
                          <ProgressBar value={100} tone="success" label={`${item.title} unlocked`} />
                          <div className="flex items-center justify-between gap-2 text-[11.5px] font-mono tabular-nums">
                            <span className="text-[#34B37E] flex items-center gap-1">
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              Unlocked
                            </span>
                            <span className="text-[#70798C]">
                              {item.unlockedAt ? formatReadableDate(item.unlockedAt.slice(0, 10)) : 'Recorded'}
                            </span>
                          </div>
                        </div>
                      </article>
                    ))}
                  </div>
                </section>
              ) : null}

              {/* Locked Grid */}
              {lockedItems.length > 0 ? (
                <section aria-label="Locked achievements" className="space-y-3">
                  <div className="flex items-center justify-between">
                    <h2 className="text-[14px] font-medium text-[#A0A8B8]">
                      Locked ({lockedItems.length})
                    </h2>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                    {lockedItems.map((item) => (
                      <article
                        key={item.key}
                        className="rounded-lg bg-[#12151C] border border-[#232836] p-5 flex flex-col justify-between gap-4"
                      >
                        <div className="space-y-2.5">
                          <div className="flex items-start justify-between gap-3">
                            <div className="flex items-start gap-2.5 min-w-0">
                              <Lock className="w-4 h-4 text-[#566075] shrink-0 mt-0.5" />
                              <div className="min-w-0">
                                <h3 className="text-[14.5px] font-medium text-[#ECEFF4] leading-snug">
                                  {item.title}
                                </h3>
                                <p className="text-[11.5px] text-[#70798C] mt-0.5">
                                  {CATEGORY_LABELS[item.category]}
                                </p>
                              </div>
                            </div>
                            <span className="font-mono tabular-nums text-[12px] text-[#A0A8B8] shrink-0">
                              +{item.pointsReward} pts
                            </span>
                          </div>
                          <p className="text-[13px] text-[#A0A8B8] leading-relaxed">
                            {item.description}
                          </p>
                        </div>

                        <div className="space-y-2 pt-2 border-t border-[#232836]">
                          <div className="flex items-center justify-between gap-2 text-[11.5px] font-mono tabular-nums text-[#70798C]">
                            <span className="truncate">{formatProgressText(item)}</span>
                            <span className="shrink-0 text-[#A0A8B8]">{item.progressPercent}%</span>
                          </div>
                          <ProgressBar
                            value={item.progressPercent}
                            tone={item.progressPercent > 0 ? 'accent' : 'muted'}
                            label={`${item.title} progress`}
                          />
                          <p className="text-[11.5px] text-[#566075]">{item.unlockCondition}</p>
                        </div>
                      </article>
                    ))}
                  </div>
                </section>
              ) : null}
            </div>
          )}

          {/* Unlock History */}
          <section
            aria-label="Achievement history"
            className="rounded-lg bg-[#12151C] border border-[#232836] p-5"
          >
            <SectionHeader
              title="Unlock history"
              meta="Chronological record of persisted achievement unlocks"
            />
            {data.history.length === 0 ? (
              <p className="py-6 text-[13px] text-[#70798C]">
                No achievements unlocked yet. Complete objectives, missions, linked skills, or focus sessions to build your milestone log.
              </p>
            ) : (
              <ul className="divide-y divide-[#232836] mt-1">
                {data.history.map((entry) => (
                  <li key={entry.id} className="py-3 flex items-center justify-between gap-3">
                    <div className="flex items-start gap-2.5 min-w-0">
                      <Award className="w-4 h-4 text-[#34B37E] shrink-0 mt-0.5" />
                      <div className="min-w-0">
                        <p className="text-[13.5px] font-medium text-[#ECEFF4] truncate">
                          {entry.title}
                        </p>
                        <p className="text-[12px] text-[#70798C]">
                          {CATEGORY_LABELS[entry.category]} · +{entry.pointsReward} pts
                        </p>
                      </div>
                    </div>
                    <span className="text-[12px] font-mono tabular-nums text-[#70798C] shrink-0">
                      {formatReadableDate(entry.unlockedAt.slice(0, 10))}
                    </span>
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
