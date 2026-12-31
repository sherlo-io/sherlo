/**
 * THE CAPTURE REPORT - what the local review page and `--json` read, built from the kept captures.
 *
 * Pure: the kept captures, the ids being captured now and a way to compare two pictures go in, the
 * report comes out. The page polls it from ./data/report.json; an agent reads it with `--json`.
 *
 * THE CONTRACT with the review page, which reads exactly this shape (a change to either side is a
 * change to both):
 *
 *   THE DATA FILE: ./data/report.json, beside the page. The CLI writes exactly this shape and the
 *   page polls it every second.
 *
 *   Report
 *     summary.capturedCount     number    captures that ended "captured"
 *     summary.notCapturedCount  number    captures that did not
 *     summary.changedCount      number    captures marked changed since the last run
 *     summary.lastCaptureAt     string?   clock time of the newest capture, "10:24"; absent before the first
 *     summary.isLive            boolean   the CLI is still running and will rewrite the file
 *     captures                  Capture[] one per scene or story per device
 *
 *   Capture
 *     id          string                 the scene's or story's id as its file names it: "Inbox/Full"
 *     kind        "scene" | "story"
 *     device      CaptureDevice
 *     picture     string                 the picture's path, relative to the page: "data/pictures/Inbox-Full.png"
 *     changed     boolean                looks different from the last earlier capture that ended captured and kept a picture
 *     capturing   boolean                being captured again right now
 *     record      SceneDetailsRecord     the scene details panel's record
 *     previousPicture string?            the picture of that earlier capture, named as picture is; present only when changed
 *     inspectorData   string?            the path of the picture's elements, named as picture is; absent when none were read
 *     hasMovingElement true?             the screen went on changing while the picture was taken; absent otherwise
 *
 *   CaptureDevice, one of
 *     { sherloDeviceId }                                            a Sherlo device ("iphone.15.pro"): drawn in its frame
 *     { model, platform, osVersion, screenWidth, screenHeight,      a local simulator Sherlo has no
 *       screenSizeInInches }                                        device for: drawn bare, rounded corners
 *     { browser, browserVersion, screenWidth, screenHeight, scale,  a web capture: a browser window,
 *       theme?, locale?,                                            light and en_US when missing;
 *       terminal? }                                                 "person" or "agent": what a command printed
 *
 * THE SCENE RECORD IS TODAY'S SHAPE. `record` is made of the fields the kept record.json carries
 * now; what it does not carry is left empty (no fakes, no start params, no stored data, no signed-in
 * member, no matched view) and the screen size in inches is 0. The panel shows those fields empty until a capture records them.
 * A web record also carries the scene's description, its file's text and the requests no mock answered.
 *
 * A capture that never reached the app (no bundler, no app, no such scene, an app that kept
 * starting over) has no screen to show, so it is left out; the previous capture of that screen
 * stays the latest.
 */
import type { PlayStep, SceneEnding } from '../../render';
import {
  type CaptureResult,
  type IncompleteScene,
  ownLookOf,
  sceneCameUp,
  type KeptCapture,
  type LocalDevice,
  type SceneDescription,
  stillMovingIn,
  type UnmockedRequest,
  type WebDevice,
  type WebRecord,
} from '../../seams';

type Report = { captures: Capture[]; summary: ReportSummary };

type ReportSummary = {
  capturedCount: number;
  changedCount: number;
  isLive: boolean;
  notCapturedCount: number;
  lastCaptureAt?: string;
};

type Capture = {
  capturing: boolean;
  changed: boolean;
  device: CaptureDevice;
  id: string;
  kind: 'scene' | 'story';
  picture: string;
  record: SceneDetailsRecord;
  /** The screen went on changing while the picture was taken. */
  hasMovingElement?: true;
  /** The path of the picture's elements, which the Code Inspector reads; absent when none were read. */
  inspectorData?: string;
  /** The picture of the capture before this one; present only when this one is marked changed. */
  previousPicture?: string;
};

type CaptureDevice =
  | { sherloDeviceId: string }
  | LocalSimulator
  | (WebDevice & { terminal?: 'person' | 'agent' });

type LocalSimulator = {
  model: string;
  osVersion: string;
  /** Left out when the device could not be read: no system is claimed for a phone nobody read. */
  platform?: 'ios' | 'android';
  screenHeight: number;
  screenSizeInInches: number;
  screenWidth: number;
};

