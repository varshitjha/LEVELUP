import { useEffect, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Pencil,
  RotateCcw,
  Trash2,
  X,
} from 'lucide-react';
import { Button, PriorityLabel, ProgressBar } from '../ui/Primitives';
import { ApiClientError, missionControlApi } from './api';
import {
  STATUS_LABELS,
  STATUS_TONE,
  type GoalDetailDto,
  type MissionDetailDto,
  type ObjectiveDto,
  type SelectedEntity,
  type SkillDetailDto,
} from './types';

interface DetailDrawerProps {
  selected: SelectedEntity | null;
  refreshKey: number;
  onClose: () => void;
  onSelect: (entity: SelectedEntity) => void;
  onEditGoal: (goal: GoalDetailDto) => void;
  onEditMission: (mission: MissionDetailDto) => void;
  onEditSkill: (skill: SkillDetailDto) => void;
  onEditObjective: (objective: ObjectiveDto) => void;
  onDataChanged: (toast?: string) => void;
  onSessionExpired?: () => void;
}

export function DetailDrawer({
  selected,
  refreshKey,
  onClose,
  onSelect,
  onEditGoal,
  onEditMission,
  onEditSkill,
  onEditObjective,
  onDataChanged,
  onSessionExpired,
}: DetailDrawerProps) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [busy, setBusy] = useState(false);

  const [goal, setGoal] = useState<GoalDetailDto | null>(null);
  const [mission, setMission] = useState<MissionDetailDto | null>(null);
  const [skill, setSkill] = useState<SkillDetailDto | null>(null);
  const [objective, setObjective] = useState<ObjectiveDto | null>(null);

  useEffect(() => {
    setConfirmDelete(false);
    setActionError(null);
    if (!selected) return;

    let cancelled = false;
    setLoading(true);
    setError(null);

    const load = async () => {
      try {
        if (selected.type === 'goal') {
          const data = await missionControlApi.getGoal(selected.id);
          if (!cancelled) setGoal(data);
        } else if (selected.type === 'mission') {
          const data = await missionControlApi.getMission(selected.id);
          if (!cancelled) setMission(data);
        } else if (selected.type === 'skill') {
          const data = await missionControlApi.getSkill(selected.id);
          if (!cancelled) setSkill(data);
        } else {
          const data = await missionControlApi.getObjective(selected.id);
          if (!cancelled) setObjective(data);
        }
      } catch (err) {
        if (!cancelled) {
          if (err instanceof ApiClientError && err.status === 401 && onSessionExpired) {
            onSessionExpired();
            return;
          }
          setError(err instanceof ApiClientError ? err.message : 'Failed to load details.');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    void load();
    return () => {
      cancelled = true;
    };
  }, [selected, refreshKey, onSessionExpired]);

  useEffect(() => {
    if (!selected) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [selected, onClose]);

  if (!selected) return null;

  const handleDelete = async () => {
    setActionError(null);
    setBusy(true);
    try {
      if (selected.type === 'goal') {
        await missionControlApi.deleteGoal(selected.id);
        onDataChanged('Goal deleted.');
      } else if (selected.type === 'mission') {
        await missionControlApi.deleteMission(selected.id);
        onDataChanged('Mission deleted.');
      } else if (selected.type === 'skill') {
        const res = await missionControlApi.deleteSkill(selected.id);
        onDataChanged(
          res.unlinkedObjectives > 0
            ? `Skill deleted and unlinked from ${res.unlinkedObjectives} objective(s).`
            : 'Skill deleted.'
        );
      } else {
        await missionControlApi.deleteObjective(selected.id);
        onDataChanged('Objective deleted.');
      }
      onClose();
    } catch (err) {
      if (err instanceof ApiClientError && err.status === 401 && onSessionExpired) {
        onSessionExpired();
        return;
      }
      setConfirmDelete(false);
      setActionError(err instanceof ApiClientError ? err.message : 'Delete failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleCompleteObjective = async () => {
    if (!objective) return;
    setActionError(null);
    setBusy(true);
    try {
      const res = await missionControlApi.completeObjective(objective.id);
      setObjective(res.objective);
      onDataChanged(
        res.pointsAwarded > 0
          ? `Objective completed (+${res.pointsAwarded} pts).`
          : 'Objective marked completed.'
      );
    } catch (err) {
      if (err instanceof ApiClientError && err.status === 401 && onSessionExpired) {
        onSessionExpired();
        return;
      }
      setActionError(err instanceof ApiClientError ? err.message : 'Could not complete objective.');
    } finally {
      setBusy(false);
    }
  };

  const handleReopenObjective = async () => {
    if (!objective) return;
    setActionError(null);
    setBusy(true);
    try {
      const updated = await missionControlApi.reopenObjective(objective.id, 'IN_PROGRESS');
      setObjective(updated);
      onDataChanged('Objective reopened.');
    } catch (err) {
      if (err instanceof ApiClientError && err.status === 401 && onSessionExpired) {
        onSessionExpired();
        return;
      }
      setActionError(err instanceof ApiClientError ? err.message : 'Could not reopen objective.');
    } finally {
      setBusy(false);
    }
  };

  const headerLabel =
    selected.type === 'goal'
      ? 'Goal'
      : selected.type === 'mission'
      ? 'Mission'
      : selected.type === 'skill'
      ? 'Skill'
      : 'Objective';

  return (
    <div
      className="fixed inset-0 z-40 flex justify-end bg-black/55"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <aside
        role="dialog"
        aria-modal="true"
        aria-label={`${headerLabel} details`}
        className="w-full max-w-[460px] h-full bg-[#11151C] border-l border-[#232836] flex flex-col overflow-hidden"
      >
        <div className="px-5 py-4 border-b border-[#232836] flex items-center justify-between gap-3">
          <span className="text-[11.5px] font-medium uppercase tracking-[0.08em] text-[#60A5FA]">
            {headerLabel} Details
          </span>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close drawer"
            className="p-1.5 rounded-md text-[#70798C] hover:text-[#ECEFF4] hover:bg-[#171B24] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {loading ? (
            <p className="text-[13px] text-[#70798C]">Loading record…</p>
          ) : error ? (
            <div role="alert" className="px-3.5 py-2.5 rounded-md border border-[#DC6262]/40 bg-[#DC6262]/10 text-[13px] text-[#F08A8A]">
              {error}
            </div>
          ) : null}

          {actionError ? (
            <div role="alert" className="px-3.5 py-2.5 rounded-md border border-[#DC6262]/40 bg-[#DC6262]/10 text-[13px] text-[#F08A8A]">
              {actionError}
            </div>
          ) : null}

          {!loading && !error && selected.type === 'goal' && goal ? (
            <>
              <div>
                <div className="flex items-center gap-2 mb-2">
                  <span className={`text-[11.5px] font-medium px-2 py-0.5 rounded border ${STATUS_TONE[goal.status]}`}>
                    {STATUS_LABELS[goal.status]}
                  </span>
                  <span className="text-[12px]">
                    <PriorityLabel priority={goal.priority} />
                  </span>
                </div>
                <h2 className="text-[18px] font-semibold text-[#ECEFF4] leading-snug">{goal.title}</h2>
                {goal.description ? (
                  <p className="mt-2 text-[13px] text-[#A0A8B8] leading-relaxed">{goal.description}</p>
                ) : null}
              </div>

              <div className="p-3.5 rounded-md bg-[#0B0D11] border border-[#232836] space-y-2">
                <div className="flex justify-between text-[12.5px]">
                  <span className="text-[#70798C]">Computed Progress</span>
                  <span className="font-mono tabular-nums text-[#ECEFF4]">
                    {goal.progress.completionPercent}%
                  </span>
                </div>
                <ProgressBar
                  value={goal.progress.completionPercent}
                  tone={goal.progress.completionPercent === 100 ? 'success' : 'accent'}
                  label={`Goal progress ${goal.progress.completionPercent}%`}
                />
                <div className="flex justify-between text-[12px] text-[#70798C] pt-1">
                  <span>{goal.progress.completedMissions} / {goal.progress.activeMissions} active missions done</span>
                  <span>{goal.targetDate ? `Target ${goal.targetDate}` : 'No target date'}</span>
                </div>
              </div>

              <div>
                <h3 className="text-[12px] font-semibold uppercase tracking-[0.06em] text-[#70798C] mb-2.5">
                  Connected Missions ({goal.missions.length})
                </h3>
                {goal.missions.length === 0 ? (
                  <p className="text-[12.5px] text-[#70798C]">No missions linked to this goal yet.</p>
                ) : (
                  <div className="divide-y divide-[#232836] border border-[#232836] rounded-md overflow-hidden">
                    {goal.missions.map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => onSelect({ type: 'mission', id: m.id })}
                        className="w-full text-left px-3.5 py-2.5 bg-[#0B0D11] hover:bg-[#171B24] transition-colors flex items-center justify-between gap-3 cursor-pointer"
                      >
                        <div className="min-w-0">
                          <p className="text-[13px] font-medium text-[#ECEFF4] truncate">{m.title}</p>
                          <p className="text-[11.5px] text-[#70798C]">{STATUS_LABELS[m.status]} · {m.progress.completionPercent}%</p>
                        </div>
                        <ArrowRight className="w-3.5 h-3.5 text-[#566075] shrink-0" />
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </>
          ) : null}

          {!loading && !error && selected.type === 'mission' && mission ? (
            <>
              <div>
                <div className="flex items-center gap-2 mb-2">
                  <span className={`text-[11.5px] font-medium px-2 py-0.5 rounded border ${STATUS_TONE[mission.status]}`}>
                    {STATUS_LABELS[mission.status]}
                  </span>
                  <span className="text-[12px]">
                    <PriorityLabel priority={mission.priority} />
                  </span>
                </div>
                <h2 className="text-[18px] font-semibold text-[#ECEFF4] leading-snug">{mission.title}</h2>
                {mission.description ? (
                  <p className="mt-2 text-[13px] text-[#A0A8B8] leading-relaxed">{mission.description}</p>
                ) : null}
              </div>

              {mission.goalId && mission.goalTitle ? (
                <button
                  type="button"
                  onClick={() => onSelect({ type: 'goal', id: mission.goalId! })}
                  className="w-full text-left px-3.5 py-2.5 rounded-md bg-[#0B0D11] border border-[#232836] hover:border-[#2F3647] flex items-center justify-between gap-2 cursor-pointer"
                >
                  <div className="min-w-0">
                    <p className="text-[11px] uppercase tracking-[0.06em] text-[#70798C]">Parent Goal</p>
                    <p className="text-[13px] text-[#ECEFF4] font-medium truncate">{mission.goalTitle}</p>
                  </div>
                  <ArrowRight className="w-3.5 h-3.5 text-[#566075] shrink-0" />
                </button>
              ) : null}

              <div className="p-3.5 rounded-md bg-[#0B0D11] border border-[#232836] space-y-2">
                <div className="flex justify-between text-[12.5px]">
                  <span className="text-[#70798C]">Computed Progress</span>
                  <span className="font-mono tabular-nums text-[#ECEFF4]">
                    {mission.progress.completionPercent}%
                  </span>
                </div>
                <ProgressBar
                  value={mission.progress.completionPercent}
                  tone={mission.progress.completionPercent === 100 ? 'success' : 'accent'}
                  label={`Mission progress ${mission.progress.completionPercent}%`}
                />
                <div className="flex justify-between text-[12px] text-[#70798C] pt-1">
                  <span>{mission.progress.completedObjectives} / {mission.progress.activeObjectives} active objectives done</span>
                  <span>{mission.dueDate ? `Due ${mission.dueDate}` : 'No due date'}</span>
                </div>
              </div>

              <div>
                <h3 className="text-[12px] font-semibold uppercase tracking-[0.06em] text-[#70798C] mb-2.5">
                  Linked Objectives ({mission.objectives.length})
                </h3>
                {mission.objectives.length === 0 ? (
                  <p className="text-[12.5px] text-[#70798C]">No objectives assigned to this mission yet.</p>
                ) : (
                  <div className="divide-y divide-[#232836] border border-[#232836] rounded-md overflow-hidden">
                    {mission.objectives.map((o) => (
                      <button
                        key={o.id}
                        type="button"
                        onClick={() => onSelect({ type: 'objective', id: o.id })}
                        className="w-full text-left px-3.5 py-2.5 bg-[#0B0D11] hover:bg-[#171B24] transition-colors flex items-center justify-between gap-3 cursor-pointer"
                      >
                        <div className="min-w-0">
                          <p className="text-[13px] font-medium text-[#ECEFF4] truncate">{o.title}</p>
                          <p className="text-[11.5px] text-[#70798C]">
                            {STATUS_LABELS[o.status]}{o.skillName ? ` · ${o.skillName}` : ''}
                          </p>
                        </div>
                        <ArrowRight className="w-3.5 h-3.5 text-[#566075] shrink-0" />
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </>
          ) : null}

          {!loading && !error && selected.type === 'skill' && skill ? (
            <>
              <div>
                <span className="text-[11.5px] font-medium px-2 py-0.5 rounded border border-[#2F3647] bg-[#171B24] text-[#A0A8B8]">
                  {skill.category}
                </span>
                <h2 className="mt-2.5 text-[18px] font-semibold text-[#ECEFF4] leading-snug">{skill.name}</h2>
                {skill.description ? (
                  <p className="mt-2 text-[13px] text-[#A0A8B8] leading-relaxed">{skill.description}</p>
                ) : null}
              </div>

              <div className="p-3.5 rounded-md bg-[#0B0D11] border border-[#232836] space-y-2">
                <div className="flex justify-between text-[12.5px]">
                  <span className="text-[#70798C]">Skill Progress</span>
                  <span className="font-mono tabular-nums text-[#ECEFF4]">
                    {skill.progressPercent !== null ? `${skill.progressPercent}%` : 'Not enough data'}
                  </span>
                </div>
                <ProgressBar
                  value={skill.progressPercent ?? 0}
                  tone={
                    skill.progressPercent !== null && skill.progressPercent >= 75
                      ? 'success'
                      : skill.progressPercent !== null
                      ? 'accent'
                      : 'muted'
                  }
                  label={`${skill.name} progress`}
                />
                <div className="flex justify-between text-[12px] text-[#70798C] pt-1 font-mono tabular-nums">
                  <span>{skill.completedObjectiveCount} completed · {skill.pendingObjectiveCount} pending</span>
                  <span>{skill.objectiveCount} linked</span>
                </div>
              </div>

              <div>
                <h3 className="text-[12px] font-semibold uppercase tracking-[0.06em] text-[#70798C] mb-2.5">
                  Objective Links ({skill.objectives.length})
                </h3>
                {skill.objectives.length === 0 ? (
                  <p className="text-[12.5px] text-[#70798C]">No objectives linked to this skill yet.</p>
                ) : (
                  <div className="divide-y divide-[#232836] border border-[#232836] rounded-md overflow-hidden">
                    {skill.objectives.map((o) => (
                      <button
                        key={o.id}
                        type="button"
                        onClick={() => onSelect({ type: 'objective', id: o.id })}
                        className="w-full text-left px-3.5 py-2.5 bg-[#0B0D11] hover:bg-[#171B24] transition-colors flex items-center justify-between gap-3 cursor-pointer"
                      >
                        <div className="min-w-0">
                          <p className="text-[13px] font-medium text-[#ECEFF4] truncate">{o.title}</p>
                          <p className="text-[11.5px] text-[#70798C]">
                            {STATUS_LABELS[o.status]}{o.missionTitle ? ` · ${o.missionTitle}` : ''}
                          </p>
                        </div>
                        <ArrowRight className="w-3.5 h-3.5 text-[#566075] shrink-0" />
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </>
          ) : null}

          {!loading && !error && selected.type === 'objective' && objective ? (
            <>
              <div>
                <div className="flex items-center gap-2 mb-2">
                  <span className={`text-[11.5px] font-medium px-2 py-0.5 rounded border ${STATUS_TONE[objective.status]}`}>
                    {STATUS_LABELS[objective.status]}
                  </span>
                  <span className="text-[12px]">
                    <PriorityLabel priority={objective.priority} />
                  </span>
                </div>
                <h2 className="text-[18px] font-semibold text-[#ECEFF4] leading-snug">{objective.title}</h2>
                {objective.description ? (
                  <p className="mt-2 text-[13px] text-[#A0A8B8] leading-relaxed">{objective.description}</p>
                ) : null}
              </div>

              <div className="p-3.5 rounded-md bg-[#0B0D11] border border-[#232836] space-y-2.5 text-[12.5px]">
                <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#70798C]">
                  Lineage
                </p>
                <div className="flex flex-wrap items-center gap-1.5 text-[#A0A8B8]">
                  {objective.goalId && objective.goalTitle ? (
                    <button
                      type="button"
                      onClick={() => onSelect({ type: 'goal', id: objective.goalId! })}
                      className="text-[#ECEFF4] hover:text-[#60A5FA] underline decoration-[#2F3647] underline-offset-2 cursor-pointer"
                    >
                      {objective.goalTitle}
                    </button>
                  ) : (
                    <span className="text-[#566075]">No goal</span>
                  )}
                  <ArrowRight className="w-3 h-3 text-[#566075]" />
                  {objective.missionId && objective.missionTitle ? (
                    <button
                      type="button"
                      onClick={() => onSelect({ type: 'mission', id: objective.missionId! })}
                      className="text-[#ECEFF4] hover:text-[#60A5FA] underline decoration-[#2F3647] underline-offset-2 cursor-pointer"
                    >
                      {objective.missionTitle}
                    </button>
                  ) : (
                    <span className="text-[#566075]">No mission</span>
                  )}
                  <ArrowRight className="w-3 h-3 text-[#566075]" />
                  {objective.skillId && objective.skillName ? (
                    <button
                      type="button"
                      onClick={() => onSelect({ type: 'skill', id: objective.skillId! })}
                      className="text-[#ECEFF4] hover:text-[#60A5FA] underline decoration-[#2F3647] underline-offset-2 cursor-pointer"
                    >
                      {objective.skillName}
                    </button>
                  ) : (
                    <span className="text-[#566075]">No skill</span>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2.5 text-[12.5px]">
                <div className="p-3 rounded-md bg-[#0B0D11] border border-[#232836]">
                  <p className="text-[#70798C] text-[11px]">Estimated</p>
                  <p className="mt-1 font-mono tabular-nums text-[#ECEFF4]">{objective.estimatedMinutes} min</p>
                </div>
                <div className="p-3 rounded-md bg-[#0B0D11] border border-[#232836]">
                  <p className="text-[#70798C] text-[11px]">Actual</p>
                  <p className="mt-1 font-mono tabular-nums text-[#ECEFF4]">{objective.actualMinutes} min</p>
                </div>
                <div className="p-3 rounded-md bg-[#0B0D11] border border-[#232836]">
                  <p className="text-[#70798C] text-[11px]">Due</p>
                  <p className="mt-1 font-mono tabular-nums text-[#ECEFF4]">{objective.dueDate ?? '—'}</p>
                </div>
              </div>

              {objective.notes ? (
                <div>
                  <h3 className="text-[12px] font-semibold uppercase tracking-[0.06em] text-[#70798C] mb-1.5">
                    Notes
                  </h3>
                  <p className="p-3 rounded-md bg-[#0B0D11] border border-[#232836] text-[13px] text-[#A0A8B8] whitespace-pre-wrap leading-relaxed">
                    {objective.notes}
                  </p>
                </div>
              ) : null}

              <div className="pt-1">
                {objective.status === 'COMPLETED' ? (
                  <Button
                    variant="secondary"
                    disabled={busy}
                    onClick={handleReopenObjective}
                    className="w-full"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    Reopen Objective
                  </Button>
                ) : (
                  <Button
                    variant="primary"
                    disabled={busy}
                    onClick={handleCompleteObjective}
                    className="w-full"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Complete Objective
                  </Button>
                )}
              </div>
            </>
          ) : null}
        </div>

        <div className="px-5 py-3.5 border-t border-[#232836] bg-[#0B0D11] flex items-center justify-between gap-2">
          {confirmDelete ? (
            <div className="flex items-center justify-between gap-2 w-full">
              <span className="text-[12.5px] text-[#F08A8A]">Delete this {headerLabel.toLowerCase()}?</span>
              <div className="flex items-center gap-2">
                <Button size="sm" variant="ghost" onClick={() => setConfirmDelete(false)} disabled={busy}>
                  Cancel
                </Button>
                <Button size="sm" variant="danger" onClick={handleDelete} disabled={busy}>
                  {busy ? 'Deleting…' : 'Confirm Delete'}
                </Button>
              </div>
            </div>
          ) : (
            <>
              <Button
                size="sm"
                variant="danger"
                onClick={() => setConfirmDelete(true)}
                disabled={loading || busy}
              >
                <Trash2 className="w-3.5 h-3.5" />
                Delete
              </Button>
              <Button
                size="sm"
                variant="secondary"
                disabled={loading || busy}
                onClick={() => {
                  if (selected.type === 'goal' && goal) onEditGoal(goal);
                  else if (selected.type === 'mission' && mission) onEditMission(mission);
                  else if (selected.type === 'skill' && skill) onEditSkill(skill);
                  else if (selected.type === 'objective' && objective) onEditObjective(objective);
                }}
              >
                <Pencil className="w-3.5 h-3.5" />
                Edit
              </Button>
            </>
          )}
        </div>
      </aside>
    </div>
  );
}
