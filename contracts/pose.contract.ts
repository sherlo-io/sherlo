// GENERATED from the seam types in packages/cli/src/seams by `yarn generate:pose-contract` - do not edit.
/**
 * THE COMMAND POSE CONTRACT - what a caller declares to make a Sherlo command-line tool print one
 * of its own screens, without a project, a token or a network.
 *
 * `sherlo pose <pose.json|->` runs ONE command the way a user would and prints the whole screen:
 * both streams in the order they were written, then the exit code the real run would have had.
 * The command's code is the shipped code, untouched. What the pose replaces is the seams the
 * command reaches the world through, and each field below is one seam's answer.
 *
 * A POSE SAYS INPUTS AND ANSWERS, NEVER WORDS. It cannot supply a sentence, a colour or a line of
 * output; the screen is the output. That is what makes a rendered transcript evidence about the
 * tool and not about the caller who posed it.
 *
 * ------------------------------------------------------------------------
 * WHY THIS FILE HAS NO IMPORTS, AND MAY NEVER GROW ONE.
 *
 * A consumer copies this file verbatim, into
 * a repository with no access to this one's internals. An import would make the copy unresolvable
 * the moment it landed, so every type is written out to primitives and string literals, and a
 * consumer's sync refuses a copy that contains an import at all.
 *
 * IT CANNOT DRIFT FROM THE TOOL, because nobody writes it: it is generated from the types the
 * seams themselves declare, and `yarn check:pose-contract` reds a pull request that edits it by
 * hand. ./pose.contract.law.ts asserts it against those same types in both directions as well, so
 * a copy that was never regenerated fails to compile rather than reading plausibly.
 *
 * ------------------------------------------------------------------------
 * WHAT IS REFUSED, AND WHY NOTHING IS GUESSED.
 *
 * Every field below is required save the four a single road reaches. A missing field, an unknown
 * key or a value of the wrong type is refused, and the refusal names EVERY problem in one message,
 * so a hand-written pose is fixed in one pass. A default that quietly filled a gap would let
 * somebody review a state they never asked for. And a call the command makes that the pose did not
 * script is refused too, with the screen so far printed under the refusal: a pose can never pass
 * on a road it did not describe.
 */

/** The whole of what one command run needed in order to print what it printed. */
export type CommandPose = {
  /**
   * The shape's version. Bumped when a field changes meaning; a reader refuses a version it does
   * not know.
   */
  pose: 1;
  /**
   * The command line after the tool's own name, word by word, exactly as a shell would split it:
   * `["view", "3"]`, `["test", "--platform", "android", "--message", "nightly run"]`. The tool's
   * own routing decides which command runs and which checks fire, in what order.
   */
  argv: string[];
  /**
   * The project folder the command runs in: relative path -> content. A string is written as is;
   * an object is written as JSON. `{"sherlo.config.json": {"devices": []}}` poses the
   * empty-devices refusal; `{}` poses a folder with no config file. Nothing touches the disk: the
   * tool's file reads answer from this map, and a path outside it does not exist.
   */
  files: PosedFiles;
  /**
   * The folder of `files` the command runs in, when it is not their root: `"apps/mobile"` poses an
   * app inside a monorepo whose root files (`pnpm-workspace.yaml`) sit two folders up.
   */
  workingFolder?: string;
  /**
   * The settings the command reads from its surroundings, stated instead of inherited. An unstated
   * setting reads as unset - the pose says `SKIP_INTRO: "true"` or the logo prints. The tool's own
   * secret-bearing settings (a token in the environment) are posed here too, and masked on output.
   */
  env: Record<string, string>;
  /**
   * What the git read answers. `"none"` is a folder that is not a repository at all;
   * `"unavailable"` is a read that failed (the tool prints its own warning for it); otherwise the
   * three facts the tool asks for.
   */
  git: PosedGit;
  /**
   * What bundling the app answers, per platform, for the commands that bundle (`sherlo test` on
   * the staged road). `{}` for a command that never reaches the bundler - a refusal, a `view`, a
   * `project create` - and a pose that supplies bundles to such a command is refused. The story
   * files are the closure keys the bundler reports, which is what Diff Scope diffs.
   */
  bundles: Record<string, PosedBundle>;
  /**
   * The server's answers, one per call the command makes, IN ORDER. Each entry names the call, the
   * arguments the command must make it with (checked, so a pose cannot script an answer to a
   * question the command did not ask), and the answer - which may be the error the server would
   * send. An answer's shape is the wire's own, written out per call; a pose describing a state the
   * backend cannot send does not compile against the contract and is refused at run time.
   */
  api: ScriptedCall[];
  /**
   * PLACEHOLDER -> THE LITERAL THE SCENARIO ITSELF PUT ON THE SCREEN, and nothing else.
   *
   * The tool folds every value only a machine knows on its own, by class and by shape: its
   * temporary project folder to `<APP_FOLDER>`, the resolved config path to
   * `<SHERLO_CONFIG_PATH>`, a token to `<TOKEN>`, a build address, a size in megabytes, a
   * duration, the time since a build, a commit id, a base fingerprint, and the progress lines a
   * `--wait` printed while it waited (`../commands/pose/maskScreen`). The same folding is
   * reachable from outside as `sherlo mask` (stdin in, folded text out), so a live run's screen is
   * folded by the same rule as a posed one.
   *
   * A pose that hand-types one of those placeholders here is describing the masker rather than its
   * scenario, and the catalogue refuses it: an entry that duplicates the masker buys nothing and
   * rots the day the class moves. What is left for this field is the one thing only a scenario
   * knows: a literal it put on the screen itself, through its own `files`, `env` or `api`, and
   * wants read as a placeholder.
   */
  masks: Record<string, string>;
  /**
   * What a real push (`sherlo test`) read off the machine: the binaries it was handed, the base
   * fingerprint over the project's native inputs, and the clock. THE ONE OPTIONAL FIELD, because
   * only that road reads the machine - a refusal on it never gets that far, and no other command
   * opens a binary. A pose that states it for a command that never reads a native build is
   * refused; a push that reaches the machine with no `push` is refused at run time, exactly like a
   * call the pose did not script.
   */
  push?: PosedPush;
  /**
   * What building the app on the machine came to, for the commands that build it (`sherlo test`
   * when a platform needs a new app build, `sherlo build`): which operating system it was, which
   * build tools it had, and per platform whether the build was found in the cache, compiled,
   * failed, or started on EAS. A pose that states it for a command that never builds is refused; a
   * run that reaches the builder with no `appBuild` is refused at run time, exactly like a call
   * the pose did not script.
   */
  appBuild?: PosedAppBuild;
  /**
   * WHAT THE CLOCK ANSWERS WHILE THE COMMAND WAITS, ISO 8601, in the order the wait reads it. A
   * wait reads the clock once at its start and once before every poll; after the last instant here
   * the clock stands still. Absent, the clock stands at `push.now` (or at the run's start) for the
   * whole wait, so a wait ends only when a scripted `getBuildStatus` answer is terminal. A clock
   * that passes the deadline is how a wait that ran out is posed - the timed-out closer, and exit
   * code 3. A posed wait never sleeps: the instants here are the whole passage of time.
   */
  clock?: string[];
  /**
   * What `sherlo init` did TO the machine: the package the manager answered the install with, and
   * whether anybody pressed Enter at the prompt. THE OTHER OPTIONAL FIELD, because `init` is the
   * only command that ACTS on the machine rather than reading it - it adds a package and it stops
   * for a key, and neither exists on a machine that only has the pose. A pose that states it for a
   * command that does neither is refused; an `init` that reaches either act with no `workstation`
   * is refused at run time, exactly like a call the pose did not script.
   */
  workstation?: PosedWorkstation;
  /**
   * What the bundler's letterbox answered - the road `sherlo open` reaches the developer's running
   * app down. THE THIRD OPTIONAL FIELD, and for the same reason as the other two: no other command
   * has a running app to talk to, and a machine that only has the pose has no bundler and no app.
   * A pose that states it for a command that never posts to the letterbox is refused; a command
   * that reaches the letterbox with no `letterbox` is refused at run time, exactly like a call the
   * pose did not script.
   */
  letterbox?: PosedLetterbox;
  /**
   * What the running app answered down the capture socket - the road `sherlo capture` reaches it
   * down. THE FOURTH OPTIONAL FIELD, for the one command that talks to it: a pose that states it
   * for any other command is refused, and a capture with no `capture` is refused at run time.
   */
  capture?: PosedCapture;
  /**
   * What the scan of the app found - the road `sherlo coverage` reads the app down. THE FIFTH
   * OPTIONAL FIELD, for the one command that scans: the components no story imports and, for
   * `--props`, the prop values no story file sets. A pose that states it for any other command is
   * refused, and a coverage with no `coverage` is refused at run time.
   */
  coverage?: PosedCoverage;
  /**
   * What the browser did when `sherlo login` opened it on the authorize link: whether it came up.
   * For the commands that log in - `login`, and `init` when it runs the login itself - and refused
   * for any other. Nothing opens on a posed run; a login with no `browser` is refused at run time.
   */
  browser?: PosedBrowser;
  /**
   * The port the review page's server answered on, for `sherlo open` with no story or scene, the
   * one run that serves a page. Refused for any other command; such a run with no `localServer` is
   * refused at run time. Nothing listens on a posed run. `--json` serves nothing and states none.
   */
  localServer?: PosedLocalServer;
  /**
   * The logins saved on the machine before the run, by the service address each was made against
   * (the run talks to **SHERLO_API_URL** when `env` sets it). Absent is a machine nobody has
   * logged in on. A posed run reads and writes no saved-login file: what the command saves or
   * deletes changes only this list, for the rest of the run.
   */
  logins?: PosedLogins;
  /**
   * THE SCREEN WHILE THE COMMAND STILL WAITS. `true`: when the command asks the service a question
   * the `api` script has no further answer for, or asks the phone for a capture the pose states no
   * `capture` for, the run stops right there, still waiting, and the screen is what the terminal
   * shows at that instant - no ending and no exit code. It draws a command whose ending another
   * medium brings, such as `sherlo login` waiting while the person signs up in the browser, or
   * `sherlo capture --scene` still capturing while the captures page shows Capturing. Absent: such
   * a call is refused, as always.
   */
  stopsWhileWaiting?: true;
};

