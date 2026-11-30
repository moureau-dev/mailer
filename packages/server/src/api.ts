/**
 * The types the client and the SDK import, and nothing else. Both take it with
 * `import type`, so none of the server reaches their bundles.
 */
export type { App } from "./app.ts";
export type { ErrorBody } from "./middlewares";
export type {
  ApiKey,
  Email,
  EmailStatus,
  ErrorCode,
  ErrorDetails,
  GalleryImage,
  ImageUsage,
  ListedImage,
  Page,
  Recipients,
  Rendered,
  SendMessage,
  Template,
  TemplateInput,
  TemplateSummary,
  TemplateVariable,
  VariableType,
  VariableValues,
} from "@mailer/core/types";