/** The scene details panel's record, the part of it the review page reads. */
type SceneDetailsRecord = {
  ending: Ending;
  fakes: { answered: string[]; background: string[]; name: string; refused: string[] }[];
  play: { ok: boolean; step: string; note?: string }[];
  ready: { ok: boolean; reached: string; rule: string; matched?: string };
  sceneId: string;
  start: {
    params: { key: string; value: string }[];
    route: string;
    storedData: { key: string; value: string }[];
    member?: string;
  };
  timings: { totalMs?: number; toReadyMs?: number; toStillMs?: number };
  /** How a web scene is set up, its file's text and the requests no mock answered. */
  description?: SceneDescription;
  fileText?: string;
  unmocked?: UnmockedRequest[];
};

type Ending =
  | { kind: 'captured' }
  | { kind: 'never-reached'; stayedOn: string }
  | { kind: 'never-settled'; stillMoving: string[] }
  | { at: string; error: string; kind: 'crashed-at-boot' }
  | { error: string; kind: 'crashed-mid-capture' }
  | { kind: 'play-target-missing'; step: string }
  /** A scene that says its own failure: `error` is printed as it is. */
  | { kind: 'scene-failed'; stage: 'given' | 'play' | 'ready'; error: string };

/** What building the report needs from the outside: the clock-free facts, and how to tell two pictures apart. */
export type ReportInput = {
  captures: KeptCapture[];
  /** The ids of the screens being captured now. */
  capturingIds: string[];
  /** Whether two kept pictures are the same bytes. */
  samePicture: (first: string, second: string) => boolean;
  /** The CLI keeps running and will rewrite the report. */
  isLive: boolean;
  /** How a file of a capture is named in the report. */
  pathOf: (capture: KeptCapture, file: 'screenPath' | 'inspectorPath' | 'endedPath') => string;
  /** The time zone the clock time is told in; absent, this computer's own. */
  timeZone?: string;
};

/** Whether the scene's own ending is "captured" (a finished picture, not a failure's). */
function endedCaptured(record: SceneDetailsRecord): boolean {
  return record.ending.kind === 'captured';
}

/** The report: the latest capture of each screen on each device, the failed ones first. */
export function buildReport({
  captures,
  capturingIds,
  samePicture,
  isLive,
  pathOf,
  timeZone,
}: ReportInput): Report {
  const seen = captures.filter((capture) => reading(capture) !== undefined);
  const latest = new Map<string, KeptCapture>();
  // Oldest first: a later capture of the same screen on the same device takes the place of the one before it.
  for (const capture of seen) latest.set(sceneKey(capture), capture);

  const shown = [...latest].map(([key, capture]): Capture => {
    // The picture to compare with: the latest earlier capture of this scene that ended captured and kept its picture.
    const earlier = seen
      .slice(0, seen.lastIndexOf(capture))
      .reverse()
      .find(
        (before) =>
          sceneKey(before) === key && before.screenPath && endedCaptured(reading(before)!.record)
      );
    const reported = reading(capture);
    const changed = Boolean(
      endedCaptured(reported!.record) &&
      earlier?.screenPath &&
      capture.screenPath &&
      !samePicture(earlier.screenPath, capture.screenPath)
    );
    return {
      id: capture.id,
      kind: reported?.kind ?? 'scene',
      device: captureDevice(capture.device, reported!),
      // A stopped scene has no picture of its own: the page shows the frame the app ended on instead.
      picture: capture.screenPath
        ? pathOf(capture, 'screenPath')
        : capture.endedPath
          ? pathOf(capture, 'endedPath')
          : '',
      changed,
      ...(changed && earlier && { previousPicture: pathOf(earlier, 'screenPath') }),
      ...(capture.inspectorPath && { inspectorData: pathOf(capture, 'inspectorPath') }),
      ...(reported?.hasMovingElement && { hasMovingElement: reported.hasMovingElement }),
      capturing: capturingIds.includes(capture.id),
      record: {
        ...reported!.record,
        timings: wholeMilliseconds(reported!.record.timings),
      },
    };
  });

  const captured = (shownCapture: Capture) => endedCaptured(shownCapture.record);
  shown.sort(
    (a, b) =>
      Number(captured(a)) - Number(captured(b)) ||
      a.id.localeCompare(b.id) ||
      JSON.stringify(a.device).localeCompare(JSON.stringify(b.device))
  );

  const newest = seen.length > 0 ? seen[seen.length - 1] : undefined;
  return {
    captures: shown,
    summary: {
      capturedCount: shown.filter(captured).length,
      notCapturedCount: shown.filter((shownCapture) => !captured(shownCapture)).length,
      changedCount: shown.filter((shownCapture) => shownCapture.changed).length,
      isLive,
      ...(newest && { lastCaptureAt: clockTime(newest.at, timeZone) }),
    },
  };
}

