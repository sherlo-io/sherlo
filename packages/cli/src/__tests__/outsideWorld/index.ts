/**
 * THE OUTSIDE WORLD of the command-line tool, faked for a test: the service it calls, the programs
 * it starts, the project it stands in, the person's home folder, the clock and the terminal. A test
 * gives it answers, runs the tool's own code for real, and reads back what reached the outside.
 *
 *     const world = await openOutsideWorld();
 *     afterEach(() => world.close());
 *
 * It imports none of the tool's modules, so moving the tool's code never changes it. `git`, `tar`
 * and the file system stay real, inside a temp folder of the test's own.
 */
import fs from 'fs';
import os from 'os';
import path from 'path';
import { expect, vi } from 'vitest';
import { fakePrograms } from './programs';
import { createProject, type ProjectFiles } from './project';
import { startService } from './service';
import { fakeTerminal } from './terminal';

export type OutsideWorld = Awaited<ReturnType<typeof openOutsideWorld>>;

/** The variables that tell the tool where it runs: a CI service, a coding agent, a signed-in person. */
const CLEARED_VARIABLES = [
  // The CI services.
  /^(CI|CONTINUOUS_INTEGRATION|TF_BUILD|JENKINS_URL|CM_BRANCH)$/,
  /^(CI|GITHUB|ACTIONS|RUNNER|GITLAB|CIRCLE|CIRCLECI|BITRISE|BUILDKITE|BITBUCKET|TRAVIS)(_|$)/,
  /^(SYSTEM|BUILD|EAS|EXPO)_/,
  // The coding agents.
  /^(CLAUDE|CLAUDECODE|CODEX|CURSOR|OPENCODE|GEMINI|ANTIGRAVITY|BOLT|REPLIT|RORK|KIRO|MUSE)(_|$)/,
  /^(PI_CODING_AGENT|CLINE_WRAPPER_PATH|KILO|KILOCODE_VERSION|KILO_RUN_ID)$/,
  /^COPILOT_/,
  // The package manager and the git hook a test run may stand in.
  /^(npm|GIT)_/,
  /^ANDROID_/,
  // The tool's own, apart from the two every unit test runs with (see `vitest.config.ts`).
  /^SHERLO_(?!SAVED_LOGIN_STORE$|APP_URL$)/,
];

/** How far the clock moves at a time while something is still running (see `clock.passUntil`). */
const CLOCK_STEP_MS = 100;

export async function openOutsideWorld() {
  const environment = { ...process.env };
  const workingFolder = process.cwd();
  // The real path: a program started in it reports that one, and the system temp folder is a link.
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'outside-world-')));
  const home = path.join(root, 'home');
  const configHome = path.join(home, '.config');
  fs.mkdirSync(configHome, { recursive: true });

  for (const name of Object.keys(process.env)) {
    if (CLEARED_VARIABLES.some((cleared) => cleared.test(name))) delete process.env[name];
  }

  const service = await startService();
  const programs = fakePrograms(root);
  const terminal = fakeTerminal();

  Object.assign(process.env, {
    HOME: home,
    XDG_CONFIG_HOME: configHome,
    SHERLO_API_URL: service.url,
    SHERLO_SAVED_LOGIN_STORE: 'file',
    PATH: `${programs.folder}${path.delimiter}${environment.PATH}`,
    ANDROID_HOME: programs.androidHome,
    BROWSER: path.join(programs.folder, 'browser'),
    OUTSIDE_WORLD_NPX: '1',
  });

  const clock = {
    /** Stops the clock at this moment: from here it moves only as the test says. */
    freeze(isoDate: string) {
      vi.useFakeTimers({
        now: new Date(isoDate),
        toFake: ['Date', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'],
      });
    },
    /** Moves the frozen clock on, running every wait that ends on the way. */
    async advance(ms: number) {
      await vi.advanceTimersByTimeAsync(ms);
    },
    /** Moves the frozen clock on until `running` ends, so its waits take no real time. */
    async passUntil<Value>(running: Promise<Value>): Promise<Value> {
      let ended = false;
      const markEnded = () => (ended = true);
      running.then(markEnded, markEnded);
      while (!ended) await vi.advanceTimersByTimeAsync(CLOCK_STEP_MS);
      return running;
    },
    /**
     * Like `passUntil`, for a run that asks the service between its waits: real time passes between
     * the steps, so a request on its way arrives before its own time limit does, which is ten steps.
     */
    async passWaits<Value>(running: Promise<Value>): Promise<Value> {
      let ended = false;
      const markEnded = () => (ended = true);
      running.then(markEnded, markEnded);
      const step = async () => {
        await vi.advanceTimersByTimeAsync(1000);
        return ended;
      };
      await expect.poll(step, { interval: 10, timeout: 30_000 }).toBe(true);
      return running;
    },
  };

  return {
    /** The temp folder everything of this world is in. */
    root,
    /** The person's home folder. */
    home,
    service,
    programs,
    clock,
    terminal: terminal.set,
    type: terminal.type,
    run: terminal.run,

    /** Makes a project, stands in it, and gives its path. */
    project(files: ProjectFiles = {}, { git = false, gradlew = false } = {}): string {
      const projectRoot = createProject(root, files, { git });
      if (gradlew) programs.placeIn(path.join(projectRoot, 'android'), 'gradlew');
      process.chdir(projectRoot);
      return projectRoot;
    },

    /** The logins kept on this machine, by the address of the service each was made against. */
    savedLogins(records: Record<string, { token: string; email: string }>) {
      const folder = path.join(configHome, 'sherlo');
      fs.mkdirSync(folder, { recursive: true, mode: 0o700 });
      fs.writeFileSync(path.join(folder, 'credentials.json'), JSON.stringify(records), {
        mode: 0o600,
      });
    },

    /** Gives back everything the test had before, and removes the temp folder. */
    async close() {
      vi.useRealTimers();
      vi.restoreAllMocks();
      terminal.restore();
      process.chdir(workingFolder);
      for (const name of Object.keys(process.env)) {
        if (!(name in environment)) delete process.env[name];
      }
      Object.assign(process.env, environment);
      await service.close();
      fs.rmSync(root, { recursive: true, force: true });
    },
  };
}
