import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { X } from 'lucide-react';
import { Button } from '../ui/Primitives';
import type { Mission, NewObjectiveInput, Skill, TaskPriority } from '../../types/domain';

interface NewObjectiveModalProps {
  open: boolean;
  todayKey: string;
  skills: Skill[];
  missions: Mission[];
  onClose: () => void;
  onCreate: (input: NewObjectiveInput) => void;
}

const CATEGORIES = ['Algorithms', 'AI Engineering', 'Machine Learning', 'Architecture', 'Core CS', 'General'];

export function NewObjectiveModal({
  open,
  todayKey,
  skills,
  missions,
  onClose,
  onCreate,
}: NewObjectiveModalProps) {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState(CATEGORIES[0]);
  const [priority, setPriority] = useState<TaskPriority>('medium');
  const [estimatedMinutes, setEstimatedMinutes] = useState('45');
  const [deadline, setDeadline] = useState(todayKey);
  const [skillId, setSkillId] = useState(skills[0]?.id ?? '');
  const [missionId, setMissionId] = useState(missions[0]?.id ?? '');
  const [error, setError] = useState('');

  useEffect(() => {
    if (open) {
      setTitle('');
      setDescription('');
      setCategory(CATEGORIES[0]);
      setPriority('medium');
      setEstimatedMinutes('45');
      setDeadline(todayKey);
      setSkillId(skills[0]?.id ?? '');
      setMissionId(missions[0]?.id ?? '');
      setError('');
    }
  }, [open, todayKey, skills, missions]);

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
    const trimmed = title.trim();
    if (trimmed.length < 3) {
      setError('Enter an objective title of at least 3 characters.');
      return;
    }
    const mins = Number(estimatedMinutes);
    if (!Number.isFinite(mins) || mins < 10 || mins > 480) {
      setError('Estimated duration must be between 10 and 480 minutes.');
      return;
    }
    if (!deadline) {
      setError('Select a valid deadline date.');
      return;
    }

    onCreate({
      title: trimmed,
      description: description.trim(),
      category,
      priority,
      estimatedMinutes: Math.round(mins),
      deadline,
      skillId: skillId || undefined,
      missionId: missionId || undefined,
    });
    onClose();
  };

  return (
    <AnimatePresence>
      {open ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <motion.button
            type="button"
            aria-label="Close new objective dialog"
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
            aria-labelledby="new-objective-heading"
            initial={{ opacity: 0, scale: 0.97, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: 8 }}
            transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
            className="relative z-10 w-full max-w-[540px] max-h-[90vh] overflow-y-auto rounded-lg bg-[#12151C] border border-[#2F3647] shadow-2xl"
          >
            <div className="px-6 py-4 border-b border-[#232836] flex items-center justify-between gap-4">
              <div>
                <h2 id="new-objective-heading" className="text-[16px] font-semibold text-[#ECEFF4]">
                  New daily objective
                </h2>
                <p className="text-[12.5px] text-[#70798C] mt-0.5">
                  Link each objective to a skill and mission so progress stays measurable.
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close modal"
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

              <div>
                <label htmlFor="obj-title" className="block text-[12.5px] font-medium text-[#A0A8B8] mb-1.5">
                  Objective title
                </label>
                <input
                  id="obj-title"
                  type="text"
                  autoFocus
                  value={title}
                  onChange={(e) => {
                    setTitle(e.target.value);
                    if (error) setError('');
                  }}
                  placeholder="e.g., Implement Dijkstra shortest path template"
                  className="w-full rounded-md bg-[#0B0D11] border border-[#232836] px-3 py-2 text-[13.5px] text-[#ECEFF4] placeholder:text-[#566075] focus:border-[#3B82F6]"
                />
              </div>

              <div>
                <label htmlFor="obj-desc" className="block text-[12.5px] font-medium text-[#A0A8B8] mb-1.5">
                  Description (optional)
                </label>
                <textarea
                  id="obj-desc"
                  rows={2}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Define what completion looks like."
                  className="w-full rounded-md bg-[#0B0D11] border border-[#232836] px-3 py-2 text-[13.5px] text-[#ECEFF4] placeholder:text-[#566075] focus:border-[#3B82F6]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="obj-category" className="block text-[12.5px] font-medium text-[#A0A8B8] mb-1.5">
                    Category
                  </label>
                  <select
                    id="obj-category"
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="w-full rounded-md bg-[#0B0D11] border border-[#232836] px-3 py-2 text-[13.5px] text-[#ECEFF4] focus:border-[#3B82F6]"
                  >
                    {CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="obj-priority" className="block text-[12.5px] font-medium text-[#A0A8B8] mb-1.5">
                    Priority
                  </label>
                  <select
                    id="obj-priority"
                    value={priority}
                    onChange={(e) => setPriority(e.target.value as TaskPriority)}
                    className="w-full rounded-md bg-[#0B0D11] border border-[#232836] px-3 py-2 text-[13.5px] text-[#ECEFF4] focus:border-[#3B82F6]"
                  >
                    <option value="low">Low</option>
                    <option value="medium">Medium</option>
                    <option value="high">High</option>
                    <option value="critical">Critical</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="obj-duration" className="block text-[12.5px] font-medium text-[#A0A8B8] mb-1.5">
                    Estimated minutes
                  </label>
                  <input
                    id="obj-duration"
                    type="number"
                    min={10}
                    max={480}
                    value={estimatedMinutes}
                    onChange={(e) => setEstimatedMinutes(e.target.value)}
                    className="w-full rounded-md bg-[#0B0D11] border border-[#232836] px-3 py-2 text-[13.5px] font-mono tabular-nums text-[#ECEFF4] focus:border-[#3B82F6]"
                  />
                </div>

                <div>
                  <label htmlFor="obj-deadline" className="block text-[12.5px] font-medium text-[#A0A8B8] mb-1.5">
                    Deadline
                  </label>
                  <input
                    id="obj-deadline"
                    type="date"
                    value={deadline}
                    onChange={(e) => setDeadline(e.target.value)}
                    className="w-full rounded-md bg-[#0B0D11] border border-[#232836] px-3 py-2 text-[13.5px] font-mono tabular-nums text-[#ECEFF4] focus:border-[#3B82F6]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="obj-skill" className="block text-[12.5px] font-medium text-[#A0A8B8] mb-1.5">
                    Connected skill
                  </label>
                  <select
                    id="obj-skill"
                    value={skillId}
                    onChange={(e) => setSkillId(e.target.value)}
                    className="w-full rounded-md bg-[#0B0D11] border border-[#232836] px-3 py-2 text-[13.5px] text-[#ECEFF4] focus:border-[#3B82F6]"
                  >
                    <option value="">None (general)</option>
                    {skills.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="obj-mission" className="block text-[12.5px] font-medium text-[#A0A8B8] mb-1.5">
                    Connected mission
                  </label>
                  <select
                    id="obj-mission"
                    value={missionId}
                    onChange={(e) => setMissionId(e.target.value)}
                    className="w-full rounded-md bg-[#0B0D11] border border-[#232836] px-3 py-2 text-[13.5px] text-[#ECEFF4] focus:border-[#3B82F6]"
                  >
                    <option value="">Standalone objective</option>
                    {missions.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.title}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="pt-3 border-t border-[#232836] flex items-center justify-end gap-3">
                <Button variant="ghost" size="sm" onClick={onClose}>
                  Cancel
                </Button>
                <Button type="submit" variant="primary" size="sm">
                  Add objective
                </Button>
              </div>
            </form>
          </motion.div>
        </div>
      ) : null}
    </AnimatePresence>
  );
}
