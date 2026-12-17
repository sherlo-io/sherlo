import { describe, expect, it, vi } from "vitest";
import { BLANKED } from "../blankSecrets";
import reporting from "../reporting";
import { AccountDisabledError } from "../accountDisabled";
import throwError from "../throwError";

const PROJECT_KEY = `${"a".repeat(32)}k3j9x2ab4`;

function caught(run: () => never): Error {
  try {
    run();
  } catch (error) {
    return error as Error;
  }
  throw new Error("nothing was thrown");
}

describe("the error a command throws", () => {
  it("throws a disabled account it is handed as that same error, not a new ERROR one", () => {
    const disabled = new AccountDisabledError();

    expect(caught(() => throwError({ message: "other", errorToReport: disabled }))).toBe(disabled);
    expect(caught(() => throwError({ type: "unexpected", error: disabled }))).toBe(disabled);
  });

  it("a project key inside the message is blanked while the rest of the text stays", () => {
    const error = caught(() =>
      throwError({
        message: `Request failed for token ${PROJECT_KEY}: 401`,
        above: "Before the error",
        below: "Check your token",
      }),
    );

    expect(error.message).not.toContain(PROJECT_KEY);
    expect(error.message).toContain(`Request failed for token ${BLANKED}: 401`);
    expect(error.message).toContain("Before the error");
    expect(error.message).toContain("Check your token");
  });

  it("a project key inside an unexpected error is blanked while the label and output stay", () => {
    vi.spyOn(reporting, "captureException").mockImplementation(() => {});
    const unexpected = Object.assign(new Error(`Upload failed for ${PROJECT_KEY}`), {
      stderr: "exit code 1",
    });

    const error = caught(() => throwError({ type: "unexpected", error: unexpected }));

    expect(error.message).not.toContain(PROJECT_KEY);
    expect(error.message).toContain(`Upload failed for ${BLANKED}`);
    expect(error.message).toContain("UNEXPECTED ERROR");
    expect(error.message).toContain("exit code 1");
  });

  it("an unexpected error prints its cause's code, host and reason under the message", () => {
    vi.spyOn(reporting, "captureException").mockImplementation(() => {});
    const cause = Object.assign(new Error("connect ECONNREFUSED 127.0.0.1:4000"), {
      code: "ECONNREFUSED",
      address: "127.0.0.1",
      port: 4000,
    });
    const unexpected = Object.assign(new Error("fetch failed"), { cause });

    const error = caught(() => throwError({ type: "unexpected", error: unexpected }));

    expect(error.message).toContain(
      "cause: ECONNREFUSED 127.0.0.1:4000 - connect ECONNREFUSED 127.0.0.1:4000",
    );
  });

  it("an unexpected API error prints the cause of its network error", () => {
    vi.spyOn(reporting, "captureException").mockImplementation(() => {});
    const networkError = Object.assign(new TypeError("fetch failed"), {
      cause: {
        code: "ECONNREFUSED",
        address: "127.0.0.1",
        port: 4000,
        message: "connect ECONNREFUSED 127.0.0.1:4000",
      },
    });
    const apiError = Object.assign(new Error("fetch failed"), { networkError });

    const error = caught(() => throwError({ type: "unexpected", error: apiError }));

    expect(error.message).toContain(
      "cause: fetch failed <- ECONNREFUSED 127.0.0.1:4000 - connect ECONNREFUSED 127.0.0.1:4000",
    );
  });

  it("an unexpected error with no cause prints no cause line", () => {
    vi.spyOn(reporting, "captureException").mockImplementation(() => {});

    const error = caught(() =>
      throwError({ type: "unexpected", error: new Error("fetch failed") }),
    );

    expect(error.message).not.toContain("cause:");
  });
});
