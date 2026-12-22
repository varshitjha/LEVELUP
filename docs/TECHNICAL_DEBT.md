# LEVELUP — Technical Debt Register

**Audit Date:** 2026-12-18

---

## High Priority (Address Before or At Start of Phase 2)

| ID | Area | Issue | Impact | Recommended Remediation |
|---|---|---|---|---|
| TD-01 | Persistence & Security | Data lives strictly in browser `localStorage` (`levelup.state.v1`) with no server backend or authentication. | No cross-device sync, no multi-user isolation, and `localStorage` is unsuitable for auth tokens or sensitive PII. | Build Express API + database layer in Phase 2 with server-verified sessions (HttpOnly cookies or short-lived memory tokens) and ownership checks. |
| TD-02 | Resilience | No React `ErrorBoundary` wraps `<App />`. | An unexpected render exception inside any widget could blank the entire screen instead of showing a fallback recovery panel. | Add a top-level `ErrorBoundary` with a clean reload/reset fallback UI. |
| TD-03 | Routing | Navigation uses in-memory `useState<ModuleId>` instead of URL routes. | Users cannot deep-link to a module, refresh on a non-default tab, or use browser Back/Forward navigation. | Introduce URL routing (e.g., React Router) when implementing full Phase 2 Mission Control pages. |

---

## Medium Priority

| ID | Area | Issue | Impact | Recommended Remediation |
|---|---|---|---|---|
| TD-04 | Performance / Bundle Size | Single production JS chunk `dist/assets/index-*.js` is **1,141.56 kB** raw (**337.37 kB** gzip), triggering Vite's `> 500 kB` chunk warning. | Slower initial parse/load on low-end mobile devices as Phase 2–6 modules are added. | Code-split modules and Recharts via `React.lazy()` + `Suspense` or Rolldown/Vite `codeSplitting` config. |
| TD-05 | Domain Semantics | `computeStreakDays` counts distinct dates with `task-completed` or `focus-completed` entries in `activityLogs`; reopening a task appends `task-reopened` without removing the historical `task-completed` log. | Completing and immediately reopening a single task on an otherwise inactive day still preserves that day in the streak. | Decide explicit streak policy in Phase 2/4 (e.g., reconcile `task-reopened` against net completed tasks for that day). |
| TD-06 | Feature Depth | `ObjectiveDrawer` allows editing `notes` and `actualMinutes` only (not title, description, category, priority, deadline, or linked skill/mission). No task search or custom sort controls exist in Phase 1. | Users must delete and recreate an objective to change its title or links. | Implement full CRUD editing, search, multi-facet filtering, and sort controls in Phase 2 Mission Control. |
| TD-07 | Packaging Metadata | `package.json` still has `"name": "esg-data-dashboard"`, unused `@google/genai` (`^2.4.0`), and build/type packages (`@tailwindcss/vite`, `@vitejs/plugin-react`, `vite`, `@types/react`, `@types/react-dom`) in `dependencies` instead of `devDependencies`. | Confusing package metadata and slightly misleading dependency classification. | Clean up `"name"` and move build-only/type packages into `devDependencies` (keep `@google/genai` if Phase 6 AI Planner uses it server-side). |

---

## Low Priority

| ID | Area | Issue | Impact | Recommended Remediation |
|---|---|---|---|---|
| TD-08 | ID Generation | `addDailyObjective` in `src/data/store.ts` builds activity log IDs using `act-${Date.now()}-add` without a random suffix or `crypto.randomUUID()`. | Theoretical collision if two objectives are created in the same millisecond programmatically. | Standardize all client-side IDs on `crypto.randomUUID()` (and server-generated ObjectIds/UUIDs in Phase 2). |
| TD-09 | Schema Validation Scope | `isValidState()` verifies top-level shape, `user`, `user.preferences`, and all 11 array types, but does not deeply validate every nested item field inside those arrays. | Hand-edited malformed array items inside `localStorage` could still cause unexpected downstream values. | Introduce `zod` schemas shared between client API responses and server request validation in Phase 2. |
| TD-10 | Focus Studio Gap | Interactive Pomodoro timer & live session logger are preview-only in Phase 1. | `Focus view` is `PARTIALLY WORKING` (weekly focus chart works, live timer absent). | Deliver in Phase 5 per roadmap. |
| TD-11 | Cross-Browser QA | Automated browser tests ran in headless Chromium only. | Minor rendering differences in Safari/Firefox (e.g., `<input type="date">` styling) remain unverified. | Run a quick manual/Playwright matrix across WebKit and Firefox prior to public release. |
| TD-12 | Lint Tooling | `npm run lint` executes `tsc --noEmit` only (no ESLint config). | React hooks dependency rules (such as the intentional `eslint-disable-next-line` in `ObjectiveDrawer.tsx`) are not enforced automatically. | Add ESLint with `eslint-plugin-react-hooks` in Phase 2 when splitting into frontend/backend packages. |