/** "10:24" - the capture's time on this computer's clock, or on `timeZone`'s when one is named. */
function clockTime(iso: string, timeZone: string | undefined): string {
  const time = (zone: string | undefined) =>
    new Date(iso).toLocaleTimeString('en-GB', {
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
      timeZone: zone,
    });
  try {
    return time(timeZone);
  } catch {
    // `TZ` may be empty or a POSIX rule such as `CET-1`, which are not zone names: use this computer's own.
    return time(undefined);
  }
}

/** One scene on one device: the key its captures are told apart by. */
function sceneKey(capture: KeptCapture): string {
  // A web scene has one browser, so a browser update or a capture that opened none is the same one.
  if (reading(capture)?.web) {
    const { target = 'desktop', ...record } = capture.record as WebRecord;
    return `${capture.id}\nweb ${[target, ...Object.values(ownLookOf(record))].join(' ')}`;
  }
  return `${capture.id}\n${deviceKey(capture.device)}`;
}

function deviceKey(device: KeptCapture['device']): string {
  return JSON.stringify(device ?? null);
}

/** `deviceId` names a Sherlo device; a browser is itself; any other is a local simulator, drawn bare. */
function captureDevice(
  device: KeptCapture['device'],
  { web, terminal, screen }: Reading
): CaptureDevice {
  if (web) return { ...(device as WebDevice), ...(terminal && { terminal }) };
  const phone = device as LocalDevice | undefined;
  if (phone && 'deviceId' in phone) return { sherloDeviceId: phone.deviceId };
  const system = phone?.os ?? '';
  return {
    model: phone && 'local' in phone ? phone.model : 'Unknown device',
    ...(system.startsWith('Android') && { platform: 'android' as const }),
    ...(system.startsWith('iOS') && { platform: 'ios' as const }),
    osVersion: system.replace(/^\S+\s*/, ''),
    screenWidth: screen?.width ?? 0,
    screenHeight: screen?.height ?? 0,
    screenSizeInInches: 0,
  };
}

/* ========================================================================== */
/* The record: what one kept record.json says, in the page's words            */
/* ========================================================================== */

type Reading = {
  kind: 'scene' | 'story';
  record: SceneDetailsRecord;
  hasMovingElement?: true;
  screen?: { width: number; height: number };
  web?: true;
  /** Who read the command's output a web capture pictures. */
  terminal?: 'person' | 'agent';
};

const SEPARATOR = ' › ';

/** The phone's clock gives fractions of a millisecond; the report keeps whole ones. */
function wholeMilliseconds(timings: SceneDetailsRecord['timings']): SceneDetailsRecord['timings'] {
  return Object.fromEntries(
    Object.entries(timings).map(([name, ms]) => [name, Math.round(ms)])
  ) as SceneDetailsRecord['timings'];
}