/**
 * The project folder a pose declares: relative path -> content. A string is written as is; an
 * object is written as JSON. `{"sherlo.config.json": {"devices": []}}` poses the empty-devices
 * refusal; `{}` poses a folder with no config file. Nothing touches the disk outside the temporary
 * root below: the tool's file reads answer from what this map laid down, and a path outside it
 * does not exist.
 */
export type PosedFiles = Record<string, string | Record<string, unknown>>;

/**
 * What the git read answers. `"none"` is a folder that is not a repository at all; `"unavailable"`
 * is a read that failed (the tool prints its own warning for it); otherwise the three facts the
 * tool asks for.
 */
export type PosedGit =
  | 'none'
  | 'unavailable'
  | {
      branch: string;
      commit: string;
      dirty: boolean;
      /** Git's own sentence when the tool's fetch of 200 commits of a shallow clone was refused. */
      historyFetchRefused?: string;
      /** The address of every remote the repository names; left out for a repository that has none yet. */
      remotes?: string[];
      /**
       * Folders git's history held that are gone from the project now, each with the short hash of the
       * commit that deleted it, or null when the deletion is not committed and the last commit still
       * holds the folder; left out when there are none.
       */
      gone?: Array<{
        folder: string;
        deletedIn: string | null;
      }>;
    };

/** One platform's bundle as the bundler reports it. */
export type PosedBundle = {
  bundlePath: string;
  bundleSizeMb: number;
  bundleFormat: 'plain-js' | 'hermes-bytecode';
  bundler: 'expo' | 'metro';
  assets: string[];
  /**
   * The story-file source paths the bundler's module manifest closes over - what the plan's "of N
   * stories" counts. `null` poses a bundle that came with no module map at all, which is what a
   * real bundle is when Metro is configured without Sherlo's wrapper: the plan line then reads
   * "all stories", with no count.
   */
  storyClosureKeys: string[] | null;
  /** The serializer's `storyTitles`: per story file, the title Storybook shows. */
  storyTitles?: Record<string, string>;
  /** The serializer's `storyCounts`: per story file, how many stories it holds. */
  storyCounts?: Record<string, number>;
  /**
   * The scene ids the bundle holds, in Storybook's id style (`inbox--full`). Absent poses a bundle
   * with no scenes. A real bundle fills it from the serializer's `sceneIds`.
   */
  sceneIds?: string[];
};

/**
 * ONE SCRIPTED ANSWER, and the declaration every copy of the pose shape is generated from: the
 * `call` names the operation as the tool's own client names it, `with` names the few arguments a
 * pose can meaningfully state, and `answer` is what the server said - which may be the error it
 * would have sent instead.
 */
