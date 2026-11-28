/** Mirrors the server's PublicUser (server/src/types/auth.ts). Never contains credentials. */
export interface AuthUser {
  id: string;
  email: string;
  username: string;
  firstName: string;
  lastName: string;
  createdAt: string;
}

/** Body of register, login and refresh responses. The refresh token is never in it: it lives in an HttpOnly cookie. */
export interface AuthSession {
  user: AuthUser;
  accessToken: string;
  expiresIn: number;
}

export interface LoginPayload {
  email: string;
  password: string;
  remember: boolean;
}

export interface RegisterPayload {
  firstName: string;
  lastName: string;
  email: string;
  password: string;
}
