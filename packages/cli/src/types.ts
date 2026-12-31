import { DeviceID, DeviceTheme } from '@sherlo/api-types';
import { PartialDeep } from 'type-fest';
import {
  ANDROID_OPTION,
  ANSWER_COMMAND,
  APPROVE_ALL_OPTION,
  FILE_OPTION,
  RESOLVE_OPTION,
  STORY_OPTION,
  APPROVE_OPTION,
  COMMENT_OPTION,
  REJECT_OPTION,
  REVIEW_COMMAND,
  CONFIG_OPTION,
  DEVICES_OPTION,
  DIAGNOSTICS_OPTION,
  BUNDLE_DIR_OPTION,
  EMIT_BUNDLE_DIR_OPTION,
  EAS_BUILD_ON_COMPLETE_COMMAND,
  EAS_BUILD_SCRIPT_NAME_OPTION,
  EXCLUDE_OPTION,
  GIT_BRANCH_OPTION,
  INCLUDE_OPTION,
  INIT_COMMAND,
  IOS_OPTION,
  JSON_OPTION,
  MESSAGE_OPTION,
  PROFILE_OPTION,
  PROJECT_OPTION,
  PROJECT_ROOT_OPTION,
  TEAM_OPTION,
  TEST_COMMAND,
  TEST_EAS_CLOUD_BUILD_COMMAND,
  VIEW_COMMAND,
  BRANCH_OPTION,
  WAIT_FOR_EAS_BUILD_OPTION,
  WAIT_OPTION,
  WAIT_TIMEOUT_OPTION,
} from './constants';

/* === GENERAL === */

export type Command =
  | typeof TEST_EAS_CLOUD_BUILD_COMMAND
  | typeof EAS_BUILD_ON_COMPLETE_COMMAND
  | typeof TEST_COMMAND
  | typeof VIEW_COMMAND
  | typeof REVIEW_COMMAND
  | typeof ANSWER_COMMAND
  | typeof INIT_COMMAND;

/* === CONFIG === */

export type Config = {
  devices: {
    id: DeviceID;
    osVersion: string;
    theme: DeviceTheme;
    locale: string;
    fontScale: string;
  }[];
  /**
   * The project a push on a person's credential goes to: the team id, a slash and the project's
   * number, such as `k3j9x2ab/4`. Not a secret. Its shape is checked where the credential is
   * resolved (commands/shared/getValidatedCommandParams/validateCommandParams/resolvePushCredential).
   */
  projectId?: string;
  android?: string;
  ios?: string;
  include?: string[];
  exclude?: string[];
  /**
   * Path (relative to this config file) of the sim world DIRECTORY - the source
   * tree that stands in for the app: a `world.json` plus one `<module path>.json`
   * per module. Its presence puts the run in sim mode. See
   * ../commands/test/simWorld.
   */
  simulation?: string;
};

export type InvalidatedConfig = PartialDeep<Config, { recurseIntoArrays: true }>;

/* === OPTIONS === */

export type Options<
  C extends Command | 'any',
  M extends OptionsMode = 'withoutDefaults',
  F extends OptionsFormat = 'raw',
> = CommonOptions<M, F> & CommandOptions[C];

type OptionsMode = 'withoutDefaults' | 'withDefaults';
type OptionsFormat = 'raw' | 'normalized';

type CommonOptions<M extends OptionsMode, F extends OptionsFormat> = {
  [MESSAGE_OPTION]?: string;
  [GIT_BRANCH_OPTION]?: string;
  [INCLUDE_OPTION]?: F extends 'raw' ? string : string[];
  [EXCLUDE_OPTION]?: F extends 'raw' ? string : string[];
  /** The config's `devices` JSON as typed; parsed, but checked only where the config's devices are. */
  [DEVICES_OPTION]?: F extends 'raw' ? string : InvalidatedConfig['devices'];
  [DIAGNOSTICS_OPTION]?: F extends 'raw' ? string : string[];
  [WAIT_OPTION]?: boolean;
  [WAIT_TIMEOUT_OPTION]?: F extends 'raw' ? string : string;
} & (M extends 'withDefaults'
  ? { [CONFIG_OPTION]: string; [PROJECT_ROOT_OPTION]: string }
  : { [CONFIG_OPTION]?: string; [PROJECT_ROOT_OPTION]?: string });

