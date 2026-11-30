import { useState, type ReactElement } from "react";
import { ActionLink, Screen } from "../components/index.ts";
import { LOGOUT_PATH } from "../shell/places.ts";
import { readTheme, saveTheme, type Theme } from "../theme/index.ts";
import { THEME_OPTIONS } from "./settings.ts";

const LINK = "card-text underline underline-offset-4 transition-colors hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand";

/** The theme choice, who is signed in, the way out, and what the dashboard is. */
export function SettingsScreen(props: { email: string }): ReactElement {
  const [theme, setTheme] = useState<Theme>(() => readTheme());

  function choose(next: Theme) {
    saveTheme(next);
    setTheme(next);
  }

  return (
    <Screen title="Settings">
      <section className="flex flex-col gap-3">
        <h2 className="label-mono">Appearance</h2>
        <fieldset className="flex flex-col gap-2">
          <legend className="sr-only">Appearance</legend>
          {THEME_OPTIONS.map((option) => (
            <label key={option.value} className="option-card" data-selected={theme === option.value}>
              <input
                type="radio"
                name="theme"
                value={option.value}
                checked={theme === option.value}
                onChange={() => choose(option.value)}
                className="size-4 shrink-0 accent-brand focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
              />
              <span className="flex min-w-0 flex-col gap-1">
                <span className="card-title">{option.label}</span>
                <span className="card-text">{option.help}</span>
              </span>
            </label>
          ))}
        </fieldset>
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="label-mono">Account</h2>
        <div className="flex flex-col gap-4 border border-border bg-surface-1 p-4 md:flex-row md:items-center md:justify-between">
          <div className="flex min-w-0 flex-col gap-1">
            <span className="card-text">Signed in as</span>
            <span className="code-mono break-all">{props.email}</span>
          </div>
          <ActionLink href={LOGOUT_PATH} tone="secondary">
            Sign out
          </ActionLink>
        </div>
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="label-mono">About</h2>
        <div className="flex flex-col gap-4 border border-border bg-surface-1 p-4 md:flex-row md:items-center md:justify-between">
          <div className="flex flex-wrap gap-4">
            <a href="/llms.txt" className={LINK}>
              llms.txt
            </a>
            <a href="https://github.com/moureau-dev/mailer" target="_blank" rel="noopener noreferrer" className={LINK}>
              Source
            </a>
          </div>
          <p className="card-text">Apache 2.0</p>
        </div>
      </section>
    </Screen>
  );
}
