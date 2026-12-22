import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowDown, Check, RotateCcw, Trash2, X } from 'lucide-react';
import { Button, PriorityLabel } from '../ui/Primitives';
import {
  computeGoalChain,
  computeSkillCompletion,
  formatMinutesToHours,
  formatReadableDate,
  formatRelativeDeadline,
} from '../../lib/metrics';
import type { Goal, Mission, Skill, Task } from '../../types/domain';

interface ObjectiveDrawerProps {
  task: Task | null;
  skills: Skill[];
  missions: Mission[];
  goals: Goal[];
  todayKey: string;
  onClose: () => void;
  onToggleComplete: (taskId: string) => void;
  onUpdateDetails: (
    taskId: string,
    patch: Partial<Pick<Task, 'notes' | 'actualMinutes'>>
  ) => void;
  onDelete: (taskId: string) => void;
}

export function ObjectiveDrawer({
  task,
  skills,
  missions,
  goals,
  todayKey,
  onClose,
  onToggleComplete,
  onUpdateDetails,
  onDelete,
}: ObjectiveDrawerProps) {
  const [notes, setNotes] = useState('');
  const [actualMinutes, setActualMinutes] = useState('0');
  const [savedNotice, setSavedNotice] = useState(false);
  const [validationError, setValidationError] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    if (task) {
      setNotes(task.notes);
      setActualMinutes(String(task.actualMinutes > 0 ? task.actualMinutes : task.estimatedMinutes));
      setSavedNotice(false);
      setValidationError('');
      setConfirmDelete(false);
    }
    // Intentionally reset draft only when switching to a different objective ID
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [task?.id]);

  useEffect(() => {
    if (!savedNotice) return;
    const timer = window.setTimeout(() => setSavedNotice(false), 2200);
    return () => window.clearTimeout(timer);
  }, [savedNotice]);

  useEffect(() => {
    if (!task) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [task, onClose]);

  const chain = task ? computeGoalChain(task, skills, missions, goals) : null;
  const deadlineInfo = task ? formatRelativeDeadline(task.deadline, todayKey) : null;

  const handleSave = () => {
    if (!task) return;
    const mins = Number(actualMinutes);
    if (!Number.isFinite(mins) || mins < 0 || mins > 600) {
      setValidationError('Actual minutes must be between 0 and 600.');
      setSavedNotice(false);
      return;
    }
    setValidationError('');
    onUpdateDetails(task.id, {
      notes: notes.trim(),
      actualMinutes: Math.round(mins),
    });
    setSavedNotice(true);
  };

  return (
    <AnimatePresence>
      {task && chain && deadlineInfo ? (
        <div className="fixed inset-0 z-50 flex justify-end">
          <motion.button
            type="button"
            aria-label="Close objective details"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            onClick={onClose}
            className="fixed inset-0 bg-black/60 cursor-pointer"
          />

          <motion.aside
            role="dialog"
            aria-modal="true"
            aria-labelledby="drawer-objective-title"
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
            className="relative z-10 w-full max-w-[460px] h-full bg-[#12151C] border-l border-[#232836] flex flex-col"
          >
            {/* Header */}
            <div className="px-6 py-4 border-b border-[#232836] flex items-center justify-between gap-4 shrink-0">
              <span className="text-[12.5px] font-medium text-[#70798C]">
                Objective details · {task.category}
              </span>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close drawer"
                className="p-1.5 -mr-1.5 rounded-md text-[#A0A8B8] hover:text-[#ECEFF4] hover:bg-[#1C212C] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Scrollable body */}
            <div className="flex-1 overflow-y-auto px-6 py-5 space-y-5">
              <div>
                <h2
                  id="drawer-objective-title"
                  className={`text-[18px] font-display font-semibold leading-snug ${
                    task.status === 'completed' ? 'text-[#A0A8B8] line-through' : 'text-[#ECEFF4]'
                  }`}
                >
                  {task.title}
                </h2>
                {task.description ? (
                  <p className="mt-1.5 text-[13.5px] text-[#A0A8B8] leading-relaxed">
                    {task.description}
                  </p>
                ) : null}

                <div className="mt-3 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[12.5px] text-[#70798C]">
                  <span
                    className={
                      task.status === 'completed' ? 'text-[#34B37E] font-medium' : 'text-[#60A5FA] font-medium'
                    }
                  >
                    {task.status === 'completed' ? 'Completed' : 'Pending'}
                  </span>
                  <span aria-hidden="true">·</span>
                  <PriorityLabel priority={task.priority} />
                  <span aria-hidden="true">·</span>
                  <span
                    className={
                      deadlineInfo.tone === 'overdue'
                        ? 'text-[#E57373]'
                        : deadlineInfo.tone === 'today'
                        ? 'text-[#D99B3D]'
                        : 'text-[#A0A8B8]'
                    }
                  >
                    {deadlineInfo.label} ({formatReadableDate(task.deadline)})
                  </span>
                </div>
              </div>

              {/* Alignment Lineage — flat hairline hierarchy */}
              <div className="border-t border-[#232836] pt-4">
                <h3 className="text-[12.5px] font-semibold text-[#ECEFF4] mb-3">
                  Objective lineage
                </h3>
                <div className="divide-y divide-[#232836] border-y border-[#232836]">
                  <LineageRow
                    tier="Long-term goal"
                    value={chain.goal ? chain.goal.title : 'Not linked to a goal'}
                    detail={chain.goal ? `Target ${formatReadableDate(chain.goal.targetDate)}` : undefined}
                  />
                  <LineageRow
                    tier="Mission"
                    value={chain.mission ? chain.mission.title : 'Standalone objective'}
                    detail={chain.mission ? `Due ${formatReadableDate(chain.mission.deadline)}` : undefined}
                    indented
                  />
                  <LineageRow
                    tier="Connected skill"
                    value={chain.skill ? chain.skill.name : 'General productivity'}
                    detail={
                      chain.skill
                        ? `Level ${chain.skill.currentLevel}/${chain.skill.maxLevel} · ${computeSkillCompletion(chain.skill)}% evidence score`
                        : undefined
                    }
                    indented
                    deep
                  />
                </div>
              </div>

              {/* Time & Notes */}
              <div className="pt-1 space-y-3.5">
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <span className="block text-[12px] text-[#70798C] mb-1">Estimated duration</span>
                    <span className="font-mono tabular-nums text-[14px] text-[#ECEFF4]">
                      {formatMinutesToHours(task.estimatedMinutes)}
                    </span>
                  </div>
                  <div>
                    <label htmlFor="drawer-actual-min" className="block text-[12px] text-[#70798C] mb-1">
                      Actual minutes
                    </label>
                    <input
                      id="drawer-actual-min"
                      type="number"
                      min={0}
                      max={600}
                      value={actualMinutes}
                      onChange={(e) => {
                        setActualMinutes(e.target.value);
                        if (validationError) setValidationError('');
                      }}
                      className="w-full rounded-md bg-[#0B0D11] border border-[#232836] px-2.5 py-1.5 text-[13.5px] font-mono tabular-nums text-[#ECEFF4] focus:border-[#3B82F6]"
                    />
                  </div>
                </div>

                {validationError ? (
                  <p role="alert" className="text-[12.5px] text-[#F08A8A]">
                    {validationError}
                  </p>
                ) : null}

                <div>
                  <label htmlFor="drawer-notes" className="block text-[12px] text-[#70798C] mb-1.5">
                    Working notes
                  </label>
                  <textarea
                    id="drawer-notes"
                    rows={3}
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Capture key takeaways, edge cases, or follow-up questions..."
                    className="w-full rounded-md bg-[#0B0D11] border border-[#232836] px-3 py-2 text-[13.5px] text-[#ECEFF4] placeholder:text-[#566075] focus:border-[#3B82F6] leading-relaxed"
                  />
                </div>

                <div className="flex items-center justify-between gap-3">
                  <Button variant="secondary" size="sm" onClick={handleSave}>
                    Save notes & time
                  </Button>
                  {savedNotice ? (
                    <span className="text-[12.5px] text-[#34B37E] font-medium">Changes saved</span>
                  ) : null}
                </div>
              </div>
            </div>

            {/* Footer actions */}
            <div className="px-6 py-4 border-t border-[#232836] bg-[#0F1218] flex items-center justify-between gap-3 shrink-0">
              {confirmDelete ? (
                <div className="flex items-center gap-2">
                  <Button
                    variant="danger"
                    size="sm"
                    onClick={() => {
                      onDelete(task.id);
                      onClose();
                    }}
                  >
                    Confirm delete
                  </Button>
                  <Button variant="ghost" size="sm" onClick={() => setConfirmDelete(false)}>
                    Cancel
                  </Button>
                </div>
              ) : (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setConfirmDelete(true)}
                  aria-label="Delete objective"
                  className="text-[#A0A8B8] hover:text-[#E57373]"
                >
                  <Trash2 className="w-4 h-4" />
                  <span>Delete</span>
                </Button>
              )}

              <Button
                variant={task.status === 'completed' ? 'secondary' : 'primary'}
                size="sm"
                onClick={() => onToggleComplete(task.id)}
              >
                {task.status === 'completed' ? (
                  <>
                    <RotateCcw className="w-4 h-4" />
                    <span>Reopen</span>
                  </>
                ) : (
                  <>
                    <Check className="w-4 h-4" />
                    <span>Mark complete</span>
                  </>
                )}
              </Button>
            </div>
          </motion.aside>
        </div>
      ) : null}
    </AnimatePresence>
  );
}

function LineageRow({
  tier,
  value,
  detail,
  indented = false,
  deep = false,
}: {
  tier: string;
  value: string;
  detail?: string;
  indented?: boolean;
  deep?: boolean;
}) {
  return (
    <div className={`py-2.5 flex items-start justify-between gap-3 ${deep ? 'pl-6' : indented ? 'pl-3' : ''}`}>
      <div className="min-w-0">
        <p className="text-[11.5px] text-[#70798C] flex items-center gap-1.5">
          {indented ? <ArrowDown className="w-3 h-3 text-[#4B5568] shrink-0" aria-hidden="true" /> : null}
          <span>{tier}</span>
        </p>
        <p className="mt-0.5 text-[13.5px] font-medium text-[#ECEFF4] leading-snug">{value}</p>
        {detail ? <p className="mt-0.5 text-[12px] font-mono tabular-nums text-[#70798C]">{detail}</p> : null}
      </div>
    </div>
  );
}