type CommandOptions = {
  [TEST_EAS_CLOUD_BUILD_COMMAND]: {
    [EAS_BUILD_SCRIPT_NAME_OPTION]?: string;
    [WAIT_FOR_EAS_BUILD_OPTION]?: boolean;
  };
  [EAS_BUILD_ON_COMPLETE_COMMAND]: {
    [PROFILE_OPTION]: string;
  };
  /**
   * `sherlo test` carries the union of BOTH its roads' options: the native build
   * paths pick the standard road, everything else belongs to the staged one.
   */
  [TEST_COMMAND]: {
    [ANDROID_OPTION]?: string;
    [IOS_OPTION]?: string;
    [WAIT_OPTION]?: boolean;
    /**
     * Accept a prebuilt bundle directory instead of running the bundler. The
     * directory holds, per platform, the bundle, its assets, its module manifest
     * and a sidecar recording what it was built from - every field of which is
     * checked against this project before the bundle is used. Both roads: the
     * staged road uploads it against the registered base, the standard road
     * against the binaries passed alongside.
     */
    [BUNDLE_DIR_OPTION]?: string;
    /**
     * Produce a bundle directory `--bundle-dir` will accept, then exit. The exact
     * inverse of the flag above, and the only writer of the sidecar it reads.
     * Uploads nothing and creates no build. Staged road only.
     */
    [EMIT_BUNDLE_DIR_OPTION]?: string;
  };
  /**
   * `sherlo view` takes its build as a POSITIONAL argument (see commands/view). Its own options are
   * `--branch`, which picks the newest test of a branch, and `--json`, the whole record for a
   * program to read; everything else it accepts - the config, `--wait`, `--wait-timeout` - is
   * common to every command.
   */
  [VIEW_COMMAND]: {
    [BRANCH_OPTION]?: string;
    [JSON_OPTION]?: boolean;
  };
  /** `sherlo review` takes its test as a POSITIONAL argument (see commands/review). */
  [REVIEW_COMMAND]: {
    [APPROVE_OPTION]?: string[];
    [APPROVE_ALL_OPTION]?: boolean;
    [REJECT_OPTION]?: string[];
    [COMMENT_OPTION]?: string;
    [JSON_OPTION]?: boolean;
  };
  [ANSWER_COMMAND]: {
    [COMMENT_OPTION]?: string;
    [STORY_OPTION]?: string;
    [MESSAGE_OPTION]?: string;
    [FILE_OPTION]?: string;
    [RESOLVE_OPTION]?: boolean;
    [JSON_OPTION]?: boolean;
  };
  /**
   * `sherlo init` names the project with `--project` and the team with `--team`, and spends the
   * saved login to check the project or to choose one (commands/init/project). It takes no token.
   */
  [INIT_COMMAND]: {
    [TEAM_OPTION]?: string;
    [PROJECT_OPTION]?: string;
  };
  any: Partial<
    CommandOptions[typeof TEST_EAS_CLOUD_BUILD_COMMAND] &
      CommandOptions[typeof TEST_COMMAND] &
      CommandOptions[typeof EAS_BUILD_ON_COMPLETE_COMMAND]
  >;
};

/* === COMMAND PARAMS === */

export type CommandParams<C extends Command | 'any' = 'any'> = Config &
  Options<C, 'withDefaults', 'normalized'> & {
    credential: PushCredential;
    /**
     * The config's whole device list. `devices` is cut to a `--platform` job's own platform, while
     * the test's row names every device of the test, whichever job started it.
     */
    testDevices?: Config['devices'];
  };

