import { relations } from 'drizzle-orm';
import {
  boolean,
  date,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';

// ---------------------------------------------------------------------------
// Enums
// ---------------------------------------------------------------------------

export const goalStatusEnum = pgEnum('goal_status', [
  'NOT_STARTED',
  'IN_PROGRESS',
  'COMPLETED',
  'ON_HOLD',
  'CANCELLED',
]);
export const missionStatusEnum = pgEnum('mission_status', [
  'NOT_STARTED',
  'IN_PROGRESS',
  'COMPLETED',
  'ON_HOLD',
  'CANCELLED',
]);
export const objectiveStatusEnum = pgEnum('objective_status', [
  'NOT_STARTED',
  'IN_PROGRESS',
  'COMPLETED',
  'ON_HOLD',
  'CANCELLED',
]);
export const priorityEnum = pgEnum('priority', ['low', 'medium', 'high', 'critical']);
export const pointTransactionTypeEnum = pgEnum('point_transaction_type', [
  'task_complete',
  'milestone_complete',
  'focus_complete',
  'reward_redeem',
  'adjustment',
]);
export const studyPlanStatusEnum = pgEnum('study_plan_status', ['DRAFT', 'ACCEPTED']);

export interface StudyPlanItemRecord {
  id: string;
  objectiveId: string | null;
  title: string;
  missionTitle: string | null;
  skillId: string | null;
  skillName: string | null;
  priority: 'low' | 'medium' | 'high' | 'critical' | null;
  startTime: string;
  endTime: string;
  allocatedMinutes: number;
  type: 'study' | 'break';
  reason: string;
  completed: boolean;
}

export interface StudyPlanSkillFocusRecord {
  skillId: string;
  skillName: string;
  category: string;
  progressPercent: number | null;
  pendingObjectives: number;
  totalObjectives: number;
  reason: string;
}

// ---------------------------------------------------------------------------
// Core Auth & User Tables
// ---------------------------------------------------------------------------

export const users = pgTable(
  'users',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    firebaseUid: text('firebase_uid').unique(),
    name: text('name').notNull(),
    email: text('email').notNull().unique(),
    passwordHash: text('password_hash'),
    track: text('track').notNull().default('SDE & AI Engineering'),
    pointsBalance: integer('points_balance').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('users_email_idx').on(table.email),
    uniqueIndex('users_firebase_uid_idx').on(table.firebaseUid),
  ]
);

export const sessions = pgTable(
  'sessions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    // SHA-256 hex digest of the raw opaque session token sent in the HttpOnly cookie
    tokenHash: text('token_hash').notNull().unique(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('sessions_user_id_idx').on(table.userId),
    index('sessions_expires_at_idx').on(table.expiresAt),
  ]
);

// ---------------------------------------------------------------------------
// Personal Growth Domain Tables
// ---------------------------------------------------------------------------

export const goals = pgTable(
  'goals',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    description: text('description').notNull().default(''),
    status: goalStatusEnum('status').notNull().default('NOT_STARTED'),
    priority: priorityEnum('priority').notNull().default('medium'),
    targetDate: date('target_date'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('goals_user_status_idx').on(table.userId, table.status),
    index('goals_user_priority_idx').on(table.userId, table.priority),
  ]
);

export const missions = pgTable(
  'missions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    goalId: uuid('goal_id').references(() => goals.id, { onDelete: 'restrict' }),
    title: text('title').notNull(),
    description: text('description').notNull().default(''),
    status: missionStatusEnum('status').notNull().default('NOT_STARTED'),
    priority: priorityEnum('priority').notNull().default('medium'),
    startDate: date('start_date'),
    dueDate: date('due_date'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('missions_user_status_idx').on(table.userId, table.status),
    index('missions_user_due_date_idx').on(table.userId, table.dueDate),
    index('missions_goal_id_idx').on(table.goalId),
  ]
);

export const skills = pgTable(
  'skills',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    category: text('category').notNull(),
    description: text('description').notNull().default(''),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('skills_user_name_idx').on(table.userId, table.name),
    index('skills_user_category_idx').on(table.userId, table.category),
  ]
);

export const objectives = pgTable(
  'objectives',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    missionId: uuid('mission_id').references(() => missions.id, { onDelete: 'restrict' }),
    skillId: uuid('skill_id').references(() => skills.id, { onDelete: 'set null' }),
    title: text('title').notNull(),
    description: text('description').notNull().default(''),
    status: objectiveStatusEnum('status').notNull().default('NOT_STARTED'),
    priority: priorityEnum('priority').notNull().default('medium'),
    estimatedMinutes: integer('estimated_minutes').notNull().default(30),
    actualMinutes: integer('actual_minutes').notNull().default(0),
    dueDate: date('due_date'),
    notes: text('notes').notNull().default(''),
    completedAt: timestamp('completed_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('objectives_user_status_idx').on(table.userId, table.status),
    index('objectives_user_due_date_idx').on(table.userId, table.dueDate),
    index('objectives_mission_id_idx').on(table.missionId),
    index('objectives_skill_id_idx').on(table.skillId),
  ]
);

