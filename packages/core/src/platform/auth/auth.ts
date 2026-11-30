import { createHash } from "node:crypto";
import { Basebox } from "@moureau/basebox";
import type { User, VerifiedUser } from "../../types";
import type { Db } from "../db";

/** How long a validated session is trusted before Basebox is asked again. */
export const SESSION_TTL_SECONDS = 300;

/** Turns a Basebox session id into the person it belongs to, or null. */
export type VerifySession = (sessionId: string) => Promise<VerifiedUser | null>;

/** SHA-256 of a session id, in hex. The id itself is never stored. */
export function hashSession(sessionId: string): string {
  return createHash("sha256").update(sessionId).digest("hex");
}

/** The Bearer token in a request, or null. */
export function bearerToken(request: Request): string | null {
  const header = request.headers.get("authorization")?.trim();
  if (!header) return null;
  const token = header.match(/^Bearer\s+(.+)$/i)?.[1]?.trim();
  return token || null;
}

/** A verifier that asks Basebox: `auth.check`, then `user.profile`. */
export function baseboxVerifier({
  publicKey,
  baseUrl,
}: {
  publicKey: string;
  baseUrl?: string | null;
}): VerifySession {
  const basebox = new Basebox({ publicKey, ...(baseUrl ? { baseUrl } : {}) });
  return async (sessionId) => {
    try {
      const client = basebox.client({ sessionId });
      const { error } = await client.auth.check();
      if (error) return null;
      const { data, error: profileError } = await client.user.profile();
      if (profileError || !data) return null;
      const user = data.user;
      if (!user?.email) return null;
      return {
        id: user.id,
        email: user.email,
        name: data.profile?.name ?? null,
      };
    } catch {
      return null;
    }
  };
}

/** Resolves a session id to a user, and says who may use the dashboard. */
export class Auth {
  private readonly db: Db;
  private readonly verify: VerifySession;
  private readonly allowedEmails: string[];
  private readonly ttlSeconds: number;
  private readonly now: () => number;

  constructor({
    db,
    verify,
    allowedEmails,
    ttlSeconds,
    now,
  }: {
    db: Db;
    verify: VerifySession;
    /** Emails allowed to sign in. Empty means nobody. */
    allowedEmails: string[];
    /** Defaults to SESSION_TTL_SECONDS. */
    ttlSeconds?: number;
    /** The clock, in unix seconds. Defaults to the real one. */
    now?: () => number;
  }) {
    this.db = db;
    this.verify = verify;
    this.allowedEmails = allowedEmails.map((email) => email.trim().toLowerCase()).filter(Boolean);
    this.ttlSeconds = ttlSeconds ?? SESSION_TTL_SECONDS;
    this.now = now ?? (() => Math.floor(Date.now() / 1000));
  }

  /** Whether this user may use the dashboard. */
  isAllowed(user: Pick<User, "email">): boolean {
    if (this.allowedEmails.length === 0) return false;
    return this.allowedEmails.includes(user.email.trim().toLowerCase());
  }

  /** The user a session id belongs to, or null. */
  async resolve(sessionId: string): Promise<User | null> {
    if (!sessionId.trim()) return null;

    const tokenHash = hashSession(sessionId);
    const now = this.now();
    const cached = this.db.sessions.get(tokenHash);
    if (cached && cached.expiresAt > now) {
      const user = this.db.users.get(cached.userId);
      if (user) return user;
    }

    const verified = await this.verify(sessionId);
    if (!verified || !verified.email?.trim()) {
      this.db.sessions.delete(tokenHash);
      return null;
    }

    const user = this.db.users.upsert(verified);
    this.db.sessions.put({
      tokenHash,
      userId: user.id,
      checkedAt: now,
      expiresAt: now + this.ttlSeconds,
    });
    return user;
  }

  /** The user behind a request's bearer token, or null. */
  async userFromRequest(request: Request): Promise<User | null> {
    const token = bearerToken(request);
    return token ? this.resolve(token) : null;
  }

  /** Drops this request's session from the cache, for sign out. */
  forget(request: Request): void {
    const token = bearerToken(request);
    if (token) this.db.sessions.delete(hashSession(token));
  }
}
