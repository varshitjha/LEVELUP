import {
  Activity,
  Award,
  CheckSquare,
  Compass,
  Gift,
  LayoutGrid,
  Network,
  Sparkles,
  Timer,
  type LucideIcon,
} from 'lucide-react';
import type { ModuleId } from '../../types/domain';

export interface NavModuleItem {
  id: ModuleId;
  label: string;
  icon: LucideIcon;
  phase: number;
  ready: boolean;
  summary: string;
  capabilities: string[];
  dataLinks: string[];
}

export const NAV_MODULES: NavModuleItem[] = [
  {
    id: 'command-center',
    label: 'Command Center',
    icon: LayoutGrid,
    phase: 1,
    ready: true,
    summary: 'Personalized real-time overview derived directly from your authenticated Mission Control records in PostgreSQL.',
    capabilities: [
      'Live daily completion, consistency streak, weekly focus, and skill progression',
      'Today’s objectives with instant PostgreSQL completion and reopen sync',
      'Active missions, upcoming deadlines, recent activity, and achievement progress',
      'Zero seeded or fabricated metrics — every number reflects your account records',
    ],
    dataLinks: ['User', 'Goal', 'Mission', 'Skill', 'Objective', 'FocusSession', 'Achievement', 'PointTransaction'],
  },
  {
    id: 'mission-control',
    label: 'Mission Control',
    icon: CheckSquare,
    phase: 2,
    ready: true,
    summary: 'Full goal, mission, skill, and objective management console backed by PostgreSQL, Drizzle ORM, and authenticated user sessions.',
    capabilities: [
      'Create, edit, complete, reopen, and safely delete goals, missions, skills, and objectives',
      'Live search, multi-facet filtering, and priority/deadline sorting',
      'Server-computed progress rollups and idempotent completion points',
      'Persistent PostgreSQL + Drizzle ORM backend with strict user isolation',
    ],
    dataLinks: ['User', 'Goal', 'Mission', 'Skill', 'Objective', 'PointTransaction'],
  },
  {
    id: 'skill-engine',
    label: 'Skill Engine',
    icon: Network,
    phase: 3,
    ready: true,
    summary: 'Manage your skills and monitor development strictly from linked Mission Control objectives in PostgreSQL.',
    capabilities: [
      'Create, edit, search, filter, and safely delete skills',
      'Live progress calculated from completed linked objectives',
      'Excludes cancelled objectives; displays Not enough data when unlinked',
      'Real-time sync with Mission Control and Command Center',
    ],
    dataLinks: ['Skill', 'Objective', 'Mission'],
  },
  {
    id: 'performance',
    label: 'Performance',
    icon: Activity,
    phase: 4,
    ready: true,
    summary: 'Minimalist analytics view reporting actual progress, productivity trends, skill completion, and activity history from PostgreSQL.',
    capabilities: [
      'Overall objective and mission completion summary with consistency streak',
      'Daily (7d/14d/30d), weekly (4 rolling weeks), and cumulative completion charts',
      'Skill analytics reusing shared objective-based progress calculations',
      'Chronological activity history for objectives, missions, and skills',
    ],
    dataLinks: ['Objective', 'Mission', 'Skill', 'FocusSession'],
  },
  {
    id: 'achievements',
    label: 'Achievements',
    icon: Award,
    phase: 6,
    ready: true,
    summary: 'Persistent milestones unlocked automatically from genuine progress across objectives, missions, skills, and focus sessions.',
    capabilities: [
      'Automatic unlocking backed by transactional PostgreSQL persistence',
      'Duplicate prevention and single-award milestone points',
      'Live progress tracking across Objectives, Missions, Skills, and Focus',
      'Chronological unlock history synchronized with Command Center',
    ],
    dataLinks: ['Achievement', 'Objective', 'Mission', 'Skill', 'FocusSession', 'PointTransaction'],
  },
  {
    id: 'focus-studio',
    label: 'Focus Studio',
    icon: Timer,
    phase: 5,
    ready: true,
    summary: 'Minimalist focus timer linked to your objectives and skills, persisted in PostgreSQL.',
    capabilities: [
      'Start, pause, resume, and end sessions with accurate elapsed time',
      'Safe browser refresh recovery scoped to the authenticated user',
      'Optional objective and skill association without auto-completing objectives',
      'Real-time sync with Command Center and Performance Intelligence',
    ],
    dataLinks: ['FocusSession', 'Objective', 'Skill'],
  },
  {
    id: 'rewards',
    label: 'Rewards',
    icon: Gift,
    phase: 5,
    ready: false,
    summary: 'Personal incentive ledger backed by transaction-safe points earned through meaningful completions.',
    capabilities: [
      'Create custom rewards with configurable point thresholds',
      'Idempotent point transactions preventing duplicate rewards',
      'Atomic balance verification before every redemption',
      'Full transaction history ledger for earned and redeemed points',
    ],
    dataLinks: ['Reward', 'PointTransaction', 'User'],
  },
  {
    id: 'ai-planner',
    label: 'AI Planner',
    icon: Sparkles,
    phase: 7,
    ready: true,
    summary: 'AI-powered daily study planner built directly from your pending objectives, missions, skills, and focus history.',
    capabilities: [
      'Generates realistic daily schedules from real pending Mission Control objectives',
      'Balances priorities, deadlines, mission importance, and skills needing attention',
      'Validates time budgets and prevents invented commitments or duplicate blocks',
      'Requires explicit approval — checking off plan blocks never auto-completes objectives',
    ],
    dataLinks: ['Objective', 'Mission', 'Skill', 'FocusSession', 'StudyPlan'],
  },
];

export const PHASE_OVERVIEW_ICON = Compass;
