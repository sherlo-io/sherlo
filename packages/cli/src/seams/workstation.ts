/**
 * THE WORKSTATION SEAM - the things `sherlo init` does TO this machine rather than reads off it.
 *
 *     live   - the package manager and `pod install`, run inside the project; the person at the
 *              keyboard, and the key they press.
 *     posed  - the pose's `workstation`: the package the manager answered with, whether the pods
 *              installed, and whether anybody was there to press Enter.
 *
 * `sherlo init` is the one command that ACTS on the machine. It runs the package manager to add
 * Sherlo, runs `pod install` when the project has an iOS Podfile, and stops at a prompt until
 * somebody presses Enter. None of these exists on a machine that only has the pose - there is no
 * registry to install from, no CocoaPods, and no keyboard to press - so all of them are here,
 * behind one answer, and the shipped code around them runs unforked: the spinners, the beep, the
 * prompt's own words, the erase, the cancel branch, every printed line.
 *
 * THE POSED HALF NEVER PRINTS, and that is the boundary. The prompt's bytes belong to
 * ../commands/init/helpers/waitForEnterPress, which still writes them itself; what a pose answers
 * is only whether there is somebody to ask and what they did. A pose that could put a byte on the
 * screen would be supplying words, and a pose may never supply a word.
 *
 * WHAT IS NOT HERE. The progress init reports rides ../seams/serverCalls (the pose's `api`
 * `trackCliInit`). WHICH package manager the project uses is no act: it is read from its files.
 *
 * ------------------------------------------------------------------------
 * WHY AN UNANSWERED INSTALL IS RECORDED AND NOT THROWN.
 *
 * The tool turns a failed install into its own refusal - "Failed to install Sherlo automatically",
 * or "Failed to install Pods automatically" - and ends the run there. A posed install that threw
 * would therefore replace the screen the pose exists to show with the tool's install-failure
 * screen, and whoever read it would be looking at a product state the pose never described. So the
 * refusal is RECORDED, the run carries on, and the refusal block printed under the screen - with
 * exit 1 - is what says the pose owed an answer. It is the same reason ../seams/serverCalls
 * records rather than only throws.
 *
 * THE PROMPT IS THE OTHER WAY ROUND. A pose with no `workstation` is a terminal nobody sits at, so
 * the question "is somebody there" THROWS its refusal, and the tool's own cancel branch prints
 * "Setup cancelled" - which is what a real run whose terminal went away gets. The same branch is
 * what a pose stating `enter: "closed"` is asking to see.
 *
 * A CHOICE (`chooseOne`) is the person at the keyboard too, so it is here: the live half asks it
 * through `@inquirer/prompts`. A pose has no way to state an answer, so the posed half refuses it;
 * a test that needs an answer installs a workstation of its own.
 *
 * THE FILES: ./liveWorkstation is the live half, ./posedWorkstation the posed half, and
 * ./installFailures what a failed install throws in both. The live Storybook install is
 * ./liveStorybookInstall, with ./storybookTrim for the files it changes and ./asyncStorageRelease
 * for the iOS version async-storage needs.
 */
import type { TeamFeatureFlags } from '../render/teamList';
import type { AsyncStorageRelease } from './asyncStorageRelease';
import { liveWorkstation } from './liveWorkstation';

export { liveWorkstation };
export { posedWorkstation, type PosedWorkstation } from './posedWorkstation';