export type ScriptedCall =
  | {
      call: 'getBuildStatus';
      with: {
        buildIndex: number;
      };
      answer: ApiError | BuildStatusAnswer | null;
    }
  | {
      call: 'getStoriesDiffScope';
      with: {
        buildIndex: number;
        platform: 'android' | 'ios';
        after?: string;
      };
      answer:
        | ApiError
        | {
            isCut: boolean;
            nextAfter?: string | null;
            quickCheck?: 'NOT_NEEDED' | 'RUNNING' | 'FINISHED' | 'FAILED' | null;
            stories: Array<{
              storyId: string;
              deviceId: string;
              hasDiffScopeData: boolean;
              /** `final`, or `quickCheckRunning` while the story's quick check may still move its record. */
              state: string;
              record: {
                checks: Array<{
                  answer: string;
                  name: string;
                  tone: string;
                  count?: number | null;
                  isDeciding?: boolean | null;
                }>;
                reason: string;
                test: number;
                changedFiles?: string[] | null;
                comparedWithTest?: number | null;
                /** The lines that differ from the last test: `kind` is same or after. */
                drawnLines?: Array<{
                  kind: string;
                  number: number;
                  text: string;
                }> | null;
                drawnStoryPastRetention?: boolean | null;
                /** What stood in the way of the quick check. */
                obstacles?: Array<{
                  cause: string;
                  name?: string | null;
                }> | null;
                /** The chain of files the change reaches the story through. */
                reachedThrough?: string[] | null;
                wholeTestFile?: string | null;
                wholeTestReason?: string | null;
              } | null;
            }>;
          }
        | null;
    }
  | {
      call: 'getBuildReview';
      with: {
        buildIndex: number;
      };
      answer:
        | ApiError
        | {
            stories: Array<{
              /** Names the story to `sherlo answer`; there when a comment of the story can be answered. */
              viewId?: string;
              name: string;
              /** Oldest first. */
              comments: Array<{
                id: string;
                message: string;
                /** The display name, `null` when unknown; never an email. */
                author: string | null;
                createdAt: string;
                updatedAt: string | null;
                /** The test it was written on: lower than the test read means it was carried over. */
                buildIndex: number;
                /** An agent wrote it from the command line, as the author. */
                isByAgent?: boolean;
                /** The elements the message names as `[n name]`. */
                tags?: Array<{
                  n: number;
                  device?: string;
                  testID?: string;
                  label?: string;
                  text?: string;
                  class?: string;
                  path?: number[];
                  rect?: number[];
                }>;
                /** The devices it is about. */
                devices?: Array<{
                  targetId: string;
                  name: string;
                  osVersion: string;
                  osTheme: string;
                  osLocale: string;
                  osFontScale: string;
                  /** Set for a browser size only. */
                  windowWidth?: number;
                  windowHeight?: number;
                }>;
                /** The comment this one answers. */
                replyToId?: string;
                /** On a comment that answers none. */
                isResolved?: boolean;
                resolvedAt?: string;
                /** The display name of who last resolved or reopened it. */
                resolvedBy?: string;
                isResolvedByAgent?: boolean;
              }>;
              pictures: Array<{
                device: {
                  id: string;
                  osVersion: string;
                  osTheme: string;
                  osLocale: string;
                  osFontScale: string;
                };
                /** The words of the story's own status, for this device alone. */
                status: string;
                snapshotUrl: string | null;
                baselineUrl: string | null;
                comparisonUrl: string | null;
              }>;
            }>;
          }
        | null;
    }
  | {
      call: 'getScreensToReview';
      with: {
        buildIndex: number;
        storyNames: string[];
      };
      answer:
        | ApiError
        | {
            stories: Array<{
              viewId: string;
              name: string;
              pictures: Array<{
                /** Names the device to the review. */
                targetId: string;
                status: string;
                /** Nobody reviewed it yet, this branch caused its difference and its story did not fail. */
                isWaiting: boolean;
                /** Not this test's own finding: carried over from an earlier one. */
                isInherited: boolean;
                device?: {
                  id: string;
                  osVersion: string;
                  osTheme: string;
                  osLocale: string;
                  osFontScale: string;
                };
                snapshotUrl?: string | null;
                baselineUrl?: string | null;
                comparisonUrl?: string | null;
              }>;
            }>;
          }
        | null;
    }
  | {
      call: 'reviewScreens';
      with: {
        buildIndex: number;
        status: 'approved' | 'reported';
        screens: Array<{
          viewId: string;
          targetId: string;
        }>;
        comment?: string;
      };
      answer:
        | ApiError
        | {
            reviewedCount: number;
            /** Named and still not reviewed: somebody else got there first, or the writing stopped. */
            notReviewed: Array<{
              viewId: string;
              targetId: string;
            }>;
            waitingCount: number;
            /** The test's status after this review. */
            status: string;
          };
    }
  | {
      call: 'answerComment';
      with: {
        buildIndex: number;
        viewId: string;
        commentId: string;
        message: string;
        isResolved: boolean;
      };
      answer: ApiError | Record<string, never>;
    }
  | {
      /** `null` answers as a service older than the query does. */
      call: 'getNewestBuild';
      with: {
        branchName?: string;
      };
      answer:
        | ApiError
        | {
            /** `null` when no searched test matches. */
            buildIndex: number | null;
            /**
             * Nothing matched among the newest tests the service searches, and older ones were left
             * unread.
             */
            olderBuildsNotSearched: boolean;
          }
        | null;
    }
  | {
      call: 'createProject';
      with: {
        teamId: string;
        name: string;
      };
      /**
       * `projectToken` is read and ignored: poses signed before the service stopped making one state
       * it.
       */
      answer:
        | ApiError
        | {
            name: string;
            index: number;
            projectToken?: string;
          };
    }
  | {
      call: 'createTeam';
      with: {
        name: string;
      };
      answer:
        | ApiError
        | {
            id: string;
            name: string;
          };
    }
  | {
      call: 'listTeams';
      with: Record<string, never>;
      /**
       * `role` is the caller's membership role, or null when the API does not say. `featureFlags` is
       * what the service switched on for the team; a flag left out is off.
       */
      answer:
        | ApiError
        | {
            teams: Array<{
              id: string;
              name: string;
              projectCount: number;
              role: string | null;
              featureFlags?: {
                scenes?: boolean;
                agentSkills?: boolean;
              };
            }>;
          };
    }
  | {
      /** Asked only for a project that lists `@sherlo/web`; a team with no `webApps` has it off. */
      call: 'listTeamsWebApps';
      with: Record<string, never>;
      answer:
        | ApiError
        | {
            teams: Array<{
              id: string;
              featureFlags?: {
                webApps?: boolean;
              };
            }>;
          };
    }
  | {
      /** Who the personal token belongs to: their name as they signed up with it, and their email. */
      call: 'whoAmI';
      with: Record<string, never>;
      answer:
        | ApiError
        | {
            name: string;
            email: string;
          };
    }
  | {
      call: 'listProjects';
      with: {
        teamId: string;
      };
      /** `mainBranch` is null while the project has never chosen one. */
      answer:
        | ApiError
        | {
            team: {
              name: string;
              id: string;
            };
            projects: Array<{
              index: number;
              name: string;
              buildCount: number;
              mainBranch: string | null;
            }>;
          };
    }
  | {
      call: 'openBuild';
      /** `pushFacts`: what the push reports about itself; a pose that states it is checked against it. */
      with: {
        platforms: string[];
        pushFacts?: PushFacts;
      };
      answer:
        | ApiError
        | {
            buildIndex: number;
            url: string;
            captureDecision?: PosedCaptureDecision;
            hasCiToken?: boolean;
            /** The one-build ticket of a run that waits for EAS builds. */
            buildTicket?: string;
          };
    }
  | {
      /**
       * One job of a split CI run delivering its platform into the run its CI run shares: `with` names
       * the key the jobs share and this job's platform; the answer is the run and the platforms it
       * still waits for - none, and the run is starting, with `startedRun`.
       */
      call: 'joinBuild';
      with: {
        joinKey: string;
        platform: string;
        pushFacts?: PushFactsPlatform;
      };
      answer:
        | ApiError
        | {
            buildIndex: number;
            waitingFor: string[];
            startedRun?: StartedRun;
          };
    }
  | {
      /**
       * An EAS build delivering its platform into the run opened for it: `with` names the run and the
       * platform; the answer says whether that was the last platform the run waited for, and then the
       * started run.
       */
      call: 'asyncUpload';
      with: {
        buildIndex: number;
        platform: string;
        pushFacts?: PushFactsPlatform;
      };
      answer:
        | ApiError
        | {
            couldRunThisBuildRightNow: boolean;
            startedRun?: StartedRun;
          };
    }
  | {
      /** A run closed before it started, and why (`user_easCloudBuild`: the EAS build failed). */
      call: 'closeBuild';
      with: {
        buildIndex: number;
        runError: string;
      };
      answer: ApiError | Record<string, never>;
    }
  | {
      /** A real push's first question: has the server seen these binaries, and which build is next. */
      call: 'getNextBuildInfo';
      with: {
        platforms: string[];
      };
      answer: ApiError | NextBuildInfoAnswer;
    }
  | {
      /**
       * The staged slots a fresh bundle is uploaded into. Scripted so the pose says the call was made;
       * the answer holds nothing a pose could state, because nothing the tool prints reads it.
       */
      call: 'getStagedUploadUrls';
      with: {
        platforms: string[];
      };
      answer: ApiError | Record<string, never>;
    }
  | {
      /**
       * The staged road's first question, asked once per platform BEFORE anything is bundled: can this
       * commit reuse the base registered under this fingerprint? `fast` takes the road;
       * `full-build-needed` names which layers of the bundle's identity moved (`diff`) and, when a
       * stored app build kept its source list, hands that list back (`storedBase`), and
       * `not-stageable` is a project that can never take it. The post-bundle check asks the same
       * question again with the bundle's real identity, so a bare push scripts it TWICE per platform
       * when the first answer is `fast`.
       */
      call: 'checkStagedGate';
      with: {
        platform: string;
        baseFingerprint: string;
      };
      answer: ApiError | StagedGateAnswer;
    }
  | {
      /**
       * One progress report `sherlo init` sends as it goes, named by the step that sent it
       * (`"0_init"`, `"3_metro_config"`). The answer is the session the whole setup is recorded under,
       * which the command carries into the next report - so a pose of an `init` scripts one of these
       * per step, in order, and a step the pose did not script is refused.
       */
      call: 'trackCliInit';
      with: {
        event: string;
      };
      answer:
        | ApiError
        | {
            sessionId: string;
          };
    }
  | {
      /**
       * `sherlo login` starts a pending login. The answer is the login's id, the page to open and when
       * the login expires; the poll secret is the run's own and never posed.
       */
      call: 'startCliLogin';
      with: Record<string, never>;
      answer:
        | ApiError
        | {
            loginId: string;
            authorizeUrl: string;
            expiresAt: string;
          };
    }
  | {
      /**
       * One poll of the pending login: `pending` until the person answers, then `approved` with the
       * token and the person's email, or `cancelled`, `expired` or `used`. A login that waited scripts
       * one `pending` per poll before its answer.
       */
      call: 'pollCliLogin';
      with: {
        loginId: string;
      };
      answer:
        | ApiError
        | {
            status: 'pending' | 'cancelled' | 'expired' | 'used';
          }
        | {
            status: 'approved';
            email: string;
            token: string;
          };
    }
  | {
      /** `sherlo logout` ends the saved login on the service. An error is a service it could not reach. */
      call: 'logOutCli';
      with: Record<string, never>;
      answer: ApiError | Record<string, never>;
    }
  | {
      /** `sherlo feedback` stores the report; the context is composed by the command, not posed. */
      call: 'sendFeedback';
      with: {
        kind: 'bug' | 'missing' | 'unclear' | 'other';
        report: string;
      };
      answer:
        | ApiError
        | {
            reference: string;
          };
    }
  | {
      /**
       * GitHub Actions: the job's ID token traded for a credential, or the repository is not
       * connected.
       */
      call: 'tradeGitHubIdToken';
      with: {
        repository: string;
        teamId: string;
      };
      answer:
        | ApiError
        | {
            status: 'signed-in';
            token: string;
          }
        | {
            status: 'not-connected';
            teamName: string;
          };
    };

/** What a real push read off the machine, as a pose states it. */
export type PosedPush = {
  /**
   * The instant the run read the clock at, ISO 8601 - what "7 minutes ago" on a reuse line is
   * measured against.
   */
  now: string;
  /** The binaries the command was handed, per platform (`android`, `ios`). */
  binaries: Record<string, PosedBinary>;
  /**
   * The base fingerprint over the project's native inputs, or why there was none (the tool prints
   * its own warning for it).
   */
  fingerprint:
    | {
        hash: string;
      }
    | {
        unavailable: string;
      };
};

