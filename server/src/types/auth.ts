/** Shapes that cross the API boundary for authentication. None of them can carry a password or token hash. */

export interface PublicUser {
  id: string;
  email: string;
  username: string;
  firstName: string;
  lastName: string;
  createdAt: string;
}

/** Body of a successful register / login / refresh response. The refresh token travels only in an HttpOnly cookie. */
export interface AuthSessionBody {
  user: PublicUser;
  accessToken: string;
  /** Access-token lifetime in seconds. */
  expiresIn: number;
}

/** Attached to the request by requireAuth. */
export interface AuthContext {
  userId: string;
}
