/**
 * THE `getBuildStatus` WIRE READ - the one request behind every question the CLI asks about a
 * build that already exists.
 *
 * It lives in its own module because THREE callers share it and one of them is a seam: the
 * `--wait` poll loop, the single read `sherlo view` takes before it prints, and the single read a
 * server-bypassed build's closer takes (all in ../commands/test/waitForBuildResult), reached through
 * ../seams/serverCalls so a pose can answer them instead of the network. Leaving it inside the
 * wait loop would have made that seam import the loop and the loop import the seam.
 *
 * WHY IT IS RAW node-fetch AND NOT THE SDK CLIENT: three things the client does not give it -
 * 401/403 mapped to a non-retryable {@link AuthError}, a per-request timeout for the single-shot
 * reads, and errors surfaced rather than thrown as opaque client failures. All three are
 * load-bearing for the exit-code contract.
 */
import { PLATFORM_LABEL } from '../constants';
import { postGraphql } from './graphqlRequest';
import type { BuildStatusPlatform } from '../types';

/**
 * The `getBuildStatus` wire shape, exported because two things outside this file
 * must be typed against it and neither may keep its own copy: the sparse-build
 * verdict decider (commands/test/sparseBuildVerdict.ts) and the verdict transcript
 * catalog, whose scripted states ARE poll responses. A scenario that could
 * describe a build the backend cannot shape would let a product design be
 * approved off a state that can never occur.
 */
