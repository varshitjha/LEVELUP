import { ArrowLeft, CheckCircle2 } from 'lucide-react';
import { Button, SectionHeader } from '../ui/Primitives';
import type { NavModuleItem } from '../layout/navConfig';
import type { DashboardOverviewDto } from '../command/types';

interface PhasePreviewProps {
  module: NavModuleItem;
  overview: DashboardOverviewDto | null;
  onBackToCommandCenter: () => void;
}

export function PhasePreview({ module, overview, onBackToCommandCenter }: PhasePreviewProps) {
  const Icon = module.icon;

  // Authentic entity counts from PostgreSQL overview (0 when signed out or none exist)
  const entityCounts: Record<string, number> = {
    User: overview ? 1 : 0,
    Goal: overview?.summary.totalGoals ?? 0,
    Mission: overview?.summary.totalMissions ?? 0,
    Skill: overview?.summary.activeSkills ?? 0,
    Objective: overview?.summary.totalObjectives ?? 0,
    Task: overview?.summary.totalObjectives ?? 0,
    FocusSession: overview?.weeklyFocus.sessionCount ?? 0,
    Achievement: overview?.achievements.filter((a) => a.unlocked).length ?? 0,
    PointTransaction: overview ? (overview.summary.totalPoints > 0 ? 1 : 0) : 0,
    ActivityLog: overview?.recentActivity.length ?? 0,
  };

  return (
    <div className="max-w-4xl space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3.5">
          <div className="w-10 h-10 rounded-md bg-[#12151C] border border-[#232836] flex items-center justify-center shrink-0">
            <Icon className="w-5 h-5 text-[#60A5FA]" />
          </div>
          <div>
            <p className="text-[12.5px] font-mono text-[#70798C]">
              Scheduled for Phase {module.phase}
            </p>
            <h1 className="text-[24px] font-display font-semibold tracking-[-0.02em] text-[#ECEFF4] leading-tight mt-0.5">
              {module.label}
            </h1>
          </div>
        </div>
        <Button variant="secondary" size="sm" onClick={onBackToCommandCenter}>
          <ArrowLeft className="w-4 h-4" />
          <span>Back to Command Center</span>
        </Button>
      </div>

      <p className="text-[14.5px] text-[#A0A8B8] leading-relaxed max-w-2xl">
        {module.summary}
      </p>

      <div className="grid grid-cols-1 md:grid-cols-12 gap-6">
        <section className="md:col-span-7 rounded-lg bg-[#12151C] border border-[#232836] p-5">
          <SectionHeader
            title="Planned capabilities"
            meta="Connects directly to your PostgreSQL account records"
          />
          <ul className="mt-4 space-y-3">
            {module.capabilities.map((cap) => (
              <li key={cap} className="flex items-start gap-2.5 text-[13.5px] text-[#A0A8B8] leading-relaxed">
                <CheckCircle2 className="w-4 h-4 text-[#3B82F6] shrink-0 mt-0.5" />
                <span>{cap}</span>
              </li>
            ))}
          </ul>
        </section>

        <section className="md:col-span-5 rounded-lg bg-[#12151C] border border-[#232836] p-5">
          <SectionHeader
            title="Connected entities"
            meta="Live record counts from your account"
          />
          <ul className="mt-2 divide-y divide-[#232836]">
            {module.dataLinks.map((entity) => {
              const count = entityCounts[entity] ?? 0;
              return (
                <li key={entity} className="py-2.5 flex items-center justify-between text-[13px]">
                  <span className="text-[#ECEFF4] font-medium">{entity}</span>
                  <span className="font-mono tabular-nums text-[#70798C]">
                    {count} {count === 1 ? 'record' : 'records'}
                  </span>
                </li>
              );
            })}
          </ul>
        </section>
      </div>

      <div className="rounded-lg bg-[#12151C] border border-[#232836] px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <p className="text-[13px] text-[#A0A8B8]">
          This workspace stays intentionally un-mocked until Phase {module.phase} is implemented.
        </p>
        <Button variant="primary" size="sm" onClick={onBackToCommandCenter}>
          Return to live dashboard
        </Button>
      </div>
    </div>
  );
}
