import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowUpDown,
  CheckCircle2,
  Circle,
  LogOut,
  Plus,
  Search,
} from 'lucide-react';
import { Button, EmptyState, PriorityLabel, ProgressBar } from '../ui/Primitives';
import { ApiClientError, missionControlApi } from './api';
import { AuthGate } from './AuthGate';
import { DetailDrawer } from './DetailDrawer';
import { GoalModal, MissionModal, ObjectiveModal, SkillModal } from './EntityModals';
import {
  PRIORITIES,
  PRIORITY_LABELS,
  SKILL_CATEGORIES,
  STATUS_LABELS,
  STATUS_TONE,
  WORK_STATUSES,
  type AuthUserDto,
  type GoalDto,
  type MissionControlSummaryDto,
  type MissionControlTab,
  type MissionDto,
  type ObjectiveDto,
  type Priority,
  type SelectedEntity,
  type SkillDto,
  type WorkStatus,
} from './types';

interface MissionControlProps {
  todayKey: string;
  authState: 'checking' | 'unauthenticated' | 'authenticated';
  user: AuthUserDto | null;
  initialTab?: MissionControlTab;
  dataVersion: number;
  onAuthenticated: (user: AuthUserDto) => void;
  onSessionExpired: () => void;
  onLogout: () => Promise<void>;
  onDataMutated: () => void;
}

const inputCls =
  'px-3 py-2 rounded-md bg-[#11151C] border border-[#232836] text-[13px] text-[#ECEFF4] placeholder-[#566075] focus:outline-none focus:border-[#3B82F6]';

