import type { UserDocument } from './modules/auth/user.model.ts';

export interface Context {
  /** The logged-in user. Its shopId is the only shop a request may touch. */
  user: UserDocument | null;
  jwtSecret: string;
}
