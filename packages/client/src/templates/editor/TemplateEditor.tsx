import { useEffect, useMemo, useRef, useState, type ReactElement } from "react";
import { ArrowLeftIcon, CircleAlertIcon, ImagePlusIcon, TypeIcon } from "lucide-react";
import { ApiError, api, unwrap, type ListedImage, type Template } from "../../api.ts";
import {
  Action,
  ActionLink,
  ConfirmDialog,
  EmptyState,
  ErrorNote,
  Field,
  Screen,
  Skeleton,
  useLoad,
  useMediaQuery,
} from "../../components";
import { ImagePicker, imageTag } from "../../images";
import { setLeaveGuard } from "../../shell/guard.ts";
import { placePath, type Place } from "../../shell";
import {
  draftFromTemplate,
  draftProblems,
  draftSampleValues,
  draftToInput,
  draftVariables,
  newDraft,
  sameDraft,
  withName,
  withSlug,
  type Draft,
} from "./draft.ts";
import { FontPicker } from "./FontPicker.tsx";
import { Preview } from "./Preview.tsx";
import { debounced } from "./preview.ts";
import { problemsByField, refusedField } from "./save.ts";
import { Snippet } from "./Snippet.tsx";
import { SourceEditor, type SourceEditorHandle } from "./SourceEditor.tsx";
import { TestSendDialog } from "./TestSendDialog.tsx";
import { VariablesEditor } from "./VariablesEditor.tsx";

type Navigate = (place: Place, options?: { replace?: boolean }) => void;

/** How long the editor waits after the last keystroke before it asks for a render. */
const PREVIEW_DELAY_MS = 500;
const LEAVE_QUESTION = "This template has changes that are not saved. Leave without saving?";

interface Rendering {
  html: string;
  text: string;
  subject: string;
}

type Lookup = { kind: "found"; template: Template } | { kind: "missing" };

/** The message of a failure, or a plain one when it carries none. */
function messageOf({ failure, fallback }: { failure: unknown; fallback: string }): string {
  return failure instanceof Error ? failure.message : fallback;
}

/** A link back to the list, above the screen's title. */
function BackLink({ onNavigate }: { onNavigate: Navigate }): ReactElement {
  return (
    <a
      href={placePath({ kind: "templates" })}
      onClick={(event) => {
        if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        onNavigate({ kind: "templates" });
      }}
      className="label-mono inline-flex min-h-11 items-center gap-2 self-start hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
    >
      <ArrowLeftIcon className="size-4" aria-hidden />
      Templates
    </a>
  );
}

/**
 * The template editor: a new template when `id` is null, a stored one
 * otherwise. It loads the template, then hands it to the form.
 */
export function TemplateEditor({
  id,
  email,
  onNavigate,
}: {
  id: string | null;
  /** The signed-in person's address, where a test send goes. */
  email: string;
  onNavigate: Navigate;
}): ReactElement {
  const lookup = useLoad<Lookup | null>({
    load: async () => {
      if (id === null) return null;
      try {
        const { template } = await unwrap(api.templates({ id }).get());
        return { kind: "found", template };
      } catch (failure) {
        if (failure instanceof ApiError && failure.code === "TEMPLATE_NOT_FOUND") return { kind: "missing" };
        throw failure;
      }
    },
    key: id ?? "",
  });

  if (id === null) return <EditorForm stored={null} email={email} onNavigate={onNavigate} />;

  if (lookup.error !== null) {
    return (
      <div className="flex flex-col gap-4">
        <BackLink onNavigate={onNavigate} />
        <EmptyState
          tone="error"
          icon={<CircleAlertIcon aria-hidden />}
          title="The template could not load"
          line={lookup.error}
          action={
            <Action tone="secondary" onClick={lookup.reload}>
              Try again
            </Action>
          }
        />
      </div>
    );
  }

  if (lookup.data === null) {
    return (
      <div aria-busy className="flex flex-col gap-5">
        <Skeleton className="h-[30px] w-56" />
        <div className="grid gap-6 lg:grid-cols-2">
          <Skeleton className="h-[520px]" />
          <Skeleton className="h-[520px]" />
        </div>
      </div>
    );
  }

  if (lookup.data.kind === "missing") {
    return (
      <div className="flex flex-col gap-4">
        <BackLink onNavigate={onNavigate} />
        <EmptyState
          title="This template does not exist"
          line="It may have been deleted."
          action={
            <ActionLink
              tone="secondary"
              href={placePath({ kind: "templates" })}
              onNavigate={() => onNavigate({ kind: "templates" })}
            >
              Back to templates
            </ActionLink>
          }
        />
      </div>
    );
  }

  return (
    <EditorForm key={lookup.data.template.id} stored={lookup.data.template} email={email} onNavigate={onNavigate} />
  );
}

