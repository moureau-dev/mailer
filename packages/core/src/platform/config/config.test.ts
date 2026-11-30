import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "bun:test";
import type { ConfigSection } from "../../types";
import { ConfigError, ENV_VARIABLES, loadConfig } from "./config.ts";

type Env = Record<string, string | undefined>;

function loadError({
  env = {},
  needs,
}: {
  env?: Env;
  needs?: ConfigSection[];
} = {}): ConfigError {
  try {
    loadConfig({ env, needs });
  } catch (error) {
    if (error instanceof ConfigError) return error;
    throw error;
  }
  throw new Error("loadConfig did not throw");
}

function withSmtpHost(env: Env): Env {
  return { SMTP_HOST: "relay.example.com", ...env };
}

describe("defaults", () => {
  test("an empty environment gives every default and no sections", () => {
    expect(loadConfig({ env: {} })).toEqual({
      host: "0.0.0.0",
      port: 8787,
      publicUrl: null,
      databasePath: "./data/mailer.sqlite",
      allowedEmails: [],
      rateLimitPerMinute: 60,
      logRetentionDays: 90,
      basebox: null,
      from: null,
      smtp: null,
    });
  });

  test("HOST sets the listen address", () => {
    expect(loadConfig({ env: { HOST: "127.0.0.1" } }).host).toBe("127.0.0.1");
  });

  test("PORT is parsed as a number", () => {
    expect(loadConfig({ env: { PORT: "3000" } }).port).toBe(3000);
  });

  test("PUBLIC_URL loses its trailing slashes", () => {
    expect(loadConfig({ env: { PUBLIC_URL: "https://mail.example.com///" } }).publicUrl).toBe(
      "https://mail.example.com",
    );
  });

  test("DATABASE_PATH sets the database file", () => {
    expect(loadConfig({ env: { DATABASE_PATH: "/var/lib/mailer.sqlite" } }).databasePath).toBe(
      "/var/lib/mailer.sqlite",
    );
  });

  test("MAILER_RATE_LIMIT_PER_MINUTE is parsed as a number", () => {
    expect(loadConfig({ env: { MAILER_RATE_LIMIT_PER_MINUTE: "120" } }).rateLimitPerMinute).toBe(120);
  });

  test("MAILER_LOG_RETENTION_DAYS is parsed as a number", () => {
    expect(loadConfig({ env: { MAILER_LOG_RETENTION_DAYS: "7" } }).logRetentionDays).toBe(7);
  });
});

describe("errors", () => {
  test("a PORT outside 1 to 65535 names PORT", () => {
    for (const value of ["0", "65536", "8080.5", "eighty"]) {
      expect(loadError({ env: { PORT: value } }).variables).toEqual(["PORT"]);
    }
  });

  test("a rate limit that is not a positive integer names MAILER_RATE_LIMIT_PER_MINUTE", () => {
    const error = loadError({ env: { MAILER_RATE_LIMIT_PER_MINUTE: "0" } });
    expect(error.variables).toEqual(["MAILER_RATE_LIMIT_PER_MINUTE"]);
    expect(error.message).toContain("MAILER_RATE_LIMIT_PER_MINUTE");
  });

  test("a log retention that is not a positive integer names MAILER_LOG_RETENTION_DAYS", () => {
    const error = loadError({ env: { MAILER_LOG_RETENTION_DAYS: "-3" } });
    expect(error.variables).toEqual(["MAILER_LOG_RETENTION_DAYS"]);
    expect(error.message).toContain("MAILER_LOG_RETENTION_DAYS");
  });
});

describe("allowed emails", () => {
  test("MAILER_ALLOWED_EMAILS is split, trimmed, lowercased and deduplicated", () => {
    const config = loadConfig({
      env: { MAILER_ALLOWED_EMAILS: " B@Example.com, a@example.com ,b@example.com,, " },
    });
    expect(config.allowedEmails).toEqual(["b@example.com", "a@example.com"]);
  });

  test("an empty MAILER_ALLOWED_EMAILS means nobody", () => {
    expect(loadConfig({ env: { MAILER_ALLOWED_EMAILS: "" } }).allowedEmails).toEqual([]);
  });
});

