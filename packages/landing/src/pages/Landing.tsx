import { PublicHeader } from "./PublicHeader.tsx";
import { SquareAction } from "./SquareAction.tsx";

/** Where "Log in" leads: the app, which signs the visitor in when it has to. */
export const APP_PATH = "/app";

const STEPS = [
  { label: "Write a template", text: "Write a template with React Email and declare its variables." },
  { label: "Create a key", text: "Create an API key for the instance." },
  { label: "Send", text: "Send with the SDK through the SMTP relay you already run." },
];

const SNIPPET = `import { Mailer } from "@moureau/mailer";

const mailer = new Mailer({ apiKey: process.env.MAILER_API_KEY! });

await mailer.emails.send({
  to: "person@example.com",
  template: "export-complete",
  variables: { name: "Ada" },
});`;

/** The front door of the mailer: what it does and the way in. */
export function Landing() {
  return (
    <div className="flex min-h-dvh w-full flex-col bg-background text-foreground">
      <div className="relative">
        <PublicHeader
          action={
            <SquareAction tone="outline" href={APP_PATH} className="max-md:min-h-11">
              Log in
            </SquareAction>
          }
        />
        <div className="landing-frame landing-hero relative min-h-svh max-md:flex max-md:flex-col max-md:justify-end max-md:gap-6 max-md:pb-8">
          <div data-enter="1" className="landing-enter flex flex-col gap-4 md:col-start-1 md:row-start-1 md:self-end">
            <p className="landing-label text-brand">Self-hosted transactional email</p>
            <h1 className="landing-title">Email templates, API keys and sending, on your own relay.</h1>
          </div>
          <div data-enter="2" className="landing-enter md:col-start-1 md:row-start-2">
            <p className="landing-help text-pretty">
              Write a template once, send it from your code, and keep every delivery on a relay you control.
            </p>
          </div>
          <div
            data-enter="3"
            className="landing-enter flex flex-col gap-3 md:col-start-2 md:row-start-2 md:min-w-[220px] md:self-start"
          >
            <SquareAction tone="accent" href={APP_PATH} className="w-full">
              Log in
            </SquareAction>
          </div>
        </div>
      </div>

      <section
        aria-labelledby="landing-how"
        className="landing-frame pt-[clamp(56px,7vw,92px)] pb-[clamp(56px,7vw,92px)]"
      >
        <h2 id="landing-how" className="landing-group-title">
          How it works
        </h2>
        <ol className="mt-8 border-t border-border md:mt-10">
          {STEPS.map((step, index) => (
            <li key={step.label} className="landing-row">
              <span className="landing-mark" aria-hidden>
                {`0${index + 1}`}
              </span>
              <h3 className="landing-label text-brand">{step.label}</h3>
              <p className="max-w-[38rem] text-pretty text-[15px] leading-[1.45] text-muted-foreground md:col-start-3">
                {step.text}
              </p>
            </li>
          ))}
        </ol>
      </section>

      <section aria-labelledby="landing-code" className="landing-frame pb-[clamp(56px,7vw,92px)]">
        <h2 id="landing-code" className="landing-group-title">
          Send from your code
        </h2>
        <pre className="landing-code mt-6 overflow-x-auto md:mt-8">
          <code>{SNIPPET}</code>
        </pre>
      </section>

      <footer className="landing-frame safe-bottom mt-auto">
        <div className="flex flex-wrap items-center gap-x-6 gap-y-2 border-t border-border py-6 font-mono text-[11px] uppercase tracking-[0.1em] text-muted-foreground">
          <a href="/llms.txt" className="hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-brand">
            llms.txt
          </a>
          <a
            href="https://github.com/moureau-dev/mailer"
            target="_blank"
            rel="noopener noreferrer"
            className="hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-brand"
          >
            Source
          </a>
          <span className="md:ml-auto">Apache 2.0</span>
        </div>
      </footer>
    </div>
  );
}