/** What building on the machine came to, as a pose states it. */
export type PosedAppBuild = {
  /** The operating system the run was on. */
  host: 'macos' | 'linux';
  /** The build tools the machine had (`android-sdk`, `xcode`). A tool not listed is missing. */
  tools: BuildTool[];
  /** The major version of the machine's Java, or null for a machine with none. */
  java: number | null;
  /** The schemes the iOS workspace lists, for a project that builds iOS. */
  iosSchemes?: string[];
  /**
   * The iOS app target, as the workspace states it. Stated all three or none: none is an app
   * target that was not read.
   *
   * The schemes among `iosSchemes` that build an application product (a test target's does not).
   */
  iosAppSchemes?: string[];
  /** The app target's configurations, in the project's spelling (`DEV.DEBUG`, `PROD.RELEASE`). */
  iosAppConfigurations?: string[];
  /** The configuration the app scheme archives with. */
  iosArchiveConfiguration?: string;
  /** The Gradle task of each product flavor's release build, e.g. `:app:assembleDevRelease`. */
  androidFlavorTasks?: string[];
  /** What each platform's build came to, per platform (`android`, `ios`). */
  platforms: Record<string, PosedPlatformBuild>;
  /**
   * The files inside the project's native folders, path -> hash, as this run hashed them for the
   * list of what changed since the stored app build (`"android/app/build.gradle": "<hash>"`).
   * Needed only when the stored app build's list keeps a folder's files; a hash is never printed.
   */
  nativeFolderFiles?: Record<string, string>;
};

/** The acts `sherlo init` performs on the machine, as a pose states them. */
export type PosedWorkstation = {
  /**
   * The version of the Sherlo CLI the pose runs as, e.g. `"3.0.1"`. Left out: the version this CLI
   * really is. Stated, setup asks for the SDK this version asks for, so one pose holds every
   * number of an install: the CLI's version, the range it asks for, and the version the manager
   * chose.
   */
  cli?: string;
  /**
   * What the package manager answered when asked to add Sherlo: the package it installed, with the
   * version it chose (`"@sherlo/react-native-storybook@3.1.4"`), or the bare name for the CLI's
   * own version (`cli`), the one a manager takes on any day but the day it comes out. The name is
   * checked against the package the command asked for, so a pose cannot answer an install the
   * command never made, and the package is laid into the project's node_modules at that version.
   */
  install: {
    package: string;
    /**
     * What the package manager printed when the install failed, on each stream. Left out for an
     * install that worked; stated, the install fails the way a real one does, with this output.
     */
    failed?: {
      stdout: string;
      stderr: string;
    };
  };
  /**
   * The Storybook files setup wrote, for a project that had no Storybook: relative path ->
   * content, laid into the project folder the way the pose's `files` are, so the steps after it
   * read the project as the Storybook step left it. Left out for a project that already has
   * Storybook, where setup never runs it; stated for one that does not, it is refused.
   */
  storybook?: {
    wrote: PosedFiles;
    /**
     * A failed run, and what it printed on each stream. `step: "installer"` is Storybook's own
     * installer failing: no Storybook file is laid. `step: "packages"` is the install after the
     * trim failing: `wrote` is laid first, as the files are written before that install.
     */
    failed?: {
      step: 'installer' | 'packages';
      stdout: string;
      stderr: string;
    };
  };
  /**
   * Whether the service has scenes on for the project's team, for a command that asks nothing
   * (open, capture). Left out: nothing answers. Setup asks the pose's `api` instead (its team
   * list), so a setup that reaches the team's flags with this stated is a refusal of the pose.
   */
  scenes?: 'on' | 'off';
  /**
   * Whether somebody was at the keyboard: `nobody` is no terminal, or `CI` set, as when an agent
   * or a CI job runs setup; the other two words say a person sat there.
   *
   * Optional: setup asks nothing, so a pose of it states none.
   */
  enter?: 'pressed' | 'closed' | 'nobody';
  /**
   * What this machine's SSH config maps each host name to, as `ssh -G <host>` prints it in its
   * `hostname` line: `{ "github-work": "github.com" }` for a remote
   * `git@github-work:acme/app.git`. A host left out is answered as SSH answers a host no Host
   * block names: the host itself. A host mapped to null is one ssh could not answer for (ssh
   * missing, or `ssh -G` failed).
   */
  sshHostNames?: Record<string, string | null>;
  /**
   * What `yarn config get npmMinimalAgeGate` prints: modern Yarn's hold on a new version, in
   * minutes (Yarn's default `1d` prints 1440). Left out: Yarn could not answer.
   */
  yarnAgeGateMinutes?: number;
  /** What `pnpm --version` prints, e.g. `"10.4.0"`. Left out: pnpm could not answer. */
  pnpmVersion?: string;
};

/**
 * What the letterbox on the bundler answered, as a pose states it.
 *
 * A pose never supplies the words the screen shows. It says which stories the running app has,
 * whether an app was listening at all, and - for a command that waited - what the app reported
 * back about the story it was asked for. The tool prints whatever it prints for that.
 */
export type PosedLetterbox =
  | 'no-bundler'
  | 'no-app'
  | {
      /** Every story the running app's Storybook knows, by id, in the order it lists them. */
      stories: string[];
      /**
       * What the app reported for the story it was asked for: that it is on screen, or that it never
       * got there before the wait ran out. Absent for a post that did not ask to wait.
       */
      rendered?: 'yes' | 'timed-out';
      /**
       * What the story the app was asked for threw while rendering, in the story's own words. A story
       * only reports its own breakage once it has painted, so this is stated alongside `rendered:
       * 'yes'` and nowhere else. Absent poses a story that drew cleanly.
       */
      threw?: {
        name: string;
        message: string;
      };
    }
  | {
      /** Every scene id the app's scene files make, in Storybook's id style. */
      scenes: string[];
      /** The route the app is on once it has booted fresh and moved to the scene, outermost first. */
      route: string[];
    };

/**
 * What the running app answered for a capture, as a pose states it.
 *
 * As with the letterbox, a pose never supplies the words the screen shows: it states what the app
 * recorded - how the stabilization ended, what the story threw, the view tree - and the tool
 * prints whatever it prints for that.
 */