describe("basebox", () => {
  test("BB_ANON_KEY alone gives the basebox section without a base URL", () => {
    expect(loadConfig({ env: { BB_ANON_KEY: "bb_anon_example" } }).basebox).toEqual({
      publicKey: "bb_anon_example",
      baseUrl: null,
    });
  });

  test("BASEBOX_URL sets the base URL", () => {
    expect(
      loadConfig({ env: { BB_ANON_KEY: "bb_anon_example", BASEBOX_URL: "https://basebox.example.com" } })
        .basebox,
    ).toEqual({ publicKey: "bb_anon_example", baseUrl: "https://basebox.example.com" });
  });

  test("a key without the bb_anon_ prefix names BB_ANON_KEY", () => {
    const error = loadError({ env: { BB_ANON_KEY: "anon_example" } });
    expect(error.variables).toEqual(["BB_ANON_KEY"]);
    expect(error.message).toContain("BB_ANON_KEY");
  });
});

describe("from", () => {
  test("MAILER_FROM_DOMAINS and MAILER_DEFAULT_FROM give the from section", () => {
    expect(
      loadConfig({
        env: {
          MAILER_FROM_DOMAINS: "Example.com",
          MAILER_DEFAULT_FROM: "Example <noreply@example.com>",
        },
      }).from,
    ).toEqual({ domains: ["example.com"], defaultFrom: "Example <noreply@example.com>" });
  });

  test("domains are split, trimmed, lowercased, deduplicated and lose a leading @", () => {
    const config = loadConfig({
      env: {
        MAILER_FROM_DOMAINS: " Example.com, @Example.com , @Other.com ",
        MAILER_DEFAULT_FROM: "noreply@example.com",
      },
    });
    expect(config.from?.domains).toEqual(["example.com", "other.com"]);
  });

  test("MAILER_FROM_DOMAINS without MAILER_DEFAULT_FROM names MAILER_DEFAULT_FROM", () => {
    const error = loadError({ env: { MAILER_FROM_DOMAINS: "example.com" } });
    expect(error.variables).toEqual(["MAILER_DEFAULT_FROM"]);
    expect(error.message).toContain("MAILER_DEFAULT_FROM");
  });

  test("MAILER_DEFAULT_FROM without MAILER_FROM_DOMAINS names MAILER_FROM_DOMAINS", () => {
    const error = loadError({ env: { MAILER_DEFAULT_FROM: "noreply@example.com" } });
    expect(error.variables).toEqual(["MAILER_FROM_DOMAINS"]);
    expect(error.message).toContain("MAILER_FROM_DOMAINS");
  });
});

describe("smtp", () => {
  test("SMTP_HOST alone gives the SMTP defaults", () => {
    expect(loadConfig({ env: { SMTP_HOST: "relay.example.com" } }).smtp).toEqual({
      host: "relay.example.com",
      port: 587,
      ignoreTls: false,
      user: null,
      pass: null,
    });
  });

  test("SMTP_PORT, SMTP_IGNORE_TLS, SMTP_USER and SMTP_PASS are parsed", () => {
    expect(
      loadConfig({
        env: {
          SMTP_HOST: "relay.example.com",
          SMTP_PORT: "2525",
          SMTP_IGNORE_TLS: "yes",
          SMTP_USER: "relay-user",
          SMTP_PASS: "relay-pass",
        },
      }).smtp,
    ).toEqual({
      host: "relay.example.com",
      port: 2525,
      ignoreTls: true,
      user: "relay-user",
      pass: "relay-pass",
    });
  });

  test("an SMTP port outside 1 to 65535 names SMTP_PORT", () => {
    const error = loadError({ env: withSmtpHost({ SMTP_PORT: "70000" }) });
    expect(error.variables).toEqual(["SMTP_PORT"]);
    expect(error.message).toContain("SMTP_PORT");
  });

  test("an SMTP_IGNORE_TLS that is not a boolean names SMTP_IGNORE_TLS", () => {
    const error = loadError({ env: withSmtpHost({ SMTP_IGNORE_TLS: "maybe" }) });
    expect(error.variables).toEqual(["SMTP_IGNORE_TLS"]);
    expect(error.message).toContain("SMTP_IGNORE_TLS");
  });

  test("SMTP_USER without SMTP_PASS names SMTP_PASS", () => {
    const error = loadError({ env: withSmtpHost({ SMTP_USER: "relay-user" }) });
    expect(error.variables).toEqual(["SMTP_PASS"]);
    expect(error.message).toContain("SMTP_PASS");
  });

  test("SMTP_PASS without SMTP_USER names SMTP_USER", () => {
    const error = loadError({ env: withSmtpHost({ SMTP_PASS: "relay-pass" }) });
    expect(error.variables).toEqual(["SMTP_USER"]);
    expect(error.message).toContain("SMTP_USER");
  });
});

