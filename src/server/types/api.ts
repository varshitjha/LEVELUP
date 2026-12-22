import type { Request } from 'express';

export interface PublicUser {
  id: string;
  name: string;
  email: string;
  track: string;
  pointsBalance: number;
  createdAt: string;
  updatedAt: string;
}

export interface ApiSuccessResponse<T> {
  success: true;
  data: T;
  requestId?: string;
}

export interface ApiErrorDetail {
  field?: string;
  message: string;
}

export interface ApiErrorResponse {
  success: false;
  error: {
    code: string;
    message: string;
    details?: ApiErrorDetail[];
  };
  requestId?: string;
}

export type AuthMethod = 'session_cookie' | 'firebase_bearer';

export interface AuthContext {
  userId: string;
  authMethod: AuthMethod;
  sessionId?: string;
  firebaseUid?: string;
}

export interface AuthenticatedRequest extends Request {
  auth?: AuthContext;
  requestId?: string;
}
