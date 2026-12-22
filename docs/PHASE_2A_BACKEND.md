# LEVELUP — Phase 2A Backend Foundation, Database & Authentication

**Date:** 2026-12-18  
**Runtime:** Node.js + Express 5 + TypeScript (`strict: true`, `tsx server.ts`)  
**Database:** Cloud SQL for PostgreSQL (Developer edition, `asia-southeast1`)  
**ORM:** Drizzle ORM (`drizzle-orm/pg-core` + `pg.Pool` Object Method)  
*Note: Cloud SQL in AI Studio standardizes on PostgreSQL with Drizzle ORM instead of Prisma.*

---

## 1. Architecture Overview

Phase 2A extends the Phase 1 React SPA without deleting or modifying any existing dashboard component. The frontend continues functioning identically via `localStorage` (`levelup.state.v1`) while the new Express backend runs on the same port (`3000`) serving `/api/*` alongside Vite dev middleware (or static `dist/` in production).

```text
/
├── server.ts                            # Express entry point (/api/* + Vite dev / dist prod)
├── .env.example                         # Safe environment variable placeholders (SQL_*, CORS)
├── src/
│   ├── db/
│   │   ├── schema.ts                    # PostgreSQL Drizzle schema (9 tables, 5 enums, 12 FKs, 18 indexes)
│   │   ├── drizzle.config.ts            # Drizzle Kit config (SQL_ADMIN_*, ssl: false)
│   │   └── index.ts                     # Lazy pg.Pool Object Method (never DATABASE_URL)
│   ├── lib/
│   │   └── firebase.ts                  # Client Firebase Auth helper (memory-only ID tokens)
│   └── server/
│       ├── app.ts                       # Injectable Express app factory (Supertest-friendly)
│       ├── config/
│       │   ├── env.ts                   # Explicit CORS allowlist, cookie & rate-limit settings
│       │   └── openapi.ts               # OpenAPI 3.1 document
│       ├── controllers/                 # Thin HTTP handlers (health, auth)
│       ├── lib/                         # firebase-admin, Argon2id password, SHA-256 session tokens
│       ├── middleware/                  # auth, csrf, error-handler, rate-limit, validate (Zod)
│       ├── repositories/                # Parameterized Drizzle queries + two-layer error handling
│       ├── routes/                      # /api/health, /api/auth/*, /api/openapi.json, /api/docs
│       ├── schemas/                     # Zod validation schemas
│       ├── services/                    # Pure auth business logic
│       ├── types/                       # Envelope, PublicUser, AuthenticatedRequest types
│       └── utils/                       # Cookie serializer/parser, JSON response helpers
└── tests/
    └── backend/
        ├── password-session.test.ts     # Argon2id, SHA-256, cookie parsing, Zod tests
        └── auth.api.test.ts             # Supertest API, CSRF, CORS, rate-limit, Firebase & session tests
```

---

## 2. Database Schema (PostgreSQL — Verified Live)

Applied via `drizzle-kit push` and confirmed against `information_schema.columns`:

| Table | Key Columns & Constraints | Foreign Keys / Cascade |
|---|---|---|
| `users` | `id` (uuid PK), `firebase_uid` (unique nullable), `name`, `email` (unique), `password_hash` (nullable Argon2id), `track`, `points_balance`, timestamps | — |
| `sessions` | `id` (uuid PK), `token_hash` (unique SHA-256 hex), `user_id`, `expires_at`, `created_at` | `user_id → users.id` (`ON DELETE CASCADE`) |
| `goals` | `id`, `user_id`, `title`, `description`, `status` enum, `target_date`, timestamps | `user_id → users.id` (`ON DELETE CASCADE`) |
| `missions` | `id`, `user_id`, `goal_id`, `title`, `description`, `status` enum, `priority` enum, timestamps | `user_id` (`CASCADE`), `goal_id` (`SET NULL`) |
| `skills` | `id`, `user_id`, `name`, `category`, `description`, timestamps; unique `(user_id, name)` | `user_id` (`CASCADE`) |
| `objectives` | `id`, `user_id`, `mission_id`, `skill_id`, `title`, `description`, `status`, `priority`, `estimated_minutes`, `actual_minutes`, `due_date`, `notes`, `completed_at`, timestamps | `user_id` (`CASCADE`), `mission_id` (`SET NULL`), `skill_id` (`SET NULL`) |
| `focus_sessions` | `id`, `user_id`, `objective_id`, `duration_minutes`, `started_at`, `completed_at` | `user_id` (`CASCADE`), `objective_id` (`SET NULL`) |
| `achievements` | `id`, `user_id`, `achievement_type`, `unlocked_at`; unique `(user_id, achievement_type)` | `user_id` (`CASCADE`) |
| `point_transactions` | `id`, `user_id`, `amount`, `transaction_type` enum, `source_id`, `description`, `created_at` | `user_id` (`CASCADE`) |