/** Every act `sherlo init` performs on the machine it runs on, and nothing else. */
export type Workstation = {
  /**
   * The version of the Sherlo CLI running setup, e.g. `3.0.1`: the SDK setup asks for is read off
   * it. A pose names it to draw a release (a release-day install, a major not on the registry yet)
   * while the tool itself is a prerelease.
   */
  sherloVersion(): string;

  /** Add one package to the project through its package manager. */
  addPackage(params: {
    /** The package the command asked for, e.g. `@sherlo/react-native-storybook`. */
    packageSpec: string;
    /** The whole command line, e.g. `yarn add -D @sherlo/react-native-storybook`. */
    command: string;
    projectRoot: string;
    env?: NodeJS.ProcessEnv;
  }): Promise<void>;

  /**
   * Set Storybook's lite setup up in a project that has none: run
   * Storybook's installer with its install skipped, trim what it added that setup does not keep,
   * write `.rnstorybook/index.ts`, then install once. Answers whether it wrote pnpm's `allowBuilds`
   * answer for esbuild into `pnpmSettingsFile`, without which pnpm stops the install, so the
   * checklist can say the person's pnpm settings changed. A failure is a {@link
   * StorybookInstallFailure}, naming which of the two runs failed.
   */
  installStorybook(params: {
    /** Storybook's installer, e.g. `yarn dlx create-storybook@11.0.1 --type react_native ...`. */
    installerCommand: string;
    /** The install after the trim, e.g. `yarn add @storybook/react-native@11.0.1 ...`. */
    command: string;
    projectRoot: string;
    /**
     * The `pnpm-workspace.yaml` pnpm reads its settings from: the workspace root's in a pnpm
     * monorepo, else the project's own. pnpm never reads one in an app folder of a workspace.
     */
    pnpmSettingsFile: string;
  }): Promise<{ updatedPnpmSettings: boolean }>;

  /**
   * The release of async-storage setup would add, and the iOS version its podspec declares: the
   * newest for `latest`, or the one version named. Null when it cannot be read, which setup treats
   * as a release it cannot vouch for and skips. A pose states no registry, so the posed half
   * answers null.
   */
  readAsyncStorageRelease(version: string): Promise<AsyncStorageRelease | null>;

  /** Run `pod install` in the project's iOS folder. */
  installPods(params: {
    /** The whole command line, e.g. `cd ios && pod install`. */
    command: string;
    projectRoot: string;
    /**
     * Whether the command runs with SHERLO_BUILD unset, which links Sherlo into
     * the app target's debug-mapped configurations only.
     */
    sherloBuildUnset?: boolean;
  }): Promise<void>;

  /**
   * Whether the project's installed pods already match its Podfile.lock and link Sherlo into a
   * configuration, so `pod install` would change nothing that matters and is skipped.
   */
  podsAreCurrent(iosFolder: string): boolean;

  /** What the service said about the team of the chosen project; undefined, which is off, if unasked. */
  scenesFlag(): 'on' | 'off' | undefined;
  /** What the service said about agent skills for that team; undefined, which is off, if unasked. */
  agentSkillsFlag(): 'on' | 'off' | undefined;
  /** Ask the service about that team and keep the answer for `scenesFlag()`; a pose asks nothing. */
  askScenesFlag(configProject: unknown): Promise<void>;
  /**
   * Settle setup's team flags, kept for `scenesFlag()` and `agentSkillsFlag()`: `listedFlags` when
   * setup listed the teams, so nothing is asked twice; with none, the service is asked about the
   * team of `configProject` with `personalToken`, the login setup found the project with. A failed
   * call rejects, so setup refuses it rather than read the flags as off. A pose answers from its
   * `api`, as a real run is answered.
   */
  settleTeamFlags(
    configProject: string,
    listedFlags: TeamFeatureFlags | undefined,
    personalToken: string
  ): Promise<void>;

  /** Run one git command line in the project folder; rejects when git fails (not a git folder). */
  readGit(params: { command: string; projectRoot: string }): Promise<string>;

  /**
   * The real host behind an SSH host name, as this machine's SSH config maps it: `ssh -G <host>`
   * prints the configuration after its Host and Match blocks, and its `hostname` line is the answer
   * (`github-work` -> `github.com`). Null when ssh is missing or fails.
   */
  readSshHostName(host: string): Promise<string | null>;

  /**
   * How long modern Yarn holds a new version back, in minutes: `yarn config get npmMinimalAgeGate`
   * in the project folder prints the setting parsed to its unit, minutes (Yarn's plugin-npm
   * declares it a DURATION in MINUTES, default `1d`, so 1440). Null when Yarn cannot answer.
   */
  readYarnAgeGateMinutes(projectRoot: string): Promise<number | null>;

  /** The version `pnpm --version` prints in this folder, null when pnpm cannot answer. */
  readPnpmVersion(folder: string): Promise<string | null>;

  /**
   * Storybook's own loader (`storybook/internal/common`) as the app has it installed: setup reads
   * the app's story list through it, so a story file counts only where Storybook itself would load
   * it. Throws when the app has no `storybook` package.
   */
  storybookLoader(projectRoot: string): StorybookLoader;

  /** The app's resolved Expo config as JSON text, from Expo's own command; rejects when it fails. */
  readExpoConfig(projectRoot: string): Promise<string>;

  /** Whether there is a person at the keyboard who could answer a prompt at all. */
  somebodyIsAtTheKeyboard(): boolean;

  /**
   * Take the keyboard, then call `showPrompt`, then wait for the key they press: Enter resolves, a
   * kill key rejects and the setup is cancelled. The prompt is shown only after the keyboard is
   * taken, so a key pressed the moment it appears is not echoed.
   */
  readEnterPress(showPrompt: () => void): Promise<void>;

  /** Ask the person to pick one of the choices, and answer the value of the one they picked. */
  chooseOne<Value>(params: {
    question: string;
    choices: { name: string; value: Value }[];
  }): Promise<Value>;
};

/**
 * The two parts of `storybook/internal/common` setup calls: the app's main config, loaded the way
 * Storybook loads it, and its `stories` turned into the matchers Storybook tests a file against
 * (a file's path from the app folder, written `./src/Button.stories.tsx`).
 */
export type StorybookLoader = {
  loadMainConfig(options: { configDir: string; cwd: string }): Promise<{ stories?: unknown }>;
  normalizeStories(
    stories: unknown,
    options: { configDir: string; workingDir: string }
  ): { importPathMatcher: RegExp }[];
};

let installed: Workstation = liveWorkstation;

/** The workstation in force. */
export function workstation(): Workstation {
  return installed;
}

/** Install a workstation for the duration of one posed run; the returned function undoes it. */
export function installWorkstation(next: Workstation): () => void {
  const previous = installed;
  installed = next;
  return () => {
    installed = previous;
  };
}
