/**
 * THE TRANSCRIPT SEGMENT UNION - what the CLI emits, before anyone decides where
 * it goes (SHERLO CLI render layer).
 *
 * A CLI transcript is not one string. The CLI prints PROGRESSIVELY - a developer
 * watches `🤖 Building android bundle...` while the bundler runs, and only then
 * sees the size line. So the render layer is per-SEGMENT, not per-transcript:
 *
 *     logic  --emit(segment)-->  renderSegment  -->  sink  -->  stdout | buffer
 *
 * The real CLI's sink writes each segment as it arrives, so nothing about the
 * user's experience changes. An expectation producer's sink appends to an array.
 * Byte-identity holds because a transcript is exactly the concatenation of its
 * segments, in order.
 *
 * A SEGMENT CARRIES DATA, NEVER TEXT. Every literal, emoji, chalk call and blank
 * line lives in ./renderSegment - so a producer cannot render a sentence the CLI
 * would not have printed: it supplies only the state, and the same renderer turns
 * that state into bytes for the real run and for the expectation.
 *
 * BLANK LINES ARE CONTENT. Several of these segments begin or end with a blank
 * line, and a committed fixture compares byte-for-byte - so a `.filter(Boolean)`
 * anywhere downstream of a renderer is a product bug, not a tidy-up.
 */
import { Platform } from '@sherlo/api-types';
import type { IosConfigurationSource } from './appBuild';
import type { BundleFormat } from '../helpers';
import type { Config, FeedbackContext } from '../types';
import type { ViewJson, ViewStory } from './buildView';
import type { AnswerRecord } from './answer';
import type { ReviewRecord, ReviewWaitingRecord } from './review';
import type { ProjectCreatedLines } from './projectCreated';
import type { TeamCreated } from './teamCreated';
import type { ProjectList } from './projectList';
import type { OpenedStory } from './openedStory';
import type { CapturedStory } from './capturedStory';
import type { OpenedScene } from './openedScene';
import type { CapturedScene, ScenePicture } from './sceneTypes';
import type { AllScenesSummary } from './capturedAllScenes';
import type { SceneRunLine } from './sceneRunLine';
import type { CoverageScreen } from './coverage';
import type { TeamList } from './teamList';
import type { AppFailedToStart, VerdictScreen } from './verdictCloser';
import type { FeedbackKind, LastCommand } from './feedback';
import type { IntroducedCommand, PlatformCapture, SherloProject, ScreenKind } from './testSteps';
import type { PlatformRow, RowsAbove, TestWaitsFor } from './runRows';
import type { NoPicture, RunFailure } from './waitDetail';
// capturedLog is the print side of `sherlo capture --logs`, kept apart from ./capturedStory - see
// ./capturedLog's own header for why.

/** Which of the process's two streams a segment is written to. */
export type TranscriptStream = 'stdout' | 'stderr';

/**
 * One printable block of a sherlo CLI transcript.
 *
 * Every family shares ONE union and ONE renderer on purpose: the intro is the same intro, and a
 * second union would be a second place for a literal to drift.
 */
