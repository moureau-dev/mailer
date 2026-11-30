import { useState, type FormEvent, type ReactElement } from "react";
import { CircleAlertIcon, KeyRoundIcon } from "lucide-react";
import { api, unwrap, type ApiKey } from "../api.ts";
import {
  Action,
  ConfirmDialog,
  CopyButton,
  EmptyState,
  Field,
  ListSkeleton,
  Screen,
  formatTime,
  timeAgo,
  useLoad,
} from "../components/index.ts";
import {
  afterDelete,
  maskedPrefix,
  nameProblem,
  revealedHeading,
  withCreated,
  withReplaced,
  withoutKey,
  type Revealed,
} from "./keys.ts";

/** Every key of the instance, the way to make one, and the secret shown once after a create or a rotate. */
export function KeysScreen(): ReactElement {
  const [name, setName] = useState("");
  const [createError, setCreateError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [revealed, setRevealed] = useState<Revealed | null>(null);
  const [rotating, setRotating] = useState<ApiKey | null>(null);
  const [rotatingBusy, setRotatingBusy] = useState(false);
  const [rotateError, setRotateError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<ApiKey | null>(null);
  const [deletingBusy, setDeletingBusy] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const { data, error, loading, reload, set } = useLoad({
    load: async () => {
      const { keys } = await unwrap(api.keys.get());
      return keys;
    },
  });
  const keys = data ?? [];
  const now = Math.floor(Date.now() / 1000);

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (creating) return;
    const problem = nameProblem(name);
    if (problem) {
      setCreateError(problem);
      return;
    }
    setCreating(true);
    setCreateError(null);
    try {
      const { key, secret } = await unwrap(api.keys.post({ name: name.trim() }));
      set(withCreated({ keys, key }));
      setRevealed({ keyId: key.id, name: key.name, reason: "created", secret });
      setName("");
    } catch (failure) {
      setCreateError(failure instanceof Error ? failure.message : "the request failed");
    } finally {
      setCreating(false);
    }
  }

  async function rotate() {
    if (!rotating || rotatingBusy) return;
    setRotatingBusy(true);
    setRotateError(null);
    try {
      const { key, secret } = await unwrap(api.keys({ id: rotating.id }).rotate.post());
      set(withReplaced({ keys, key }));
      setRevealed({ keyId: key.id, name: key.name, reason: "rotated", secret });
      setRotating(null);
    } catch (failure) {
      setRotateError(failure instanceof Error ? failure.message : "the request failed");
    } finally {
      setRotatingBusy(false);
    }
  }

  async function remove() {
    if (!deleting || deletingBusy) return;
    setDeletingBusy(true);
    setDeleteError(null);
    try {
      await unwrap(api.keys({ id: deleting.id }).delete());
      set(withoutKey({ keys, id: deleting.id }));
      setRevealed((current) => afterDelete({ revealed: current, id: deleting.id }));
      setDeleting(null);
    } catch (failure) {
      setDeleteError(failure instanceof Error ? failure.message : "the request failed");
    } finally {
      setDeletingBusy(false);
    }
  }

  return (
    <Screen
      title="API keys"
      help="A key lets your code send through this instance. Keep it on your server and out of the browser."
    >
      <form onSubmit={create} className="flex flex-col gap-3 border border-border bg-surface-1 p-4 md:flex-row md:items-start">
        <div className="min-w-0 flex-1">
          <Field
            label="Name"
            hint="What will use this key, such as the service's name."
            error={createError ?? undefined}
          >
            {({ id, describedBy, invalid }) => (
              <input
                id={id}
                type="text"
                className="field-input"
                value={name}
                autoComplete="off"
                aria-describedby={describedBy}
                aria-invalid={invalid}
                onChange={(event) => {
                  setName(event.target.value);
                  setCreateError(null);
                }}
              />
            )}
          </Field>
        </div>
        <Action type="submit" busy={creating} disabled={creating} size="full" className="md:mt-[26px] md:min-h-12 md:w-auto">
          Create key
        </Action>
      </form>

      {revealed && (
        <section className="flex flex-col gap-3 border border-brand bg-surface-1 p-4">
          <p className="label-mono break-words">{revealedHeading(revealed)}</p>
          <code className="code-block block select-all break-all">{revealed.secret}</code>
          <div>
            <CopyButton text={revealed.secret} />
          </div>
          <p className="card-text">Copy it now. It is not stored and cannot be shown again.</p>
          <div>
            <Action tone="secondary" onClick={() => setRevealed(null)}>
              Done
            </Action>
          </div>
        </section>
      )}

      {error ? (
        <EmptyState
          tone="error"
          icon={<CircleAlertIcon />}
          title="Could not load keys"
          line={error}
          action={
            <Action tone="secondary" onClick={reload}>
              Try again
            </Action>
          }
        />
      ) : loading && !data ? (
        <ListSkeleton rows={3} />
      ) : keys.length === 0 ? (
        <EmptyState icon={<KeyRoundIcon />} title="No keys yet" line="Create one with the form above." />
      ) : (
        <div className="row-list">
          {keys.map((key) => (
            <div key={key.id} className="row flex-col items-start gap-3 md:flex-row md:items-center">
              <div className="flex w-full min-w-0 flex-col gap-1 md:flex-1">
                <span className="card-title truncate">{key.name}</span>
                <span className="code-mono truncate">{maskedPrefix(key)}</span>
              </div>
              <div className="flex w-full flex-wrap items-center gap-x-3 gap-y-1 md:w-auto md:shrink-0 md:justify-end">
                <span className="card-text" title={formatTime(key.createdAt)}>
                  Created {timeAgo({ seconds: key.createdAt, now })} by {key.createdBy}
                </span>
                <span className="card-text" title={key.lastUsedAt === null ? undefined : formatTime(key.lastUsedAt)}>
                  {key.lastUsedAt === null ? "Never used" : `Last used ${timeAgo({ seconds: key.lastUsedAt, now })}`}
                </span>
                {key.rotatedAt !== null && (
                  <span className="card-text" title={formatTime(key.rotatedAt)}>
                    Rotated {timeAgo({ seconds: key.rotatedAt, now })}
                  </span>
                )}
              </div>
              <div className="flex w-full flex-wrap gap-2 md:w-auto md:shrink-0">
                <Action
                  tone="secondary"
                  className="min-h-11"
                  onClick={() => {
                    setRotateError(null);
                    setRotating(key);
                  }}
                >
                  Rotate
                </Action>
                <Action
                  tone="danger"
                  className="min-h-11"
                  onClick={() => {
                    setDeleteError(null);
                    setDeleting(key);
                  }}
                >
                  Delete
                </Action>
              </div>
            </div>
          ))}
        </div>
      )}

      <ConfirmDialog
        open={rotating !== null}
        title={`Rotate ${rotating?.name ?? ""}?`}
        line="The current key stops working at once. Anything still using it will fail until it has the new one."
        confirmLabel="Rotate key"
        busy={rotatingBusy}
        error={rotateError ?? undefined}
        onConfirm={rotate}
        onCancel={() => {
          if (rotatingBusy) return;
          setRotating(null);
          setRotateError(null);
        }}
      />

      <ConfirmDialog
        open={deleting !== null}
        title={`Delete ${deleting?.name ?? ""}?`}
        line="The key stops working at once. Emails it sent stay in the log."
        confirmLabel="Delete key"
        busy={deletingBusy}
        error={deleteError ?? undefined}
        onConfirm={remove}
        onCancel={() => {
          if (deletingBusy) return;
          setDeleting(null);
          setDeleteError(null);
        }}
      />
    </Screen>
  );
}
