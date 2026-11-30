import { Elysia } from "elysia";
import type { SessionContext } from "../../middlewares";
import type { ServerDeps } from "../../types.ts";
import * as emails from "./emails.ts";
import * as images from "./images.ts";
import * as keys from "./keys.ts";
import * as me from "./me.ts";
import * as render from "./render.ts";
import * as templates from "./templates.ts";

/** Everything the dashboard calls, each route behind a signed-in, invited caller. */
export function handlers({ deps, session }: { deps: ServerDeps; session: SessionContext }) {
  return new Elysia()
    .use(me.handlers({ session }))
    .use(templates.handlers({ deps, session }))
    .use(render.handlers({ deps, session }))
    .use(keys.handlers({ deps, session }))
    .use(emails.handlers({ deps, session }))
    .use(images.handlers({ deps, session }));
}
