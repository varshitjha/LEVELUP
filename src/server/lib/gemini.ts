import { GoogleGenAI } from '@google/genai';
import { AppError } from '../middleware/error-handler.ts';
import {
  buildSanitizedAiPayload,
  type PlannerContext,
  type RawAiPlanOutput,
} from './study-planner.ts';

export type StudyPlanAiGenerator = (context: PlannerContext) => Promise<RawAiPlanOutput>;

const PLAN_JSON_SCHEMA = {
  type: 'object',
  properties: {
    summary: {
      type: 'string',
      description: 'Concise 1-2 sentence overview of how the study session prioritizes objectives and skills.',
    },
    items: {
      type: 'array',
      description: 'Ordered sequential study blocks (and optional break blocks only when includeBreaks is true).',
      items: {
        type: 'object',
        properties: {
          type: {
            type: 'string',
            enum: ['study', 'break'],
          },
          objectiveId: {
            type: 'string',
            description: 'Exact objectiveId copied from pendingObjectives when type is study. Omit or empty string for breaks.',
          },
          title: {
            type: 'string',
            description: 'Short label for break blocks.',
          },
          allocatedMinutes: {
            type: 'integer',
            description: 'Duration in whole minutes. Study: 5-240. Break: 5-60. Total sum must be <= availableMinutes.',
          },
          reason: {
            type: 'string',
            description: 'Brief explanation citing real priority, deadline, mission importance, or skill progress.',
          },
        },
        required: ['type', 'allocatedMinutes', 'reason'],
      },
    },
  },
  required: ['summary', 'items'],
} as const;

const SYSTEM_INSTRUCTION = [
  'You are the LEVELUP daily study planning engine.',
  'Create a realistic, sequential daily study plan strictly using the provided pendingObjectives JSON.',
  'Hard rules:',
  '1. Only use exact objectiveId values present in pendingObjectives. Never invent objectives, deadlines, or commitments.',
  '2. Never duplicate an objectiveId.',
  '3. The sum of allocatedMinutes across all items MUST be less than or equal to availableMinutes.',
  '4. Every allocatedMinutes value MUST be a positive integer (study: 5-240, break: 5-60).',
  '5. Include type="break" items ONLY when includeBreaks is true. When includeBreaks is false, return only type="study" items.',
  '6. Prioritize higher priorityScore objectives, overdue/upcoming real dueDate entries, critical/high missions, in-progress work, and skills needing attention (low progressPercent).',
  '7. Return concise, practical reasons in plain English grounded strictly in the provided data (do not mention internal field names like priorityScore or recentFocusMinutes7d).',
].join('\n');

export const DEFAULT_GEMINI_TIMEOUT_MS = 25_000;

class UpstreamTimeoutError extends Error {
  constructor(timeoutMs: number) {
    super(`Gemini request timed out after ${timeoutMs}ms.`);
    this.name = 'UpstreamTimeoutError';
  }
}

function isRetryableUpstreamError(err: unknown): boolean {
  if (err instanceof UpstreamTimeoutError) return false;
  if (!err || typeof err !== 'object') return false;
  const status = (err as { status?: unknown }).status;
  if (status === 429 || status === 500 || status === 502 || status === 503 || status === 504) {
    return true;
  }
  const message = err instanceof Error ? err.message.toLowerCase() : '';
  return (
    message.includes('econnreset') ||
    message.includes('etimedout') ||
    message.includes('fetch failed')
  );
}

async function withTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new UpstreamTimeoutError(timeoutMs)), timeoutMs);
      }),
    ]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

export interface GeminiGeneratorOptions {
  apiKeyProvider?: () => string | undefined;
  timeoutMs?: number;
  callModel?: (params: {
    apiKey: string;
    systemInstruction: string;
    input: string;
    schema: Record<string, unknown>;
  }) => Promise<{ output_text?: string }>;
}

async function defaultCallModel(params: {
  apiKey: string;
  systemInstruction: string;
  input: string;
  schema: Record<string, unknown>;
}): Promise<{ output_text?: string }> {
  const ai = new GoogleGenAI({
    apiKey: params.apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });

  return ai.interactions.create({
    model: 'gemini-helium',
    system_instruction: params.systemInstruction,
    input: params.input,
    store: false,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: params.schema,
    },
  });
}

export function createGeminiStudyPlanGenerator(
  options: GeminiGeneratorOptions = {}
): StudyPlanAiGenerator {
  const apiKeyProvider = options.apiKeyProvider ?? (() => process.env['GEMINI_API_KEY']);
  const timeoutMs = options.timeoutMs ?? DEFAULT_GEMINI_TIMEOUT_MS;
  const callModel = options.callModel ?? defaultCallModel;

  return async (context) => {
    const apiKey = apiKeyProvider()?.trim();
    if (!apiKey) {
      throw new AppError(
        503,
        'AI_NOT_CONFIGURED',
        'AI Study Planner is currently unavailable because GEMINI_API_KEY is not configured on the server.'
      );
    }

    const payload = buildSanitizedAiPayload(context);
    const input = `Build a daily study plan for this authenticated user's actual Mission Control data:\n${JSON.stringify(payload)}`;

    let outputText: string | undefined;
    let lastError: unknown;

    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        const interaction = await withTimeout(
          callModel({
            apiKey,
            systemInstruction: SYSTEM_INSTRUCTION,
            input,
            schema: PLAN_JSON_SCHEMA as unknown as Record<string, unknown>,
          }),
          timeoutMs
        );
        outputText = interaction.output_text;
        lastError = undefined;
        break;
      } catch (err) {
        lastError = err;
        if (attempt === 0 && isRetryableUpstreamError(err)) {
          await new Promise((resolve) => setTimeout(resolve, 450));
          continue;
        }
        break;
      }
    }

    if (lastError instanceof UpstreamTimeoutError) {
      throw new AppError(
        504,
        'AI_TIMEOUT',
        'The AI planning service took too long to respond. Please try again.'
      );
    }

    if (lastError !== undefined) {
      console.error('Gemini study plan generation failed:', {
        name: lastError instanceof Error ? lastError.name : 'UnknownError',
        status: (lastError as { status?: unknown })?.status,
      });
      throw new AppError(
        503,
        'AI_UNAVAILABLE',
        'The AI planning service is temporarily unavailable. Please try again in a moment.'
      );
    }

    if (!outputText || !outputText.trim()) {
      throw new AppError(
        502,
        'AI_INVALID_RESPONSE',
        'The AI planning service returned an empty response.'
      );
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(outputText);
    } catch {
      throw new AppError(
        502,
        'AI_INVALID_RESPONSE',
        'The AI planning service returned invalid JSON.'
      );
    }

    return parsed as RawAiPlanOutput;
  };
}

export const generateStudyPlanWithGemini: StudyPlanAiGenerator = createGeminiStudyPlanGenerator();
