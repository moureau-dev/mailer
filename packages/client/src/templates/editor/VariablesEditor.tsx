import { useId, type ReactElement } from "react";
import { Trash2Icon } from "lucide-react";
import { Action } from "../../components";
import { newVariable, VARIABLE_TYPES, type DraftVariable } from "./draft.ts";

/**
 * The variables table of the template editor: a row per variable, its type, its
 * required flag and its sample, with the problems `draftProblems` found.
 */
export function VariablesEditor({
  variables,
  onChange,
  problems,
}: {
  variables: DraftVariable[];
  onChange: (variables: DraftVariable[]) => void;
  /** Problems keyed by field, as `draftProblems` names them. */
  problems: Record<string, string>;
}): ReactElement {
  const baseId = useId();

  function update(key: string, patch: Partial<DraftVariable>) {
    onChange(variables.map((variable) => (variable.key === key ? { ...variable, ...patch } : variable)));
  }

  return (
    <div className="flex flex-col gap-3">
      {variables.length === 0 ? (
        <p className="card-text">This template takes no variables.</p>
      ) : (
        <div className="row-list">
          {variables.map((variable) => {
            const id = `${baseId}-${variable.key}`;
            const nameId = `${id}-name`;
            const typeId = `${id}-type`;
            const sampleId = `${id}-sample`;
            const nameError = problems[`variables.${variable.key}.name`];
            const sampleError = problems[`variables.${variable.key}.sample`];
            const label = variable.name || "unnamed";

            return (
              <div
                key={variable.key}
                className="row flex-col items-stretch gap-3 px-4 py-3 md:flex-row md:items-start"
              >
                <div className="flex min-w-0 flex-col gap-1 md:flex-1">
                  <label htmlFor={nameId} className="sr-only">
                    Variable name
                  </label>
                  <input
                    id={nameId}
                    className="field-input font-mono"
                    value={variable.name}
                    placeholder="name"
                    aria-invalid={nameError !== undefined}
                    aria-describedby={nameError ? `${nameId}-error` : undefined}
                    onChange={(event) => update(variable.key, { name: event.target.value })}
                  />
                  {nameError && (
                    <p id={`${nameId}-error`} role="alert" className="text-sm text-destructive">
                      {nameError}
                    </p>
                  )}
                </div>

                <div className="flex min-w-0 flex-col gap-1">
                  <label htmlFor={typeId} className="sr-only">
                    Type of {label}
                  </label>
                  <select
                    id={typeId}
                    className="field-select"
                    value={variable.type}
                    onChange={(event) => {
                      const type = VARIABLE_TYPES.find((candidate) => candidate === event.target.value);
                      if (type) update(variable.key, { type });
                    }}
                  >
                    {VARIABLE_TYPES.map((type) => (
                      <option key={type} value={type}>
                        {type}
                      </option>
                    ))}
                  </select>
                </div>

                <label className="flex min-h-12 items-center gap-2 md:min-h-11">
                  <input
                    type="checkbox"
                    className="size-4"
                    checked={variable.required}
                    onChange={(event) => update(variable.key, { required: event.target.checked })}
                  />
                  <span className="card-text">Required</span>
                  <span className="sr-only"> for {label}</span>
                </label>

                <div className="flex min-w-0 flex-col gap-1 md:flex-1">
                  <label htmlFor={sampleId} className="sr-only">
                    Sample for {label}
                  </label>
                  {variable.type === "json" ? (
                    <textarea
                      id={sampleId}
                      rows={3}
                      className="field-area font-mono"
                      value={variable.sample}
                      placeholder='{"key": "value"}'
                      aria-invalid={sampleError !== undefined}
                      aria-describedby={sampleError ? `${sampleId}-error` : undefined}
                      onChange={(event) => update(variable.key, { sample: event.target.value })}
                    />
                  ) : (
                    <input
                      id={sampleId}
                      className="field-input"
                      value={variable.sample}
                      placeholder="Sample"
                      aria-invalid={sampleError !== undefined}
                      aria-describedby={sampleError ? `${sampleId}-error` : undefined}
                      onChange={(event) => update(variable.key, { sample: event.target.value })}
                    />
                  )}
                  {sampleError && (
                    <p id={`${sampleId}-error`} role="alert" className="text-sm text-destructive">
                      {sampleError}
                    </p>
                  )}
                </div>

                <button
                  type="button"
                  className="action-secondary action-inline"
                  aria-label={`Remove variable ${label}`}
                  onClick={() => onChange(variables.filter((candidate) => candidate.key !== variable.key))}
                >
                  <Trash2Icon className="size-4" aria-hidden />
                </button>
              </div>
            );
          })}
        </div>
      )}

      <div>
        <Action tone="secondary" onClick={() => onChange([...variables, newVariable()])}>
          Add variable
        </Action>
      </div>
    </div>
  );
}
