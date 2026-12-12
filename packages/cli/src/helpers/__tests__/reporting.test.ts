/**
 * A local stack is a fourth copy of the product, built for one test run and thrown away.
 * A tool built against it must not report its errors anywhere: the `dsn` table has a row
 * for the `local` stage with no DSN, and `Sentry.init` with no DSN sends nothing. This
 * suite builds the reporting helper once per stage, with `ENV` stubbed to that stage, and
 * reads the options `Sentry.init` was called with.
 */
import { version } from "../../../package.json";
import { beforeEach, describe, expect, it, vi } from "vitest";

const sentryInit = vi.fn();

vi.mock("@sentry/node", () => ({
  init: (options: unknown) => sentryInit(options),
  setContext: vi.fn(),
  setTag: vi.fn(),
  addBreadcrumb: vi.fn(),
  setExtra: vi.fn(),
  captureException: vi.fn(),
  flush: vi.fn(),
}));

async function initReportingBuiltForStage(
  stage: string,
): Promise<{ dsn?: string; environment: string; release: string }> {
  vi.resetModules();
  vi.doMock("@sherlo/sdk-client", () => ({ ENV: stage }));

  const reporting = (await import("../reporting")).default;
  reporting.init();

  return sentryInit.mock.calls[0][0];
}

describe("the tool reports errors only from a stack that outlives the run", () => {
  beforeEach(() => {
    sentryInit.mockClear();
  });

  it("a tool built against a local stack reports to no Sentry", async () => {
    const options = await initReportingBuiltForStage("local");

    expect(options.dsn).toBeUndefined();
    expect(options.environment).toBe("local");
  });

  it("an error report has every project key cut out of its message, stack, cause and command output", async () => {
    const key = `${"a".repeat(32)}k3j9x2ab4`;
    vi.resetModules();
    vi.doMock("@sherlo/sdk-client", () => ({ ENV: "test" }));
    const Sentry = await import("@sentry/node");
    const reporting = (await import("../reporting")).default;

    const error = Object.assign(new Error(`Invalid token: ${key}`), {
      stdout: `out ${key}`,
      stderr: `err ${key}`,
      cause: new Error(`inner ${key}`),
    });
    error.stack = `Error: ${key}\n    at x`;
    reporting.captureException(error);

    const sent = vi.mocked(Sentry.captureException).mock.calls.at(-1)![0] as typeof error;
    const extras = JSON.stringify(vi.mocked(Sentry.setExtra).mock.calls);
    const everything = JSON.stringify([
      sent.message,
      sent.stack,
      (sent.cause as Error).message,
      extras,
    ]);
    expect(everything).not.toContain(key);
    expect(sent.message).toContain("Invalid token");
  });

  it("a tool built against the test stack still reports to the test Sentry", async () => {
    const options = await initReportingBuiltForStage("test");

    expect(options.dsn).toBe(
      "https://72524a664c779972513d9381c8637718@o1152742.ingest.us.sentry.io/4508388094574592",
    );
    expect(options.environment).toBe("test");
  });
});

describe("the cli Sentry release", () => {
  it("Sentry is started with the release sherlo-cli at the package version", async () => {
    const options = await initReportingBuiltForStage("prod");

    expect(options.release).toBe(`sherlo-cli@${version}`);
  });
});