/**
 * The credential a push or a view spends, and the project it goes to. Resolved once, before any
 * request, by commands/shared/getValidatedCommandParams/validateCommandParams/resolvePushCredential.
 *
 * `token` is what the push hands the server seam, whole, whichever the kind.
 *
 * Only a `person` is the login saved on this computer, and the service refusing a saved login is
 * answered differently from refusing a token somebody gave: the person runs `sherlo login` again
 * (commands/shared/refuseRejectedLogin).
 */
export type PushCredential = ProjectTokenCredential | PersonCredential | GitHubSessionCredential;

/** A project token: the token whole, and the three parts `getTokenParts` slices from it. */
type ProjectTokenCredential = {
  kind: 'projectToken';
  token: string;
  apiToken: string;
  teamId: string;
  projectIndex: number;
};

/** The saved login, and the team and project the config's `projectId` names. */
type PersonCredential = {
  kind: 'person';
  token: string;
  teamId: string;
  projectIndex: number;
};

/** A GitHub Actions job's session, traded for its ID token: good for one repository and team. */
type GitHubSessionCredential = {
  kind: 'github-session';
  token: string;
  teamId: string;
  projectIndex: number;
  repository: string;
};

export type InvalidatedCommandParams<C extends Command | 'any' = 'any'> = InvalidatedConfig &
  Options<C, 'withDefaults', 'normalized'>;

/* === OTHERS === */

export type BuildType = 'preview' | 'development';

export type BinariesInfo = {
  android?: BinaryInfo;
  ios?: BinaryInfo;
};

/**
 * What `getValidatedBinariesInfoAndNextBuildIndex` answers: the per-platform
 * binaries PLUS the one `sdkVersion` it lifted off whichever platform carried
 * it. Validation has already refused the run if neither platform had one, so
 * here the field is present, not optional - and `openBuild` reads it off the
 * top level, never off a platform.
 *
 * Anything that stands between that function and the `openBuild` call (an
 * effects seam, a scripted transcript state) must carry THIS type. Typing such
 * a hop as plain `BinariesInfo` silently drops `sdkVersion` from the type while
 * the value still flows at runtime, and the read at the far end stops
 * compiling.
 */
export type ValidatedBinariesInfo = BinariesInfo & { sdkVersion: string };

export type BinaryInfo = {
  hash: string;
  buildType: BuildType;
  fileName: string;
  s3Key: string;
  buildCreatedAt?: string;
  buildIndex?: number;
  sdkVersion?: string;
  url?: string;
  expoSdkVersion?: string;
  hasExpoDevClient?: boolean;
  androidAbis?: string[];
};

/* === WHAT THE SERVICE ANSWERS, AND WHAT A COMMAND TELLS IT === */

/**
 * What the service says about one platform's quick check, beside the platform's reason: how many
 * stories it checked, how many look different, how many it could not check, how many are captured
 * and how many reuse their last picture, and which files changed.
 */
export type DiffScopeNumbers = {
  // GraphQL sends null for a count the service does not have.
  storiesChecked?: number | null;
  storiesLookDifferent?: number | null;
  storiesCouldNotBeChecked?: number | null;
  storiesCaptured?: number | null;
  storiesReused?: number | null;
  /** The paths of the files the change touched. */
  changedFiles?: string[];
  quickCheck?: 'NOT_NEEDED' | 'RUNNING' | 'FINISHED' | 'FAILED';
  /** Why the quick check failed, when it did. */
  quickCheckFault?: string;
};

/** One platform's entry in the answer's `build.diffScopeInfo.platforms`. */
export type PlatformDiffScope = DiffScopeNumbers & {
  reason?: string;
  isFullCapture?: boolean;
  /** The story files a partial capture takes; for web, the scene files. */
  capturedStoryFilePaths?: string[] | null;
};