/** What a kept record says about the screen, or nothing when the app never showed one. */
function reading(capture: KeptCapture): Reading | undefined {
  const said = capture.record as
    | ((SceneEnding & { waitedMs?: number }) | IncompleteScene | CaptureResult)
    | null;
  const sceneId = capture.id;
  const empty = { fakes: [], sceneId, start: { params: [], route: '', storedData: [] } };

  const webRecord = capture.record as WebRecord | null;
  if (webRecord?.web) return webReading(webRecord, empty);

  if (sceneCameUp(said)) {
    const route = said.reached.route.join(SEPARATOR);
    return {
      kind: 'scene',
      screen: said.tree.size,
      record: {
        ...empty,
        ending: { kind: 'captured' },
        play: said.play.map((step) => ({ ok: true, step: stepText(step) })),
        ready: { ok: true, reached: route, rule: '' },
        start: { ...empty.start, route },
        timings: {
          totalMs: said.bootMs + said.reached.ms + said.settled.ms,
          toReadyMs: said.reached.ms,
          toStillMs: said.settled.ms,
        },
      },
    };
  }

  switch (said?.kind) {
    case 'never-reached': {
      const stayedOn = said.stayedOn.join(SEPARATOR);
      return {
        kind: 'scene',
        record: {
          ...empty,
          ending: { kind: 'never-reached', stayedOn },
          play: [],
          ready: { ok: false, reached: stayedOn, rule: said.ready },
          // The time the capture waited before it gave up, as the command timed it; a record without it names none.
          timings: typeof said.waitedMs === 'number' ? { totalMs: said.waitedMs } : {},
        },
      };
    }
    case 'play-target-missing': {
      const route = said.route.join(SEPARATOR);
      return {
        kind: 'scene',
        record: {
          ...empty,
          ending: { kind: 'play-target-missing', step: stepText(said.missing) },
          play: [
            ...said.done.map((step) => ({ ok: true, step: stepText(step) })),
            { ok: false, step: stepText(said.missing) },
          ],
          ready: { ok: false, reached: route, rule: '' },
          start: { ...empty.start, route },
          timings: {},
        },
      };
    }
    case 'crashed-at-boot':
      return failed('scene', empty, {
        kind: 'crashed-at-boot',
        at: `${said.error.file}:${said.error.line}`,
        error: `${said.error.name}: ${said.error.message}`,
      });
    case 'crashed-mid-capture':
      return failed('scene', empty, {
        kind: 'crashed-mid-capture',
        error: said.error ? `${said.error.name}: ${said.error.message}` : 'The app crashed',
      });
    case 'crashed':
      return failed('story', empty, {
        kind: 'crashed-mid-capture',
        error: said.error ? `${said.error.name}: ${said.error.message}` : 'The app crashed',
      });
    case 'captured': {
      const story = { ...empty, sceneId: said.storyId };
      const settledMs = said.settled === 'timed-out' ? undefined : said.settled.ms;
      const ending: Ending = said.threw
        ? { kind: 'crashed-mid-capture', error: `${said.threw.name}: ${said.threw.message}` }
        : said.settled === 'timed-out'
          ? { kind: 'never-settled', stillMoving: said.changing ?? [] }
          : { kind: 'captured' };
      return {
        kind: 'story',
        screen: said.tree.size,
        record: {
          ...story,
          ending,
          play: [],
          ready: { ok: ending.kind === 'captured', reached: '', rule: '' },
          timings: {
            ...(settledMs !== undefined && { totalMs: settledMs, toStillMs: settledMs }),
          },
        },
      };
    }
    default:
      return undefined;
  }
}

/**
 * A web capture's record in the page's words; nothing for one that never had a scene to show (no
 * such scene, no browser). A given part that failed stopped the scene before its page opened.
 */
function webReading(
  said: WebRecord,
  empty: Pick<SceneDetailsRecord, 'fakes' | 'sceneId' | 'start'>
): Reading | undefined {
  const stopped = (ending: Ending): Reading => ({
    kind: 'scene',
    web: true,
    ...((said.target === 'person' || said.target === 'agent') && { terminal: said.target }),
    ...(said.hasMovingElement && { hasMovingElement: said.hasMovingElement }),
    record: {
      ...empty,
      ending,
      play: [],
      ready: { ok: ending.kind === 'captured', reached: '', rule: '' },
      timings: {},
      description: said.description,
      fileText: said.fileText,
      unmocked: said.unmocked,
    },
  });
  const failedAt = (stage: 'given' | 'play' | 'ready') =>
    stopped({ kind: 'scene-failed', stage, error: said.message ?? '' });

  switch (said.kind) {
    case 'scene': {
      const stillMoving = stillMovingIn(said);
      return stopped(stillMoving ? { kind: 'never-settled', stillMoving } : { kind: 'captured' });
    }
    case 'never-reached':
      return failedAt('ready');
    case 'play-failed':
      return failedAt('play');
    case 'given-failed':
      return failedAt('given');
    default:
      return undefined;
  }
}

/** A capture that ended before the screen was read: it has an ending and nothing else to say. */
function failed(
  kind: Reading['kind'],
  empty: Pick<SceneDetailsRecord, 'fakes' | 'sceneId' | 'start'>,
  ending: Ending
): Reading {
  return {
    kind,
    record: {
      ...empty,
      ending,
      play: [],
      ready: { ok: false, reached: '', rule: '' },
      timings: {},
    },
  };
}

/** A play step in words: what was done, and to which view. */
function stepText(step: PlayStep): string {
  if ('tap' in step) return `Tap ${step.tap}`;
  if ('longPress' in step) return `Long-press ${step.longPress}`;
  if ('type' in step) return `Type into ${step.type}`;
  if ('swipe' in step) return `Swipe ${step.direction} on ${step.swipe}`;
  return `Open ${step.open}`;
}
