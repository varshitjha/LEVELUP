import { useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { EmptyState, SectionHeader } from '../ui/Primitives';
import { formatMinutesToHours, formatReadableDate } from '../../lib/metrics';
import type { WeeklyPerformancePointDto } from './types';

type ChartMode = 'objectives' | 'focus';

interface WeeklyPerformanceChartProps {
  data: WeeklyPerformancePointDto[];
}

export function WeeklyPerformanceChart({ data }: WeeklyPerformanceChartProps) {
  const [mode, setMode] = useState<ChartMode>('objectives');

  const totalCompleted = data.reduce((sum, d) => sum + d.completed, 0);
  const totalPlanned = data.reduce((sum, d) => sum + d.planned, 0);
  const totalFocus = data.reduce((sum, d) => sum + d.focusMinutes, 0);
  const weeklyRate = totalPlanned === 0 ? 0 : Math.round((totalCompleted / totalPlanned) * 100);

  const hasObjectiveData = totalPlanned > 0 || totalCompleted > 0;
  const hasFocusData = totalFocus > 0;

  return (
    <section
      aria-label="Weekly performance"
      className="rounded-lg bg-[#12151C] border border-[#232836] p-5"
    >
      <SectionHeader
        title="Weekly performance"
        meta={
          mode === 'objectives'
            ? hasObjectiveData
              ? `${totalCompleted} of ${totalPlanned} objectives completed (${weeklyRate}%) over the last 7 days`
              : 'No objectives recorded over the last 7 days'
            : hasFocusData
            ? `${formatMinutesToHours(totalFocus)} of deep focus logged across the last 7 days`
            : 'No focus sessions recorded over the last 7 days'
        }
        action={
          <div
            role="tablist"
            aria-label="Performance metric view"
            className="inline-flex items-center p-0.5 rounded-md bg-[#0B0D11] border border-[#232836]"
          >
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'objectives'}
              onClick={() => setMode('objectives')}
              className={`px-2.5 py-1 text-[12px] font-medium rounded transition-colors duration-150 cursor-pointer whitespace-nowrap ${
                mode === 'objectives'
                  ? 'bg-[#1C212C] text-[#ECEFF4]'
                  : 'text-[#70798C] hover:text-[#A0A8B8]'
              }`}
            >
              Objectives
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'focus'}
              onClick={() => setMode('focus')}
              className={`px-2.5 py-1 text-[12px] font-medium rounded transition-colors duration-150 cursor-pointer whitespace-nowrap ${
                mode === 'focus'
                  ? 'bg-[#1C212C] text-[#ECEFF4]'
                  : 'text-[#70798C] hover:text-[#A0A8B8]'
              }`}
            >
              Focus time
            </button>
          </div>
        }
      />

      {mode === 'objectives' && !hasObjectiveData ? (
        <EmptyState
          title="No weekly objective activity yet"
          description="Schedule objectives with due dates or mark them complete to populate your 7-day chart."
        />
      ) : mode === 'focus' && !hasFocusData ? (
        <EmptyState
          title="No focus sessions recorded"
          description="Focus Studio sessions will appear here once recorded in PostgreSQL. No synthetic time is displayed."
        />
      ) : (
        <>
          <div className="mt-5 h-[228px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data} margin={{ top: 8, right: 6, left: -24, bottom: 0 }} barGap={4}>
                <CartesianGrid stroke="#232836" strokeDasharray="3 3" vertical={false} />
                <XAxis
                  dataKey="label"
                  axisLine={false}
                  tickLine={false}
                  tick={{ fill: '#70798C', fontSize: 12, fontFamily: 'JetBrains Mono, monospace' }}
                  dy={8}
                />
                <YAxis
                  axisLine={false}
                  tickLine={false}
                  allowDecimals={false}
                  domain={mode === 'objectives' ? [0, 'dataMax + 1'] : [0, 'auto']}
                  tick={{ fill: '#70798C', fontSize: 11.5, fontFamily: 'JetBrains Mono, monospace' }}
                  tickFormatter={(val: number) => (mode === 'focus' ? `${val}m` : String(val))}
                />
                <Tooltip
                  cursor={{ fill: 'rgba(255, 255, 255, 0.03)' }}
                  content={({ active, payload }) => {
                    if (!active || !payload || payload.length === 0) return null;
                    const point = payload[0].payload as WeeklyPerformancePointDto;
                    return (
                      <div className="rounded-md bg-[#171B24] border border-[#2F3647] px-3 py-2 text-[12px] shadow-lg">
                        <p className="font-medium text-[#ECEFF4]">
                          {formatReadableDate(point.date)}
                          {point.isToday ? ' (Today)' : ''}
                        </p>
                        {mode === 'objectives' ? (
                          <p className="mt-1 font-mono tabular-nums text-[#A0A8B8]">
                            {point.completed} completed / {point.planned} planned
                          </p>
                        ) : (
                          <p className="mt-1 font-mono tabular-nums text-[#A0A8B8]">
                            {formatMinutesToHours(point.focusMinutes)} focused
                          </p>
                        )}
                      </div>
                    );
                  }}
                />
                {mode === 'objectives' ? (
                  <>
                    <Bar
                      dataKey="planned"
                      name="Planned"
                      radius={[3, 3, 0, 0]}
                      maxBarSize={24}
                      fill="#2C3446"
                      isAnimationActive={false}
                    />
                    <Bar
                      dataKey="completed"
                      name="Completed"
                      radius={[3, 3, 0, 0]}
                      maxBarSize={24}
                      isAnimationActive={false}
                    >
                      {data.map((entry) => (
                        <Cell
                          key={entry.date}
                          fill={
                            entry.isToday
                              ? '#3B82F6'
                              : entry.completed === entry.planned && entry.planned > 0
                              ? '#34B37E'
                              : '#4E7CD6'
                          }
                        />
                      ))}
                    </Bar>
                  </>
                ) : (
                  <Bar
                    dataKey="focusMinutes"
                    name="Focus minutes"
                    radius={[3, 3, 0, 0]}
                    maxBarSize={32}
                    isAnimationActive={false}
                  >
                    {data.map((entry) => (
                      <Cell key={entry.date} fill={entry.isToday ? '#3B82F6' : '#4A6FA8'} />
                    ))}
                  </Bar>
                )}
              </BarChart>
            </ResponsiveContainer>
          </div>

          <div className="mt-4 pt-3 border-t border-[#232836] flex flex-wrap items-center gap-x-5 gap-y-2 text-[12px] text-[#70798C]">
            {mode === 'objectives' ? (
              <>
                <span className="inline-flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-[2px] bg-[#2C3446]" aria-hidden="true" />
                  Planned
                </span>
                <span className="inline-flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-[2px] bg-[#34B37E]" aria-hidden="true" />
                  100% completed
                </span>
                <span className="inline-flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-[2px] bg-[#3B82F6]" aria-hidden="true" />
                  Today
                </span>
              </>
            ) : (
              <span className="inline-flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-[2px] bg-[#3B82F6]" aria-hidden="true" />
                Completed deep-work minutes (highlights today)
              </span>
            )}
          </div>
        </>
      )}
    </section>
  );
}