/** What `sherlo feedback` sends beside the report. Never a token, a saved login or an environment value. */
export type FeedbackContext = {
  /** The AI agent that ran the command, by name ("Claude Code"); absent when a person did. */
  agent?: string;
  /** The last Sherlo command this project ran, with its error lines, when one is recorded. */
  lastCommand?: { command: string; exitCode: number; errorLines: string[]; logFile?: string };
  cliVersion: string;
  sdkVersion?: string;
  reactNativeVersion?: string;
  expoVersion?: string;
  storybookVersion?: string;
  packageManager?: string;
  operatingSystem: string;
  /** The team and project number the config's token names; the service picks the sender's team from it. */
  project?: { teamId: string; projectIndex: number };
  devices?: Config['devices'];
};

/**
 * ONE PLATFORM OF A BUILD, as `getBuildStatus` answers it (the wire shape in
 * ../helpers/buildStatusRequest): service-known facts beside the facts the push reported about
 * itself ({@link PushFacts}).
 */
export type BuildStatusPlatform = {
  /** Whether this platform's app build reached the run. `false`: a split or EAS run still waits for it. */
  arrived: boolean;
  /**
   * The capture plan the service decided for this platform, read off the stored decision
   * (`diffScopeInfo.platforms`), never off the run's results - so a canceled build still has it.
   * `null` while there is no decision: Diff Scope off, or a split run not sealed yet.
   */
  capture?:
    | ({
        /** `true`: every story in the bundle was captured. */
        full: boolean;
        /** The service's sentence for the decision ("SharedButton.tsx changed"). */
        reason: string | null;
        /** The story files captured, as paths. Empty when `full`. */
        storyFiles: string[];
        /** The quick check's state and the story counts sit inside the capture plan, as the service has them. */
      } & DiffScopeNumbers)
    | null;
  /** Where the app build came from. `null` before the platform arrived. */
  appBuild?: {
    /** `uploaded`: this run sent an app build. `stored`: it took one Sherlo already held. */
    from: 'uploaded' | 'stored';
    /** The test the stored app build was first uploaded in. Only with `from: stored`. */
    storedFromTest?: number | null;
    /** How the push made the app build it uploaded, as the push reported it. Only with `from: uploaded`. */
    madeBy?: PushFactsPlatform['madeBy'] | null;
    /** Why a new app build was made, as the push reported it. */
    why?: PushFactsPlatform['why'] | null;
    /** What changed natively since the stored app build, as the push reported it, with `why: native-changed`. */
    nativeChanges?: string[] | null;
  } | null;
  /** How many stories the pushed bundle holds, as the push counted them. */
  storiesInBundle?: number | null;
  /** How many scenes the pushed bundle holds, as the push counted them. */
  scenesInBundle?: number | null;
};

/**
 * WHAT ONLY THE PUSH KNOWS about one platform it delivers - the machine that made the app build is
 * the only witness, so the push reports it on `openBuild`, `joinBuild` or the EAS hook's
 * `asyncUpload`, the service stores it on the build run, and `getBuildStatus` echoes it
 * ({@link BuildStatusPlatform}). Self-reported: the CLI vouches for itself, so nothing the web app
 * trusts may be decided from it.
 *
 * The push composes them where it already decides each fact (./commands/test/appBuild/pushFacts)
 * and sends them with these calls; the calls' posed `with` names them.
 */
export type PushFactsPlatform = {
  /**
   * How the app build was made: `compiled` on this machine, taken from the local `build-cache`,
   * made by the project's own build `command`, or by `eas`. Absent when the push sent no app build
   * (it took a stored one).
   */
  madeBy?: 'compiled' | 'build-cache' | 'command' | 'eas';
  /** Why a new app build was made: `nothing-stored` for this platform yet, or `native-changed` since the stored one. */
  why?: 'nothing-stored' | 'native-changed';
  /** The native files and modules that changed since the stored app build, with `why: native-changed`. */
  nativeChanges?: string[];
  /** How many stories the pushed bundle holds. */
  storiesInBundle?: number;
  /** How many scenes the pushed bundle holds. */
  scenesInBundle?: number;
  /** The processor types the Android app holds, as sorted names, when the tool read them from it. */
  abis?: string[];
};
