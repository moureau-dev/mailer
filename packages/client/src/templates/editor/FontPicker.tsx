import { useEffect, useId, useRef, useState, type ReactElement } from "react";
import { Dialog } from "radix-ui";
import { Action, EmptyState, ErrorNote, Field, useReturnFocus } from "../../components";
import {
  defaultWeights,
  fallbackFonts,
  FONT_FAMILIES,
  matchingFamilies,
  resolveFont,
  sampleStylesheetUrl,
  weightLabel,
  type FontFamily,
} from "./fonts.ts";

/** The dialog the template editor opens to choose a Google Fonts family and its weights. */
export function FontPicker({
  open,
  onClose,
  onPick,
  onClosed,
}: {
  open: boolean;
  onClose: () => void;
  /** Receives the `<Font />` tags of the chosen family, one per weight. */
  onPick: (tags: string[]) => void;
  /**
   * Called once the dialog is gone. Answering true says the caller put the
   * focus somewhere itself; otherwise it goes back to where it was.
   */
  onClosed?: () => boolean;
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
          onCloseAutoFocus={(event) => {
            if (onClosed?.() === true) event.preventDefault();
            else focus.restore(event);
          }}
          className="fixed top-1/2 left-1/2 z-50 flex max-h-[calc(100dvh-2.5rem)] w-[calc(100vw-2.5rem)] max-w-2xl -translate-x-1/2 -translate-y-1/2 flex-col gap-4 overflow-y-auto border border-border bg-surface-1 p-5"
        >
          <div className="flex items-start justify-between gap-3">
            <div>
              <Dialog.Title className="card-title">Choose a font</Dialog.Title>
              <Dialog.Description className="help-text">
                Fonts are served by Google Fonts. The font is added to the template's head and applies to the whole
                email.
              </Dialog.Description>
            </div>
            <Action tone="secondary" size="inline" onClick={onClose}>
              Close
            </Action>
          </div>
          {/* Mounted with the dialog, so every opening starts from a fresh search and choice. */}
          {open && <PickerBody onPick={onPick} />}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

/** A CSS font stack: the family, then its fallbacks, quoting the names that hold a space. */
function fontStack(font: FontFamily): string {
  return [font.family, ...fallbackFonts(font)].map((name) => (name.includes(" ") ? `"${name}"` : name)).join(", ");
}

function PickerBody({ onPick }: { onPick: (tags: string[]) => void }): ReactElement {
  const groupName = useId();
  const [search, setSearch] = useState("");
  const [font, setFont] = useState<FontFamily | null>(null);
  const [weights, setWeights] = useState<number[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // A font that arrives after the dialog closed must not close it again when it reopens.
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const matches = matchingFamilies({ families: FONT_FAMILIES, query: search });

  function choose(next: FontFamily): void {
    setFont(next);
    setWeights(defaultWeights(next));
    setError(null);
  }

  function toggle({ weight, checked }: { weight: number; checked: boolean }): void {
    setWeights((current) => (checked ? [...current, weight] : current.filter((value) => value !== weight)));
    setError(null);
  }

  async function insert(): Promise<void> {
    if (!font || weights.length === 0) return;
    setBusy(true);
    setError(null);
    try {
      const tags = await resolveFont({ font, weights });
      if (mounted.current) onPick(tags);
    } catch (failure) {
      if (mounted.current) setError(failure instanceof Error ? failure.message : "The font could not be added.");
    } finally {
      if (mounted.current) setBusy(false);
    }
  }

  return (
    <>
      <link rel="stylesheet" href={sampleStylesheetUrl(FONT_FAMILIES)} />
      <div className="w-full sm:max-w-xs">
        <Field label="Search">
          {({ id, describedBy }) => (
            <input
              id={id}
              type="search"
              className="field-input"
              placeholder="Family name"
              autoComplete="off"
              value={search}
              aria-describedby={describedBy}
              onChange={(event) => setSearch(event.target.value)}
            />
          )}
        </Field>
      </div>

      {matches.length === 0 ? (
        <EmptyState
          line={`No font matches "${search.trim()}"`}
          action={
            <Action tone="secondary" onClick={() => setSearch("")}>
              Clear search
            </Action>
          }
        />
      ) : (
        <fieldset className="flex min-w-0 flex-col gap-1.5">
          <legend className="label-mono mb-1.5">Family</legend>
          <div className="row-list max-h-[40dvh] overflow-y-auto">
            {matches.map((family) => (
              <label
                key={family.family}
                className="row min-h-12 cursor-pointer justify-between transition-colors hover:bg-surface-2 has-[:checked]:bg-surface-2 has-[:focus-visible]:outline-2 has-[:focus-visible]:-outline-offset-2 has-[:focus-visible]:outline-brand"
              >
                <span className="flex min-w-0 items-center gap-3">
                  <input
                    type="radio"
                    name={groupName}
                    className="size-4 shrink-0"
                    checked={font?.family === family.family}
                    onChange={() => choose(family)}
                  />
                  <span className="truncate text-lg" style={{ fontFamily: fontStack(family) }}>
                    {family.family}
                  </span>
                </span>
                <span className="label-mono shrink-0">{family.category}</span>
              </label>
            ))}
          </div>
        </fieldset>
      )}

      {font && (
        <fieldset className="flex min-w-0 flex-col gap-1.5">
          <legend className="label-mono mb-1.5">Weights of {font.family}</legend>
          <div className="grid gap-x-4 sm:grid-cols-3">
            {font.weights.map((weight) => (
              <label key={weight} className="flex min-h-11 cursor-pointer items-center gap-2">
                <input
                  type="checkbox"
                  className="size-4"
                  checked={weights.includes(weight)}
                  onChange={(event) => toggle({ weight, checked: event.target.checked })}
                />
                <span className="card-text text-foreground">{weightLabel(weight)}</span>
              </label>
            ))}
          </div>
        </fieldset>
      )}

      <p className="card-text">
        Apple Mail and Thunderbird show the font. Gmail and Outlook show{" "}
        {font ? fallbackFonts(font)[0] : "a fallback"} instead.
      </p>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-end">
        {error !== null && <ErrorNote message={error} className="sm:mr-auto" />}
        <Action
          size="full"
          className="sm:w-auto"
          busy={busy}
          disabled={!font || weights.length === 0}
          onClick={() => void insert()}
        >
          Insert font
        </Action>
      </div>
    </>
  );
}