export type PosedCapture =
  | 'no-bundler'
  | 'no-app'
  | {
      /** Every story the running app's Storybook knows, by id. */
      stories: string[];
      /**
       * The app stopped answering mid-capture - a fatal error or a native crash - and what it said
       * before it died, when it said anything. An empty object is a crash that said nothing.
       */
      crashed: {
        name?: string;
        message?: string;
      };
    }
  | {
      /** Every story the running app's Storybook knows, by id - the one asked for is not among them. */
      stories: string[];
      /**
       * The story files that threw as the app loaded them, which is why the story asked for is
       * missing.
       */
      brokenFiles: BrokenStoryFile[];
    }
  | {
      /** Every story the running app's Storybook knows, by id. */
      stories: string[];
      /** How the stabilization ended: settled after so long over so many frames, or gave up. */
      settled:
        | 'timed-out'
        | {
            ms: number;
            frames: number;
          };
      /** The views still changing when the stabilization gave up. Absent prints no names. */
      changing?: string[];
      /** The app's own modules the story reached that no mock replaced. Absent prints no list. */
      stillReal?: string[];
      /** The requests the story made that no mock answered. Absent prints no list. */
      unanswered?: UnansweredRequest[];
      /** What the story threw while rendering, in its own words. Absent for a clean story. */
      threw?: {
        name: string;
        message: string;
      };
      /**
       * How many screenfuls the story was captured in. Absent says as little as an app that never
       * mentioned it, which prints the same as `1`: a story that fits the screen.
       */
      parts?: number;
      /** Whether any view in the story loads an image over the network. Absent prints nothing. */
      hasNetworkImage?: boolean;
      /** The view tree the app read, from the story's own root. */
      tree: PosedView;
    }
  | {
      /** Every scene id the app's scene files make, in Storybook's id style. */
      scenes: string[];
      threwAtBoot: {
        name: string;
        message: string;
        file: string;
        line: number;
      };
    }
  | {
      scenes: string[];
      bundleFailure: {
        kind: 'other' | 'syntax' | 'unresolved-import';
        /** The bundler's own words: what went wrong, without its code frame. */
        message: string;
        /** The file the bundler names, relative to the project root when it lies under it. */
        file?: string;
        line?: number;
        column?: number;
        /** The few source lines around the failure, as the bundler's code frame shows them. */
        frame?: string[];
        /** For an unresolved import: the path as the import writes it. */
        importPath?: string;
        /** For an unresolved import the type check resolves: how (`baseUrl "src"`, `paths "@app/*"`). */
        knownToTheTypeCheck?: string;
      };
    }
  | {
      scenes: string[];
      /** The route the app stood on when the step found nothing, outermost screen first. */
      route: string[];
      bootMs: number;
      reachedMs: number;
      /** The steps that ran before the one that found nothing. */
      playDone: PosedPlayStep[];
      /** The step that found nothing, and how long it looked. */
      targetMissing:
        | {
            tap: string;
            limitMs: number;
          }
        | {
            longPress: string;
            limitMs: number;
          }
        | {
            type: string;
            limitMs: number;
          }
        | {
            swipe: string;
            direction: 'left' | 'right' | 'up' | 'down';
            limitMs: number;
          };
    }
  | {
      scenes: string[];
      everyScene: PosedSceneRun[];
    }
  | {
      scenes: string[];
      /** The route the app's navigation reached, read from the app, outermost screen first. */
      route: string[];
      /** How long the fresh boot took, and how long from there until the ready view showed. */
      bootMs: number;
      reachedMs: number;
      /** The scene's play steps, all done. */
      play: PosedPlayStep[];
      /** How the stabilization ended: settled after so long over so many frames, or gave up. */
      settled:
        | 'timed-out'
        | {
            ms: number;
            frames: number;
          };
      /** The views still changing when the stabilization gave up. Absent prints no names. */
      changing?: string[];
      /** The requests the scene made that no mock answered, a discover capture's result. */
      unanswered?: PosedRefused[];
      tree: PosedView;
      /** What the app threw; `file` and `line` are where, when the app's stack said. */
      threw?: {
        name: string;
        message: string;
        file?: string;
        line?: number;
      };
      /** What the SDK found wrong in the faked GraphQL answers of the scene. */
      answerFindings?: AnswerFinding[];
      /**
       * The distinct errors the app logged during the scene, counted and capped, as the app listed
       * them.
       */
      loggedErrors?: {
        messages: Array<{
          message: string;
          times: number;
        }>;
        moreLeftOut: number;
      };
      /** The module fakes the scene declared and the app never used. */
      mockNotApplied?: Array<{
        module: string;
        why?: 'bundler-had-not-seen-it';
      }>;
      /** The requests a rule of the scene let reach the real network. */
      letThrough?: UnansweredRequest[];
      /** The phone settings the scene asked for and Sherlo could not write. */
      phoneNotApplied?: PhoneNotApplied[];
    }
  | {
      scenes: string[];
      /** The testID of the view the scene waits for. */
      ready: string;
      /** The route the app was on when the wait ran out, outermost screen first. */
      stayedOn: string[];
      /** The app's own modules the scene reached that no mock replaced. Absent prints no list. */
      stillReal?: string[];
      /** The requests the scene made that no mock answered, a discover capture's result. */
      unanswered?: PosedRefused[];
      /** What the app threw; `file` and `line` are where, when the app's stack said. */
      threw?: {
        name: string;
        message: string;
        file?: string;
        line?: number;
      };
      /** What the SDK found wrong in the faked GraphQL answers of the scene. */
      answerFindings?: AnswerFinding[];
      /**
       * The distinct errors the app logged during the scene, counted and capped, as the app listed
       * them.
       */
      loggedErrors?: {
        messages: Array<{
          message: string;
          times: number;
        }>;
        moreLeftOut: number;
      };
      /** The module fakes the scene declared and the app never used. */
      mockNotApplied?: Array<{
        module: string;
        why?: 'bundler-had-not-seen-it';
      }>;
      /** The requests a rule of the scene let reach the real network. */
      letThrough?: UnansweredRequest[];
      /** The phone settings the scene asked for and Sherlo could not write. */
      phoneNotApplied?: PhoneNotApplied[];
      /** The shape a fake gave a field, against the shape the app reads it as. */
      crashCause?: {
        dataPath: string;
        gave: string;
        appExpects: string;
      };
      /** How the last run of the same scene ended, to say what changed. */
      lastRun?: LastRun;
      /** The words on the app's screen when the capture stopped, and how many views it drew. */
      screen?: {
        words: string[];
        views: number;
      };
      /** The capture gave up `afterMs` in, because the app was still on a consent or sign-in screen. */
      endedEarly?: {
        afterMs: number;
        stuckOn: 'consent' | 'sign-in';
        button?: string;
      };
    };

/**
 * What the scan found, as a pose states it.
 *
 * As with the capture socket, a pose never supplies the words the screen shows: it states the
 * findings, and the tool prints whatever it prints for them.
 */
export type PosedCoverage = {
  /** How many components the app has. */
  components: number;
  /** The components no story file imports directly, in any order: the scan ranks them. */
  gaps: Array<{
    name: string;
    /** Where the component lives, relative to the project folder. */
    file: string;
    /** How many of the app's own files import it. */
    importedBy: number;
    /** True when the only story that imports it is marked `sherlo: { exclude: true }`. */
    excluded?: true;
  }>;
  /** What reading the story files found. Stated only when the pose runs `--props`. */
  props?: {
    /** How many story files were read. */
    storyFiles: number;
    components: Array<{
      name: string;
      file: string;
      props: Array<{
        prop: string;
        /** How many values the type allows. */
        allowed: number;
        /** How many of them some story file sets. */
        set: number;
        /**
         * The values no story file sets, by name. Stated only for a prop with at most 10 allowed
         * values.
         */
        missing?: string[];
      }>;
    }>;
  };
};

/** What the browser did when a login opened it, as a pose states it. */
export type PosedBrowser = {
  /**
   * Whether a browser came up on the authorize link. `false` is a machine with no browser, such as
   * a session over SSH: the tool still prints the link, and says the browser did not open.
   */
  opened: boolean;
};

/** What the server did when the report was opened, as a pose states it. */
export type PosedLocalServer = {
  /** The port the server answered on; the address the command prints is `http://127.0.0.1:<port>`. */
  port: number;
  /**
   * Whether a person watches the run in a terminal and stops it with Ctrl+C. `false` is an agent's
   * shell, where the run ends once the page has opened. Absent is a person watching.
   */
  watched?: boolean;
};

/**
 * The logins saved on the machine before the run, keyed by the service address each was made
 * against - the same address the run talks to, which is **SHERLO_API_URL** when the pose's `env`
 * sets it. An address with no entry has no login, and a pose with no `logins` is a machine nobody
 * has logged in on.
 */
export type PosedLogins = Record<
  string,
  {
    email: string;
    token: string;
  }
>;

/** The error the server sends, as the tool's client surfaces it. */
export type ApiError = {
  error: string;
  /**
   * The client's own error kind, where a command answers it apart: a team the person is not in, or
   * a refusal of the team list, of a new team, of a team's project list or of a new project, a
   * project name over the service's limit.
   */
  errorName?:
    | 'TeamNotFoundError'
    | 'ListTeamsAuthError'
    | 'CreateTeamAuthError'
    | 'ListProjectsAuthError'
    | 'CreateProjectAuthError'
    | 'CreateProjectNameTooLongError';
  /** A call that never reached the service: the network's own code, as fetch puts it on the error. */
  cause?: {
    code: string;
  };
};

/**
 * What `getBuildStatus` answers: THE WIRE'S OWN SHAPE, under the name a pose scripts it by and the
 * pose contract publishes it by. A pose describing a build the backend cannot send would let a
 * product design be approved off a state that can never occur, which is why this is the wire's
 * type and not a copy of it.
 */
