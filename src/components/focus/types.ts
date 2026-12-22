export interface FocusSessionDto {
  id: string;
  objectiveId: string | null;
  objectiveTitle: string | null;
  skillId: string | null;
  skillName: string | null;
  durationMinutes: number;
  startedAt: string;
  completedAt: string | null;
}

export interface SaveFocusSessionInput {
  id: string;
  objectiveId: string | null;
  skillId: string | null;
  startedAt: string;
  completedAt: string;
  durationMinutes: number;
}
