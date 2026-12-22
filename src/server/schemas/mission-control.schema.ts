import { z } from 'zod';

export const WORK_STATUSES = [
  'NOT_STARTED',
  'IN_PROGRESS',
  'COMPLETED',
  'ON_HOLD',
  'CANCELLED',
] as const;

export const PRIORITIES = ['low', 'medium', 'high', 'critical'] as const;

export const SKILL_CATEGORIES = [
  'Programming',
  'Data Structures',
  'Artificial Intelligence',
  'Machine Learning',
  'Mathematics',
  'Backend Development',
  'Frontend Development',
  'Database Engineering',
  'System Design',
  'Communication',
  'Custom',
] as const;

const dateStringSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD date format.');

const nullableDateSchema = z.union([dateStringSchema, z.null()]).optional();
const nullableUuidSchema = z.union([z.string().uuid('Must be a valid UUID.'), z.null()]).optional();

export const uuidParamSchema = z.object({
  id: z.string().uuid('Resource ID must be a valid UUID.'),
});

// ---------------------------------------------------------------------------
// Goals
// ---------------------------------------------------------------------------

export const createGoalSchema = z.object({
  title: z.string().trim().min(2, 'Title must be at least 2 characters.').max(140),
  description: z.string().trim().max(2000).optional(),
  status: z.enum(WORK_STATUSES).optional(),
  priority: z.enum(PRIORITIES).optional(),
  targetDate: nullableDateSchema,
});

export const updateGoalSchema = createGoalSchema.partial().refine(
  (obj) => Object.keys(obj).length > 0,
  'Provide at least one field to update.'
);

export const goalQuerySchema = z.object({
  search: z.string().trim().max(120).optional(),
  status: z.enum(WORK_STATUSES).optional(),
  priority: z.enum(PRIORITIES).optional(),
  sort: z.enum(['priority', 'createdAt', 'targetDate']).optional(),
  order: z.enum(['asc', 'desc']).optional(),
});

// ---------------------------------------------------------------------------
// Missions
// ---------------------------------------------------------------------------

const missionBaseSchema = z.object({
  title: z.string().trim().min(2, 'Title must be at least 2 characters.').max(140),
  description: z.string().trim().max(2000).optional(),
  goalId: nullableUuidSchema,
  status: z.enum(WORK_STATUSES).optional(),
  priority: z.enum(PRIORITIES).optional(),
  startDate: nullableDateSchema,
  dueDate: nullableDateSchema,
});

export const createMissionSchema = missionBaseSchema.refine(
  (data) => !(data.startDate && data.dueDate && data.dueDate < data.startDate),
  { message: 'Due date cannot be earlier than start date.', path: ['dueDate'] }
);

export const updateMissionSchema = missionBaseSchema
  .partial()
  .refine((obj) => Object.keys(obj).length > 0, 'Provide at least one field to update.')
  .refine(
    (data) => !(data.startDate && data.dueDate && data.dueDate < data.startDate),
    { message: 'Due date cannot be earlier than start date.', path: ['dueDate'] }
  );

export const missionQuerySchema = z.object({
  search: z.string().trim().max(120).optional(),
  status: z.enum(WORK_STATUSES).optional(),
  priority: z.enum(PRIORITIES).optional(),
  goalId: z.string().uuid().optional(),
  sort: z.enum(['priority', 'createdAt', 'dueDate']).optional(),
  order: z.enum(['asc', 'desc']).optional(),
});

// ---------------------------------------------------------------------------
// Skills
// ---------------------------------------------------------------------------

export const createSkillSchema = z.object({
  name: z.string().trim().min(2, 'Skill name must be at least 2 characters.').max(100),
  category: z.string().trim().min(2, 'Category is required.').max(60),
  description: z.string().trim().max(1500).optional(),
});

export const updateSkillSchema = createSkillSchema
  .partial()
  .refine((obj) => Object.keys(obj).length > 0, 'Provide at least one field to update.');

export const skillQuerySchema = z.object({
  search: z.string().trim().max(120).optional(),
  category: z.string().trim().max(60).optional(),
  sort: z.enum(['name', 'category', 'createdAt']).optional(),
  order: z.enum(['asc', 'desc']).optional(),
});

// ---------------------------------------------------------------------------
// Objectives
// ---------------------------------------------------------------------------

export const createObjectiveSchema = z.object({
  title: z.string().trim().min(2, 'Title must be at least 2 characters.').max(160),
  description: z.string().trim().max(2500).optional(),
  missionId: nullableUuidSchema,
  skillId: nullableUuidSchema,
  status: z.enum(WORK_STATUSES).optional(),
  priority: z.enum(PRIORITIES).optional(),
  estimatedMinutes: z.number().int().min(5).max(960).optional(),
  actualMinutes: z.number().int().min(0).max(1440).optional(),
  dueDate: nullableDateSchema,
  notes: z.string().trim().max(4000).optional(),
});

export const updateObjectiveSchema = createObjectiveSchema
  .partial()
  .refine((obj) => Object.keys(obj).length > 0, 'Provide at least one field to update.');

export const reopenObjectiveSchema = z.object({
  status: z.enum(['NOT_STARTED', 'IN_PROGRESS']).optional(),
});

export const objectiveQuerySchema = z.object({
  search: z.string().trim().max(120).optional(),
  status: z.enum(WORK_STATUSES).optional(),
  priority: z.enum(PRIORITIES).optional(),
  missionId: z.string().uuid().optional(),
  skillId: z.string().uuid().optional(),
  sort: z.enum(['priority', 'createdAt', 'dueDate']).optional(),
  order: z.enum(['asc', 'desc']).optional(),
});

export type CreateGoalInput = z.infer<typeof createGoalSchema>;
export type UpdateGoalInput = z.infer<typeof updateGoalSchema>;
export type GoalQuery = z.infer<typeof goalQuerySchema>;

export type CreateMissionInput = z.infer<typeof createMissionSchema>;
export type UpdateMissionInput = z.infer<typeof updateMissionSchema>;
export type MissionQuery = z.infer<typeof missionQuerySchema>;

export type CreateSkillInput = z.infer<typeof createSkillSchema>;
export type UpdateSkillInput = z.infer<typeof updateSkillSchema>;
export type SkillQuery = z.infer<typeof skillQuerySchema>;

export type CreateObjectiveInput = z.infer<typeof createObjectiveSchema>;
export type UpdateObjectiveInput = z.infer<typeof updateObjectiveSchema>;
export type ObjectiveQuery = z.infer<typeof objectiveQuerySchema>;