export type BuildStatusAnswer = {
  runStatus: 'canceled' | 'error' | 'finished' | 'inProgress' | 'queued' | 'waiting';
  /**
   * THE GATE, and the CLI does not decide it - the server does.
   *
   * `true` means this build is one the sparse-build redesign governs: the project opted in AND the
   * build is on a non-main branch. Both halves are folded in server-side and frozen onto the build
   * record at openBuild, so the CLI never has to know the branch axis and a build cannot change
   * its mind halfway through a poll loop.
   *
   * ABSENT OR `false` MEANS OFF, and off means byte-identical to what this loop has always
   * printed. Absent is the older-API case and must never be read as opt-in - every project that
   * has not opted in is on that path.
   *
   * There is exactly ONE such switch. The GitHub check reads this same boolean off the same build
   * record (`Build.showsOnlyBranchChanges`), which is the whole point: two surfaces reading two
   * flags is how the drift this redesign repairs would come back. The per-project opt-in
   * (`Project.shouldShowOnlyBranchChanges`) is deliberately NOT on the wire - it has no branch
   * axis applied, so a CLI reading it would gate builds the check does not.
   */
  showsOnlyBranchChanges?: boolean;
  /**
   * The build's review status, EXACTLY as the server's own `getBuildStatus` util computes it - the
   * same value `deriveBuildCheckState` hands the GitHub check for a finished build.
   *
   * WHY THE CLI READS THIS RATHER THAN COMPUTING GREENNESS ITSELF. The defect the sparse redesign
   * repairs is two surfaces deriving one build's verdict from the same tally by two different
   * formulas. Adding a third formula here - however carefully written - would be the same mistake
   * one layer further out. So on the gated path the CLI stops deciding greenness and mirrors the
   * server's answer, and the two cannot drift by construction.
   *
   * Spelled inline rather than imported from `@sherlo/api-types`'s `Status` for the same reason
   * every other field of this wire shape is: this type describes what THIS query selects. It is
   * the same four values.
   *
   * Absent on an older API -> the gated path degrades to today's count-based logic rather than
   * inventing a verdict from a field nobody sent.
   */
  status?: 'approved' | 'noChanges' | 'reported' | 'unreviewed';
  viewStatusesCount?: {
    approved: number;
    noChanges: number;
    reported: number;
    unreviewed: number;
  };
  /**
   * The server's `RunError` code (`user_easCloudBuild`, `user_runner`, `system`, ...) of a run
   * that ended in `error`. `null` for a run that did not.
   */
  runError?: string | null;
  /**
   * The platform whose failure ended the run - beside `runError`. Absent or `null` when the error
   * is not one platform's.
   */
  runErrorPlatform?: 'android' | 'ios' | null;
  /** Why a `user_runner` run ended: `appFailedToStart` when the app could not start. */
  runErrorReason?: 'appFailedToStart' | null;
  /** The error the app raised; the closer prints its first line. */
  runErrorMessage?: string | null;
  /**
   * Build-wide Diff Scope capture accounting, mirrored off Build.diffScopeInfo (same shape already
   * used by BuildFragment/CloseBuildFragment elsewhere in the API). Absent on older API responses
   * -> the closing message degrades to the generic "All stories passed" line. A server-bypassed
   * build (the runner never ran because the server already knew every story's screenshot could be
   * inherited) reports capturedSnapshotCount 0, inheritedSnapshotCount equal to the whole suite,
   * and a per-platform `platforms.<platform>.reason` carrying the server's plain-prose
   * explanation.
   *
   * We read `platforms.<platform>.reason`, NOT `fullCaptureTriggerReason`. Per the API schema
   * (build.graphql) `reason` is the reviewed prose the CLI prints verbatim, while
   * `fullCaptureTriggerReason` is a machine enum code that (a) is only set for FULL captures and
   * so is always absent on a bypassed build - which is a partial capture by definition - and (b)
   * would print a raw machine code if it ever were surfaced.
   */
  diffScopeInfo?: {
    capturedSnapshotCount?: number;
    inheritedSnapshotCount?: number;
    platforms?: {
      android?: {
        reason?: string;
      };
      ios?: {
        reason?: string;
      };
    };
  };
  /**
   * The build's frozen git identity. `isDirty`: whether the push sent uncommitted changes. Absent
   * on an older API.
   */
  gitInfo?: {
    branchName: string;
    commitHash: string;
    isDirty?: boolean | null;
  };
  /** The project's main line the build was judged against. `null` while the project has none. */
  mainBranch?: string | null;
  /**
   * The CI run that pushed the build - the jobs of one split run share it. `provider` is the CI
   * service's word in the run key (`github`, `gitlab`, `circleci`, ... - commands/test/appBuild/
   * ciRun.ts), or `run` when the jobs passed `--run-id`; `runId` is the id the waiting line shows.
   * `null` for a push from a person's machine.
   */
  ciRun?: {
    provider: string;
    runId: string;
  } | null;
  /** The devices the run was asked for, as the config named them. */
  devices?: Array<{
    id: string;
    osVersion: string;
    platform: 'android' | 'ios' | 'web';
  }> | null;
  /**
   * Per platform the run was asked for, what it did with it. A platform it was not asked for is
   * `null`.
   */
  platforms?: {
    android?: BuildStatusPlatform | null;
    ios?: BuildStatusPlatform | null;
    web?: BuildStatusPlatform | null;
  } | null;
  /**
   * Per-story rows: what `sherlo view --metadata` prints as `stories[]`. `status` is spelled as
   * the plain string the wire sends (including the hyphenated `"review-required"`) rather than a
   * narrowed union, because `@sherlo/api-types` is not the source of this hand-written wire shape
   * (see this file's module doc) and a value this CLI has not learned yet must still pass through
   * rather than fail to parse. Absent for a build with no view rows yet on an older API. `null` is
   * what the server sends for a build whose run ended in `error` before any view row existed.
   */
  stories?: Array<{
    name: string;
    status: string;
    baseline: {
      buildIndex: number;
    } | null;
    /** `null` is a row the wire sent with nothing to say - distinct from absent (an older API). */
    reason?: string | null;
    /** `null` is a row the wire sent with nothing to say - distinct from absent (an older API). */
    candidates?: Array<{
      buildIndex: number;
    }> | null;
  }> | null;
  /**
   * The Diff Scope block: what `sherlo view --metadata` prints as `diffScope`. Hand-typed rather
   * than imported from `@sherlo/api-types` for the same reason every other field of this wire
   * shape is (see this file's module doc) - the server added it and the portal tarball this repo
   * builds against may not carry it yet. Absent on an older API.
   */
  diffScope?: {
    reason: string;
    captured: string[];
    inherited: string[];
    ancestorBuildIndex: number | null;
  };
  /**
   * Every story and scene the finished run ended with no picture for, each with the service's
   * reason.
   */
  noPicture?: Array<{
    kind: 'scene' | 'story';
    name: string;
    device: string;
    reason: string;
  }>;
  /**
   * Why the run failed: the stage, the device, the cause in words, a reference to quote, and
   * whether the service retried.
   */
  runFailure?: {
    stage: string | null;
    device: string | null;
    cause: string;
    reference: string;
    retried: boolean;
  };
};

/** What a push reports at `openBuild`: per platform it delivers, and the CI run it ran in. */
export type PushFacts = {
  platforms: {
    android?: PushFactsPlatform;
    ios?: PushFactsPlatform;
  };
  /** The CI service and its run id, when the push ran in CI. */
  ciRun?: {
    provider: string;
    runId: string;
  };
};

/**
 * The server's capture decision at `openBuild`, per platform - what the "📸 Capture plan" block
 * and the one-line "Diff Scope:" summary print. THE ONE OPTIONAL FIELD ON `openBuild`'s answer:
 * absent means the server made no decision (an older API, or Diff Scope off) - the tool prints no
 * plan block and closes straight to the Review link, exactly as it does today. A platform absent
 * from `platforms` gets the same silent treatment, one platform at a time.
 */
export type PosedCaptureDecision = {
  /**
   * Per platform (`android`, `ios`): whether every story was captured, and which weren't, when
   * not.
   */
  platforms: Record<string, PosedPlatformCaptureDecision>;
  /**
   * The build-wide reason a FULL capture prints when the platform has none of its own - the "why:"
   * row under "capturing all N stories" (absent -> the "! couldn't compute what changed" safety
   * row instead).
   */
  fullCaptureTriggerReason?: string;
  /** The build this decision diffed against - the "inheriting N from build #A" clause. */
  ancestorBuildIndex?: number;
  /**
   * The snapshot counts the open answer's `build.diffScopeInfo` carries. A build the service
   * closed as it opened, because no phone has a story to photograph, says 0 captured and some kept
   * - which is how the tool knows to withhold the review link and end on "Nothing needed
   * capturing" (`isServerBypassed`, commands/test/waitForBuildResult.ts). Absent on every other
   * build.
   */
  capturedSnapshotCount?: number;
  inheritedSnapshotCount?: number;
};

/**
 * WHAT ONLY THE PUSH KNOWS about one platform it delivers - the machine that made the app build is
 * the only witness, so the push reports it on `openBuild`, `joinBuild` or the EAS hook's
 * `asyncUpload`, the service stores it on the build run, and `getBuildStatus` echoes it
 * (BuildStatusPlatform). Self-reported: the CLI vouches for itself, so nothing the web app trusts
 * may be decided from it.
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
  /**
   * Why a new app build was made: `nothing-stored` for this platform yet, or `native-changed`
   * since the stored one.
   */
  why?: 'nothing-stored' | 'native-changed';
  /**
   * The native files and modules that changed since the stored app build, with `why:
   * native-changed`.
   */
  nativeChanges?: string[];
  /** How many stories the pushed bundle holds. */
  storiesInBundle?: number;
  /** How many scenes the pushed bundle holds. */
  scenesInBundle?: number;
  /** The processor types the Android app holds, as sorted names, when the tool read them from it. */
  abis?: string[];
};

/**
 * The run that just started, as the service tells the EAS upload that brought its last platform
 * in: the devices of the whole test and what each platform captures, counted off the module map
 * each EAS build staged with its delivery. A field the service has no value for arrives as null,
 * as GraphQL answers it.
 */
