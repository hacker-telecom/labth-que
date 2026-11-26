import type { Request } from 'express';

export interface AuthenticatedUser {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  roles: string[];
  /** Codes de permission (catalogue : modules/rbac/permissions.ts). */
  permissions: ReadonlySet<string>;
  teacherVerified: boolean;
  sessionId: string;
}

export type AuthenticatedRequest = Request & { auth?: AuthenticatedUser };
