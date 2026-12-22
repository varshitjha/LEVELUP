import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { Button } from '../ui/Primitives';
import { ApiClientError, missionControlApi } from './api';
import {
  PRIORITIES,
  PRIORITY_LABELS,
  SKILL_CATEGORIES,
  STATUS_LABELS,
  WORK_STATUSES,
  type GoalDto,
  type MissionDto,
  type ObjectiveDto,
  type Priority,
  type SkillDto,
  type WorkStatus,
} from './types';

function ModalShell({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="w-full max-w-[540px] max-h-[90vh] overflow-y-auto bg-[#11151C] border border-[#232836] rounded-lg"
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-[#232836]">
          <h2 className="text-[15px] font-semibold text-[#ECEFF4]">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dialog"
            className="p-1.5 rounded-md text-[#70798C] hover:text-[#ECEFF4] hover:bg-[#171B24] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-5">{children}</div>
      </div>
    </div>
  );
}

function formatError(err: unknown): string {
  if (err instanceof ApiClientError) {
    const extra = err.details.length ? ` ${err.details.map((d) => d.message).join(' ')}` : '';
    return `${err.message}${extra}`;
  }
  return 'Could not save changes. Please try again.';
}

const inputCls =
  'w-full px-3 py-2 rounded-md bg-[#0B0D11] border border-[#232836] text-[13.5px] text-[#ECEFF4] placeholder-[#566075] focus:outline-none focus:border-[#3B82F6]';
const labelCls = 'block text-[12px] font-medium text-[#A0A8B8] mb-1.5';

export function GoalModal({
  open,
  editing,
  onClose,
  onSaved,
}: {
  open: boolean;
  editing: GoalDto | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [status, setStatus] = useState<WorkStatus>('NOT_STARTED');
  const [priority, setPriority] = useState<Priority>('medium');
  const [targetDate, setTargetDate] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setTitle(editing?.title ?? '');
    setDescription(editing?.description ?? '');
    setStatus(editing?.status ?? 'NOT_STARTED');
    setPriority(editing?.priority ?? 'medium');
    setTargetDate(editing?.targetDate ?? '');
  }, [open, editing]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      const payload = {
        title: title.trim(),
        description: description.trim(),
        status,
        priority,
        targetDate: targetDate || null,
      };
      if (editing) {
        await missionControlApi.updateGoal(editing.id, payload);
      } else {
        await missionControlApi.createGoal(payload);
      }
      onSaved();
      onClose();
    } catch (err) {
      setError(formatError(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <ModalShell title={editing ? 'Edit Goal' : 'New Goal'} onClose={onClose}>
      <form onSubmit={handleSubmit} className="space-y-4">
        {error ? (
          <div role="alert" className="px-3 py-2 rounded-md border border-[#DC6262]/40 bg-[#DC6262]/10 text-[12.5px] text-[#F08A8A]">
            {error}
          </div>
        ) : null}
        <div>
          <label htmlFor="goal-title" className={labelCls}>Title</label>
          <input
            id="goal-title"
            type="text"
            required
            minLength={2}
            maxLength={140}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Become interview-ready for SDE positions"
            className={inputCls}
          />
        </div>
        <div>
          <label htmlFor="goal-desc" className={labelCls}>Description</label>
          <textarea
            id="goal-desc"
            rows={3}
            maxLength={2000}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Define measurable outcome and criteria for completion"
            className={inputCls}
          />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label htmlFor="goal-status" className={labelCls}>Status</label>
            <select
              id="goal-status"
              value={status}
              onChange={(e) => setStatus(e.target.value as WorkStatus)}
              className={inputCls}
            >
              {WORK_STATUSES.map((s) => (
                <option key={s} value={s}>{STATUS_LABELS[s]}</option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="goal-priority" className={labelCls}>Priority</label>
            <select
              id="goal-priority"
              value={priority}
              onChange={(e) => setPriority(e.target.value as Priority)}
              className={inputCls}
            >
              {PRIORITIES.map((p) => (
                <option key={p} value={p}>{PRIORITY_LABELS[p]}</option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="goal-target" className={labelCls}>Target date</label>
            <input
              id="goal-target"
              type="date"
              value={targetDate}
              onChange={(e) => setTargetDate(e.target.value)}
              className={inputCls}
            />
          </div>
        </div>
        <div className="flex justify-end gap-2 pt-2 border-t border-[#232836]">
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="primary" disabled={saving}>
            {saving ? 'Saving…' : editing ? 'Save Goal' : 'Create Goal'}
          </Button>
        </div>
      </form>
    </ModalShell>
  );
}

export function MissionModal({
  open,
  editing,
  goals,
  defaultGoalId,
  onClose,
  onSaved,
}: {
  open: boolean;
  editing: MissionDto | null;
  goals: GoalDto[];
  defaultGoalId?: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [goalId, setGoalId] = useState('');
  const [status, setStatus] = useState<WorkStatus>('NOT_STARTED');
  const [priority, setPriority] = useState<Priority>('medium');
  const [startDate, setStartDate] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setTitle(editing?.title ?? '');
    setDescription(editing?.description ?? '');
    setGoalId(editing?.goalId ?? defaultGoalId ?? '');
    setStatus(editing?.status ?? 'NOT_STARTED');
    setPriority(editing?.priority ?? 'medium');
    setStartDate(editing?.startDate ?? '');
    setDueDate(editing?.dueDate ?? '');
  }, [open, editing, defaultGoalId]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (startDate && dueDate && dueDate < startDate) {
      setError('Due date cannot be earlier than start date.');
      return;
    }
    setSaving(true);
    try {
      const payload = {
        title: title.trim(),
        description: description.trim(),
        goalId: goalId || null,
        status,
        priority,
        startDate: startDate || null,
        dueDate: dueDate || null,
      };
      if (editing) {
        await missionControlApi.updateMission(editing.id, payload);
      } else {
        await missionControlApi.createMission(payload);
      }
      onSaved();
      onClose();
    } catch (err) {
      setError(formatError(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <ModalShell title={editing ? 'Edit Mission' : 'New Mission'} onClose={onClose}>
      <form onSubmit={handleSubmit} className="space-y-4">
        {error ? (
          <div role="alert" className="px-3 py-2 rounded-md border border-[#DC6262]/40 bg-[#DC6262]/10 text-[12.5px] text-[#F08A8A]">
            {error}
          </div>
        ) : null}
        <div>
          <label htmlFor="mission-title" className={labelCls}>Title</label>
          <input
            id="mission-title"
            type="text"
            required
            minLength={2}
            maxLength={140}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Complete Striver 180 Master Sheet"
            className={inputCls}
          />
        </div>
        <div>
          <label htmlFor="mission-goal" className={labelCls}>Linked goal (optional)</label>
          <select
            id="mission-goal"
            value={goalId}
            onChange={(e) => setGoalId(e.target.value)}
            className={inputCls}
          >
            <option value="">No linked goal</option>
            {goals.map((g) => (
              <option key={g.id} value={g.id}>{g.title}</option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="mission-desc" className={labelCls}>Description</label>
          <textarea
            id="mission-desc"
            rows={3}
            maxLength={2000}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Scope and milestones for this mission"
            className={inputCls}
          />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label htmlFor="mission-status" className={labelCls}>Status</label>
            <select
              id="mission-status"
              value={status}
              onChange={(e) => setStatus(e.target.value as WorkStatus)}
              className={inputCls}
            >
              {WORK_STATUSES.map((s) => (
                <option key={s} value={s}>{STATUS_LABELS[s]}</option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="mission-priority" className={labelCls}>Priority</label>
            <select
              id="mission-priority"
              value={priority}
              onChange={(e) => setPriority(e.target.value as Priority)}
              className={inputCls}
            >
              {PRIORITIES.map((p) => (
                <option key={p} value={p}>{PRIORITY_LABELS[p]}</option>
              ))}
            </select>
          </div>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label htmlFor="mission-start" className={labelCls}>Start date</label>
            <input
              id="mission-start"
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className={inputCls}
            />
          </div>
          <div>
            <label htmlFor="mission-due" className={labelCls}>Due date</label>
            <input
              id="mission-due"
              type="date"
              value={dueDate}
              onChange={(e) => setDueDate(e.target.value)}
              className={inputCls}
            />
          </div>
        </div>
        <div className="flex justify-end gap-2 pt-2 border-t border-[#232836]">
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="primary" disabled={saving}>
            {saving ? 'Saving…' : editing ? 'Save Mission' : 'Create Mission'}
          </Button>
        </div>
      </form>
    </ModalShell>
  );
}

export function SkillModal({
  open,
  editing,
  onClose,
  onSaved,
}: {
  open: boolean;
  editing: SkillDto | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [name, setName] = useState('');
  const [category, setCategory] = useState(SKILL_CATEGORIES[0]);
  const [customCategory, setCustomCategory] = useState('');
  const [description, setDescription] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setName(editing?.name ?? '');
    if (editing && !SKILL_CATEGORIES.includes(editing.category)) {
      setCategory('Custom');
      setCustomCategory(editing.category);
    } else {
      setCategory(editing?.category ?? SKILL_CATEGORIES[0]);
      setCustomCategory('');
    }
    setDescription(editing?.description ?? '');
  }, [open, editing]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const resolvedCategory = category === 'Custom' && customCategory.trim()
      ? customCategory.trim()
      : category;
    setSaving(true);
    try {
      const payload = {
        name: name.trim(),
        category: resolvedCategory,
        description: description.trim(),
      };
      if (editing) {
        await missionControlApi.updateSkill(editing.id, payload);
      } else {
        await missionControlApi.createSkill(payload);
      }
      onSaved();
      onClose();
    } catch (err) {
      setError(formatError(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <ModalShell title={editing ? 'Edit Skill' : 'New Skill'} onClose={onClose}>
      <form onSubmit={handleSubmit} className="space-y-4">
        {error ? (
          <div role="alert" className="px-3 py-2 rounded-md border border-[#DC6262]/40 bg-[#DC6262]/10 text-[12.5px] text-[#F08A8A]">
            {error}
          </div>
        ) : null}
        <div>
          <label htmlFor="skill-name" className={labelCls}>Skill name</label>
          <input
            id="skill-name"
            type="text"
            required
            minLength={2}
            maxLength={100}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Data Structures & Algorithms"
            className={inputCls}
          />
        </div>
        <div>
          <label htmlFor="skill-category" className={labelCls}>Category</label>
          <select
            id="skill-category"
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className={inputCls}
          >
            {SKILL_CATEGORIES.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
        </div>
        {category === 'Custom' ? (
          <div>
            <label htmlFor="skill-custom-cat" className={labelCls}>Custom category name</label>
            <input
              id="skill-custom-cat"
              type="text"
              minLength={2}
              maxLength={60}
              value={customCategory}
              onChange={(e) => setCustomCategory(e.target.value)}
              placeholder="Distributed Systems"
              className={inputCls}
            />
          </div>
        ) : null}
        <div>
          <label htmlFor="skill-desc" className={labelCls}>Description</label>
          <textarea
            id="skill-desc"
            rows={3}
            maxLength={1500}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Core competencies covered by this skill"
            className={inputCls}
          />
        </div>
        <div className="flex justify-end gap-2 pt-2 border-t border-[#232836]">
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="primary" disabled={saving}>
            {saving ? 'Saving…' : editing ? 'Save Skill' : 'Create Skill'}
          </Button>
        </div>
      </form>
    </ModalShell>
  );
}

export function ObjectiveModal({
  open,
  editing,
  missions,
  skills,
  defaultMissionId,
  defaultSkillId,
  defaultDueDate,
  onClose,
  onSaved,
}: {
  open: boolean;
  editing: ObjectiveDto | null;
  missions: MissionDto[];
  skills: SkillDto[];
  defaultMissionId?: string;
  defaultSkillId?: string;
  defaultDueDate?: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [missionId, setMissionId] = useState('');
  const [skillId, setSkillId] = useState('');
  const [status, setStatus] = useState<WorkStatus>('NOT_STARTED');
  const [priority, setPriority] = useState<Priority>('medium');
  const [dueDate, setDueDate] = useState('');
  const [estimatedMinutes, setEstimatedMinutes] = useState('45');
  const [actualMinutes, setActualMinutes] = useState('0');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setTitle(editing?.title ?? '');
    setDescription(editing?.description ?? '');
    setMissionId(editing?.missionId ?? defaultMissionId ?? '');
    setSkillId(editing?.skillId ?? defaultSkillId ?? '');
    setStatus(editing?.status ?? 'NOT_STARTED');
    setPriority(editing?.priority ?? 'medium');
    setDueDate(editing?.dueDate ?? defaultDueDate ?? '');
    setEstimatedMinutes(String(editing?.estimatedMinutes ?? 45));
    setActualMinutes(String(editing?.actualMinutes ?? 0));
    setNotes(editing?.notes ?? '');
  }, [open, editing, defaultMissionId, defaultSkillId, defaultDueDate]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const est = Number(estimatedMinutes);
    const act = Number(actualMinutes);
    if (!Number.isInteger(est) || est < 5 || est > 960) {
      setError('Estimated minutes must be between 5 and 960.');
      return;
    }
    if (!Number.isInteger(act) || act < 0 || act > 1440) {
      setError('Actual minutes must be between 0 and 1440.');
      return;
    }
    setSaving(true);
    try {
      const payload = {
        title: title.trim(),
        description: description.trim(),
        missionId: missionId || null,
        skillId: skillId || null,
        status,
        priority,
        dueDate: dueDate || null,
        estimatedMinutes: est,
        actualMinutes: act,
        notes: notes.trim(),
      };
      if (editing) {
        await missionControlApi.updateObjective(editing.id, payload);
      } else {
        await missionControlApi.createObjective(payload);
      }
      onSaved();
      onClose();
    } catch (err) {
      setError(formatError(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <ModalShell title={editing ? 'Edit Objective' : 'New Objective'} onClose={onClose}>
      <form onSubmit={handleSubmit} className="space-y-4">
        {error ? (
          <div role="alert" className="px-3 py-2 rounded-md border border-[#DC6262]/40 bg-[#DC6262]/10 text-[12.5px] text-[#F08A8A]">
            {error}
          </div>
        ) : null}
        <div>
          <label htmlFor="obj-title" className={labelCls}>Title</label>
          <input
            id="obj-title"
            type="text"
            required
            minLength={2}
            maxLength={160}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Solve two binary search problems"
            className={inputCls}
          />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label htmlFor="obj-mission" className={labelCls}>Mission (optional)</label>
            <select
              id="obj-mission"
              value={missionId}
              onChange={(e) => setMissionId(e.target.value)}
              className={inputCls}
            >
              <option value="">Unassigned</option>
              {missions.map((m) => (
                <option key={m.id} value={m.id}>{m.title}</option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="obj-skill" className={labelCls}>Skill (optional)</label>
            <select
              id="obj-skill"
              value={skillId}
              onChange={(e) => setSkillId(e.target.value)}
              className={inputCls}
            >
              <option value="">Unassigned</option>
              {skills.map((s) => (
                <option key={s.id} value={s.id}>{s.name}</option>
              ))}
            </select>
          </div>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label htmlFor="obj-status" className={labelCls}>Status</label>
            <select
              id="obj-status"
              value={status}
              onChange={(e) => setStatus(e.target.value as WorkStatus)}
              className={inputCls}
            >
              {WORK_STATUSES.map((s) => (
                <option key={s} value={s}>{STATUS_LABELS[s]}</option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="obj-priority" className={labelCls}>Priority</label>
            <select
              id="obj-priority"
              value={priority}
              onChange={(e) => setPriority(e.target.value as Priority)}
              className={inputCls}
            >
              {PRIORITIES.map((p) => (
                <option key={p} value={p}>{PRIORITY_LABELS[p]}</option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="obj-due" className={labelCls}>Due date</label>
            <input
              id="obj-due"
              type="date"
              value={dueDate}
              onChange={(e) => setDueDate(e.target.value)}
              className={inputCls}
            />
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label htmlFor="obj-est" className={labelCls}>Estimated minutes</label>
            <input
              id="obj-est"
              type="number"
              min={5}
              max={960}
              value={estimatedMinutes}
              onChange={(e) => setEstimatedMinutes(e.target.value)}
              className={inputCls}
            />
          </div>
          <div>
            <label htmlFor="obj-act" className={labelCls}>Actual minutes</label>
            <input
              id="obj-act"
              type="number"
              min={0}
              max={1440}
              value={actualMinutes}
              onChange={(e) => setActualMinutes(e.target.value)}
              className={inputCls}
            />
          </div>
        </div>
        <div>
          <label htmlFor="obj-desc" className={labelCls}>Description</label>
          <textarea
            id="obj-desc"
            rows={2}
            maxLength={2500}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Concrete acceptance criteria"
            className={inputCls}
          />
        </div>
        <div>
          <label htmlFor="obj-notes" className={labelCls}>Notes</label>
          <textarea
            id="obj-notes"
            rows={2}
            maxLength={4000}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Execution log, links, or takeaways"
            className={inputCls}
          />
        </div>
        <div className="flex justify-end gap-2 pt-2 border-t border-[#232836]">
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="primary" disabled={saving}>
            {saving ? 'Saving…' : editing ? 'Save Objective' : 'Create Objective'}
          </Button>
        </div>
      </form>
    </ModalShell>
  );
}