export const focusSessions = pgTable(
  'focus_sessions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    objectiveId: uuid('objective_id').references(() => objectives.id, { onDelete: 'set null' }),
    skillId: uuid('skill_id').references(() => skills.id, { onDelete: 'set null' }),
    durationMinutes: integer('duration_minutes').notNull(),
    startedAt: timestamp('started_at', { withTimezone: true }).notNull(),
    completedAt: timestamp('completed_at', { withTimezone: true }),
  },
  (table) => [
    index('focus_sessions_user_started_idx').on(table.userId, table.startedAt),
    index('focus_sessions_objective_id_idx').on(table.objectiveId),
    index('focus_sessions_skill_id_idx').on(table.skillId),
  ]
);

export const achievements = pgTable(
  'achievements',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    achievementType: text('achievement_type').notNull(),
    unlockedAt: timestamp('unlocked_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('achievements_user_type_idx').on(table.userId, table.achievementType),
  ]
);

export const pointTransactions = pgTable(
  'point_transactions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    amount: integer('amount').notNull(),
    transactionType: pointTransactionTypeEnum('transaction_type').notNull(),
    sourceId: text('source_id'),
    description: text('description').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('point_transactions_user_created_idx').on(table.userId, table.createdAt),
    index('point_transactions_user_source_idx').on(
      table.userId,
      table.transactionType,
      table.sourceId
    ),
  ]
);

export const studyPlans = pgTable(
  'study_plans',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    planDate: date('plan_date').notNull(),
    status: studyPlanStatusEnum('status').notNull().default('DRAFT'),
    startTime: text('start_time').notNull(),
    availableMinutes: integer('available_minutes').notNull(),
    includeBreaks: boolean('include_breaks').notNull().default(false),
    summary: text('summary').notNull().default(''),
    items: jsonb('items').$type<StudyPlanItemRecord[]>().notNull(),
    skillFocus: jsonb('skill_focus').$type<StudyPlanSkillFocusRecord[]>().notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
    acceptedAt: timestamp('accepted_at', { withTimezone: true }),
  },
  (table) => [
    uniqueIndex('study_plans_user_date_idx').on(table.userId, table.planDate),
    index('study_plans_user_created_idx').on(table.userId, table.createdAt),
  ]
);

// ---------------------------------------------------------------------------
// Relations
// ---------------------------------------------------------------------------

export const usersRelations = relations(users, ({ many }) => ({
  sessions: many(sessions),
  goals: many(goals),
  missions: many(missions),
  skills: many(skills),
  objectives: many(objectives),
  focusSessions: many(focusSessions),
  achievements: many(achievements),
  pointTransactions: many(pointTransactions),
  studyPlans: many(studyPlans),
}));

export const sessionsRelations = relations(sessions, ({ one }) => ({
  user: one(users, { fields: [sessions.userId], references: [users.id] }),
}));

export const goalsRelations = relations(goals, ({ one, many }) => ({
  user: one(users, { fields: [goals.userId], references: [users.id] }),
  missions: many(missions),
}));

export const missionsRelations = relations(missions, ({ one, many }) => ({
  user: one(users, { fields: [missions.userId], references: [users.id] }),
  goal: one(goals, { fields: [missions.goalId], references: [goals.id] }),
  objectives: many(objectives),
}));

export const skillsRelations = relations(skills, ({ one, many }) => ({
  user: one(users, { fields: [skills.userId], references: [users.id] }),
  objectives: many(objectives),
  focusSessions: many(focusSessions),
}));

export const objectivesRelations = relations(objectives, ({ one, many }) => ({
  user: one(users, { fields: [objectives.userId], references: [users.id] }),
  mission: one(missions, { fields: [objectives.missionId], references: [missions.id] }),
  skill: one(skills, { fields: [objectives.skillId], references: [skills.id] }),
  focusSessions: many(focusSessions),
}));

export const focusSessionsRelations = relations(focusSessions, ({ one }) => ({
  user: one(users, { fields: [focusSessions.userId], references: [users.id] }),
  objective: one(objectives, { fields: [focusSessions.objectiveId], references: [objectives.id] }),
  skill: one(skills, { fields: [focusSessions.skillId], references: [skills.id] }),
}));

export const achievementsRelations = relations(achievements, ({ one }) => ({
  user: one(users, { fields: [achievements.userId], references: [users.id] }),
}));

export const pointTransactionsRelations = relations(pointTransactions, ({ one }) => ({
  user: one(users, { fields: [pointTransactions.userId], references: [users.id] }),
}));

export const studyPlansRelations = relations(studyPlans, ({ one }) => ({
  user: one(users, { fields: [studyPlans.userId], references: [users.id] }),
}));
