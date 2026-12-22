# Phase 2B — Full Mission Control

## Overview
Phase 2B transforms **Mission Control** from a preview module into an authenticated, PostgreSQL-backed productivity management system for **Goals**, **Missions**, **Skills**, and **Objectives**.

- **Preserved intact:** Phase 1 `Command Center` (`localStorage` key `levelup.state.v1`) and Phase 2A authentication (`HttpOnly` server-managed session cookies with SHA-256 token digests + Firebase Bearer ID token verification).
- **No automatic migration:** Phase 1 `localStorage` data is intentionally untouched.
- **ORM & database:** Drizzle ORM with Cloud SQL for PostgreSQL (parameterized queries, no `DATABASE_URL`).

## Schema Updates (`src/db/schema.ts`)
Applied to live Cloud SQL for PostgreSQL via `cloudsql.UpdateSchema`:
- Unified work-item status enums (`goal_status`, `mission_status`, `objective_status`): `NOT_STARTED | IN_PROGRESS | COMPLETED | ON_HOLD | CANCELLED` (default `NOT_STARTED`).
- Added `goals.priority` (`priority` enum, default `'medium'`) with index `goals_user_priority_idx`.
- Added `missions.start_date` (`date`) and `missions.due_date` (`date`) with index `missions_user_due_date_idx`.
- Changed foreign-key delete behavior on `missions.goal_id` and `objectives.mission_id` to `RESTRICT` to enforce safe deletion rules at the database layer. `objectives.skill_id` remains `SET NULL`.

## Progress Calculation Formulas (`src/server/lib/progress.ts`)
- **Mission completion %**
  - Excludes `CANCELLED` objectives.
  - If ≥ 1 active objective: `Math.round((completed / active) * 100)`.
  - If 0 active objectives: `100` when mission status is `COMPLETED`, otherwise `0`.
- **Goal completion %**
  - Excludes `CANCELLED` missions.
  - If ≥ 1 active mission: rounded arithmetic mean of active missions' `completionPercent`.
  - If 0 active missions: `100` when goal status is `COMPLETED`, otherwise `0`.
- **Overdue objectives:** `dueDate < todayKey` AND status is neither `COMPLETED` nor `CANCELLED`.

## Safe Deletion Rules
- `DELETE /api/goals/:id` → `409 GOAL_HAS_MISSIONS` if any linked mission exists.
- `DELETE /api/missions/:id` → `409 MISSION_HAS_OBJECTIVES` if any linked objective exists.
- `DELETE /api/skills/:id` → transactionally sets `objectives.skill_id = NULL` and returns `{ deleted, id, unlinkedObjectives }`.
- `DELETE /api/objectives/:id` → transactionally unlinks `focus_sessions.objective_id = NULL` and deletes the objective.

## Completion Points (Idempotent & Transactional)
`POST /api/objectives/:id/complete` runs inside a PostgreSQL transaction:
- Marks the objective `COMPLETED` (preserving initial `completedAt`).
- Checks `point_transactions` for `(userId, 'task_complete', objectiveId)`.
- Only if absent, inserts a ledger row (`low: 20`, `medium: 25`, `high: 40`, `critical: 50`) and atomically increments `users.points_balance`.
- Reopening (`POST /api/objectives/:id/reopen`) and completing again will not double-award points.

## REST API Surface (All require authentication)
| Endpoint | Purpose |
|---|---|
| `GET /api/mission-control/summary` | Live PostgreSQL metrics, status/priority counts, overdue count, points balance, skill breakdown |
| `GET/POST /api/goals`, `GET/PATCH/DELETE /api/goals/:id` | Goal CRUD with search, status/priority filters, and sort |
| `GET/POST /api/missions`, `GET/PATCH/DELETE /api/missions/:id` | Mission CRUD with goal filter, date range validation, progress rollups |
| `GET/POST /api/skills`, `GET/PATCH/DELETE /api/skills/:id` | Skill CRUD with unique-per-user name check and safe objective unlinking |
| `GET/POST /api/objectives`, `GET/PATCH/DELETE /api/objectives/:id` | Objective CRUD with mission/skill filters, lineage resolution, notes, minutes |
| `POST /api/objectives/:id/complete` | Transactional completion with idempotent points award |
| `POST /api/objectives/:id/reopen` | Reopen completed objective to `NOT_STARTED` or `IN_PROGRESS` |

`requireAuth` is attached directly per route rather than globally on `/api`, so unknown `/api/*` paths continue returning `404 NOT_FOUND`.

## Security & Data Isolation
- Every query filters by authenticated `req.auth.userId`; client-supplied user IDs are never accepted.
- Foreign-key assignment (`goalId`, `missionId`, `skillId`) verifies ownership under `req.auth.userId` and returns `404` on foreign or missing IDs.
- Cookie-authenticated mutations require CSRF validation (`Origin` allowlist or `X-Requested-With: XMLHttpRequest`).
- No authentication tokens are stored in `localStorage`.

## Frontend Module (`src/components/mission-control/`)
- `AuthGate.tsx` — Email/password Sign In & Create Account + optional Google Sign-In.
- `MissionControl.tsx` — Summary metrics strip, tabs (`Objectives`, `Goals`, `Missions`, `Skills`), search/filter/sort toolbar, quick complete/reopen toggles, sign-out.
- `EntityModals.tsx` — Accessible create/edit dialogs with inline validation errors.
- `DetailDrawer.tsx` — Slide-over lineage inspector (`Goal → Mission → Skill → Objective`), computed progress bars, notes, and two-step delete confirmation surfacing `409` dependency conflicts.