export type StartedRun = {
  devices: Array<{
    id:
      | 'ipad.10.gen'
      | 'ipad.9.gen'
      | 'ipad.air.11.m2'
      | 'ipad.air.13.m2'
      | 'ipad.air.5.gen'
      | 'ipad.mini.6.gen'
      | 'ipad.pro.11.4.gen'
      | 'ipad.pro.11.m4'
      | 'ipad.pro.12.9.6.gen'
      | 'ipad.pro.13.m4'
      | 'iphone.13'
      | 'iphone.13.mini'
      | 'iphone.13.pro'
      | 'iphone.13.pro.max'
      | 'iphone.14'
      | 'iphone.14.plus'
      | 'iphone.14.pro'
      | 'iphone.14.pro.max'
      | 'iphone.15'
      | 'iphone.15.plus'
      | 'iphone.15.pro'
      | 'iphone.15.pro.max'
      | 'iphone.se.3.gen'
      | 'pixel.4'
      | 'pixel.4.xl'
      | 'pixel.4a'
      | 'pixel.5'
      | 'pixel.6'
      | 'pixel.6.pro'
      | 'pixel.6a'
      | 'pixel.7'
      | 'pixel.7.pro'
      | 'pixel.7a'
      | 'pixel.8'
      | 'pixel.8.pro'
      | 'pixel.tablet'
      | 'web.agent'
      | 'web.desktop'
      | 'web.mobile'
      | 'web.person';
    osVersion: string;
    theme: 'light' | 'dark';
    locale: string;
    fontScale: string;
  }>;
  capture: Array<{
    platform: 'android' | 'ios' | 'web';
    /** Every story is captured. Read FIRST: a full capture's story list is empty and means "all". */
    full: boolean;
    /** How many stories a partial capture takes. Ignored on a full capture. */
    capturedStories: number;
    /**
     * How many scenes a partial capture takes, a changed scene file counting as its scenes.
     * Ignored on a full capture.
     */
    capturedScenes?: number;
    /**
     * How many stories the bundle holds; absent when no module map could count them. The service's
     * startedRun answers an absent field with null, as GraphQL does, so a reader takes null as
     * absent.
     */
    storiesInBundle?: number;
    /**
     * How many scenes the bundle holds; absent or 0 when it holds none. A scene is captured on a
     * full capture and is stated beside the stories.
     */
    scenesInBundle?: number;
    /** The server's own reason, printed only on a full capture. */
    reason?: string;
    /**
     * What the service answered for this platform, as it sent it: the numbers the test line shows
     * under its row.
     */
    diffScope?: PlatformDiffScope;
    /**
     * The story files the test captures: a partial capture's as openBuild recorded them, or the
     * bundle's.
     */
    storyFiles?: string[];
    /** Story files the build it diffed against did not have. */
    newStoryFiles?: string[];
    /** Story files a change reaches. */
    changedStoryFiles?: string[];
    /**
     * The story files that have a Storybook title, and how many stories each holds. `stories` is
     * absent (null in the service's startedRun) when the module map recorded no count.
     */
    storyTitles?: Array<{
      storyFile: string;
      title?: string;
      stories?: number;
    }>;
  }>;
};

/**
 * What the push's first question answers: which build comes next and, per binary, whether the
 * server wants it uploaded or already holds it from an earlier build - `reuse` is what the
 * `reusing unchanged build (Test 1, 7 minutes ago)` line is printed from.
 */
export type NextBuildInfoAnswer = {
  nextBuildIndex: number;
  binaries: Record<
    string,
    | {
        upload: true;
      }
    | {
        reuse: {
          buildIndex: number;
          createdAt: string;
        };
      }
  >;
};

/** What the staged gate answers, exactly as the tool's client surfaces it. */
export type StagedGateAnswer = {
  outcome: 'fast' | 'full-build-needed' | 'not-stageable';
  /** The layers of the bundle's identity that moved - named on a refusal, empty otherwise. */
  diff: Array<
    | 'engineClass'
    | 'assetInventory'
    | 'expoUpdatesEnabled'
    | 'sdkProtocolVersion'
    | 'buildMetadata'
    | 'bundleFormat'
  >;
  /**
   * What the platform's stored app build was built from - handed back with `full-build-needed`
   * when the platform has a stored app build whose list Sherlo keeps, so the tool can say what
   * changed since it. Absent when nothing is stored, and for an app build an older CLI stored
   * without a list.
   */
  storedBase?: StoredBaseSources;
  /**
   * The test the platform's stored app build was built in - "stored from Test 12", "native code
   * changed since Test 12" - whatever the outcome. Absent when nothing is stored.
   */
  storedBuildIndex?: number;
  /**
   * The branch's last test that ran this very code - the push then says so and starts no new run.
   * Absent when the branch has no such test, and when the question named no bundle.
   */
  sameCodeBuildIndex?: number;
  /**
   * Why a refused platform needs a new app build - the service's own words, absent on a fast
   * answer.
   */
  buildReason?: 'nothing-stored' | 'native-changed';
  /**
   * The structured detail of a refusal, in the service's own shape - absent unless the gate
   * refused.
   */
  refusalReasons?: Array<
    | {
        dimension:
          | 'engineClass'
          | 'assetInventory'
          | 'expoUpdatesEnabled'
          | 'sdkProtocolVersion'
          | 'buildMetadata'
          | 'bundleFormat';
        incomingDerivation: 'binary' | 'none' | 'source';
        kind: 'identity-diff';
        storedDerivation: 'binary' | 'none' | 'source';
      }
    | {
        code: 'sdk-protocol-incompatible';
        kind: 'compatibility';
      }
    | {
        kind: 'base-file-missing';
      }
  >;
};

/**
 * One binary as a pose states it - what the tool would have read out of the file. A pose states no
 * `buildType`: the tool derives preview-or-development from `hasEmbeddedBundle` by its own rule,
 * and whether the binary can be a base from the three gate facts by its own rule too.
 */
export type PosedBinary = {
  /** The file's hash, sent to the server to ask whether it has seen this binary. Never printed. */
  hash: string;
  /** What the upload line announces, e.g. `"48.12"`. */
  sizeMb: string;
  /** The Sherlo SDK version baked into the binary; `null` poses the missing-Sherlo refusal. */
  sdkVersion: string | null;
  /**
   * Whether a JS bundle sits at the platform-default path - a preview build has one, a development
   * build does not.
   */
  hasEmbeddedBundle: boolean;
  /** The bundle's format, as the gate reads it off the embedded bundle's header. */
  bundleFormat: 'plain-js' | 'hermes-bytecode' | 'ram';
  /** Whether expo-updates is enabled in the binary - an Android binary with it cannot be a base. */
  expoUpdatesEnabled: boolean;
  /** Whether the binary carries expo-dev-client. */
  hasExpoDevClient: boolean;
  /** The Expo SDK the binary was built with, when it was built with Expo. */
  expoSdkVersion?: string;
  /**
   * The ABIs an Android binary carries (`["arm64-v8a", "x86_64"]`, the kinds
   * `ANDROID_REQUIRED_ABIS` lists); absent for an iOS build.
   */
  androidAbis?: string[];
};

/** The build tools a platform needs on the machine, apart from Java, whose version matters too. */
export type BuildTool = 'android-sdk' | 'xcode';

/**
 * One platform's build as a pose states it: found in the cache, compiled, failed, or started on
 * EAS. Which of them the run reaches is the shipped code's decision; a pose that states a build
 * the run never asked for is reported, and one the run asked for and the pose left out is refused.
 */
export type PosedPlatformBuild =
  | {
      /** The cache held this platform's app build: the path it answered with. */
      cached: string;
    }
  | {
      /** The compile wrote the app build here. */
      built: string;
      /** What the build line announces, e.g. `"53.90"`. */
      sizeMb: string;
      /** How long the compile took, in whole seconds. */
      seconds: number;
      /** An iOS build's files that pod install changed and git does not track; none when absent. */
      podFilesChanged?: string[];
      /** True when pod install was skipped because the installed pods matched Podfile.lock. */
      podInstallSkipped?: true;
    }
  | {
      /** The compile failed. */
      failed: {
        /** How long it ran, in whole seconds. */
        seconds: number;
        /** The last lines the build tool wrote. */
        lastLines: string[];
      };
    }
  | {
      /** The EAS build this platform started, by its id. */
      easBuild: string;
    };

/** A story file that threw as the app loaded it, and what it threw, in its own words. */
export type BrokenStoryFile = {
  file: string;
  error: AppError;
};

/**
 * A request that no mock answered; the app lists it whether the story refused it or let it
 * through. The details are what a discover capture sends (masked, never a whole body); a story
 * record keeps none.
 */
export type UnansweredRequest = {
  method: string;
  url: string;
  contentType?: string;
  operation?: string;
  bodyExcerpt?: string;
  scope?: 'background' | 'screen';
  rule?: 'emulator-proxy' | 'fake-refused' | 'native-android' | 'native-ios' | 'no-fake-matched';
  fakeAt?: string;
  stack?: string;
  /** The npm package whose code made the request, when the app's call stack names one. */
  library?: string;
  /**
   * Set on the Mac, never by the app: the package under node_modules whose code holds the host
   * (see ../seams/senderByCode).
   */
  codeNames?: string;
};