---

## 3. Authentication & Security Design (Actual Implementation)

- **Dual-compatible verification (`requireAuth` middleware):**
  1. `Authorization: Bearer <firebaseIdToken>` verified cryptographically via `firebase-admin` (`projectId` loaded via static JSON import of `firebase-applet-config.json`), atomically upserting the user in `users` by `firebase_uid`.
  2. Server-managed opaque session cookie (`levelup_session`), matched against `sessions.token_hash` (SHA-256 hex digest) with strict `expires_at > now` validation.
- **Password hashing:** `@node-rs/argon2` using **Argon2id** (`memoryCost: 19456`, `timeCost: 2`, `parallelism: 1`, `outputLen: 32`) with unique random salts per user. Unknown-email logins execute a dummy Argon2id check to reduce timing differences.
- **Session cookie attributes:** `HttpOnly; Secure; SameSite=None; Partitioned; Path=/; Max-Age=<ttl>` emitted directly via `Set-Cookie`. Raw tokens are never written to `localStorage` and never stored plaintext in PostgreSQL.
- **Session fixation prevention:** Logging in while holding an old session cookie deletes the prior session server-side before issuing a new 256-bit random token.
- **Logout:** Deletes the server-side session row and clears the cookie with `Max-Age=0`.
- **CSRF protection:** Cookie-authenticated mutations (`POST`, `PUT`, `PATCH`, `DELETE`) verify `Origin` against the explicit allowlist or request host (`X-Forwarded-Host` / `Host`), or require `X-Requested-With` when `Origin` is absent. Bearer-token requests bypass cookie CSRF checks.
- **CORS:** Explicit allowlist (`CORS_ALLOWED_ORIGINS`), `credentials: true`, never wildcard `*`.
- **Rate limiting:** Bounded in-memory sliding-window limiter keyed by client IP + normalized email on `/api/auth/login` and `/api/auth/register`. *(Limitation: in-memory limiter resets on server restart and is single-instance; use Redis/shared store when scaling horizontally.)*
- **Error isolation:** Repository methods catch raw database errors, log internally, and throw sanitized errors preserving `{ cause }`. Express error middleware never leaks stack traces or SQL details.

---

## 4. API Endpoints & Documentation

| Method | Endpoint | Auth | Purpose |
|---|---|---|---|
| `GET` | `/api/health` | Public | Health check (no eager DB probe) |
| `GET` | `/api/openapi.json` | Public | OpenAPI 3.1 JSON specification |
| `GET` | `/api/docs` | Public | Zero-external-script API reference page |
| `POST` | `/api/auth/register` | Public | Register account (Argon2id + session cookie) |
| `POST` | `/api/auth/login` | Public | Verify credentials + rotate session cookie |
| `POST` | `/api/auth/logout` | Cookie/CSRF | Invalidate server-side session & clear cookie |
| `GET` | `/api/auth/me` | Required | Return current user's public profile |

---

## 5. Phase 1 → Phase 2 Migration Strategy

- Phase 1 `localStorage` (`levelup.state.v1`) remains untouched for immediate demo/offline usability.
- In Phase 2B (Mission Control API + UI integration), add authenticated CRUD routes (`/api/goals`, `/api/missions`, `/api/skills`, `/api/objectives`) using `req.auth.userId` exclusively for ownership scoping, plus an explicit one-time client import dialog (`POST /api/import/phase1`) that validates `levelup.state.v1` with Zod and inserts records inside a PostgreSQL transaction.
