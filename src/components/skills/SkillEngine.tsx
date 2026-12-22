import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUpDown,
  ChevronRight,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Trash2,
} from 'lucide-react';
import { Button, EmptyState, ProgressBar } from '../ui/Primitives';
import { ApiClientError, missionControlApi } from '../mission-control/api';
import { AuthGate } from '../mission-control/AuthGate';
import {
  SKILL_CATEGORIES,
  type AuthUserDto,
  type SkillDto,
} from '../mission-control/types';

interface SkillEngineProps {
  authState: 'checking' | 'unauthenticated' | 'authenticated';
  user: AuthUserDto | null;
  dataVersion: number;
  onAuthenticated: (user: AuthUserDto) => void;
  onSessionExpired: () => void;
  onCreateSkill: () => void;
  onEditSkill: (skill: SkillDto) => void;
  onSelectSkill: (skillId: string) => void;
  onSkillDeleted: (message: string) => void;
}

const inputCls =
  'px-3 py-2 rounded-md bg-[#11151C] border border-[#232836] text-[13px] text-[#ECEFF4] placeholder-[#566075] focus:outline-none focus:border-[#3B82F6]';

export function SkillEngine({
  authState,
  user,
  dataVersion,
  onAuthenticated,
  onSessionExpired,
  onCreateSkill,
  onEditSkill,
  onSelectSkill,
  onSkillDeleted,
}: SkillEngineProps) {
  const [allSkills, setAllSkills] = useState<SkillDto[]>([]);
  const [skills, setSkills] = useState<SkillDto[]>([]);
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [sortField, setSortField] = useState<'name' | 'category' | 'createdAt'>('name');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('asc');

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const loadReqIdRef = useRef(0);

  const loadSkills = useCallback(async () => {
    if (authState !== 'authenticated') return;
    const reqId = ++loadReqIdRef.current;
    setLoading(true);
    setError(null);
    try {
      const isDefault =
        !search.trim() && !categoryFilter && sortField === 'name' && sortOrder === 'asc';
      if (isDefault) {
        const list = await missionControlApi.listSkills({ sort: 'name', order: 'asc' });
        if (reqId !== loadReqIdRef.current) return;
        setAllSkills(list);
        setSkills(list);
      } else {
        const [unfiltered, filtered] = await Promise.all([
          missionControlApi.listSkills({ sort: 'name', order: 'asc' }),
          missionControlApi.listSkills({
            search: search || undefined,
            category: categoryFilter || undefined,
            sort: sortField,
            order: sortOrder,
          }),
        ]);
        if (reqId !== loadReqIdRef.current) return;
        setAllSkills(unfiltered);
        setSkills(filtered);
      }
    } catch (err) {
      if (reqId !== loadReqIdRef.current) return;
      if (err instanceof ApiClientError && err.status === 401) {
        onSessionExpired();
      } else {
        setError(err instanceof ApiClientError ? err.message : 'Unable to load skills.');
      }
    } finally {
      if (reqId === loadReqIdRef.current) {
        setLoading(false);
      }
    }
  }, [authState, search, categoryFilter, sortField, sortOrder, onSessionExpired]);

  useEffect(() => {
    void loadSkills();
  }, [loadSkills, dataVersion]);

  const categories = useMemo(() => {
    const set = new Set<string>(SKILL_CATEGORIES);
    for (const skill of allSkills) {
      if (skill.category) set.add(skill.category);
    }
    return [...set];
  }, [allSkills]);

  const summary = useMemo(() => {
    const tracked = allSkills.filter((s) => s.progressPercent !== null);
    const average =
      tracked.length > 0
        ? Math.round(
            tracked.reduce((sum, s) => sum + (s.progressPercent ?? 0), 0) / tracked.length
          )
        : null;
    return {
      total: allSkills.length,
      tracked: tracked.length,
      average,
    };
  }, [allSkills]);

  const handleDelete = async (skill: SkillDto) => {
    setError(null);
    setDeletingId(skill.id);
    try {
      const res = await missionControlApi.deleteSkill(skill.id);
      setConfirmDeleteId(null);
      onSkillDeleted(
        res.unlinkedObjectives > 0
          ? `Skill deleted and unlinked from ${res.unlinkedObjectives} objective(s).`
          : 'Skill deleted.'
      );
    } catch (err) {
      if (err instanceof ApiClientError && err.status === 401) {
        onSessionExpired();
      } else {
        setError(err instanceof ApiClientError ? err.message : 'Could not delete skill.');
      }
    } finally {
      setDeletingId(null);
    }
  };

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

  const hasFilters = Boolean(search.trim() || categoryFilter);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-5 border-b border-[#232836]">
        <div>
          <h1 className="font-display text-[24px] sm:text-[26px] font-semibold tracking-[-0.02em] text-[#ECEFF4] leading-tight">
            Skill Engine
          </h1>
          <p className="mt-1 text-[13.5px] text-[#70798C]">
            Progress calculated from completed linked objectives (cancelled objectives excluded).
          </p>
        </div>
        <Button variant="primary" size="sm" onClick={onCreateSkill} className="shrink-0 self-start sm:self-auto">
          <Plus className="w-4 h-4" />
          New Skill
        </Button>
      </div>

      {/* Compact Summary Strip */}
      <section aria-label="Skill Engine summary" className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="p-4 rounded-lg bg-[#11151C] border border-[#232836]">
          <p className="text-[11.5px] font-medium text-[#70798C]">Total skills</p>
          <p className="mt-1.5 text-[24px] font-mono font-semibold tabular-nums text-[#ECEFF4]">
            {summary.total}
          </p>
          <p className="mt-1 text-[11.5px] text-[#566075]">Tracked in your workspace</p>
        </div>
        <div className="p-4 rounded-lg bg-[#11151C] border border-[#232836]">
          <p className="text-[11.5px] font-medium text-[#70798C]">With linked objectives</p>
          <p className="mt-1.5 text-[24px] font-mono font-semibold tabular-nums text-[#ECEFF4]">
            {summary.tracked}
          </p>
          <p className="mt-1 text-[11.5px] text-[#566075]">
            {summary.total - summary.tracked} awaiting data
          </p>
        </div>
        <div className="p-4 rounded-lg bg-[#11151C] border border-[#232836]">
          <p className="text-[11.5px] font-medium text-[#70798C]">Average progress</p>
          <p className="mt-1.5 text-[24px] font-mono font-semibold tabular-nums text-[#ECEFF4]">
            {summary.average !== null ? `${summary.average}%` : '—'}
          </p>
          <p className="mt-1 text-[11.5px] text-[#566075]">
            {summary.average !== null
              ? `Across ${summary.tracked} linked ${summary.tracked === 1 ? 'skill' : 'skills'}`
              : 'Not enough data'}
          </p>
        </div>
      </section>

      {/* Error banner */}
      {error ? (
        <div
          role="alert"
          className="px-4 py-2.5 rounded-md border border-[#DC6262]/40 bg-[#DC6262]/10 text-[13px] text-[#F08A8A] flex items-center justify-between gap-3"
        >
          <span>{error}</span>
          <Button variant="ghost" size="sm" onClick={() => void loadSkills()}>
            <RefreshCw className="w-3.5 h-3.5" />
            Retry
          </Button>
        </div>
      ) : null}

      {/* Search, filter & sort */}
      <div className="flex flex-wrap items-center gap-2.5">
        <div className="relative flex-1 min-w-[200px] max-w-[340px]">
          <Search className="w-3.5 h-3.5 text-[#566075] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search skills…"
            aria-label="Search skills"
            className={`${inputCls} w-full pl-9`}
          />
        </div>

        <select
          aria-label="Filter skills by category"
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
          className={inputCls}
        >
          <option value="">All categories</option>
          {categories.map((cat) => (
            <option key={cat} value={cat}>
              {cat}
            </option>
          ))}
        </select>

        <div className="flex items-center gap-1.5 ml-auto">
          <select
            aria-label="Sort skills"
            value={sortField}
            onChange={(e) => setSortField(e.target.value as 'name' | 'category' | 'createdAt')}
            className={inputCls}
          >
            <option value="name">Sort: Name</option>
            <option value="category">Sort: Category</option>
            <option value="createdAt">Sort: Created</option>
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
          {hasFilters ? (
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                setSearch('');
                setCategoryFilter('');
              }}
            >
              Clear
            </Button>
          ) : null}
        </div>
      </div>

      {/* Skills Grid */}
      {loading && skills.length === 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4" aria-busy="true">
          <div className="h-44 rounded-lg bg-[#11151C] border border-[#232836] animate-pulse" />
          <div className="h-44 rounded-lg bg-[#11151C] border border-[#232836] animate-pulse" />
          <div className="h-44 rounded-lg bg-[#11151C] border border-[#232836] animate-pulse" />
        </div>
      ) : skills.length === 0 ? (
        <div className="rounded-lg border border-[#232836] bg-[#11151C]">
          <EmptyState
            title={hasFilters ? 'No matching skills' : 'No skills yet'}
            description={
              hasFilters
                ? 'Adjust or clear your search and category filter.'
                : 'Add the technical or professional skills you want to track through linked objectives.'
            }
            action={
              hasFilters ? (
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => {
                    setSearch('');
                    setCategoryFilter('');
                  }}
                >
                  Clear filters
                </Button>
              ) : (
                <Button size="sm" variant="primary" onClick={onCreateSkill}>
                  <Plus className="w-4 h-4" />
                  Create your first skill
                </Button>
              )
            }
          />
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {skills.map((skill) => {
            const hasData = skill.progressPercent !== null;
            const isConfirming = confirmDeleteId === skill.id;
            const isDeleting = deletingId === skill.id;

            return (
              <article
                key={skill.id}
                className="rounded-lg bg-[#11151C] border border-[#232836] hover:border-[#2F3647] transition-colors flex flex-col"
              >
                <button
                  type="button"
                  onClick={() => onSelectSkill(skill.id)}
                  className="flex-1 flex flex-col text-left p-5 cursor-pointer group focus:outline-none"
                >
                  <div className="flex items-start justify-between gap-3 w-full">
                    <div className="min-w-0">
                      <span className="inline-block text-[11px] font-medium px-2 py-0.5 rounded border border-[#2F3647] bg-[#171B24] text-[#A0A8B8]">
                        {skill.category}
                      </span>
                      <h2 className="mt-2.5 text-[15.5px] font-semibold text-[#ECEFF4] group-hover:text-[#60A5FA] transition-colors leading-snug truncate">
                        {skill.name}
                      </h2>
                    </div>
                    <ChevronRight className="w-4 h-4 text-[#4B5568] group-hover:text-[#A0A8B8] shrink-0 mt-1" />
                  </div>

                  {skill.description ? (
                    <p className="mt-2 text-[12.5px] text-[#70798C] leading-relaxed line-clamp-2">
                      {skill.description}
                    </p>
                  ) : null}

                  <div className="mt-auto pt-4 space-y-2 w-full">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="text-[12px] text-[#70798C]">Progress</span>
                      <span className="font-mono tabular-nums text-[13.5px] font-medium text-[#ECEFF4]">
                        {hasData ? `${skill.progressPercent}%` : '—'}
                      </span>
                    </div>
                    <ProgressBar
                      value={skill.progressPercent ?? 0}
                      tone={
                        hasData && skill.progressPercent! >= 75
                          ? 'success'
                          : hasData
                          ? 'accent'
                          : 'muted'
                      }
                      label={`${skill.name} progress`}
                    />
                    {!hasData ? (
                      <p className="text-[11.5px] text-[#566075]">Not enough data</p>
                    ) : null}
                  </div>

                  <div className="mt-4 pt-3.5 border-t border-[#232836] grid grid-cols-3 gap-2 text-center w-full">
                    <div>
                      <p className="font-mono tabular-nums text-[14px] font-medium text-[#ECEFF4]">
                        {skill.objectiveCount}
                      </p>
                      <p className="text-[11px] text-[#70798C]">Linked</p>
                    </div>
                    <div>
                      <p className="font-mono tabular-nums text-[14px] font-medium text-[#34B37E]">
                        {skill.completedObjectiveCount}
                      </p>
                      <p className="text-[11px] text-[#70798C]">Completed</p>
                    </div>
                    <div>
                      <p className="font-mono tabular-nums text-[14px] font-medium text-[#A0A8B8]">
                        {skill.pendingObjectiveCount}
                      </p>
                      <p className="text-[11px] text-[#70798C]">Pending</p>
                    </div>
                  </div>
                </button>

                <div className="px-4 py-2.5 border-t border-[#232836] bg-[#0B0D11]/60 rounded-b-lg flex items-center justify-between gap-2">
                  {isConfirming ? (
                    <div className="flex items-center justify-between gap-2 w-full">
                      <span className="text-[12px] text-[#F08A8A] truncate">
                        {skill.objectiveCount > 0
                          ? `Unlink ${skill.objectiveCount} obj. & delete?`
                          : 'Delete this skill?'}
                      </span>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <Button
                          size="sm"
                          variant="ghost"
                          disabled={isDeleting}
                          onClick={() => setConfirmDeleteId(null)}
                        >
                          Cancel
                        </Button>
                        <Button
                          size="sm"
                          variant="danger"
                          disabled={isDeleting}
                          onClick={() => void handleDelete(skill)}
                        >
                          {isDeleting ? 'Deleting…' : 'Delete'}
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => onEditSkill(skill)}
                        aria-label={`Edit ${skill.name}`}
                        className="inline-flex items-center gap-1.5 text-[12px] font-medium text-[#A0A8B8] hover:text-[#ECEFF4] transition-colors cursor-pointer"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(skill.id)}
                        aria-label={`Delete ${skill.name}`}
                        className="inline-flex items-center gap-1.5 text-[12px] font-medium text-[#70798C] hover:text-[#F08A8A] transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        Delete
                      </button>
                    </>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