/**
 * One view in a posed tree. Only what the view has is stated: `components` are the app's own
 * components that render it, outermost first; `text` is what a text view says.
 */
export type PosedView = {
  primitive: string;
  components?: string[];
  text?: string;
  /** The view's box in points, as the inspector reports it. */
  size?: {
    width: number;
    height: number;
  };
  /** The React style matched to the view, one object, with the keys the source wrote. */
  style?: Record<string, unknown>;
  /** The other props the screen prints beside the style: a placeholder, a testID, numberOfLines. */
  props?: Record<string, string | number | boolean>;
  children?: PosedView[];
};

/**
 * One step of a scene's `play`: a tap, a long-press, a typing (its name only) or a swipe on a
 * view, or one of the app's own links.
 */
export type PosedPlayStep =
  | {
      tap: string;
    }
  | {
      longPress: string;
    }
  | {
      type: string;
    }
  | {
      swipe: string;
      direction: 'left' | 'right' | 'up' | 'down';
    }
  | {
      open: string;
    };

/**
 * One scene's run inside a run of every scene. Only the ending is required; a scene that came up
 * states how long it took, and the views it left still changing when it never settled.
 */
export type PosedSceneRun = {
  sceneId: string;
  ending: 'captured' | 'never-settled' | 'never-reached' | 'crashed-at-boot';
  /** How long the fresh boot took, for a scene that came up. */
  bootMs?: number;
  /** How long the stabilization took to settle, for a scene that held still. */
  settledMs?: number;
  /** How long the ready view took to show, from the fresh boot. */
  reachedMs?: number;
  /** The views still changing when the stabilization gave up. */
  changing?: string[];
  /** The testID of the view a scene that never got ready waits for. */
  ready?: string;
  /** The requests the scene made that no mock answered. */
  unanswered?: PosedRefused[];
};

/**
 * A refused request as a pose states it. `times` says it was made that many times, as an SDK
 * retrying its own host does; absent is once. The record lists each, so the pose need not.
 */
export type PosedRefused = {
  method: string;
  url: string;
  library?: string;
  operation?: string;
  times?: number;
};

/** What the SDK finds wrong in a faked GraphQL answer, as the app lists it. */
export type AnswerFinding = {
  kind:
    | 'field-missing'
    | 'typename-missing'
    | 'typename-matches-no-fragment'
    | 'no-query-text'
    | 'field-extra'
    | 'field-wrong-type';
  operation?: string;
  path?: string;
  expected?: string;
};

/** A setting the phone could not take, with why: the shape the capture screen lists. */
export type PhoneNotApplied = {
  setting: string;
  wanted: string;
  why: 'app-not-installed' | 'phone-refused';
};

export type LastRun = {
  ending: 'captured' | 'never-reached' | 'never-settled';
  route: string[];
  refused: number;
};

/**
 * ONE PLATFORM OF A BUILD, as `getBuildStatus` answers it (the wire shape in
 * ../helpers/buildStatusRequest): service-known facts beside the facts the push reported about
 * itself (PushFacts).
 */
export type BuildStatusPlatform = {
  /**
   * Whether this platform's app build reached the run. `false`: a split or EAS run still waits for
   * it.
   */
  arrived: boolean;
  /**
   * The capture plan the service decided for this platform, read off the stored decision
   * (`diffScopeInfo.platforms`), never off the run's results - so a canceled build still has it.
   * `null` while there is no decision: Diff Scope off, or a split run not sealed yet.
   */
  capture?: {
    /** `true`: every story in the bundle was captured. */
    full: boolean;
    /** The service's sentence for the decision ("SharedButton.tsx changed"). */
    reason: string | null;
    /** The story files captured, as paths. Empty when `full`. */
    storyFiles: string[];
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
  } | null;
  /** Where the app build came from. `null` before the platform arrived. */
  appBuild?: {
    /** `uploaded`: this run sent an app build. `stored`: it took one Sherlo already held. */
    from: 'uploaded' | 'stored';
    /** The test the stored app build was first uploaded in. Only with `from: stored`. */
    storedFromTest?: number | null;
    /**
     * How the push made the app build it uploaded, as the push reported it. Only with `from:
     * uploaded`.
     */
    madeBy?: 'compiled' | 'build-cache' | 'command' | 'eas' | null;
    /** Why a new app build was made, as the push reported it. */
    why?: 'nothing-stored' | 'native-changed' | null;
    /**
     * What changed natively since the stored app build, as the push reported it, with `why:
     * native-changed`.
     */
    nativeChanges?: string[] | null;
  } | null;
  /** How many stories the pushed bundle holds, as the push counted them. */
  storiesInBundle?: number | null;
  /** How many scenes the pushed bundle holds, as the push counted them. */
  scenesInBundle?: number | null;
};

/**
 * One platform's capture decision, as a pose states it, its new and changed story files in the
 * service's own shape. A partial capture's own list is what a change reaches.
 */
export type PosedPlatformCaptureDecision = {
  /**
   * Of the story files this platform captures, those a change reaches: their file or a module they
   * reach differs from the compared build's, or the compared build left them out of testing.
   * Absent when the maps cannot be compared or none is reached; a new story file is never listed
   * here.
   */
  changedStoryFilePaths?: string[];
  /**
   * Of the story files this platform captures, those the compared build did not have (every one,
   * when there was nothing to compare with). Absent when there are none or this build sent no
   * module map.
   */
  newStoryFilePaths?: string[];
  /**
   * `true` prints "capturing all N stories in this bundle"; `false` prints the partial
   * closure-diff.
   */
  full: boolean;
  /**
   * The story files captured, when `full` is `false`. Ignored (the block reads "all N") when
   * `full` is `true`.
   */
  storyFilePaths?: string[];
  /**
   * The server's per-platform reason, printed verbatim after "why: " (or before the summary's
   * colon).
   */
  reason?: string;
  /** What Diff Scope's quick check found, for the test line's numbers. */
  diffScope?: DiffScopeNumbers;
};

/** One platform's entry in the answer's `build.diffScopeInfo.platforms`. */
export type PlatformDiffScope = {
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
  reason?: string;
  isFullCapture?: boolean;
  /** The story files a partial capture takes; for web, the scene files. */
  capturedStoryFilePaths?: string[] | null;
};

/**
 * THE SOURCE LIST OF A STORED APP BUILD - the native inputs its base fingerprint was computed
 * over, as the CLI sent them when the build was stored. Paths, hashes and versions only: never a
 * file's contents, for the same reason the fingerprint keeps none (`FingerprintSourceDigest` in
 * packages/cli/src/helpers/fingerprint/baseFingerprint.ts). The tool diffs it against its own
 * fingerprint's sources, on the developer's machine.
 */
export type StoredBaseSources = {
  /** The test the stored app build was built in - "since Test 12". */
  buildIndex: number;
  /**
   * The native files and folders, the lockfiles (as files), and the `contents` sources - a
   * resolved setting such as the Expo config plugins, named by its id and nothing more.
   */
  sources: StoredBaseSource[];
  /** The autolinked native modules, one version each. */
  modules: Array<{
    name: string;
    version: string;
  }>;
};

/**
 * An error as the app tells it over the capture socket: its name and message, and - when the app
 * sent them - where it came from: the component stack and the top frames of the error's stack.
 * `--json` prints all of it; what the terminal prints stays the name and message alone.
 */
export type AppError = {
  name: string;
  message: string;
  /** The React components the error passed through, innermost first, as the app wrote them. */
  componentStack?: string;
  /** The first few frames of the error's own stack, one line each. */
  topFrames?: string[];
  /** The source file and line the crash came from, read through the bundle's source map. */
  file?: string;
  line?: number;
  /** The data the app was reading when it hit undefined, as the error's message names it. */
  dataPath?: string;
};

/**
 * What the service says about one platform's quick check, beside the platform's reason: how many
 * stories it checked, how many look different, how many it could not check, how many are captured
 * and how many reuse their last picture, and which files changed.
 */
export type DiffScopeNumbers = {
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

/** One source of a stored app build's list. */
export type StoredBaseSource = {
  path: string;
  hash: string | null;
  /**
   * `file`, `dir`, or `contents` for a resolved setting - a plain string, as the service stores
   * it.
   */
  kind: string;
  /**
   * A native folder's files, one hash each (`android/app/build.gradle`), so the list can name the
   * file that changed rather than the folder. Kept for the list ALONE: the base fingerprint still
   * hashes the folder as one source, and these never enter it. Only on a `dir` source the
   * fingerprint hashed whole - a bare project's `android` and `ios` - and absent on a folder an
   * older CLI stored, which is then compared as one entry.
   */
  files?: NativeFolderFile[];
};

/** One file inside a native folder: its project-relative path and its hash, never its contents. */
export type NativeFolderFile = {
  path: string;
  hash: string;
};