describe("booleans", () => {
  test("each true spelling turns SMTP_IGNORE_TLS on", () => {
    for (const value of ["true", "TRUE", "1", "yes", "Yes"]) {
      expect(loadConfig({ env: withSmtpHost({ SMTP_IGNORE_TLS: value }) }).smtp?.ignoreTls).toBe(true);
    }
  });

  test("each false spelling turns SMTP_IGNORE_TLS off", () => {
    for (const value of ["false", "FALSE", "0", "no", "No"]) {
      expect(loadConfig({ env: withSmtpHost({ SMTP_IGNORE_TLS: value }) }).smtp?.ignoreTls).toBe(false);
    }
  });
});

describe("whitespace", () => {
  test("a whitespace-only value counts as unset", () => {
    const config = loadConfig({
      env: {
        HOST: "   ",
        PORT: "\t",
        PUBLIC_URL: " ",
        BB_ANON_KEY: "  ",
        MAILER_ALLOWED_EMAILS: " ",
      },
    });
    expect(config.host).toBe("0.0.0.0");
    expect(config.port).toBe(8787);
    expect(config.publicUrl).toBeNull();
    expect(config.basebox).toBeNull();
    expect(config.allowedEmails).toEqual([]);
  });
});

describe("needs", () => {
  test("needs with nothing set throws one error naming all four variables", () => {
    const error = loadError({ needs: ["basebox", "from", "smtp"] });
    expect(error.variables).toEqual([
      "BB_ANON_KEY",
      "MAILER_FROM_DOMAINS",
      "MAILER_DEFAULT_FROM",
      "SMTP_HOST",
    ]);
    for (const variable of ["BB_ANON_KEY", "MAILER_FROM_DOMAINS", "MAILER_DEFAULT_FROM", "SMTP_HOST"]) {
      expect(error.message).toContain(variable);
    }
  });

  test("needs: [] with nothing set leaves the sections null", () => {
    const config = loadConfig({ env: {}, needs: [] });
    expect(config.basebox).toBeNull();
    expect(config.from).toBeNull();
    expect(config.smtp).toBeNull();
  });

  test("a needed basebox section that is present passes", () => {
    expect(loadConfig({ env: { BB_ANON_KEY: "bb_anon_key" }, needs: ["basebox"] }).basebox?.publicKey).toBe(
      "bb_anon_key",
    );
  });

  test("a needed from section that is present passes", () => {
    const config = loadConfig({
      env: { MAILER_FROM_DOMAINS: "example.com", MAILER_DEFAULT_FROM: "noreply@example.com" },
      needs: ["from"],
    });
    expect(config.from?.defaultFrom).toBe("noreply@example.com");
  });

  test("a needed smtp section that is present passes", () => {
    expect(loadConfig({ env: { SMTP_HOST: "relay.example.com" }, needs: ["smtp"] }).smtp?.host).toBe(
      "relay.example.com",
    );
  });

  test("only the missing needed section is named", () => {
    const error = loadError({ env: { BB_ANON_KEY: "bb_anon_key" }, needs: ["smtp"] });
    expect(error.variables).toEqual(["SMTP_HOST"]);
  });
});

describe("collecting problems", () => {
  test("two unrelated problems arrive in one error in ENV_VARIABLES order", () => {
    const error = loadError({
      env: { PORT: "not-a-port", SMTP_HOST: "relay.example.com", SMTP_USER: "relay-user" },
    });
    expect(error.variables).toEqual(["PORT", "SMTP_PASS"]);
    expect(error.message).toContain("PORT");
    expect(error.message).toContain("SMTP_PASS");
  });

  test("a problem later in ENV_VARIABLES still sorts after an earlier one", () => {
    const error = loadError({
      env: { MAILER_LOG_RETENTION_DAYS: "0", MAILER_RATE_LIMIT_PER_MINUTE: "0" },
    });
    expect(error.variables).toEqual(["MAILER_RATE_LIMIT_PER_MINUTE", "MAILER_LOG_RETENTION_DAYS"]);
  });
});

describe("documented variables", () => {
  test("every variable in ENV_VARIABLES appears in .env.example", () => {
    const example = readFileSync(join(import.meta.dir, "../../../../../.env.example"), "utf8");
    const lines = example.split(/\r?\n/);
    const missing = ENV_VARIABLES.filter(
      (name) => !lines.some((line) => line.startsWith(name) || line.startsWith(`# ${name}`)),
    );
    expect(missing).toEqual([]);
  });
});

describe("process.env", () => {
  test("loadConfig ignores process.env when env is passed", () => {
    const previous = process.env.SMTP_HOST;
    process.env.SMTP_HOST = "process-only.example.com";
    try {
      expect(loadConfig({ env: {} }).smtp).toBeNull();
    } finally {
      if (previous === undefined) delete process.env.SMTP_HOST;
      else process.env.SMTP_HOST = previous;
    }
  });
});
