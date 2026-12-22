import { Menu, Plus } from 'lucide-react';
import { Button } from '../ui/Primitives';
import { formatReadableDate } from '../../lib/metrics';
import { NAV_MODULES } from './navConfig';
import type { ModuleId } from '../../types/domain';

interface TopBarProps {
  activeModule: ModuleId;
  todayKey: string;
  showNewObjective?: boolean;
  onOpenMobileNav: () => void;
  onOpenNewObjective: () => void;
}

export function TopBar({
  activeModule,
  todayKey,
  showNewObjective = true,
  onOpenMobileNav,
  onOpenNewObjective,
}: TopBarProps) {
  const current = NAV_MODULES.find((m) => m.id === activeModule) ?? NAV_MODULES[0];

  return (
    <header className="sticky top-0 z-30 h-14 lg:h-16 bg-[#0B0D11]/95 backdrop-blur-sm border-b border-[#232836] flex items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
      {/* Left: mobile menu trigger + breadcrumb title */}
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={onOpenMobileNav}
          aria-label="Open navigation menu"
          className="lg:hidden p-2 -ml-2 text-[#A0A8B8] hover:text-[#ECEFF4] rounded-md hover:bg-[#171B24] cursor-pointer shrink-0 min-h-[40px] min-w-[40px] flex items-center justify-center"
        >
          <Menu className="w-5 h-5" />
        </button>
        <div className="flex items-center gap-2 text-[14px] min-w-0 whitespace-nowrap">
          <span className="hidden sm:inline text-[#70798C]">LEVELUP</span>
          <span className="hidden sm:inline text-[#464E60]" aria-hidden="true">/</span>
          <span className="font-display font-semibold text-[#ECEFF4] truncate">{current.label}</span>
        </div>
      </div>

      {/* Right: quiet current date + single primary action */}
      <div className="flex items-center gap-4 shrink-0">
        <span className="hidden sm:inline text-[12.5px] font-mono tabular-nums text-[#70798C] whitespace-nowrap">
          {formatReadableDate(todayKey)}
        </span>
        {showNewObjective ? (
          <Button
            variant="primary"
            size="sm"
            onClick={onOpenNewObjective}
            className="min-h-[36px]"
          >
            <Plus className="w-4 h-4" />
            <span>New objective</span>
          </Button>
        ) : null}
      </div>
    </header>
  );
}