/** The form itself: the fields, the source, the variables, and the preview beside them. */
function EditorForm({
  stored: initial,
  email,
  onNavigate,
}: {
  stored: Template | null;
  email: string;
  onNavigate: Navigate;
}): ReactElement {
  const [stored, setStored] = useState<Template | null>(initial);
  const [saved, setSaved] = useState<Draft>(() => (initial ? draftFromTemplate(initial) : newDraft()));
  const [draft, setDraft] = useState<Draft>(saved);
  const [showProblems, setShowProblems] = useState(false);
  const [refused, setRefused] = useState<{ field: string; message: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [testing, setTesting] = useState(false);
  const [deleting, setDeleting] = useState<{ open: boolean; busy: boolean; error: string | null }>({
    open: false,
    busy: false,
    error: null,
  });
  const [preview, setPreview] = useState<{ rendered: Rendering | null; error: string | null; loading: boolean }>({
    rendered: null,
    error: null,
    loading: true,
  });
  const [view, setView] = useState<"edit" | "preview">("edit");
  const [picking, setPicking] = useState(false);
  const sourceEditor = useRef<SourceEditorHandle>(null);
  /** The image chosen in the picker, inserted once the picker has closed and let go of the focus. */
  const picked = useRef<ListedImage | null>(null);
  const [choosingFont, setChoosingFont] = useState(false);
  /** The font tags chosen in the font picker, inserted once the picker has closed and let go of the focus. */
  const pickedFont = useRef<string[] | null>(null);
  const wide = useMediaQuery("(min-width: 1024px)");

  const dirty = !sameDraft({ a: draft, b: saved });

  // Whatever the person types, the form forgets what the server last refused.
  function change(next: Draft): void {
    setDraft(next);
    setRefused(null);
    setSaveError(null);
  }

  // The preview: asked for once the typing pauses, and an answer a newer one overtook is dropped.
  const renderInput = useMemo(
    () => ({
      source: draft.source,
      subject: draft.subject,
      variables: draftVariables(draft),
      values: draftSampleValues(draft),
    }),
    [draft],
  );
  const renderKey = JSON.stringify(renderInput);
  const latestInput = useRef(renderInput);
  latestInput.current = renderInput;
  const renders = useRef(
    debounced<typeof renderInput, Rendering>({
      delayMs: PREVIEW_DELAY_MS,
      run: (input) => unwrap(api.render.post(input)),
      onResult: (rendered) => setPreview({ rendered, error: null, loading: false }),
      onError: (failure) =>
        setPreview((current) => ({
          rendered: current.rendered,
          error: messageOf({ failure, fallback: "The preview could not be rendered." }),
          loading: false,
        })),
    }),
  );
  useEffect(() => {
    setPreview((current) => ({ ...current, loading: true }));
    renders.current.call(latestInput.current);
  }, [renderKey]);
  useEffect(() => {
    const pending = renders.current;
    return () => pending.cancel();
  }, []);

  // Leaving with unsaved work asks first: inside the app through the guard, and on a reload or a closed tab.
  useEffect(() => {
    if (!dirty) return;
    setLeaveGuard(() => LEAVE_QUESTION);
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => {
      setLeaveGuard(null);
      window.removeEventListener("beforeunload", warn);
    };
  }, [dirty]);

  const local = showProblems ? problemsByField(draftProblems(draft)) : {};
  const problems = refused ? { ...local, [refused.field]: refused.message } : local;

  async function save(): Promise<void> {
    setShowProblems(true);
    if (draftProblems(draft).length > 0) {
      setSaveError("Fix the marked fields, then save again.");
      return;
    }
    setSaving(true);
    setSaveError(null);
    setRefused(null);
    try {
      const input = draftToInput(draft);
      if (stored) {
        const { template } = await unwrap(api.templates({ id: stored.id }).put(input));
        const next = draftFromTemplate(template);
        setStored(template);
        setSaved(next);
        setDraft(next);
        setShowProblems(false);
      } else {
        const { template } = await unwrap(api.templates.post(input));
        // The new template has an address of its own now; nothing here is unsaved any more.
        setLeaveGuard(null);
        onNavigate({ kind: "template", id: template.id }, { replace: true });
      }
    } catch (failure) {
      const field = failure instanceof ApiError ? refusedField({ code: failure.code, details: failure.details }) : null;
      if (field) setRefused({ field, message: messageOf({ failure, fallback: "The server refused this field." }) });
      else setSaveError(messageOf({ failure, fallback: "The template could not be saved." }));
    } finally {
      setSaving(false);
    }
  }

  /** Opens the test dialog, unless a field a send depends on is wrong. A name and a slug are not needed yet. */
  function openTest(): void {
    const blocking = draftProblems(draft).filter((problem) => problem.field !== "name" && problem.field !== "slug");
    if (blocking.length > 0) {
      setShowProblems(true);
      setSaveError("Fix the marked fields, then send the test.");
      return;
    }
    setSaveError(null);
    setTesting(true);
  }

  async function remove(): Promise<void> {
    if (!stored) return;
    setDeleting({ open: true, busy: true, error: null });
    try {
      await unwrap(api.templates({ id: stored.id }).delete());
      setLeaveGuard(null);
      onNavigate({ kind: "templates" }, { replace: true });
    } catch (failure) {
      setDeleting({ open: true, busy: false, error: messageOf({ failure, fallback: "The template could not be deleted." }) });
    }
  }

  const status = saving ? "Saving" : dirty ? "Unsaved changes" : stored ? "Saved" : "Not saved yet";

  const form = (
    <form
      className="flex min-w-0 flex-col gap-5"
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
    >
      <Field label="Name" error={problems.name}>
        {({ id, describedBy, invalid }) => (
          <input
            id={id}
            type="text"
            className="field-input"
            value={draft.name}
            autoComplete="off"
            aria-describedby={describedBy}
            aria-invalid={invalid}
            onChange={(event) => change(withName({ draft, name: event.target.value }))}
          />
        )}
      </Field>
      <Field
        label="Slug"
        hint="What a send names. Lowercase letters, digits and hyphens."
        error={problems.slug}
      >
        {({ id, describedBy, invalid }) => (
          <input
            id={id}
            type="text"
            className="field-input font-mono"
            value={draft.slug}
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            aria-describedby={describedBy}
            aria-invalid={invalid}
            onChange={(event) => change(withSlug({ draft, slug: event.target.value }))}
          />
        )}
      </Field>
      <Field label="Subject" hint="May use {{variable}} placeholders." error={problems.subject}>
        {({ id, describedBy, invalid }) => (
          <input
            id={id}
            type="text"
            className="field-input"
            value={draft.subject}
            autoComplete="off"
            aria-describedby={describedBy}
            aria-invalid={invalid}
            onChange={(event) => change({ ...draft, subject: event.target.value })}
          />
        )}
      </Field>
      <Field
        label="From"
        hint="Optional. Leave it empty to send from the instance's default address."
        error={problems.fromAddress}
      >
        {({ id, describedBy, invalid }) => (
          <input
            id={id}
            type="text"
            className="field-input"
            value={draft.fromAddress}
            placeholder="Name <address@your-domain>"
            autoComplete="off"
            aria-describedby={describedBy}
            aria-invalid={invalid}
            onChange={(event) => change({ ...draft, fromAddress: event.target.value })}
          />
        )}
      </Field>

      <div className="flex flex-col gap-1.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="label-mono">Source</p>
          <div className="flex flex-wrap gap-2">
            <Action tone="secondary" size="inline" onClick={() => setPicking(true)}>
              <ImagePlusIcon className="size-4" aria-hidden />
              Insert image
            </Action>
            <Action tone="secondary" size="inline" onClick={() => setChoosingFont(true)}>
              <TypeIcon className="size-4" aria-hidden />
              Insert font
            </Action>
          </div>
        </div>
        <div className="h-[520px]">
          <SourceEditor
            ref={sourceEditor}
            label="Template source"
            value={draft.source}
            invalid={problems.source !== undefined}
            onChange={(source) => change({ ...draft, source })}
          />
        </div>
        <p className="card-text">One TSX module. Its default export is the component, and its props are the variables.</p>
        {problems.source !== undefined && <ErrorNote message={problems.source} />}
      </div>

      <div className="flex flex-col gap-3">
        <p className="label-mono">Variables</p>
        {problems.variables !== undefined && <ErrorNote message={problems.variables} />}
        <VariablesEditor
          variables={draft.variables}
          problems={problems}
          onChange={(variables) => change({ ...draft, variables })}
        />
      </div>

      {stored && <Snippet slug={stored.slug} variables={stored.variables} />}
    </form>
  );

  const previewPanel = (
    <div className="h-[70dvh] min-h-[420px] lg:sticky lg:top-6 lg:h-[calc(100dvh-3rem)]">
      <Preview rendered={preview.rendered} source={draft.source} error={preview.error} loading={preview.loading} />
    </div>
  );

  return (
    <div className="flex flex-col gap-4">
      <BackLink onNavigate={onNavigate} />
      <Screen
        eyebrow={stored ? "Template" : "New template"}
        title={draft.name.trim() || "Untitled template"}
        actions={
          <>
            <Action tone="secondary" onClick={openTest}>
              Send test
            </Action>
            {stored && (
              <Action tone="danger" onClick={() => setDeleting({ open: true, busy: false, error: null })}>
                Delete
              </Action>
            )}
            <Action onClick={() => void save()} busy={saving} disabled={Boolean(stored) && !dirty}>
              {stored ? "Save" : "Create template"}
            </Action>
          </>
        }
      >
        <div className="flex flex-col gap-2">
          <p className="label-mono" aria-live="polite">
            {status}
          </p>
          {saveError !== null && <ErrorNote message={saveError} />}
        </div>

        {wide ? (
          <div className="grid grid-cols-2 items-start gap-6">
            {form}
            {previewPanel}
          </div>
        ) : (
          <div className="flex flex-col gap-4">
            <div role="tablist" aria-label="Editor views" className="flex border-b border-border">
              {(["edit", "preview"] as const).map((name) => (
                <button
                  key={name}
                  type="button"
                  role="tab"
                  aria-selected={view === name}
                  className="segment min-h-11 flex-1"
                  onClick={() => setView(name)}
                >
                  {name === "edit" ? "Edit" : "Preview"}
                </button>
              ))}
            </div>
            {/* Both stay mounted, so switching views keeps the editor's cursor and the preview's tab. */}
            <div hidden={view !== "edit"}>{form}</div>
            <div hidden={view !== "preview"}>{previewPanel}</div>
          </div>
        )}
      </Screen>

      <ConfirmDialog
        open={deleting.open}
        title={`Delete ${stored?.name ?? "this template"}?`}
        line="Sends that name its slug will be refused from then on. This cannot be undone."
        confirmLabel="Delete template"
        busy={deleting.busy}
        error={deleting.error ?? undefined}
        onConfirm={() => void remove()}
        onCancel={() => setDeleting({ open: false, busy: false, error: null })}
      />

      <TestSendDialog
        open={testing}
        input={draftToInput(draft)}
        templateId={stored?.id ?? null}
        email={email}
        onClose={() => setTesting(false)}
        onNavigate={onNavigate}
      />

      <ImagePicker
        open={picking}
        onClose={() => setPicking(false)}
        onPick={(image) => {
          picked.current = image;
          setPicking(false);
        }}
        onClosed={() => {
          const image = picked.current;
          picked.current = null;
          if (!image) return false;
          sourceEditor.current?.insert({ text: imageTag(image), component: "Img" });
          return true;
        }}
      />

      <FontPicker
        open={choosingFont}
        onClose={() => setChoosingFont(false)}
        onPick={(tags) => {
          pickedFont.current = tags;
          setChoosingFont(false);
        }}
        onClosed={() => {
          const tags = pickedFont.current;
          pickedFont.current = null;
          if (!tags) return false;
          sourceEditor.current?.insertInHead({ tags });
          return true;
        }}
      />
    </div>
  );
}
