import { parentPort } from "node:worker_threads";
import { createElement, type ComponentType } from "react";
import { render } from "react-email";
import type { RenderRequest, RenderResponse, WorkerMessage } from "./protocol.ts";

/**
 * The render worker. It imports a template's source file, renders its default
 * export with the given props, and posts the HTML and the plain text back. It
 * runs apart from the server so a template that never returns can be cut off.
 */

if (!parentPort) throw new Error("the render worker must be started as a worker thread");
const port = parentPort;

function messageOf(error: unknown): string {
  if (error instanceof Error) return error.message || error.name;
  return String(error);
}

async function handle(request: RenderRequest): Promise<RenderResponse> {
  let component: ComponentType<Record<string, unknown>>;
  try {
    // The path is a template written at runtime, so there is nothing to import statically.
    const module = (await import(request.file)) as { default?: unknown };
    if (typeof module.default !== "function") {
      return {
        id: request.id,
        ok: false,
        stage: "load",
        message: "the template has no default export that is a component",
      };
    }
    component = module.default as ComponentType<Record<string, unknown>>;
  } catch (error) {
    return { id: request.id, ok: false, stage: "load", message: messageOf(error) };
  }

  try {
    const element = createElement(component, request.props);
    const html = await render(element);
    const text = await render(element, { plainText: true });
    return { id: request.id, ok: true, html, text };
  } catch (error) {
    return { id: request.id, ok: false, stage: "render", message: messageOf(error) };
  }
}

port.on("message", (request: RenderRequest) => {
  void handle(request).then((response) => port.postMessage(response));
});

// Everything this worker needs is loaded by now, so a render's clock can start.
port.postMessage({ ready: true } satisfies WorkerMessage);
