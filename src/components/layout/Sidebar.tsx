import { AnimatePresence, motion } from 'framer-motion';
import { Settings, X } from 'lucide-react';
import { NAV_MODULES } from './navConfig';
import type { ModuleId } from '../../types/domain';

interface SidebarUser {
  name: string;
  track: string;
}

interface SidebarProps {
  activeModule: ModuleId;
  onSelectModule: (id: ModuleId) => void;
  user: SidebarUser | null;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  onOpenPreferences: () => void;
}

function SidebarContent({
  activeModule,
  onSelectModule,
  user,
  onCloseMobile,
  onOpenPreferences,
}: Omit<SidebarProps, 'mobileOpen'>) {
  const handleSelect = (id: ModuleId) => {
    onSelectModule(id);
    onCloseMobile();
  };

  const primaryModules = NAV_MODULES.slice(0, 5);
  const toolModules = NAV_MODULES.slice(5);

  return (
    <div className="flex h-full flex-col bg-[#12151C] border-r border-[#232836]">
      {/* Brand zone — single wordmark */}
      <div className="flex h-16 items-center justify-between px-5 border-b border-[#232836] shrink-0">
        <button
          type="button"
          onClick={() => handleSelect('command-center')}
          className="font-display text-[17px] font-bold tracking-[0.06em] text-[#ECEFF4] whitespace-nowrap cursor-pointer hover:text-white transition-colors"
        >
          LEVELUP
        </button>
        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="Close navigation menu"
          className="lg:hidden p-1.5 -mr-1.5 text-[#A0A8B8] hover:text-[#ECEFF4] rounded-md hover:bg-[#1C212C] cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Navigation groups */}
      <nav aria-label="Primary workspace navigation" className="flex-1 overflow-y-auto px-3 py-5 space-y-6">
        <div>
          <p className="px-3 mb-2 text-[11.5px] font-medium text-[#70798C]">Workspace</p>
          <ul className="space-y-0.5">
            {primaryModules.map((item) => {
              const Icon = item.icon;
              const isActive = activeModule === item.id;
              return (
                <li key={item.id}>
                  <button
                    type="button"
                    onClick={() => handleSelect(item.id)}
                    aria-current={isActive ? 'page' : undefined}
                    className={`w-full flex items-center justify-between gap-2.5 px-3 py-2 rounded-md text-[13.5px] transition-colors duration-150 cursor-pointer whitespace-nowrap min-h-[38px] ${
                      isActive
                        ? 'bg-[#3B82F6]/12 text-[#ECEFF4] font-medium'
                        : 'text-[#A0A8B8] hover:text-[#ECEFF4] hover:bg-[#171B24]'
                    }`}
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <Icon
                        className={`w-4 h-4 shrink-0 ${
                          isActive ? 'text-[#60A5FA]' : 'text-[#70798C]'
                        }`}
                      />
                      <span className="truncate">{item.label}</span>
                    </span>
                    {!item.ready ? (
                      <span className="text-[11px] font-mono tabular-nums text-[#5D6679] shrink-0">
                        P{item.phase}
                      </span>
                    ) : null}
                  </button>
                </li>
              );
            })}
          </ul>
        </div>

        <div>
          <p className="px-3 mb-2 text-[11.5px] font-medium text-[#70798C]">Tools</p>
          <ul className="space-y-0.5">
            {toolModules.map((item) => {
              const Icon = item.icon;
              const isActive = activeModule === item.id;
              return (
                <li key={item.id}>
                  <button
                    type="button"
                    onClick={() => handleSelect(item.id)}
                    aria-current={isActive ? 'page' : undefined}
                    className={`w-full flex items-center justify-between gap-2.5 px-3 py-2 rounded-md text-[13.5px] transition-colors duration-150 cursor-pointer whitespace-nowrap min-h-[38px] ${
                      isActive
                        ? 'bg-[#3B82F6]/12 text-[#ECEFF4] font-medium'
                        : 'text-[#A0A8B8] hover:text-[#ECEFF4] hover:bg-[#171B24]'
                    }`}
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <Icon
                        className={`w-4 h-4 shrink-0 ${
                          isActive ? 'text-[#60A5FA]' : 'text-[#70798C]'
                        }`}
                      />
                      <span className="truncate">{item.label}</span>
                    </span>
                    {!item.ready ? (
                      <span className="text-[11px] font-mono tabular-nums text-[#5D6679] shrink-0">
                        P{item.phase}
                      </span>
                    ) : null}
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      </nav>

      {/* Bottom account & preferences */}
      <div className="border-t border-[#232836] p-3 shrink-0">
        <button
          type="button"
          onClick={() => {
            onCloseMobile();
            onOpenPreferences();
          }}
          className="w-full flex items-center justify-between gap-3 px-2.5 py-2 rounded-md hover:bg-[#171B24] transition-colors duration-150 text-left cursor-pointer"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-md bg-[#1C212C] border border-[#2F3647] flex items-center justify-center text-[12px] font-semibold text-[#ECEFF4] shrink-0">
              {user
                ? user.name
                    .split(' ')
                    .map((part) => part[0])
                    .join('')
                    .slice(0, 2)
                    .toUpperCase()
                : 'LU'}
            </div>
            <div className="min-w-0">
              <p className="text-[13px] font-medium text-[#ECEFF4] truncate leading-tight">
                {user ? user.name : 'Not signed in'}
              </p>
              <p className="text-[11.5px] text-[#70798C] truncate leading-tight mt-0.5">
                {user ? user.track : 'Sign in to sync data'}
              </p>
            </div>
          </div>
          <Settings className="w-4 h-4 text-[#70798C] shrink-0" />
        </button>
      </div>
    </div>
  );
}

export function Sidebar(props: SidebarProps) {
  return (
    <>
      {/* Desktop persistent sidebar */}
      <aside className="hidden lg:block w-[248px] shrink-0 sticky top-0 h-screen">
        <SidebarContent {...props} />
      </aside>

      {/* Mobile slide-over drawer */}
      <AnimatePresence>
        {props.mobileOpen ? (
          <div className="fixed inset-0 z-50 lg:hidden flex">
            <motion.button
              type="button"
              aria-label="Dismiss navigation overlay"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.16 }}
              onClick={props.onCloseMobile}
              className="fixed inset-0 bg-black/65 cursor-pointer"
            />
            <motion.aside
              initial={{ x: -260 }}
              animate={{ x: 0 }}
              exit={{ x: -260 }}
              transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
              className="relative z-10 w-[260px] max-w-[85vw] h-full"
            >
              <SidebarContent {...props} />
            </motion.aside>
          </div>
        ) : null}
      </AnimatePresence>
    </>
  );
}
