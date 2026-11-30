import { useState, type FormEvent, type MouseEvent, type ReactElement } from "react";
import { Dialog } from "radix-ui";
import { ApiError, api, unwrap, type TemplateInput } from "../../api.ts";
import { Action, ErrorNote, Field, useLoad, useReturnFocus } from "../../components";
import { placePath, type Place } from "../../shell";
import {
  fieldHint,
  NO_KEY,
  refusedVariable,
  senderOptions,
  testBody,
  testFields,
  testValues,
  withText,
  type TestField,
} from "./testSend.ts";

type Sending =
  | { state: "idle" }
  | { state: "sending" }
  | { state: "sent"; id: string; to: string }
  | { state: "failed"; message: string };

/**
 * Sends the template as the editor holds it, saved or not, to the signed-in
 * person. It starts from the sample values, and each can be changed for this
 * one send.
 */
export function TestSendDialog({
  open,
  input,
  templateId,
  email,
  onClose,
  onNavigate,
}: {
  open: boolean;
  /** The template as it is in the editor right now. */
  input: TemplateInput;
  /** The stored template being edited, or null for one that was never saved. */
  templateId: string | null;
  /** The signed-in person's address, where the test goes. */
  email: string;
  onClose: () => void;
  onNavigate: (place: Place) => void;
}): ReactElement {
  const focus = useReturnFocus();
  return (
    <Dialog.Root
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/60" />
        <Dialog.Content
          onOpenAutoFocus={focus.remember}
          onCloseAutoFocus={focus.restore}
          className="fixed top-1/2 left-1/2 z-50 flex max-h-[calc(100dvh-2.5rem)] w-[calc(100vw-2.5rem)] max-w-lg -translate-x-1/2 -translate-y-1/2 flex-col gap-4 overflow-y-auto border border-border bg-surface-1 p-5"
        >
          <div className="flex flex-col gap-1">
            <Dialog.Title className="card-title">Send a test</Dialog.Title>
            <Dialog.Description className="card-text">
              Sends {input.name || "this template"} as it is in the editor to{" "}
              <span className="text-foreground">{email}</span>. The subject starts with [TEST].
            </Dialog.Description>
          </div>
          {/* Mounted with the dialog, so every opening starts from the samples again. */}
          {open && (
            <TestSendForm
              input={input}
              templateId={templateId}
              email={email}
              onClose={onClose}
              onNavigate={onNavigate}
            />
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function TestSendForm({
  input,
  templateId,
  email,
  onClose,
  onNavigate,
}: {
  input: TemplateInput;
  templateId: string | null;
  email: string;
  onClose: () => void;
  onNavigate: (place: Place) => void;
}): ReactElement {
  const [fields, setFields] = useState<TestField[]>(() => testFields(input.variables));
  const [problems, setProblems] = useState<Record<string, string>>({});
  const [sending, setSending] = useState<Sending>({ state: "idle" });
  const [apiKeyId, setApiKeyId] = useState(NO_KEY);
  const keys = useLoad({ load: async () => (await unwrap(api.keys.get())).keys });
  const senders = senderOptions(keys.data ?? []);

  function change({ name, text }: { name: string; text: string }): void {
    setFields((current) => withText({ fields: current, name, text }));
    setProblems((current) => {
      if (current[name] === undefined) return current;
      const { [name]: _fixed, ...rest } = current;
      return rest;
    });
    setSending((current) => (current.state === "sending" ? current : { state: "idle" }));
  }

  async function submit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (sending.state === "sending") return;
    const checked = testValues(fields);
    if (!checked.ok) {
      setProblems(checked.problems);
      return;
    }
    setProblems({});
    setSending({ state: "sending" });
    try {
      const { email: sent } = await unwrap(
        api.templates.test.post(testBody({ input, values: checked.values, apiKeyId, templateId })),
      );
      setSending({ state: "sent", id: sent.id, to: sent.recipients.to[0] ?? email });
    } catch (failure) {
      const message = failure instanceof Error ? failure.message : "The test could not be sent.";
      const variable =
        failure instanceof ApiError ? refusedVariable({ code: failure.code, details: failure.details }) : null;
      if (variable !== null && fields.some((field) => field.name === variable)) {
        setProblems({ [variable]: message });
        setSending({ state: "idle" });
      } else {
        setSending({ state: "failed", message });
      }
    }
  }

  function openEmail(event: MouseEvent<HTMLAnchorElement>, id: string): void {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    onClose();
    onNavigate({ kind: "email", id });
  }

  return (
    <form className="flex flex-col gap-4" noValidate onSubmit={(event) => void submit(event)}>
      {fields.length === 0 ? (
        <p className="card-text">This template has no variables.</p>
      ) : (
        fields.map((field) => (
          <Field key={field.name} label={field.name} hint={fieldHint(field)} error={problems[field.name]} verbatim>
            {({ id, describedBy, invalid }) => {
              const shared = {
                id,
                "aria-describedby": describedBy,
                "aria-invalid": invalid,
                value: field.text,
              };
              if (field.type === "boolean") {
                return (
                  <select
                    {...shared}
                    className="field-select"
                    onChange={(event) => change({ name: field.name, text: event.target.value })}
                  >
                    {!field.required && <option value="">Not sent</option>}
                    {field.required && field.text === "" && <option value="">Choose</option>}
                    <option value="true">true</option>
                    <option value="false">false</option>
                  </select>
                );
              }
              if (field.type === "json") {
                return (
                  <textarea
                    {...shared}
                    rows={5}
                    spellCheck={false}
                    className="field-area font-mono text-sm"
                    onChange={(event) => change({ name: field.name, text: event.target.value })}
                  />
                );
              }
              return (
                <input
                  {...shared}
                  type="text"
                  inputMode={field.type === "number" ? "decimal" : undefined}
                  autoComplete="off"
                  className="field-input"
                  onChange={(event) => change({ name: field.name, text: event.target.value })}
                />
              );
            }}
          </Field>
        ))
      )}

      {keys.error !== null && (
        <p className="card-text">The API keys could not be loaded, so this test goes out without one.</p>
      )}
      {senders.length > 1 && (
        <Field
          label="Send as"
          hint={
            apiKeyId === NO_KEY
              ? "Logged as a test by you."
              : "Logged under this key and counted toward its limit. Its secret is not needed."
          }
        >
          {({ id, describedBy }) => (
            <select
              id={id}
              aria-describedby={describedBy}
              value={apiKeyId}
              className="field-select"
              onChange={(event) => {
                setApiKeyId(event.target.value);
                setSending((current) => (current.state === "sending" ? current : { state: "idle" }));
              }}
            >
              {senders.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          )}
        </Field>
      )}

      {sending.state === "failed" && <ErrorNote message={sending.message} />}
      {sending.state === "sent" && (
        <p role="status" className="text-sm text-success">
          Sent to {sending.to}.{" "}
          <a
            href={placePath({ kind: "email", id: sending.id })}
            onClick={(event) => openEmail(event, sending.id)}
            className="text-brand underline underline-offset-4"
          >
            See it in the log
          </a>
        </p>
      )}

      <div className="flex flex-wrap justify-end gap-2">
        <Action tone="secondary" onClick={onClose}>
          {sending.state === "sent" ? "Close" : "Cancel"}
        </Action>
        <Action type="submit" busy={sending.state === "sending"}>
          {sending.state === "sent" ? "Send again" : "Send test"}
        </Action>
      </div>
    </form>
  );
}
