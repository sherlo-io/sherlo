import { execFileSync } from "child_process";
import fs from "fs";
import os from "os";
import path from "path";

/**
 * Deterministic git-fixture harness for real-git tests.
 *
 * Goals:
 * - Real `git` invocations (no mocking) so behaviour matches production.
 * - Reproducible SHAs across machines and runs. Achieved via:
 *   - **dual-date pinning**: every commit pins both `GIT_AUTHOR_DATE` and
 *     `GIT_COMMITTER_DATE` to a fixed, monotonically increasing timestamp.
 *   - **identity pinning**: author/committer name + email are fixed.
 *   - **config isolation**: `GIT_CONFIG_GLOBAL`/`GIT_CONFIG_SYSTEM` are routed
 *     to /dev/null and `GIT_CONFIG_NOSYSTEM=1`, so the host's `~/.gitconfig`
 *     (user.name, commit.gpgsign, init.defaultBranch, …) can't leak in and
 *     perturb the hashes.
 *
 * Tests should still treat returned SHAs as opaque (compare against the value a
 * helper method returns) rather than hard-coding hex strings - determinism is
 * about stability, not about memorising a particular digest.
 */

const FIXTURE_IDENTITY = {
  name: "Sherlo Fixture",
  email: "fixture@sherlo.io",
} as const;

// Fixed epoch base (2021-01-01T00:00:00Z). Each commit advances by a fixed step
// so ordering is well-defined while remaining fully deterministic.
const BASE_EPOCH_SECONDS = 1_609_459_200;
const COMMIT_STEP_SECONDS = 60;

const dataBlock = (text: string) => `data ${Buffer.byteLength(text)}\n${text}\n`;
const STREAM_IDENTITY = `${FIXTURE_IDENTITY.name} <${FIXTURE_IDENTITY.email}>`;

/** The text a commit named `message` writes into its file. */
const contentFor = (message: string) => `content for: ${message}\n`;

/** One file entry of a `git fast-import` commit. */
const fileEntry = (file: string, content: string) =>
  `M 100644 inline ${file}\n${dataBlock(content)}`;

/** One commit of {@link GitFixture.buildHistory}. */
export type HistoryStep = {
  /** The name its SHA comes back under. */
  mark: string;
  /** The branch it is committed on. */
  branch: string;
  message: string;
  /** The marks of its parents, the first being the branch it continues; none for a root. */
  parents: string[];
  /** The file it writes (default `file.txt`), or null for none. */
  file?: string | null;
};

/** A "Merge feature" commit on `main` for {@link GitFixture.buildHistory}, with no file of its own. */
export function mergeStep(mark: string, parents: string[]): HistoryStep {
  return { mark, branch: "main", message: "Merge feature", parents, file: null };
}

export class GitFixture {
  readonly dir: string;
  private commitCount = 0;

  private constructor(dir: string) {
    this.dir = dir;
  }

