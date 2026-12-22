# LEVELUP — Phase 1 Architecture

**Audit Date:** 2026-12-18  
**Runtime:** Client-side React 19 + TypeScript 7 SPA bundled by Vite 8  
**Persistence:** Browser `localStorage` (`levelup.state.v1`)

---

## 1. Directory & File Structure

```text
/
├── bun.lock
├── index.html                           # Entry HTML + Google Fonts (Manrope, DM Sans, JetBrains Mono)
├── metadata.json                        # App metadata (LEVELUP)
├── package.json                         # Dependencies and npm scripts
├── tsconfig.json                        # Strict TypeScript configuration (src, vite.config.ts)
├── vite.config.ts                       # Vite + React + Tailwind v4 configuration (port 3000)
└── src/
    ├── vite-env.d.ts                    # Vite client & CSS module type declarations
    ├── main.tsx                         # React DOM root mount
    ├── index.css                        # Tailwind v4 @import + @theme design tokens
    ├── App.tsx                          # Root shell, active module state, modals, reactive todayKey
    ├── types/
    │   └── domain.ts                    # Shared TypeScript interfaces for 12 domain entities
    ├── lib/
    │   ├── metrics.ts                   # Pure calculation & date/lineage engine
    │   └── metrics.test.ts              # 11 node:test unit tests for metrics/lineage/achievements
    ├── data/
    │   ├── seed.ts                      # Deterministic relative-date seed dataset
    │   ├── store.ts                     # localStorage load/save/reset, runtime validator, mutations
    │   └── store.test.ts                # 6 node:test unit tests for validator, seed, delete, points
    └── components/
        ├── ui/
        │   └── Primitives.tsx           # Button, SectionHeader, ProgressBar, PriorityLabel, EmptyState
        ├── layout/
        │   ├── navConfig.ts             # 8-module navigation registry (phase labels + preview specs)
        │   ├── Sidebar.tsx              # Desktop sticky 248px rail + mobile slide-over drawer
        │   └── TopBar.tsx               # Compact 3-zone header (menu trigger, breadcrumb, date, CTA)
        ├── command/
        │   ├── CommandCenter.tsx        # Main dashboard composition + expandable achievements
        │   ├── MetricStrip.tsx          # 4-column KPI strip derived from live records
        │   ├── TodayObjectivesPanel.tsx # Filterable objective list (All / Pending / Completed)
        │   ├── WeeklyPerformanceChart.tsx # Recharts BarChart with Objectives / Focus time tabs
        │   ├── ObjectiveDrawer.tsx      # Slide-over lineage drawer (notes, actual mins, delete)
        │   └── NewObjectiveModal.tsx    # Validated daily objective creation modal
        ├── modules/
        │   └── PhasePreview.tsx         # Honest preview views for Phases 2–6 with live counts
        └── modals/
            └── PreferencesModal.tsx     # Validated display name, targets, reminders, reset modal
```

Total audited project source/config files: **27** (22 under `src/`, 5 at root).

---

## 2. Frontend Architecture & State Flow

- **State Ownership:** `src/App.tsx` owns the single `LevelUpState` object initialized lazily from `loadState()` and persisted automatically via `useEffect(() => saveState(state), [state])`.
- **Unidirectional Updates:** All domain state mutations route through pure functions in `src/data/store.ts` (`toggleTaskCompletion`, `addDailyObjective`, `updateTaskDetails`, `deleteTask`, `resetState`), each returning a new immutable state object with recomputed achievements where relevant.
- **Derived Metrics Engine:** `src/lib/metrics.ts` contains side-effect-free functions consumed directly by dashboard components and unit tests (`computeTodayProgress`, `computeStreakDays`, `computeWeeklyPerformance`, `computeWeeklyFocusSummary`, `computeMissionProgress`, `computeSkillCompletion`, `computeAverageSkillCompletion`, `computeUpcomingDeadlines`, `computeGoalChain`, `transitionTaskStatus`, `evaluateAchievements`).
- **Midnight Clock Synchronization:** `App.tsx` tracks `todayKey` in React state and refreshes it on `window` `focus` and `document` `visibilitychange` events so sessions left open across midnight remain date-accurate.

---

## 3. Navigation & Routing

