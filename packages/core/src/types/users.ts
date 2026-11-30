/** A person who has signed in. The id is Basebox's. */
export interface User {
  id: string;
  /** Lowercased. */
  email: string;
  name: string | null;
  createdAt: number;
  updatedAt: number;
}

/** What Basebox says about a session, reduced to what the mailer needs. */
export interface VerifiedUser {
  id: string;
  email: string;
  name?: string | null;
}

/** A session Basebox confirmed, kept by the hash of its id until it expires. */
export interface Session {
  /** SHA-256 of the session id, in hex. The id itself is never stored. */
  tokenHash: string;
  userId: string;
  checkedAt: number;
  expiresAt: number;
}
