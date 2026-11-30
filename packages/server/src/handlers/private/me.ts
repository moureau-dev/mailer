import { Elysia } from "elysia";
import type { SessionContext } from "../../middlewares";

/** The signed-in person. */
export function handlers({ session }: { session: SessionContext }) {
  return new Elysia().use(session).get("/api/me", ({ user }) => ({
    user: { id: user.id, email: user.email, name: user.name },
  }));
}