export type BuildStatusResponse = {
  getBuildStatus: {
    runStatus: 'canceled' | 'error' | 'finished' | 'inProgress' | 'queued' | 'waiting';
    /**
     * THE GATE, and the CLI does not decide it - the server does.
     *
     * `true` means this build is one the sparse-build redesign governs: the
     * project opted in AND the build is on a non-main branch. Both halves are
     * folded in server-side and frozen onto the build record at openBuild, so
     * the CLI never has to know the branch axis and a build cannot change its
     * mind halfway through a poll loop.
     *
     * ABSENT OR `false` MEANS OFF, and off means byte-identical to what this
     * loop has always printed. Absent is the older-API case and must never be
     * read as opt-in - every project that has not opted in is on that path.
     *
     * There is exactly ONE such switch. The GitHub check reads this same
     * boolean off the same build record (`Build.showsOnlyBranchChanges`), which
     * is the whole point: two surfaces reading two flags is how the drift this
     * redesign repairs would come back. The per-project opt-in
     * (`Project.shouldShowOnlyBranchChanges`) is deliberately NOT on the wire -
     * it has no branch axis applied, so a CLI reading it would gate builds the
     * check does not.
     */
    showsOnlyBranchChanges?: boolean;
    /**
     * The build's review status, EXACTLY as the server's own `getBuildStatus`
     * util computes it - the same value `deriveBuildCheckState` hands the
     * GitHub check for a finished build.
     *
     * WHY THE CLI READS THIS RATHER THAN COMPUTING GREENNESS ITSELF. The defect
     * the sparse redesign repairs is two surfaces deriving one build's verdict
     * from the same tally by two different formulas. Adding a third formula
     * here - however carefully written - would be the same mistake one layer
     * further out. So on the gated path the CLI stops deciding greenness and
     * mirrors the server's answer, and the two cannot drift by construction.
     *
     * Spelled inline rather than imported from `@sherlo/api-types`'s `Status`
     * for the same reason every other field of this wire shape is: this type
     * describes what THIS query selects. It is the same four values.
     *
     * Absent on an older API -> the gated path degrades to today's count-based
     * logic rather than inventing a verdict from a field nobody sent.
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
     * The platform whose failure ended the run - beside `runError`. Absent or `null` when the
     * error is not one platform's.
     */
    runErrorPlatform?: 'android' | 'ios' | null;
    /** Why a `user_runner` run ended: `appFailedToStart` when the app could not start. */
    runErrorReason?: 'appFailedToStart' | null;
    /** The error the app raised; the closer prints its first line. */
    runErrorMessage?: string | null;
    /**
     * Build-wide Diff Scope capture accounting, mirrored off Build.diffScopeInfo
     * (same shape already used by BuildFragment/CloseBuildFragment elsewhere in
     * the API). Absent on older API responses -> the closing message degrades to
     * the generic "All stories passed" line. A server-bypassed
     * build (the runner never ran because the server already knew
     * every story's screenshot could be inherited) reports capturedSnapshotCount
     * 0, inheritedSnapshotCount equal to the whole suite, and a per-platform
     * `platforms.<platform>.reason` carrying the server's plain-prose explanation.
     *
     * We read `platforms.<platform>.reason`, NOT `fullCaptureTriggerReason`.
     * Per the API schema (build.graphql) `reason` is the reviewed prose
     * the CLI prints verbatim, while `fullCaptureTriggerReason` is a machine enum
     * code that (a) is only set for FULL captures and so is always absent on a
     * bypassed build - which is a partial capture by definition - and (b) would
     * print a raw machine code if it ever were surfaced.
     */
    diffScopeInfo?: {
      capturedSnapshotCount?: number;
      inheritedSnapshotCount?: number;
      platforms?: {
        android?: { reason?: string };
        ios?: { reason?: string };
      };
    };
    /**
     * The build's frozen git identity. `isDirty`:
     * whether the push sent uncommitted changes. Absent on an older API.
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
    ciRun?: { provider: string; runId: string } | null;
    /** The devices the run was asked for, as the config named them. */
    devices?: { id: string; osVersion: string; platform: 'android' | 'ios' | 'web' }[] | null;
    /** Per platform the run was asked for, what it did with it. A platform it was not asked for is `null`. */
    platforms?: {
      android?: BuildStatusPlatform | null;
      ios?: BuildStatusPlatform | null;
      web?: BuildStatusPlatform | null;
    } | null;
    /**
     * Per-story rows: what `sherlo
     * view --metadata` prints as `stories[]`. `status` is spelled as the plain
     * string the wire sends (including the hyphenated `"review-required"`)
     * rather than a narrowed union, because `@sherlo/api-types` is not the
     * source of this hand-written wire shape (see this file's module doc) and a
     * value this CLI has not learned yet must still pass through rather than
     * fail to parse. Absent for a build with no view rows yet on an older API.
     * `null` is what the server sends for a build whose run ended in `error`
     * before any view row existed.
     */
    stories?:
      | {
          name: string;
          status: string;
          baseline: { buildIndex: number } | null;
          /** `null` is a row the wire sent with nothing to say - distinct from absent (an older API). */
          reason?: string | null;
          /** `null` is a row the wire sent with nothing to say - distinct from absent (an older API). */
          candidates?: { buildIndex: number }[] | null;
        }[]
      | null;
    /**
     * The Diff Scope block: what
     * `sherlo view --metadata` prints as `diffScope`. Hand-typed rather than
     * imported from `@sherlo/api-types` for the same reason every other field
     * of this wire shape is (see this file's module doc) - the server added it
     * and the portal tarball this repo builds against may not carry it yet.
     * Absent on an older API.
     */
    diffScope?: {
      reason: string;
      captured: string[];
      inherited: string[];
      ancestorBuildIndex: number | null;
    };
    /** Every story and scene the finished run ended with no picture for, each with the service's reason. */
    noPicture?: { kind: 'story' | 'scene'; name: string; device: string; reason: string }[];
    /** Why the run failed: the stage, the device, the cause in words, a reference to quote, and whether the service retried. */
    runFailure?: {
      stage: string | null;
      device: string | null;
      cause: string;
      reference: string;
      retried: boolean;
    };
  } | null;
};

/**
 * The two failure answers as the service sends them: a device id beside its OS version, and the
 * cause as a code beside its sentence (`causeLine`). {@link fetchBuildStatus} turns them into the
 * words the CLI prints, so no other file spells a phone or a cause.
 */