export function MissionControl({
  todayKey,
  authState,
  user,
  initialTab,
  dataVersion,
  onAuthenticated,
  onSessionExpired,
  onLogout,
  onDataMutated,
}: MissionControlProps) {
  const [activeTab, setActiveTab] = useState<MissionControlTab>(initialTab ?? 'objectives');
  const [summary, setSummary] = useState<MissionControlSummaryDto | null>(null);

  // Reference lists (unfiltered) for modal dropdowns & filters
  const [allGoals, setAllGoals] = useState<GoalDto[]>([]);
  const [allMissions, setAllMissions] = useState<MissionDto[]>([]);
  const [allSkills, setAllSkills] = useState<SkillDto[]>([]);

  // Active filtered lists
  const [goals, setGoals] = useState<GoalDto[]>([]);
  const [missions, setMissions] = useState<MissionDto[]>([]);
  const [skills, setSkills] = useState<SkillDto[]>([]);
  const [objectives, setObjectives] = useState<ObjectiveDto[]>([]);

  // Filters & sorting
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<WorkStatus | ''>('');
  const [priorityFilter, setPriorityFilter] = useState<Priority | ''>('');
  const [goalFilter, setGoalFilter] = useState('');
  const [missionFilter, setMissionFilter] = useState('');
  const [skillFilter, setSkillFilter] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [sortField, setSortField] = useState<'createdAt' | 'priority' | 'dueDate' | 'targetDate' | 'name' | 'category'>('createdAt');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc');

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [togglingId, setTogglingId] = useState<string | null>(null);

  // Drawer & modals
  const [selected, setSelected] = useState<SelectedEntity | null>(null);
  const [drawerRefreshKey, setDrawerRefreshKey] = useState(0);

  const [goalModalOpen, setGoalModalOpen] = useState(false);
  const [editingGoal, setEditingGoal] = useState<GoalDto | null>(null);
  const [missionModalOpen, setMissionModalOpen] = useState(false);
  const [editingMission, setEditingMission] = useState<MissionDto | null>(null);
  const [skillModalOpen, setSkillModalOpen] = useState(false);
  const [editingSkill, setEditingSkill] = useState<SkillDto | null>(null);
  const [objectiveModalOpen, setObjectiveModalOpen] = useState(false);
  const [editingObjective, setEditingObjective] = useState<ObjectiveDto | null>(null);

  useEffect(() => {
    if (!notice) return;
    const t = window.setTimeout(() => setNotice(null), 3500);
    return () => window.clearTimeout(t);
  }, [notice]);

  useEffect(() => {
    if (initialTab) {
      setActiveTab(initialTab);
    }
  }, [initialTab]);

  // Reset incompatible sort field when switching tabs
  const handleTabChange = (next: MissionControlTab) => {
    setActiveTab(next);
    setError(null);
    if (next === 'skills') {
      setSortField('name');
      setSortOrder('asc');
    } else if (next === 'goals') {
      if (sortField !== 'createdAt' && sortField !== 'priority' && sortField !== 'targetDate') {
        setSortField('createdAt');
        setSortOrder('desc');
      }
    } else {
      if (sortField !== 'createdAt' && sortField !== 'priority' && sortField !== 'dueDate') {
        setSortField('createdAt');
        setSortOrder('desc');
      }
    }
  };

  const refreshReqIdRef = useRef(0);

  const refreshAll = useCallback(async () => {
    if (authState !== 'authenticated') return;
    const reqId = ++refreshReqIdRef.current;
    setLoading(true);
    setError(null);
    try {
      const [
        summaryRes,
        refGoals,
        refMissions,
        refSkills,
      ] = await Promise.all([
        missionControlApi.getSummary(),
        missionControlApi.listGoals({ sort: 'createdAt', order: 'desc' }),
        missionControlApi.listMissions({ sort: 'createdAt', order: 'desc' }),
        missionControlApi.listSkills({ sort: 'name', order: 'asc' }),
      ]);
      if (reqId !== refreshReqIdRef.current) return;
      setSummary(summaryRes);
      setAllGoals(refGoals);
      setAllMissions(refMissions);
      setAllSkills(refSkills);

      if (activeTab === 'goals') {
        const isDefault =
          !search.trim() &&
          !statusFilter &&
          !priorityFilter &&
          (sortField === 'createdAt' ||
            (sortField !== 'priority' && sortField !== 'targetDate')) &&
          sortOrder === 'desc';
        if (isDefault) {
          setGoals(refGoals);
        } else {
          const rows = await missionControlApi.listGoals({
            search,
            status: statusFilter,
            priority: priorityFilter,
            sort: sortField === 'priority' || sortField === 'targetDate' ? sortField : 'createdAt',
            order: sortOrder,
          });
          if (reqId !== refreshReqIdRef.current) return;
          setGoals(rows);
        }
      } else if (activeTab === 'missions') {
        const isDefault =
          !search.trim() &&
          !statusFilter &&
          !priorityFilter &&
          !goalFilter &&
          (sortField === 'createdAt' ||
            (sortField !== 'priority' && sortField !== 'dueDate')) &&
          sortOrder === 'desc';
        if (isDefault) {
          setMissions(refMissions);
        } else {
          const rows = await missionControlApi.listMissions({
            search,
            status: statusFilter,
            priority: priorityFilter,
            goalId: goalFilter || undefined,
            sort: sortField === 'priority' || sortField === 'dueDate' ? sortField : 'createdAt',
            order: sortOrder,
          });
          if (reqId !== refreshReqIdRef.current) return;
          setMissions(rows);
        }
      } else if (activeTab === 'skills') {
        const isDefault =
          !search.trim() &&
          !categoryFilter &&
          (sortField === 'name' ||
            (sortField !== 'category' && sortField !== 'createdAt')) &&
          sortOrder === 'asc';
        if (isDefault) {
          setSkills(refSkills);
        } else {
          const rows = await missionControlApi.listSkills({
            search,
            category: categoryFilter || undefined,
            sort: sortField === 'category' || sortField === 'createdAt' ? sortField : 'name',
            order: sortOrder,
          });
          if (reqId !== refreshReqIdRef.current) return;
          setSkills(rows);
        }
      } else {
        const rows = await missionControlApi.listObjectives({
          search,
          status: statusFilter,
          priority: priorityFilter,
          missionId: missionFilter || undefined,
          skillId: skillFilter || undefined,
          sort: sortField === 'priority' || sortField === 'dueDate' ? sortField : 'createdAt',
          order: sortOrder,
        });
        if (reqId !== refreshReqIdRef.current) return;
        setObjectives(rows);
      }
    } catch (err) {
      if (reqId !== refreshReqIdRef.current) return;
      if (err instanceof ApiClientError && err.status === 401) {
        onSessionExpired();
      } else {
        setError(err instanceof ApiClientError ? err.message : 'Unable to load Mission Control data.');
      }
    } finally {
      if (reqId === refreshReqIdRef.current) {
        setLoading(false);
      }
    }
  }, [
    authState,
    activeTab,
    search,
    statusFilter,
    priorityFilter,
    goalFilter,
    missionFilter,
    skillFilter,
    categoryFilter,
    sortField,
    sortOrder,
    dataVersion,
    onSessionExpired,
  ]);

  useEffect(() => {
    void refreshAll();
  }, [refreshAll]);

  const handleDataChanged = (toast?: string) => {
    if (toast) setNotice(toast);
    setDrawerRefreshKey((k) => k + 1);
    // onDataMutated bumps dataVersion, triggering refreshAll exactly once
    onDataMutated();
  };

  const handleLogout = async () => {
    setSummary(null);
    setSelected(null);
    await onLogout();
  };

  const handleQuickToggleObjective = async (obj: ObjectiveDto) => {
    setError(null);
    setTogglingId(obj.id);
    try {
      if (obj.status === 'COMPLETED') {
        await missionControlApi.reopenObjective(obj.id, 'IN_PROGRESS');
        handleDataChanged('Objective reopened.');
      } else {
        const res = await missionControlApi.completeObjective(obj.id);
        handleDataChanged(
          res.pointsAwarded > 0
            ? `Objective completed (+${res.pointsAwarded} pts).`
            : 'Objective completed.'
        );
      }
    } catch (err) {
      if (err instanceof ApiClientError && err.status === 401) {
        onSessionExpired();
      } else {
        setError(err instanceof ApiClientError ? err.message : 'Could not update objective.');
      }
    } finally {
      setTogglingId(null);
    }
  };

  const openCreateModal = () => {
    if (activeTab === 'goals') {
      setEditingGoal(null);
      setGoalModalOpen(true);
    } else if (activeTab === 'missions') {
      setEditingMission(null);
      setMissionModalOpen(true);
    } else if (activeTab === 'skills') {
      setEditingSkill(null);
      setSkillModalOpen(true);
    } else {
      setEditingObjective(null);
      setObjectiveModalOpen(true);
    }
  };

  const clearFilters = () => {
    setSearch('');
    setStatusFilter('');
    setPriorityFilter('');
    setGoalFilter('');
    setMissionFilter('');
    setSkillFilter('');
    setCategoryFilter('');
  };

  if (authState === 'checking') {
    return (
      <div className="py-16 text-center text-[13.5px] text-[#70798C]">
        Checking session…
      </div>
    );
  }

  if (authState === 'unauthenticated' || !user) {
    return (
      <AuthGate
        onAuthenticated={(signedInUser) => {
          onAuthenticated(signedInUser);
        }}
      />
    );
  }

  const hasActiveFilters = Boolean(
    search || statusFilter || priorityFilter || goalFilter || missionFilter || skillFilter || categoryFilter
  );

  const createButtonLabel =
    activeTab === 'goals'
      ? 'New Goal'
      : activeTab === 'missions'
      ? 'New Mission'
      : activeTab === 'skills'
      ? 'New Skill'
      : 'New Objective';

  return (
    <div className="space-y-6">
      {/* Header row */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-5 border-b border-[#232836]">
        <div>
          <h1 className="font-display text-[22px] font-semibold tracking-[-0.02em] text-[#ECEFF4]">
            Mission Control
          </h1>
          <p className="mt-1 text-[13px] text-[#70798C]">
            Signed in as <span className="text-[#ECEFF4]">{user.name}</span> · {user.track}
          </p>
        </div>
        <div className="flex items-center gap-2.5 flex-wrap">
          <Button variant="primary" size="sm" onClick={openCreateModal}>
            <Plus className="w-4 h-4" />
            {createButtonLabel}
          </Button>
          <Button variant="secondary" size="sm" onClick={handleLogout}>
            <LogOut className="w-3.5 h-3.5" />
            Sign Out
          </Button>
        </div>
      </div>

      {/* Notices & errors */}
      {notice ? (
        <div
          role="status"
          className="px-4 py-2.5 rounded-md border border-[#34B37E]/35 bg-[#34B37E]/10 text-[13px] text-[#6EE7B7]"
        >
          {notice}
        </div>
      ) : null}
      {error ? (
        <div
          role="alert"
          className="px-4 py-2.5 rounded-md border border-[#DC6262]/40 bg-[#DC6262]/10 text-[13px] text-[#F08A8A]"
        >
          {error}
        </div>
      ) : null}

      {/* Summary metrics strip from live PostgreSQL analytics */}
      <section aria-label="Mission Control summary" className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
        <div className="p-4 rounded-lg bg-[#11151C] border border-[#232836]">
          <p className="text-[11.5px] font-medium text-[#70798C]">Completion</p>
          <p className="mt-1.5 text-[22px] font-mono font-semibold tabular-nums text-[#ECEFF4]">
            {summary?.objectives.completionPercent ?? 0}%
          </p>
          <p className="mt-1 text-[11.5px] text-[#566075] tabular-nums">
            {summary?.objectives.completed ?? 0} / {summary?.objectives.active ?? 0} active
          </p>
        </div>
        <div className="p-4 rounded-lg bg-[#11151C] border border-[#232836]">
          <p className="text-[11.5px] font-medium text-[#70798C]">Overdue</p>
          <p
            className={`mt-1.5 text-[22px] font-mono font-semibold tabular-nums ${
              (summary?.objectives.overdue ?? 0) > 0 ? 'text-[#E57373]' : 'text-[#ECEFF4]'
            }`}
          >
            {summary?.objectives.overdue ?? 0}
          </p>
          <p className="mt-1 text-[11.5px] text-[#566075]">Active past due date</p>
        </div>
        <div className="p-4 rounded-lg bg-[#11151C] border border-[#232836]">
          <p className="text-[11.5px] font-medium text-[#70798C]">Goals</p>
          <p className="mt-1.5 text-[22px] font-mono font-semibold tabular-nums text-[#ECEFF4]">
            {summary?.goals.total ?? 0}
          </p>
          <p className="mt-1 text-[11.5px] text-[#566075] tabular-nums">
            {summary?.goals.byStatus.IN_PROGRESS ?? 0} in progress
          </p>
        </div>
        <div className="p-4 rounded-lg bg-[#11151C] border border-[#232836]">
          <p className="text-[11.5px] font-medium text-[#70798C]">Missions</p>
          <p className="mt-1.5 text-[22px] font-mono font-semibold tabular-nums text-[#ECEFF4]">
            {summary?.missions.total ?? 0}
          </p>
          <p className="mt-1 text-[11.5px] text-[#566075] tabular-nums">
            {summary?.missions.byStatus.COMPLETED ?? 0} completed
          </p>
        </div>
        <div className="p-4 rounded-lg bg-[#11151C] border border-[#232836]">
          <p className="text-[11.5px] font-medium text-[#70798C]">Skills</p>
          <p className="mt-1.5 text-[22px] font-mono font-semibold tabular-nums text-[#ECEFF4]">
            {summary?.skills.total ?? 0}
          </p>
          <p className="mt-1 text-[11.5px] text-[#566075]">Tracked areas</p>
        </div>
        <div className="p-4 rounded-lg bg-[#11151C] border border-[#232836]">
          <p className="text-[11.5px] font-medium text-[#70798C]">Points</p>
          <p className="mt-1.5 text-[22px] font-mono font-semibold tabular-nums text-[#34B37E]">
            {summary?.pointsBalance ?? user.pointsBalance}
          </p>
          <p className="mt-1 text-[11.5px] text-[#566075] tabular-nums">
            {summary?.objectives.totalActualMinutes ?? 0}m logged
          </p>
        </div>
      </section>

      {/* Tabs */}
      <div className="border-b border-[#232836] flex items-center gap-1 overflow-x-auto" role="tablist" aria-label="Mission Control sections">
        {(
          [
            { id: 'objectives', label: 'Objectives', count: summary?.objectives.total },
            { id: 'goals', label: 'Goals', count: summary?.goals.total },
            { id: 'missions', label: 'Missions', count: summary?.missions.total },
            { id: 'skills', label: 'Skills', count: summary?.skills.total },
          ] as const
        ).map((tab) => {
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => handleTabChange(tab.id)}
              className={`px-4 py-2.5 text-[13.5px] font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer flex items-center gap-2 ${
                active
                  ? 'border-[#3B82F6] text-[#ECEFF4]'
                  : 'border-transparent text-[#70798C] hover:text-[#A0A8B8]'
              }`}
            >
              <span>{tab.label}</span>
              {typeof tab.count === 'number' ? (
                <span className="font-mono text-[11.5px] tabular-nums text-[#566075]">{tab.count}</span>
              ) : null}
            </button>
          );
        })}
      </div>

      {/* Filters & search toolbar */}
      <div className="flex flex-wrap items-center gap-2.5">
        <div className="relative flex-1 min-w-[200px] max-w-[340px]">
          <Search className="w-3.5 h-3.5 text-[#566075] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={`Search ${activeTab}…`}
            aria-label={`Search ${activeTab}`}
            className={`${inputCls} w-full pl-9`}
          />
        </div>

        {activeTab !== 'skills' ? (
          <>
            <select
              aria-label="Filter by status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as WorkStatus | '')}
              className={inputCls}
            >
              <option value="">All statuses</option>
              {WORK_STATUSES.map((s) => (
                <option key={s} value={s}>{STATUS_LABELS[s]}</option>
              ))}
            </select>
            <select
              aria-label="Filter by priority"
              value={priorityFilter}
              onChange={(e) => setPriorityFilter(e.target.value as Priority | '')}
              className={inputCls}
            >
              <option value="">All priorities</option>
              {PRIORITIES.map((p) => (
                <option key={p} value={p}>{PRIORITY_LABELS[p]}</option>
              ))}
            </select>
          </>
        ) : (
          <select
            aria-label="Filter by category"
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className={inputCls}
          >
            <option value="">All categories</option>
            {SKILL_CATEGORIES.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
        )}

        {activeTab === 'missions' ? (
          <select
            aria-label="Filter by goal"
            value={goalFilter}
            onChange={(e) => setGoalFilter(e.target.value)}
            className={inputCls}
          >
            <option value="">All goals</option>
            {allGoals.map((g) => (
              <option key={g.id} value={g.id}>{g.title}</option>
            ))}
          </select>
        ) : null}

        {activeTab === 'objectives' ? (
          <>
            <select
              aria-label="Filter by mission"
              value={missionFilter}
              onChange={(e) => setMissionFilter(e.target.value)}
              className={inputCls}
            >
              <option value="">All missions</option>
              {allMissions.map((m) => (
                <option key={m.id} value={m.id}>{m.title}</option>
              ))}
            </select>
            <select
              aria-label="Filter by skill"
              value={skillFilter}
              onChange={(e) => setSkillFilter(e.target.value)}
              className={inputCls}
            >
              <option value="">All skills</option>
              {allSkills.map((s) => (
                <option key={s.id} value={s.id}>{s.name}</option>
              ))}
            </select>
          </>
        ) : null}

        <div className="flex items-center gap-1.5 ml-auto">
          <select
            aria-label="Sort field"
            value={sortField}
            onChange={(e) => setSortField(e.target.value as typeof sortField)}
            className={inputCls}
          >
            {activeTab === 'skills' ? (
              <>
                <option value="name">Sort: Name</option>
                <option value="category">Sort: Category</option>
                <option value="createdAt">Sort: Created</option>
              </>
            ) : activeTab === 'goals' ? (
              <>
                <option value="createdAt">Sort: Created</option>
                <option value="priority">Sort: Priority</option>
                <option value="targetDate">Sort: Target date</option>
              </>
            ) : (
              <>
                <option value="createdAt">Sort: Created</option>
                <option value="priority">Sort: Priority</option>
                <option value="dueDate">Sort: Due date</option>
              </>
            )}
          </select>
          <button
            type="button"
            onClick={() => setSortOrder((o) => (o === 'asc' ? 'desc' : 'asc'))}
            aria-label={`Sort order ${sortOrder === 'asc' ? 'ascending' : 'descending'}`}
            title={`Toggle sort order (${sortOrder.toUpperCase()})`}
            className="p-2 rounded-md bg-[#11151C] border border-[#232836] text-[#A0A8B8] hover:text-[#ECEFF4] hover:border-[#2F3647] cursor-pointer"
          >
            <ArrowUpDown className="w-4 h-4" />
          </button>
          {hasActiveFilters ? (
            <Button size="sm" variant="ghost" onClick={clearFilters}>
              Clear
            </Button>
          ) : null}
        </div>
      </div>

      {/* Main data panel */}
      <div className="rounded-lg border border-[#232836] bg-[#11151C] overflow-hidden">
        {loading ? (
          <div className="py-12 text-center text-[13px] text-[#70798C]">Loading {activeTab}…</div>
        ) : activeTab === 'objectives' ? (
          objectives.length === 0 ? (
            <EmptyState
              title={hasActiveFilters ? 'No matching objectives' : 'No objectives yet'}
              description={
                hasActiveFilters
                  ? 'Try adjusting or clearing your search and filters.'
                  : 'Create your first objective and link it to a mission and skill.'
              }
              action={
                <Button size="sm" variant="primary" onClick={openCreateModal}>
                  <Plus className="w-3.5 h-3.5" />
                  New Objective
                </Button>
              }
            />
          ) : (
            <div className="divide-y divide-[#232836]">
              {objectives.map((obj) => {
                const isDone = obj.status === 'COMPLETED';
                const overdue =
                  Boolean(obj.dueDate) &&
                  obj.dueDate! < todayKey &&
                  obj.status !== 'COMPLETED' &&
                  obj.status !== 'CANCELLED';
                return (
                  <div
                    key={obj.id}
                    className="px-4 py-3.5 flex items-start sm:items-center gap-3.5 hover:bg-[#151A24] transition-colors"
                  >
                    <button
                      type="button"
                      disabled={togglingId === obj.id}
                      onClick={() => void handleQuickToggleObjective(obj)}
                      aria-label={isDone ? `Reopen ${obj.title}` : `Complete ${obj.title}`}
                      className="mt-0.5 sm:mt-0 text-[#566075] hover:text-[#34B37E] cursor-pointer disabled:opacity-40 shrink-0"
                    >
                      {isDone ? (
                        <CheckCircle2 className="w-5 h-5 text-[#34B37E]" />
                      ) : (
                        <Circle className="w-5 h-5" />
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => setSelected({ type: 'objective', id: obj.id })}
                      className="flex-1 min-w-0 text-left cursor-pointer"
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`text-[14px] font-medium truncate ${
                            isDone ? 'text-[#70798C] line-through' : 'text-[#ECEFF4]'
                          }`}
                        >
                          {obj.title}
                        </span>
                        <span className={`text-[11px] font-medium px-2 py-0.5 rounded border ${STATUS_TONE[obj.status]}`}>
                          {STATUS_LABELS[obj.status]}
                        </span>
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-[#70798C]">
                        <PriorityLabel priority={obj.priority} />
                        {obj.missionTitle ? <span>Mission: {obj.missionTitle}</span> : null}
                        {obj.skillName ? <span>Skill: {obj.skillName}</span> : null}
                        <span className="font-mono tabular-nums">
                          {obj.actualMinutes}/{obj.estimatedMinutes}m
                        </span>
                        {obj.dueDate ? (
                          <span className={`font-mono tabular-nums ${overdue ? 'text-[#E57373]' : ''}`}>
                            Due {obj.dueDate}{overdue ? ' (Overdue)' : ''}
                          </span>
                        ) : null}
                      </div>
                    </button>
                  </div>
                );
              })}
            </div>
          )
        ) : activeTab === 'goals' ? (
          goals.length === 0 ? (
            <EmptyState
              title={hasActiveFilters ? 'No matching goals' : 'No goals yet'}
              description={
                hasActiveFilters
                  ? 'Try adjusting or clearing your search and filters.'
                  : 'Create a long-term goal to organize your missions and measure rollup progress.'
              }
              action={
                <Button size="sm" variant="primary" onClick={openCreateModal}>
                  <Plus className="w-3.5 h-3.5" />
                  New Goal
                </Button>
              }
            />
          ) : (
            <div className="divide-y divide-[#232836]">
              {goals.map((g) => (
                <button
                  key={g.id}
                  type="button"
                  onClick={() => setSelected({ type: 'goal', id: g.id })}
                  className="w-full text-left px-5 py-4 hover:bg-[#151A24] transition-colors cursor-pointer grid grid-cols-1 md:grid-cols-12 gap-4 items-center"
                >
                  <div className="md:col-span-6 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-[14.5px] font-medium text-[#ECEFF4] truncate">{g.title}</span>
                      <span className={`text-[11px] font-medium px-2 py-0.5 rounded border ${STATUS_TONE[g.status]}`}>
                        {STATUS_LABELS[g.status]}
                      </span>
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-[#70798C]">
                      <PriorityLabel priority={g.priority} />
                      <span>{g.progress.activeMissions} active mission(s)</span>
                      {g.targetDate ? (
                        <span className="font-mono tabular-nums">Target {g.targetDate}</span>
                      ) : null}
                    </div>
                  </div>
                  <div className="md:col-span-6 flex items-center gap-3">
                    <div className="flex-1">
                      <ProgressBar
                        value={g.progress.completionPercent}
                        tone={g.progress.completionPercent === 100 ? 'success' : 'accent'}
                        label={`${g.title} progress ${g.progress.completionPercent}%`}
                      />
                    </div>
                    <span className="w-11 text-right font-mono text-[12.5px] tabular-nums text-[#ECEFF4]">
                      {g.progress.completionPercent}%
                    </span>
                  </div>
                </button>
              ))}
            </div>
          )
        ) : activeTab === 'missions' ? (
          missions.length === 0 ? (
            <EmptyState
              title={hasActiveFilters ? 'No matching missions' : 'No missions yet'}
              description={
                hasActiveFilters
                  ? 'Try adjusting or clearing your search and filters.'
                  : 'Break a goal into concrete missions with linked objectives and target dates.'
              }
              action={
                <Button size="sm" variant="primary" onClick={openCreateModal}>
                  <Plus className="w-3.5 h-3.5" />
                  New Mission
                </Button>
              }
            />
          ) : (
            <div className="divide-y divide-[#232836]">
              {missions.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setSelected({ type: 'mission', id: m.id })}
                  className="w-full text-left px-5 py-4 hover:bg-[#151A24] transition-colors cursor-pointer grid grid-cols-1 md:grid-cols-12 gap-4 items-center"
                >
                  <div className="md:col-span-6 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-[14.5px] font-medium text-[#ECEFF4] truncate">{m.title}</span>
                      <span className={`text-[11px] font-medium px-2 py-0.5 rounded border ${STATUS_TONE[m.status]}`}>
                        {STATUS_LABELS[m.status]}
                      </span>
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-[#70798C]">
                      <PriorityLabel priority={m.priority} />
                      {m.goalTitle ? <span>Goal: {m.goalTitle}</span> : null}
                      <span>{m.progress.completedObjectives}/{m.progress.activeObjectives} objectives</span>
                      {m.dueDate ? (
                        <span className="font-mono tabular-nums">Due {m.dueDate}</span>
                      ) : null}
                    </div>
                  </div>
                  <div className="md:col-span-6 flex items-center gap-3">
                    <div className="flex-1">
                      <ProgressBar
                        value={m.progress.completionPercent}
                        tone={m.progress.completionPercent === 100 ? 'success' : 'accent'}
                        label={`${m.title} progress ${m.progress.completionPercent}%`}
                      />
                    </div>
                    <span className="w-11 text-right font-mono text-[12.5px] tabular-nums text-[#ECEFF4]">
                      {m.progress.completionPercent}%
                    </span>
                  </div>
                </button>
              ))}
            </div>
          )
        ) : skills.length === 0 ? (
          <EmptyState
            title={hasActiveFilters ? 'No matching skills' : 'No skills yet'}
            description={
              hasActiveFilters
                ? 'Try adjusting or clearing your search and filters.'
                : 'Define the technical and professional skills connected to your objectives.'
            }
            action={
              <Button size="sm" variant="primary" onClick={openCreateModal}>
                <Plus className="w-3.5 h-3.5" />
                New Skill
              </Button>
            }
          />
        ) : (
          <div className="divide-y divide-[#232836]">
            {skills.map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => setSelected({ type: 'skill', id: s.id })}
                className="w-full text-left px-5 py-4 hover:bg-[#151A24] transition-colors cursor-pointer flex items-center justify-between gap-4"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[14.5px] font-medium text-[#ECEFF4] truncate">{s.name}</span>
                    <span className="text-[11px] font-medium px-2 py-0.5 rounded border border-[#2F3647] bg-[#171B24] text-[#A0A8B8]">
                      {s.category}
                    </span>
                  </div>
                  {s.description ? (
                    <p className="mt-1 text-[12.5px] text-[#70798C] truncate max-w-2xl">{s.description}</p>
                  ) : null}
                </div>
                <div className="shrink-0 text-right">
                  <p className="font-mono text-[13px] tabular-nums text-[#ECEFF4]">
                    {s.progressPercent !== null ? `${s.progressPercent}%` : '—'}
                  </p>
                  <p className="text-[11px] text-[#566075] font-mono tabular-nums">
                    {s.progressPercent !== null
                      ? `${s.completedObjectiveCount}/${s.objectiveCount} done`
                      : 'Not enough data'}
                  </p>
                </div>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Detail drawer */}
      <DetailDrawer
        selected={selected}
        refreshKey={drawerRefreshKey}
        onClose={() => setSelected(null)}
        onSelect={setSelected}
        onEditGoal={(g) => {
          setEditingGoal(g);
          setGoalModalOpen(true);
        }}
        onEditMission={(m) => {
          setEditingMission(m);
          setMissionModalOpen(true);
        }}
        onEditSkill={(s) => {
          setEditingSkill(s);
          setSkillModalOpen(true);
        }}
        onEditObjective={(o) => {
          setEditingObjective(o);
          setObjectiveModalOpen(true);
        }}
        onDataChanged={handleDataChanged}
        onSessionExpired={onSessionExpired}
      />

      {/* CRUD modals */}
      <GoalModal
        open={goalModalOpen}
        editing={editingGoal}
        onClose={() => setGoalModalOpen(false)}
        onSaved={() => handleDataChanged(editingGoal ? 'Goal updated.' : 'Goal created.')}
      />
      <MissionModal
        open={missionModalOpen}
        editing={editingMission}
        goals={allGoals}
        onClose={() => setMissionModalOpen(false)}
        onSaved={() => handleDataChanged(editingMission ? 'Mission updated.' : 'Mission created.')}
      />
      <SkillModal
        open={skillModalOpen}
        editing={editingSkill}
        onClose={() => setSkillModalOpen(false)}
        onSaved={() => handleDataChanged(editingSkill ? 'Skill updated.' : 'Skill created.')}
      />
      <ObjectiveModal
        open={objectiveModalOpen}
        editing={editingObjective}
        missions={allMissions}
        skills={allSkills}
        onClose={() => setObjectiveModalOpen(false)}
        onSaved={() => handleDataChanged(editingObjective ? 'Objective updated.' : 'Objective created.')}
      />
    </div>
  );
}
