import { useState } from 'react';
import { Check, ChevronRight, Plus } from 'lucide-react';
import { Button, EmptyState, PriorityLabel, SectionHeader } from '../ui/Primitives';
import { formatMinutesToHours } from '../../lib/metrics';
import type { DashboardObjectiveDto } from './types';

type ObjectiveFilter = 'all' | 'pending' | 'completed';

interface TodayObjectivesPanelProps {
  objectives: DashboardObjectiveDto[];
  dailyTarget: number;
  togglingId: string | null;
  onToggleObjective: (objective: DashboardObjectiveDto) => void;
  onSelectObjective: (objectiveId: string) => void;
  onOpenNewObjective: () => void;
}

export function TodayObjectivesPanel({
  objectives,
  dailyTarget,
  togglingId,
  onToggleObjective,
  onSelectObjective,
  onOpenNewObjective,
}: TodayObjectivesPanelProps) {
  const [filter, setFilter] = useState<ObjectiveFilter>('all');

  const completedCount = objectives.filter((o) => o.status === 'COMPLETED').length;
  const pendingCount = objectives.length - completedCount;

  const filtered = objectives.filter((obj) => {
    if (filter === 'pending') return obj.status !== 'COMPLETED';
    if (filter === 'completed') return obj.status === 'COMPLETED';
    return true;
  });

  return (
    <section
      aria-label="Today's objectives"
      className="rounded-lg bg-[#12151C] border border-[#232836] p-5"
    >
      <SectionHeader
        title="Today’s objectives"
        meta={`${completedCount} completed · ${pendingCount} remaining · Daily target ${dailyTarget}`}
        action={
          <div
            role="tablist"
            aria-label="Filter today's objectives"
            className="inline-flex items-center p-0.5 rounded-md bg-[#0B0D11] border border-[#232836]"
          >
            {(['all', 'pending', 'completed'] as ObjectiveFilter[]).map((key) => {
              const count =
                key === 'all' ? objectives.length : key === 'pending' ? pendingCount : completedCount;
              const label = key === 'all' ? 'All' : key === 'pending' ? 'Pending' : 'Completed';
              const active = filter === key;
              return (
                <button
                  key={key}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setFilter(key)}
                  className={`px-2.5 py-1 text-[12px] font-medium rounded transition-colors duration-150 cursor-pointer whitespace-nowrap ${
                    active
                      ? 'bg-[#1C212C] text-[#ECEFF4]'
                      : 'text-[#70798C] hover:text-[#A0A8B8]'
                  }`}
                >
                  {label} <span className="font-mono tabular-nums opacity-75 ml-0.5">{count}</span>
                </button>
              );
            })}
          </div>
        }
      />

      {filtered.length === 0 ? (
        <EmptyState
          title={
            filter === 'pending'
              ? 'No pending objectives left'
              : filter === 'completed'
              ? 'Nothing completed yet today'
              : 'No objectives scheduled today'
          }
          description={
            filter === 'pending'
              ? 'Every objective scheduled for today is complete. Add another objective or review your active missions.'
              : filter === 'completed'
              ? 'Complete an objective to record measurable progress toward your linked skill and mission.'
              : 'Create your first objective with today’s due date to track daily progress here.'
          }
          action={
            filter !== 'pending' ? (
              <Button variant="secondary" size="sm" onClick={onOpenNewObjective}>
                <Plus className="w-4 h-4" />
                <span>{objectives.length === 0 ? 'Create your first objective' : 'Add objective'}</span>
              </Button>
            ) : undefined
          }
        />
      ) : (
        <ul className="divide-y divide-[#232836] mt-1">
          {filtered.map((obj) => {
            const isDone = obj.status === 'COMPLETED';
            const isBusy = togglingId === obj.id;
            return (
              <li
                key={obj.id}
                className="group flex items-start gap-3.5 py-3.5 transition-colors duration-150"
              >
                <button
                  type="button"
                  role="checkbox"
                  aria-checked={isDone}
                  disabled={isBusy}
                  aria-label={isDone ? `Reopen "${obj.title}"` : `Mark "${obj.title}" complete`}
                  onClick={() => onToggleObjective(obj)}
                  className={`mt-0.5 w-5 h-5 rounded-[4px] border flex items-center justify-center shrink-0 transition-colors duration-150 cursor-pointer disabled:opacity-45 ${
                    isDone
                      ? 'bg-[#34B37E] border-[#34B37E] text-[#0B0D11]'
                      : 'border-[#3A4254] bg-[#0B0D11] hover:border-[#3B82F6]'
                  }`}
                >
                  {isDone ? <Check className="w-3.5 h-3.5 stroke-[2.5]" /> : null}
                </button>

                <button
                  type="button"
                  onClick={() => onSelectObjective(obj.id)}
                  className="flex-1 min-w-0 text-left cursor-pointer"
                >
                  <div className="flex items-start justify-between gap-3">
                    <span
                      className={`text-[14px] font-medium leading-snug transition-colors duration-150 ${
                        isDone
                          ? 'line-through text-[#70798C]'
                          : 'text-[#ECEFF4] group-hover:text-[#60A5FA]'
                      }`}
                    >
                      {obj.title}
                    </span>
                    <ChevronRight className="w-4 h-4 text-[#4B5568] group-hover:text-[#A0A8B8] shrink-0 mt-0.5 transition-colors duration-150" />
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px] text-[#70798C]">
                    {isDone ? (
                      <span className="text-[#34B37E] font-medium">Completed</span>
                    ) : (
                      <PriorityLabel priority={obj.priority} />
                    )}
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">
                      {formatMinutesToHours(
                        isDone && obj.actualMinutes > 0 ? obj.actualMinutes : obj.estimatedMinutes
                      )}
                    </span>
                    {obj.skillName ? (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="text-[#A0A8B8]">{obj.skillName}</span>
                      </>
                    ) : null}
                    {obj.missionTitle ? (
                      <>
                        <span aria-hidden="true" className="hidden sm:inline">·</span>
                        <span className="hidden sm:inline">{obj.missionTitle}</span>
                      </>
                    ) : null}
                  </div>
                </button>
              </li>
            );
          })}
        </ul>
      )}

      <div className="pt-3 mt-1 border-t border-[#232836] flex items-center justify-between gap-4">
        <p className="text-[12px] text-[#70798C]">
          Select any objective to inspect its connected skill, mission, and long-term goal.
        </p>
        <button
          type="button"
          onClick={onOpenNewObjective}
          className="inline-flex items-center gap-1.5 text-[12.5px] font-medium text-[#60A5FA] hover:text-[#93C5FD] transition-colors cursor-pointer whitespace-nowrap shrink-0"
        >
          <Plus className="w-3.5 h-3.5" />
          Add objective
        </button>
      </div>
    </section>
  );
}