type WireBuildStatus = Omit<BuildStatus, 'noPicture' | 'runFailure'> & {
  noPicture?: WireNoPicture[] | null;
  runFailure?: WireRunFailure | null;
};
type WireNoPicture = {
  snapshotId?: string | null;
  kind: 'story' | 'scene';
  storyName: string;
  device: string;
  osVersion?: string | null;
  reason: string;
};
type WireRunFailure = {
  stage?: string | null;
  device?: string | null;
  osVersion?: string | null;
  causeLine: string;
  reference: string;
  retried: boolean;
};

/** One poll answer for a build that exists, as the loop and the deciders see it. */
export type BuildStatus = NonNullable<BuildStatusResponse['getBuildStatus']>;

/**
 * What `getBuildStatus` answers: THE WIRE'S OWN SHAPE, under the name a pose scripts it by and the
 * pose contract publishes it by. A pose describing a build the backend cannot send would let a
 * product design be approved off a state that can never occur, which is why this is the wire's type
 * and not a copy of it.
 */
export type BuildStatusAnswer = BuildStatus;

/**
 * What the query asks for about one platform of the run: the fields of {@link BuildStatusPlatform}.
 * The quick check's state and the story counts sit inside `capture`, where the service holds them.
 */
const PLATFORM_SELECTION = `
                arrived
                capture {
                  full
                  reason
                  storyFiles
                  quickCheck
                  quickCheckFault
                  storiesChecked
                  storiesLookDifferent
                  storiesCouldNotBeChecked
                  storiesCaptured
                  storiesReused
                  changedFiles
                }
                appBuild {
                  from
                  storedFromTest
                  madeBy
                  why
                  nativeChanges
                }
                storiesInBundle
                scenesInBundle`;

export function getEndpointUrl(): string {
  const sdkEnv = require('@sherlo/sdk-client/dist/env.json');
  return process.env.SHERLO_API_URL ?? sdkEnv.endpoints.url;
}

/**
 * How long a SINGLE-SHOT read of a build's status may take before it is abandoned. Generous
 * enough for a healthy API, short enough that a wedged endpoint cannot stall a run. The wait's poll
 * passes it too: a read past it fails as a network error and the loop retries.
 */
export const SINGLE_READ_TIMEOUT_MS = 10_000;

export async function fetchBuildStatus(
  endpointUrl: string,
  apiToken: string,
  variables: { index: number; projectIndex: number; teamId: string },
  // Callers bound the request so a slow API can never hang a run; the wait's poll bounds it too.
  timeoutMs?: number
): Promise<NonNullable<BuildStatusResponse['getBuildStatus']> | null> {
  const data = await postGraphql<{ getBuildStatus: WireBuildStatus | null }>({
    endpointUrl,
    apiToken,
    timeoutMs,
    variables,
    // ⚠ THIS IS THE SECOND `getBuildStatus` DOCUMENT, AND THE OTHER ONE IS NOT
    // HERE: the sdk client ships its own.
    //
    // The duplication is deliberate, not an oversight: the poll goes over the raw request of
    // ./graphqlRequest, which the sdk client cannot give (see there).
    //
    // THE COST IS THAT A FIELD ADDED THERE DOES NOT ARRIVE HERE. Both documents have to be kept in
    // step by hand, so a schema change that this loop should see must be added to the selection
    // below as well.
    query: `
        query getBuildStatus($index: Int!, $projectIndex: Int!, $teamId: String!) {
          getBuildStatus(index: $index, projectIndex: $projectIndex, teamId: $teamId) {
            runStatus
            showsOnlyBranchChanges
            status
            viewStatusesCount {
              approved
              noChanges
              reported
              unreviewed
            }
            runError
            runErrorPlatform
            runErrorReason
            runErrorMessage
            mainBranch
            ciRun {
              provider
              runId
            }
            devices {
              id
              osVersion
              platform
            }
            platforms {
              android {
                ${PLATFORM_SELECTION}
              }
              ios {
                ${PLATFORM_SELECTION}
              }
              web {
                ${PLATFORM_SELECTION}
              }
            }
            diffScopeInfo {
              capturedSnapshotCount
              inheritedSnapshotCount
              platforms {
                android {
                  reason
                }
                ios {
                  reason
                }
              }
            }
            gitInfo {
              branchName
              commitHash
              isDirty
            }
            stories {
              name
              status
              baseline {
                buildIndex
              }
              reason
              candidates {
                buildIndex
              }
            }
            diffScope {
              reason
              captured
              inherited
              ancestorBuildIndex
            }
            noPicture {
              snapshotId
              kind
              storyName
              device
              osVersion
              reason
            }
            runFailure {
              stage
              device
              osVersion
              causeLine
              reference
              retried
            }
          }
        }
      `,
  });

  const wire = data?.getBuildStatus;
  return wire ? withPhoneWords(wire) : null;
}

