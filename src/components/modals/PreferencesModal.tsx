import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { X } from 'lucide-react';
import { Button } from '../ui/Primitives';
import type { DashboardUiPreferences } from '../command/types';

interface PreferencesModalProps {
  open: boolean;
  userName: string | null;
  userEmail: string | null;
  preferences: DashboardUiPreferences;
  onClose: () => void;
  onSave: (next: DashboardUiPreferences) => void;
}

export function PreferencesModal({
  open,
  userName,
  userEmail,
  preferences,
  onClose,
  onSave,
}: PreferencesModalProps) {
  const [dailyObj, setDailyObj] = useState(String(preferences.dailyObjectiveTarget));
  const [weeklyFocus, setWeeklyFocus] = useState(String(preferences.weeklyFocusTargetHours));
  const [notifications, setNotifications] = useState(preferences.notificationsEnabled);
  const [error, setError] = useState('');

  useEffect(() => {
    if (open) {
      setDailyObj(String(preferences.dailyObjectiveTarget));
      setWeeklyFocus(String(preferences.weeklyFocusTargetHours));
      setNotifications(preferences.notificationsEnabled);
      setError('');
    }
  }, [open, preferences]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const dailyNum = Number(dailyObj);
    const weeklyNum = Number(weeklyFocus);

    if (!Number.isFinite(dailyNum) || dailyNum < 1 || dailyNum > 20) {
      setError('Daily objective target must be between 1 and 20.');
      return;
    }
    if (!Number.isFinite(weeklyNum) || weeklyNum < 1 || weeklyNum > 80) {
      setError('Weekly focus target must be between 1 and 80 hours.');
      return;
    }

    onSave({
      dailyObjectiveTarget: Math.round(dailyNum),
      weeklyFocusTargetHours: Math.round(weeklyNum),
      notificationsEnabled: notifications,
    });
    onClose();
  };

  return (
    <AnimatePresence>
      {open ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <motion.button
            type="button"
            aria-label="Close preferences dialog"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            onClick={onClose}
            className="fixed inset-0 bg-black/65 cursor-pointer"
          />
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-labelledby="preferences-heading"
            initial={{ opacity: 0, scale: 0.97, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: 8 }}
            transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
            className="relative z-10 w-full max-w-[460px] rounded-lg bg-[#12151C] border border-[#2F3647] shadow-2xl"
          >
            <div className="px-6 py-4 border-b border-[#232836] flex items-center justify-between gap-4">
              <h2 id="preferences-heading" className="text-[16px] font-semibold text-[#ECEFF4]">
                Workspace preferences
              </h2>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close preferences"
                className="p-1.5 -mr-1.5 rounded-md text-[#A0A8B8] hover:text-[#ECEFF4] hover:bg-[#1C212C] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmit} noValidate className="p-6 space-y-4">
              {error ? (
                <div
                  role="alert"
                  className="rounded-md bg-[#DC6262]/12 border border-[#DC6262]/30 px-3.5 py-2.5 text-[13px] text-[#F08A8A]"
                >
                  {error}
                </div>
              ) : null}

              {userName ? (
                <div className="px-3.5 py-2.5 rounded-md bg-[#0B0D11] border border-[#232836]">
                  <p className="text-[13px] font-medium text-[#ECEFF4]">{userName}</p>
                  {userEmail ? (
                    <p className="text-[12px] text-[#70798C] mt-0.5">{userEmail}</p>
                  ) : null}
                </div>
              ) : null}

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label htmlFor="pref-daily" className="block text-[12.5px] font-medium text-[#A0A8B8] mb-1.5">
                    Daily objective target
                  </label>
                  <input
                    id="pref-daily"
                    type="number"
                    min={1}
                    max={20}
                    value={dailyObj}
                    onChange={(e) => setDailyObj(e.target.value)}
                    className="w-full rounded-md bg-[#0B0D11] border border-[#232836] px-3 py-2 text-[13.5px] font-mono tabular-nums text-[#ECEFF4] focus:border-[#3B82F6]"
                  />
                </div>
                <div>
                  <label htmlFor="pref-weekly" className="block text-[12.5px] font-medium text-[#A0A8B8] mb-1.5">
                    Weekly focus target (hrs)
                  </label>
                  <input
                    id="pref-weekly"
                    type="number"
                    min={1}
                    max={80}
                    value={weeklyFocus}
                    onChange={(e) => setWeeklyFocus(e.target.value)}
                    className="w-full rounded-md bg-[#0B0D11] border border-[#232836] px-3 py-2 text-[13.5px] font-mono tabular-nums text-[#ECEFF4] focus:border-[#3B82F6]"
                  />
                </div>
              </div>

              <label className="flex items-center gap-2.5 text-[13px] text-[#A0A8B8] cursor-pointer pt-1">
                <input
                  type="checkbox"
                  checked={notifications}
                  onChange={(e) => setNotifications(e.target.checked)}
                  className="w-4 h-4 rounded accent-[#3B82F6]"
                />
                Enable deadline and streak reminders
              </label>

              <p className="text-[11.5px] text-[#70798C]">
                Targets are stored locally as display preferences. Account data lives in PostgreSQL.
              </p>

              <div className="pt-4 border-t border-[#232836] flex items-center justify-end gap-2">
                <Button variant="ghost" size="sm" onClick={onClose}>
                  Cancel
                </Button>
                <Button type="submit" variant="primary" size="sm">
                  Save
                </Button>
              </div>
            </form>
          </motion.div>
        </div>
      ) : null}
    </AnimatePresence>
  );
}