  /** Creates an isolated temp dir and runs `git init` on the `main` branch. */
  static create(): GitFixture {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "sherlo-git-fixture-"));
    const fixture = new GitFixture(dir);
    fixture.git(["init", "-q", "--initial-branch=main"]);
    return fixture;
  }

  /** Runs a raw git command in the fixture repo and returns trimmed stdout. */
  git(args: string[], extraEnv: NodeJS.ProcessEnv = {}): string {
    return execFileSync("git", args, {
      cwd: this.dir,
      encoding: "utf8",
      env: this.env(extraEnv),
    }).trim();
  }

  /** Writes (or overwrites) a tracked file with deterministic content. */
  writeFile(file: string, content: string): void {
    fs.writeFileSync(path.join(this.dir, file), content, "utf8");
  }

  /**
   * Stages all changes and commits with date/identity pinning.
   * @returns the full SHA of the new commit.
   */
  commit(message: string, opts: { allowEmpty?: boolean } = {}): string {
    this.git(["add", "-A"]);
    const args = ["commit", "-q", "-m", message];
    if (opts.allowEmpty) args.push("--allow-empty");
    this.git(args, this.commitDateEnv());
    return this.head();
  }

  /** Convenience: writes a file derived from `message`, then commits. */
  commitFile(message: string, file = "file.txt"): string {
    this.writeFile(file, contentFor(message));
    return this.commit(message);
  }

  /**
   * Commits one file change per message on the current branch, pinned like {@link commit}, all
   * in ONE git process (`git fast-import`). A long history written a commit at a time costs three
   * processes per commit; this costs three in all.
   * @returns the full SHA of the last commit.
   */
  commitMany(messages: string[], file = "file.txt"): string {
    const branchRef = this.git(["symbolic-ref", "HEAD"]);
    let parent: string | undefined;
    try {
      parent = this.git(["rev-parse", "--verify", "--quiet", "HEAD"]);
    } catch {
      parent = undefined; // an empty repository: the first commit has no parent
    }

    const stream = messages
      .map((message, index) => {
        // Only the first commit names its parent: fast-import chains each later commit onto the
        // branch tip it just wrote.
        const parentLine = index === 0 && parent ? `from ${parent}\n` : "";
        return this.commitBlock(
          branchRef,
          "",
          message,
          parentLine + fileEntry(file, contentFor(message)),
        );
      })
      .join("");

    this.importStream(stream);
    return this.head();
  }

  /**
   * Writes a whole history - branches and merges included - in ONE git process (`git fast-import`),
   * where committing, branching and merging a step at a time costs several processes per step.
   * Each step is a commit pinned like {@link commit}, in the order given. A commit's tree is its
   * parents' files together plus its own file. The working tree is brought up to HEAD at the end.
   * @returns the full SHA of each step, by its `mark`.
   */
  buildHistory(steps: HistoryStep[]): Record<string, string> {
    const filesOfStep = new Map<string, Record<string, string>>();
    const markNumbers = new Map<string, number>();
    const stream = steps
      .map((step, index) => {
        markNumbers.set(step.mark, index + 1);
        const parentFiles = step.parents.map((parent) => filesOfStep.get(parent)!);
        const ownFile =
          step.file === null ? {} : { [step.file ?? "file.txt"]: contentFor(step.message) };
        // As `git merge` keeps the first parent's change, the first parent's files win.
        const files = Object.assign({}, ...parentFiles.reverse(), ownFile) as Record<
          string,
          string
        >;
        filesOfStep.set(step.mark, files);
        const [firstParent, ...mergedParents] = step.parents;
        return this.commitBlock(
          `refs/heads/${step.branch}`,
          `mark :${index + 1}\n`,
          step.message,
          (firstParent ? `from :${markNumbers.get(firstParent)}\n` : "") +
            mergedParents.map((parent) => `merge :${markNumbers.get(parent)}\n`).join("") +
            "deleteall\n" +
            Object.entries(files)
              .map(([file, content]) => fileEntry(file, content))
              .join(""),
        );
      })
      .join("");

    const marksFile = path.join(this.dir, ".git", "history-marks");
    this.importStream(stream, [`--export-marks=${marksFile}`]);

    const shaOfMarkNumber = new Map(
      fs
        .readFileSync(marksFile, "utf8")
        .trim()
        .split("\n")
        .map((line) => line.slice(1).split(" ") as [string, string]),
    );
    return Object.fromEntries(
      steps.map((step) => [step.mark, shaOfMarkNumber.get(String(markNumbers.get(step.mark)))!]),
    );
  }

  /** Creates a branch (without switching to it by default). */
  branch(name: string, opts: { checkout?: boolean } = {}): void {
    if (opts.checkout) {
      this.git(["checkout", "-q", "-b", name]);
    } else {
      this.git(["branch", name]);
    }
  }

  /** Switches to an existing branch, tag, or commit. */
  checkout(ref: string): void {
    this.git(["checkout", "-q", ref]);
  }

  /** Detaches HEAD at the given ref. */
  detach(ref: string): void {
    this.git(["checkout", "-q", "--detach", ref]);
  }

  /**
   * Merges `ref` into the current branch with a real merge commit (`--no-ff`).
   * The resulting commit has two parents: [current-tip, ref-tip].
   * @returns the merge commit SHA.
   */
  merge(ref: string, message = `Merge ${ref}`): string {
    this.git(["merge", "-q", "--no-ff", "--no-edit", "-m", message, ref], this.commitDateEnv());
    return this.head();
  }

  /**
   * Squash-merges `ref` into the current branch: collapses `ref`'s changes into
   * a single new commit on the current branch with a single parent.
   * @returns the squash commit SHA.
   */
  squashMerge(ref: string, message = `Squash ${ref}`): string {
    this.git(["merge", "-q", "--squash", ref]);
    return this.commit(message);
  }

  /** Rebases the current branch onto `ref`. */
  rebase(ref: string): void {
    this.git(["rebase", "-q", ref], this.commitDateEnv());
  }

  /**
   * Produces a shallow (`--depth`) clone of this repo and returns a fixture
   * pointing at the clone. The clone shares the same isolated git env.
   */
  shallowClone(depth = 1, ref = "main"): GitFixture {
    // mkdtemp creates an empty dir; git clone is happy to populate an empty dir.
    const cloneDir = fs.mkdtempSync(path.join(os.tmpdir(), "sherlo-git-shallow-"));
    // Run the clone from a known-existing cwd (the target dir is the argument).
    // file:// is required for git to honour --depth against a local path.
    execFileSync(
      "git",
      ["clone", "-q", `--depth=${depth}`, "--branch", ref, `file://${this.dir}`, cloneDir],
      { cwd: os.tmpdir(), encoding: "utf8", env: this.env({}) },
    );
    return new GitFixture(cloneDir);
  }

  /**
   * A full clone of this repo, as a fixture of its own: one git process, where building the same
   * history again costs several per commit. The clone shares the same isolated git env.
   */
  clone(): GitFixture {
    const cloneDir = fs.mkdtempSync(path.join(os.tmpdir(), "sherlo-git-clone-"));
    execFileSync("git", ["clone", "-q", this.dir, cloneDir], {
      cwd: os.tmpdir(),
      encoding: "utf8",
      env: this.env({}),
    });
    return new GitFixture(cloneDir);
  }

  /** A bare copy of this repo, as a fixture of its own: what a git host holds. */
  bareClone(): GitFixture {
    const bareDir = fs.mkdtempSync(path.join(os.tmpdir(), "sherlo-git-bare-"));
    execFileSync("git", ["clone", "-q", "--bare", this.dir, bareDir], {
      cwd: os.tmpdir(),
      encoding: "utf8",
      env: this.env({}),
    });
    return new GitFixture(bareDir);
  }

  /** Introduces an uncommitted change so the working tree is dirty. */
  makeDirty(file = "dirty.txt"): void {
    this.writeFile(file, `uncommitted-${this.commitCount}\n`);
  }

  /** Full SHA of HEAD. */
  head(): string {
    return this.git(["rev-parse", "HEAD"]);
  }

  /** Full SHA of an arbitrary ref. */
  revParse(ref: string): string {
    return this.git(["rev-parse", ref]);
  }

  /** Removes the temp directory. */
  cleanup(): void {
    fs.rmSync(this.dir, { recursive: true, force: true });
  }

  /* ----------------------------------------------------------------------- */

  private env(extraEnv: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
    return {
      ...process.env,
      // Config isolation - the host gitconfig must not influence hashes.
      GIT_CONFIG_GLOBAL: "/dev/null",
      GIT_CONFIG_SYSTEM: "/dev/null",
      GIT_CONFIG_NOSYSTEM: "1",
      // Identity pinning.
      GIT_AUTHOR_NAME: FIXTURE_IDENTITY.name,
      GIT_AUTHOR_EMAIL: FIXTURE_IDENTITY.email,
      GIT_COMMITTER_NAME: FIXTURE_IDENTITY.name,
      GIT_COMMITTER_EMAIL: FIXTURE_IDENTITY.email,
      ...extraEnv,
    };
  }

  /**
   * One pinned commit of a `git fast-import` stream. `markLine` is the commit's mark line or
   * nothing; `treeLines` are its parent lines and file changes.
   */
  private commitBlock(ref: string, markLine: string, message: string, treeLines: string): string {
    const date = this.commitDateEnv().GIT_COMMITTER_DATE;
    return (
      `commit ${ref}\n` +
      markLine +
      `author ${STREAM_IDENTITY} ${date}\n` +
      `committer ${STREAM_IDENTITY} ${date}\n` +
      // `git commit -m` ends a message in a newline, so the same commit ends in one here.
      dataBlock(`${message}\n`) +
      treeLines
    );
  }

  /**
   * Feeds a `git fast-import` stream to one git process, then brings the working tree up to the
   * branch it moved, so the repository reads clean, exactly as after a run of commits.
   */
  private importStream(stream: string, extraArgs: string[] = []): void {
    execFileSync("git", ["fast-import", "--quiet", ...extraArgs], {
      cwd: this.dir,
      input: stream,
      env: this.env({}),
    });
    this.git(["reset", "-q", "--hard"]);
  }

  /** Dual-date pinning for the next commit; advances the deterministic clock. */
  private commitDateEnv(): NodeJS.ProcessEnv {
    const seconds = BASE_EPOCH_SECONDS + this.commitCount * COMMIT_STEP_SECONDS;
    this.commitCount += 1;
    const isoDate = `${seconds} +0000`;
    return {
      GIT_AUTHOR_DATE: isoDate,
      GIT_COMMITTER_DATE: isoDate,
    };
  }
}

export default GitFixture;