- **State-based module switcher:** Navigation uses React state (`activeModule: ModuleId`) driven by the single registry in `src/components/layout/navConfig.ts`.
- **8 Registered Modules:**
  - `Command Center` — Live (Phase 1)
  - `Mission Control` — Preview (Phase 2)
  - `Skill Engine` — Preview (Phase 3)
  - `Performance` — Preview (Phase 4)
  - `Achievements` — Preview (Phase 4)
  - `Focus Studio` — Preview (Phase 5)
  - `Rewards` — Preview (Phase 5)
  - `AI Planner` — Preview (Phase 6)
- **Note:** URL routing (e.g., React Router / History API) is intentionally not yet installed in Phase 1; browser back/forward navigation and deep-linked module URLs are deferred to Phase 2.

---

## 4. Data Model (`src/types/domain.ts`)

12 typed domain entities stored inside `LevelUpState` (`version: 1`):

1. `UserProfile` (with nested `UserPreferences`)
2. `Goal`
3. `Skill` (weighted evidence: 45% exercises, 30% assessments, 25% projects)
4. `SkillPrerequisite`
5. `Mission`
6. `Milestone`
7. `Task` (links optionally to `skillId`, `missionId`, and `goalId`)
8. `FocusSession` (links optionally to `taskId`)
9. `Achievement`
10. `Reward`
11. `PointTransaction` (immutable ledger reconciled with `user.pointsBalance`)
12. `ActivityLog` (source of truth for `computeStreakDays`)

---

## 5. LocalStorage Implementation & Validation

- **Key:** `levelup.state.v1`
- **Read Guard:** `isValidState(value)` validates schema version (`1`), `user` primitive fields (including finite `pointsBalance`), `user.preferences` primitive fields, and presence of all 11 entity arrays before accepting cached data.
- **Corruption Recovery:** Malformed JSON or partial objects trigger automatic fallback to `buildSeedState(todayKey)` and overwrite the invalid entry cleanly.
- **Write Safety:** `saveState` wraps `localStorage.setItem` in `try/catch` to avoid crashing in restricted or quota-exhausted browser environments.
- **Referential Cleanup:** `deleteTask` unlinks `focusSessions.taskId` (`undefined`) rather than leaving dangling task IDs or deleting historical focus logs.
- **Idempotent Rewards:** `toggleTaskCompletion` checks `pointTransactions` for an existing `(sourceType: 'task-complete', sourceId: task.id)` entry before awarding points, preventing duplicate point farming across reopen/re-complete cycles.

---

## 6. Design System & Theme

- **Palette:** Dark graphite base (`#0B0D11` canvas, `#12151C` surface, `#232836` hairlines), electric blue primary accent (`#3B82F6`), muted green success state (`#34B37E`), neutral/warm semantic indicators (`#D99B3D` due today, `#E57373` overdue).
- **Typography:** `Manrope` (display/KPI figures), `DM Sans` (body/UI), `JetBrains Mono` (tabular timestamps, durations, numeric IDs/targets).
- **Styling:** Tailwind CSS v4 (`@import "tailwindcss";` + `@theme` tokens in `src/index.css`) with zero separate component CSS files.
- **Accessibility:** Semantic `<main>`, `<nav>`, `<region>`, `<tablist>`/`<tab>`, `role="dialog"`, `role="alert"` inline validation banners, `aria-label` on checkboxes/icon controls, `Escape` key dismissal on modals/drawers, and `tabular-nums` alignment.

---

## 7. Dependencies (`package.json`)

| Package | Version | Role | Notes |
|---|---|---|---|
| `react` / `react-dom` | `^19.3.1` | UI runtime | Current |
| `framer-motion` | `^15.0.3` | Modal/drawer transitions | Contributes to main JS bundle size |
| `lucide-react` | `^1.94.0` | Iconography | Tree-shaken |
| `recharts` | `^3.11.3` | Weekly bar chart | Major contributor to bundle size |
| `tailwindcss` / `@tailwindcss/vite` | `^4.3.5` | Styling | Build plugin misplaced in `dependencies` |
| `@vitejs/plugin-react` | `^6.3.1` | React Vite plugin | Misplaced in `dependencies` |
| `vite` | `^8.3.0` | Bundler / dev server | Misplaced in `dependencies` |
| `@types/react` / `@types/react-dom` | `^19.3.x` | TypeScript types | Misplaced in `dependencies` |
| `@google/genai` | `^2.4.0` | Reserved for Phase 6 | Currently unused in Phase 1 |
| `typescript` | `^7.0.2` | Type-checking (`devDependencies`) | Clean under `strict: true` |
| `@types/node` | `^22.14.0` | Node types (`devDependencies`) | Used by tests & `vite.config.ts` |

No duplicate components or unused source files exist inside `src/`.
