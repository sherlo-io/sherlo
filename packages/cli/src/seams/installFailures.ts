/**
 * WHAT A FAILED PACKAGE INSTALL THROWS, live or posed: everything the package manager printed, and
 * setup's own log file that holds it. Both halves of the workstation seam (./workstation) build the
 * failure here, so the two throw one shape.
 */
import fs from "fs";
import os from "os";
import path from "path";

/**
 * What a failed package install throws, live or posed: everything the package manager printed,
 * and setup's own log file that holds it.
 */
export type InstallFailure = Error & { output: string; logFile: string };

/**
 * Storybook's setup failing at one of its two runs: `installer`, Storybook's own installer, before
 * setup keeps anything; `packages`, the install after the trim, with Storybook's files written.
 */
export type StorybookInstallFailure = InstallFailure & { step: "installer" | "packages" };

let runLogFolder: string | undefined;

/**
 * Setup's log of a failed install, one per run: in a folder of the run's own under the system's
 * temp folder, made the first time an install fails, so two runs at once never share a path.
 */
function installLogFile(): string {
  runLogFolder ??= fs.mkdtempSync(path.join(os.tmpdir(), "sherlo-init-"));
  return path.join(runLogFolder, "install.log");
}

/** The streams a command printed that hold text, in the order given, each as it was printed. */
export function streamsWithText(streams: unknown[]): string[] {
  return streams.filter(
    (stream): stream is string => typeof stream === "string" && stream.trim() !== "",
  );
}

/**
 * A failed install as setup throws it. The output is what the package manager printed, in the order
 * it printed it (`printed`, which a real run's error carries): a warning on one stream never moves
 * past the error on the other. A posed failure states each stream apart, so stdout comes first.
 */
export function installFailure(
  error: Error & { printed?: string },
  { stdout, stderr }: { stdout?: string; stderr?: string },
): InstallFailure {
  const output = error.printed?.trim()
    ? error.printed.trim()
    : streamsWithText([stdout, stderr]).join("\n");
  return Object.assign(error, { output, logFile: installLogFile() });
}

/**
 * A failure of one of Storybook's two runs: a real run's error, or the posed one built from the two
 * streams a pose states.
 */
export function storybookInstallFailure(
  step: StorybookInstallFailure["step"],
  failed: Error | { stdout: string; stderr: string },
): StorybookInstallFailure {
  const failure =
    failed instanceof Error
      ? installFailure(failed, failed as { stdout?: string; stderr?: string })
      : installFailure(new Error(`Storybook's ${step} run failed`), failed);
  return Object.assign(failure, { step });
}
