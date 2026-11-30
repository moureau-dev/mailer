import type { VariableValues } from "../../types";

/** What the renderer asks its worker for: one compiled template and its props. */
export interface RenderRequest {
  id: number;
  /** The absolute path of the template's source file. */
  file: string;
  props: VariableValues;
}

/** What the worker answers a request with. */
export type RenderResponse =
  | { id: number; ok: true; html: string; text: string }
  | { id: number; ok: false; message: string };

/** Everything the worker posts: one notice once it has loaded, then one answer per request. */
export type WorkerMessage = { ready: true } | RenderResponse;