export type TranscriptSegment =
  /** The gradient wordmark, the tagline and the trailing blank line. */
  | { kind: 'intro'; webApp?: boolean }
  /** `Testing your app...` - the line under the logo saying what the command is doing. See ./testSteps. */
  | { kind: 'command-intro'; command: IntroducedCommand }
  /** `Signed in through GitHub as acme-mobile/shop-app` - the credential was GitHub's ID token. */
  | { kind: 'signed-in-through-github'; repository: string }
  /**
   * `::notice title=Sherlo skipped this run::...` - GitHub is not connected yet and the workflow
   * asked for a notice instead of a failure (`SHERLO_UNTIL_CONNECTED: notice`). The run ends green.
   */
  | { kind: 'until-connected-notice'; repository: string; teamName: string }
  /**
   * `Bundling the JavaScript for 🤖 Android...` - a step in progress (./stepInProgress): a spinner
   * in a terminal, which simply goes when the bundle is made, and one plain line in a log.
   */
  | { kind: 'platform-bundle-start'; platform: Platform }
  /**
   * The bundle the bundler made. It prints nothing: bundling and uploading are one wait, and the
   * step a person reads is the test it starts; a bundle's format and asset count are not theirs.
   */
  | {
      kind: 'platform-bundle-built';
      bundlePath: string;
      bundleSizeMb: number;
      bundleFormat: BundleFormat;
      bundler: 'expo' | 'rn';
    }
  /** The bundler's assets - emitted only when it produced an assets dir. Prints nothing, as above. */
  | { kind: 'platform-bundle-assets'; assetCount: number }
  /**
   * `✔ Used your JavaScript       🤖 Android bundle.android.js, from --bundle-dir`.
   *
   * The honest line for `--bundle-dir`. It deliberately does NOT reuse
   * `platform-bundle-built`: a run that skipped bundling must SAY it skipped
   * bundling, or a caller whose supply road silently broke would read a transcript
   * claiming work that never happened.
   */
  | {
      kind: 'platform-bundle-supplied';
      platform: Platform;
      bundlePath: string;
      bundleSizeMb: number;
      bundleFormat: BundleFormat;
      bundler: 'expo' | 'rn';
    }
  /** `  ! <note>` - an advisory about a supplied bundle that is NOT a refusal. */
  | { kind: 'platform-bundle-supplied-note'; note: string }
  /** `📦 Emitting bundle directory to <dir>...`, wrapped in its own blank lines. */
  | { kind: 'bundle-emit-header'; bundleDir: string }
  /** `  ✓ Emitted android bundle (6 assets)` - one per platform written. */
  | { kind: 'platform-bundle-emitted'; platform: Platform; bundleDir: string; assetCount: number }
  /** `  ✗ <message>` - a bundling failure, already carrying its own fallback line. */
  | { kind: 'platform-bundle-failed'; message: string }
  /** `Couldn't get git info <error>` - on stderr, the one degrade the family shows. */
  | { kind: 'git-info-unavailable'; error: unknown }
  /**
   * `! Couldn't fetch the git history: <git's reason>` - the tool deepened a shallow clone itself
   * and git refused. `reason` is git's own sentence, on one line. The build goes on.
   */
  | { kind: 'git-history-fetch-refused'; reason: string }
  /**
   * `! Branching is off: this project has no main branch.` - neither the settings nor the clone nor
   * the git host named one, so every build is judged a main build. `project` addresses its settings.
   */
  | { kind: 'branching-off'; project: SherloProject }
  /* ---------------------------------------------------------------------- *
   * THE PUSH SPINE. The order below is the order a push prints them.        *
   * ---------------------------------------------------------------------- */
  /**
   * `Uploading the 🤖 Android app build (61.4 MB)...` - a step in progress (./stepInProgress),
   * a spinner in a terminal that leaves no line, and one plain line in a log, printed BEFORE the
   * bytes go up. A print site that sends no `platform` gets a line that names none.
   */
  | { kind: 'binary-uploading'; sizeMb: string; platform?: Platform }
  /** `   Upload failed (attempt 1 of 3), trying again...` - the per-attempt notice. */
  | { kind: 'binary-upload-retry'; attempt: number; maxRetries: number }
  /**
   * `🤖 Android  ✔ Reused from Test 3` - one platform's row (./runRows), printed alone: in a log,
   * the moment the run knows it (../commands/test/platformRows), and as the whole of a `--platform`
   * job whose config tests nothing on that platform.
   */
  | { kind: 'platform-row'; row: PlatformRow }
  /**
   * `Test 3      ✔ Started: 3 of 24 stories on 2 devices (Pixel 7, iPhone 15)`, under the platforms'
   * rows, with the story files it captures under it (./runRows) - the test is open and running.
   * `capture` is per platform as openBuild recorded it, absent where the server recorded no
   * decision; `devices` is absent where the print site does not know them, and the row then ends at
   * what it captures.
   */
  | {
      kind: 'test-started';
      buildIndex: number;
      devices?: Config['devices'];
      capture?: PlatformCapture[];
      rowsAbove: RowsAbove;
    }
  /**
   * `! <warning>` in yellow, or a note as it is, optionally with a `Learn more:` line.
   *
   * The one segment that carries TEXT rather than data, and deliberately: the
   * message is a value computed by logic (a stageability reason from
   * `checkStageable`, an error's own `.message`), not a sentence this layer
   * would otherwise own. A scenario still cannot write one, because a scenario
   * declares wire state and never emits.
   */
  | { kind: 'notice'; level: 'warning' | 'info'; message: string; learnMoreLink?: string }
  /**
   * The closer of a run that reached a build: `🔗 Review: <url>` - the address printed once, on
   * the line with the emoji, for a machine and a person alike; the
   * GitHub Action reads it off that line (actions/lib/cliOutputs.mjs).
   *
   * With `testIndex`, the run did not wait for its verdict, and the link sits in init's `👉 Next
   * step` section with the command that waits for it. Without it, the link stands alone: the
   * ending of a run that waited, a split job whose run starts in the other job, or a print site
   * that does not know the test yet.
   *
   * `projectWithNoCiToken`, only beside `testIndex`: the section gets a second step, running Sherlo
   * on every pull request, linking this project's page. Set only on a person's terminal while the
   * project has no CI token (../commands/test/closeTheRun), so a log never carries it.
   */
  | { kind: 'results-url'; url: string; testIndex?: number; projectWithNoCiToken?: SherloProject }
  /** Machine-readable `key=value` answer lines. A key with no value is not printed. */
  | { kind: 'output-keys'; entries: Record<string, string | number | boolean | undefined> }
  /* ---------------------------------------------------------------------- *
   * APP BUILDS - what `sherlo test` prints when a platform needs a new app  *
   * build and the tool builds it itself, and what `sherlo build` prints.    *
   * See ./appBuild. The order below is the order a build prints them.       *
   * ---------------------------------------------------------------------- */
  /**
   * `sherlo build` found its app build in the local build cache:
   * `✔ Built the Android app  (already done)`. `sherlo test` says it in the platform's row.
   */
  | { kind: 'app-build-cached'; platform: Platform }
  /**
   * `Generating the Android folder with expo prebuild...` - a step in progress (./stepInProgress),
   * only for an Expo app with no native folder.
   */
  | { kind: 'app-build-generating'; platform: Platform }
  /** `Building the Android app with Gradle...` - a step in progress, shown while the compile runs. */
  | { kind: 'app-build-compiling'; platform: Platform }
  /**
   * What an iOS build picked, said once before the compile: the scheme (and the ones passed over)
   * and the configuration with where it came from (./appBuild `renderIosBuildPicked`).
   */
  | {
      kind: 'app-build-picked-ios';
      scheme: string;
      passedOverSchemes: string[];
      configuration: string;
      configurationFrom: IosConfigurationSource;
    }
  /**
   * `sherlo build` built an app: `✔ Built the Android app      in 1m 28s (log: ...)`. The duration
   * arrives in whole seconds, measured by logic: the renderer reads no clock. (`sherlo test` says it
   * in the platform's row.)
   */
  | { kind: 'app-build-done'; platform: Platform; seconds: number; logPath: string }
  /**
   * `sherlo build`'s failed build: its duration, the build tool's last lines verbatim, where the
   * full log is - and the help block, since the run ends there.
   */
  | {
      kind: 'app-build-failed';
      platform: Platform;
      seconds: number;
      lastLines: string[];
      logPath: string;
    }
  /**
   * `sherlo test` stopped on a failed app build, testing nothing: the platforms' rows (the failed
   * one with what changed under it), the build tool's last lines, what to do, and help (./runRows).
   */
  | {
      kind: 'test-stopped-on-failed-build';
      rowsAbove: RowsAbove;
      lastLines: string[];
      /** The project the run pushes to: the "build on CI" line links its page. */
      project?: SherloProject;
    }
  /** `sherlo build`'s ending: the `👉 Next step` section naming what the kept app build is for. */
  | { kind: 'app-build-next-step' }
  /**
   * `Starting EAS builds...` - a step in progress, while Expo is asked to start them. It leaves no
   * line: each platform's row says it is building on EAS.
   */
  | { kind: 'eas-builds-starting'; platforms: Platform[] }
  /** The EAS profile reads variables kept on Expo's servers, which a local build cannot read. */
  | { kind: 'eas-hosted-variables'; profile: string; environment: string }
  /**
   * `Test 1      ✔ Opened: starts when ...`, under the platforms' rows - the test is open and
   * waits for the builds still to come: the other job's platform in a split CI run, or the EAS
   * builds (./runRows). The build that comes in last emits `test-started`, like any test that starts.
   */
  | {
      kind: 'run-waits-for-builds';
      buildIndex: number;
      waitingFor: TestWaitsFor;
      rowsAbove: RowsAbove;
    }
  /* ---------------------------------------------------------------------- *
   * THE VERDICT FAMILY - what `--wait` prints while it polls, and what       *
   * it prints when the build reaches a terminal state.                      *
   * ---------------------------------------------------------------------- */
  /**
   * One bare `console.log()`.
   *
   * Every verdict closer in this family sits between two of them. Baking that
   * frame into each closer would be nine copies of one print call, and a tenth
   * closer would be free to forget it - so the frame is a segment the wait loop
   * emits around a closer, which is exactly the shape the shipped code had.
   */
  | { kind: 'blank-line' }
  /** `Waiting for Test 7 to finish (up to 45 min)...`, a step in progress (./stepInProgress); `testIndex` here and below names the test, none says "the test". */
  | { kind: 'wait-header'; timeoutMinutes: number; testIndex?: number }
  /** The wait for the quick check, a step in progress (./stepInProgress): `words` are its one line. */
  | { kind: 'quick-check-waiting'; words: string }
  /**
   * The wait's own step, printed where its spinner was, above the verdict. `seconds` is how long the
   * wait took, given only when the wait saw the test start - `sherlo test --wait`, which printed the
   * test's row, so the step stands under it: `            ✔ Finished in 3m 5s` (./runRows).
   * `sherlo view <n> --wait` did not, and its step names the test: `✔ Finished Test 14`.
   */
  | { kind: 'test-finished'; testIndex: number; seconds?: number }
  /** `   Running` - reprinted only when the wire's `runStatus` CHANGES. A log's line only. */
  | { kind: 'wait-progress'; runStatus: string }
  /**
   * `   still running... (5m elapsed)`.
   *
   * Both values arrive already computed because both come from the CLOCK, which
   * a renderer may not read: the label is `running` where the wire says
   * `inProgress`, and the elapsed minutes are measured against the loop's own
   * start time.
   */
  | { kind: 'wait-heartbeat'; statusLabel: string; elapsedMinutes: number }
  /** `   Network error, retrying... (<message>)` - a transient blip, not a verdict. */
  | { kind: 'wait-network-retry'; message: string }
  /** `   Test not found yet, retrying...`. */
  | { kind: 'wait-build-not-found' }
  /** `✖ <message>` - a credential refused mid-poll, which is not retryable. */
  | { kind: 'wait-auth-failed'; message: string }
  /** The deadline closer, both lines. */
  | { kind: 'wait-timed-out'; timeoutMinutes: number; testIndex?: number }
  /** The Ctrl-C closer: the waiting stopped, the run did not. */
  | { kind: 'wait-interrupted'; testIndex?: number }
  /**
   * The green verdict, as a section: `✅ All stories passed`. `holds` names what the build holds
   * (`stories` when absent). With `noPicture` it never says all passed: `⚠️ 44 stories tested, 2 with no picture`.
   */
  | { kind: 'verdict-passed'; holds?: ScreenKind; noPicture?: { tested: number; count: number } }
  /**
   * The compact closer for a build the server closed without a device run, under the platforms'
   * rows: `Test 15     ✔ Finished: nothing to test: no change reaches any story` (./runRows).
   * `reason` is the server's own prose, printed verbatim after the colon.
   */
  | { kind: 'verdict-server-bypassed'; reason: string; testIndex: number; rowsAbove: RowsAbove }
  /**
   * `⚠️ 3 stories need review`, as a section, then the screens that
   * need a person BY NAME when the wait learned them, and the build's own tally
   * when it did not. See ./verdictCloser's {@link renderVerdictReviewRequired}.
   */
  | {
      kind: 'verdict-review-required';
      /** Every screen the build has, in the order `sherlo view` lists them. Absent on an older API. */
      screens?: VerdictScreen[];
      /** The build's tally, printed when the screens name nobody. */
      counts: { unreviewed: number; reported: number };
      /** What the build holds (`stories` when absent); the screens are counted as that. */
      holds?: ScreenKind;
    }
  /** `✖ Running Test 14 failed`, the state it ended in, the server's error blob if any, and help. */
  | {
      kind: 'verdict-run-errored';
      runStatus: string;
      runError: unknown;
      testIndex?: number;
      appFailed?: AppFailedToStart;
    }
  /* ---------------------------------------------------------------------- *
   * GATED. The three kinds below are emitted by the shipped wait loop, but   *
   * ONLY for a build the server marked `showsOnlyBranchChanges` - a project  *
   * that opted into sparse builds. They are reachable only from             *
   * `decideSparseBuildVerdict` (commands/test/sparseBuildVerdict.ts); a build with *
   * no gate on it never reaches any of them. See that module's header.       *
   * ---------------------------------------------------------------------- */
  /** `✅ No visual changes` / `All snapshots match their baselines.` (the check's own copy). */
  | { kind: 'verdict-no-changes' }
  /** `3 captured on this branch, 41 carried over unchanged.` - the sparse accounting. */
  | { kind: 'verdict-capture-accounting'; captured: number; inherited: number }
  /** The build recorded nothing at all, so it is evidence of nothing. Not green. */
  | { kind: 'verdict-nothing-recorded'; testIndex?: number; webApp?: boolean }
  /* ---------------------------------------------------------------------- *
   * THE BUILD VIEW - what `sherlo view` prints about one build, and        *
   * its `--json` record. See ./buildView.                                  *
   * ---------------------------------------------------------------------- */
  /** `Test 7 · finished` - the line `sherlo view` opens with. */
  | { kind: 'build-view-header'; buildIndex: number; runStatus: string }
  /** `Newest test on branch main: Test 12` - which test a `view` given no number picked. */
  | { kind: 'build-view-newest'; buildIndex: number; branch: string | null; askedByBranch: boolean }
  /** `5 approved · 0 reported · 0 unreviewed · 39 no changes` - the review tally. */
  | {
      kind: 'build-view-tally';
      counts: { approved: number; noChanges: number; reported: number; unreviewed: number };
    }
  /**
   * The verdict section of a finished test, as `--wait` ends with it. A test still running ends
   * on the `👉 Next step` section instead (`results-url` with its `testIndex`).
   *
   * It carries the WIRE fields rather than a resolved state, because which verdict they collapse
   * to - and whether to one at all - is ./buildView's call. No review status renders NO line.
   */
  | {
      kind: 'build-view-status';
      runStatus: string;
      status?: 'approved' | 'noChanges' | 'reported' | 'unreviewed';
      counts?: { approved: number; noChanges: number; reported: number; unreviewed: number };
      /** What the build holds (see `verdict-passed`), and its screens with no picture. */
      holds?: ScreenKind;
      noPicture?: { tested: number; count: number };
    }
  /**
   * `sherlo view --json`'s WHOLE output: the
   * record, pretty-printed, and nothing around it - no header, no url line.
   * See ./buildView's ViewJson.
   */
  | { kind: 'build-view-json'; json: ViewJson }
  /**
   * The per-story table `sherlo view` prints (without `--json`): one row
   * per story with its status and baseline. See ./buildView.
   */
  | { kind: 'build-view-stories-table'; stories: ViewStory[]; holds?: ScreenKind }
  /** The whole success output of `sherlo review`. See ./review. */
  | { kind: 'review-result'; record: ReviewRecord }
  /** `sherlo review --json`'s whole output: the record and nothing around it. See ./review. */
  | { kind: 'review-json'; record: ReviewRecord }
  /** `sherlo review` with no decision: the screens that wait. See ./review. */
  | { kind: 'review-waiting'; record: ReviewWaitingRecord }
  /** The same listing with `--json`: the record and nothing around it. */
  | { kind: 'review-waiting-json'; record: ReviewWaitingRecord }
  /** What `sherlo answer` wrote. See ./answer. */
  | { kind: 'answer-result'; record: AnswerRecord }
  /** The same answer with `--json`: the record and nothing around it. */
  | { kind: 'answer-json'; record: AnswerRecord }
  /* ---------------------------------------------------------------------- *
   * PROJECT MANAGEMENT - what `sherlo project create` prints. See           *
   * ./projectCreated for why this segment carries three named fields rather *
   * than the api response it was built from.                                *
   * ---------------------------------------------------------------------- */
  /** The whole success output of `sherlo project create`, token line included. */
  | { kind: 'project-created'; project: ProjectCreatedLines }
  /** The whole success output of `sherlo team create`. See ./teamCreated. */
  | { kind: 'team-created'; team: TeamCreated }
  /** The whole output of `sherlo project list`. See ./projectList. */
  | { kind: 'project-list'; list: ProjectList }
  /** The whole output of `sherlo team list`. See ./teamList. */
  | { kind: 'team-list'; list: TeamList }
  /** The whole output of `sherlo open`. See ./openedStory. */
  | { kind: 'opened-story'; state: OpenedStory }
  /** The whole screen output of `sherlo capture`; the view tree only with `showTree`. See ./capturedStory. */
  | { kind: 'captured-story'; state: CapturedStory; showTree?: boolean }
  /** The whole output of `sherlo open --scene`. See ./openedScene. */
  | { kind: 'opened-scene'; state: OpenedScene }
  /** The whole screen output of `sherlo capture --scene`; the view tree only with `showTree`. See ./capturedScene. */
  | { kind: 'captured-scene'; state: CapturedScene; picture?: ScenePicture; showTree?: boolean }
  /** `sherlo capture --all-scenes` - one line for a scene, with how its capture ended and its times. See ./capturedAllScenes. */
  | { kind: 'scene-run-line'; line: SceneRunLine }
  /** `sherlo capture --all-scenes` - the closing counts of the run and where the captures are kept. See ./capturedAllScenes. */
  | { kind: 'all-scenes-summary'; summary: AllScenesSummary }
  /** The whole screen output of `sherlo coverage`. See ./coverage. */
  | { kind: 'coverage'; screen: CoverageScreen }
  /** `sherlo capture --logs` - Sherlo's log from the app, printed after the story. See ./capturedLog. */
  | { kind: 'captured-log'; logs: string[] }
  /** `sherlo capture` - where the capture was kept. See ./keptCapture. */
  | { kind: 'kept-capture'; id: string; picture?: false }
  /** `sherlo view --wait` - the stories and scenes that ended with no picture, each with its reason. See ./waitDetail. */
  | { kind: 'no-picture-list'; entries: NoPicture[] }
  /** `sherlo view --wait` - a failed run's stage, device, cause and reference. See ./waitDetail. */
  | { kind: 'run-failure'; failure: RunFailure }
  /** `sherlo capture --all-scenes` on an app that declares no scene - one plain line. See ./keptCapture. */
  | { kind: 'no-scenes-to-capture' }
  /* ---------------------------------------------------------------------- *
   * LOGGING IN - what `sherlo login` and `sherlo logout` print when they    *
   * end well. See ./login. No segment here carries a token.                 *
   * ---------------------------------------------------------------------- */
  /** The authorize link, alone on its line - printed before the browser is asked to open it. */
  | { kind: 'login-link'; authorizeUrl: string }
  /**
   * The wait for the person's answer, as the plain line printed anywhere but a terminal. On a
   * terminal the wait is a spinner instead, which the result replaces (../commands/login/login).
   */
  | { kind: 'login-waiting' }
  /**
   * `✔  Logged in as <email>`, then the next step. A login made inside setup (`insideSetup`) has
   * no next step to name: it is already on it.
   */
  | { kind: 'logged-in'; email: string; insideSetup?: true }
  /** `✔  Already logged in as <email>` - a saved login the service still accepts. */
  | { kind: 'already-logged-in'; email: string }
  /** `✔  Logged out <email>`. */
  | { kind: 'logged-out'; email: string }
  /** `◦  Not logged in` - a logout with no saved login. */
  | { kind: 'not-logged-in' }
  /* ---------------------------------------------------------------------- *
   * SENDING FEEDBACK - what `sherlo feedback` prints when it is sent.       *
   * See ./feedback.                                                         *
   * ---------------------------------------------------------------------- */
  /** `✔  Feedback sent`, its reference, and what was sent with it. */
  | { kind: 'feedback-sent'; reference: string; lastCommand?: LastCommand }
  /** `--dry-run`: the report and everything beside it, exactly as it would be sent. */
  | {
      kind: 'feedback-dry-run';
      reportKind: FeedbackKind;
      report: string;
      context: FeedbackContext;
    };

/**
 * Where rendered segments go. The CLI installs a sink that writes to the
 * process's streams; a producer installs one that buffers.
 */
export type TranscriptSink = (segment: TranscriptSegment) => void;