/**
 * `iphone.15 (iOS 17)`: the device id, then the OS it runs, named by the platform the build's own
 * device list gives, then the look when one is passed. A browser size runs no OS version to name.
 */
function phoneLabel(
  devices: BuildStatus['devices'],
  device: string,
  osVersion?: string | null,
  look?: string[]
): string;
function phoneLabel(
  devices: BuildStatus['devices'],
  device: string | null | undefined,
  osVersion?: string | null,
  look?: string[]
): string | null;
function phoneLabel(
  devices: BuildStatus['devices'],
  device: string | null | undefined,
  osVersion?: string | null,
  look: string[] = []
): string | null {
  if (!device) return null;
  const platform = platformOf(devices, device);
  const os =
    osVersion && platform && platform !== 'web' ? [`${PLATFORM_LABEL[platform]} ${osVersion}`] : [];
  const details = [...os, ...look];
  return details.length > 0 ? `${device} (${details.join(', ')})` : device;
}

function platformOf(devices: BuildStatus['devices'], device: string) {
  return devices?.find(({ id }) => id === device)?.platform;
}

/**
 * Theme, language and text size of a picture, only when the run asked for its device in more than
 * one look: otherwise they tell nothing apart. The server says the look only inside the snapshot
 * id, which ends in `<device>-<osVersion>-<theme>-<locale>[-<fontScale>]`.
 */
function lookOf(
  devices: BuildStatus['devices'],
  { snapshotId, device, osVersion }: WireNoPicture
): string[] {
  const looks = devices?.filter((asked) => asked.id === device && asked.osVersion === osVersion);
  if (!snapshotId || !looks || looks.length < 2) return [];

  const beforeLook = `${device}-${osVersion}-`;
  const start = snapshotId.lastIndexOf(beforeLook);
  if (start === -1) return [];

  const [theme, locale, fontScale] = snapshotId.slice(start + beforeLook.length).split('-');
  const textSize = fontScale?.replace('minus', '-').replace('plus', '+').replace('zero', '0');
  return [theme, locale, ...(textSize ? [`font scale ${textSize}`] : [])];
}

/** The wire's two failure answers, in the words the seam's {@link BuildStatus} carries. */
function withPhoneWords({ noPicture, runFailure, ...rest }: WireBuildStatus): BuildStatus {
  return {
    ...rest,
    ...(noPicture
      ? {
          noPicture: noPicture.map((missing) => ({
            // The service calls every screen of a web app a story; to its owner it is a scene.
            kind: platformOf(rest.devices, missing.device) === 'web' ? 'scene' : missing.kind,
            name: missing.storyName,
            device: phoneLabel(
              rest.devices,
              missing.device,
              missing.osVersion,
              lookOf(rest.devices, missing)
            ),
            reason: missing.reason,
          })),
        }
      : {}),
    ...(runFailure
      ? {
          runFailure: {
            stage: runFailure.stage ?? null,
            device: phoneLabel(rest.devices, runFailure.device, runFailure.osVersion),
            cause: runFailure.causeLine,
            reference: runFailure.reference,
            retried: runFailure.retried,
          },
        }
      : {}),
  };
}
