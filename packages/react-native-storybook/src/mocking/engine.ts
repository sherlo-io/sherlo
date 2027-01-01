/**
 * THE SDK'S ONE MOCKING ENGINE, and the one place that says whose fakes are on.
 *
 * The engine (mocking-engine, laid into this package by the repository's scripts/laySharedCode.js)
 * runs one list of fakes at a time and knows no story. This file holds the only engine of the app
 * and the story its run belongs to, and turns what the run found into the words and records Sherlo
 * reports.
 */
import {
  createMocking,
  mockClock as declareClock,
  MockingError,
  startState as declareStartState,
} from '../../mocking-engine';
import type { Finding, PendingRequest, Run } from '../../mocking-engine';
import { providerFirstRenderedAt } from '../appMetadata';
import { neverUsed, neverUsedDifferences } from '../builtIn/scenes';
import { bundlerOrigin, isBundlerSocketUrl } from '../bundlerOrigin';
import type {
  MockClockCall,
  MockDeclaration,
  ModuleMockDeclaration,
  StartState,
  StartStateCall,
} from '../interface';
import type { AnswerFinding, RulesInstalledProof, StoryError } from '../sealedCore';
import SherloModule from '../SherloModule';
import NativeSherloModule from '../specs';
import type { RefusedRequest } from './refusedRequest';
import { layerOfMock } from './storyMocksOf';
import { maybeUnusedLine, partialReadLine, unusedFakeLine } from './unusedFakeLine';

export { createLazyMockable, mock, mockRequest } from '../../mocking-engine';

// The engine types what these two return as any declaration; each returns the one kind the SDK's
// own call names.
export const mockClock = declareClock as MockClockCall;
export const startState = declareStartState as StartStateCall;

const mocking = createMocking({
  mode: () => SherloModule.getMode(),
  bundlerOrigin,
  isBundlerSocketUrl,
  firstRenderedAt: providerFirstRenderedAt,
  nativeModule: NativeSherloModule,
});

/**
 * Sherlo's own fetch, which no story's fake ever answers: the SDK talks to its own bundler while a
 * story is on screen, and none of that is the screen making a request.
 */
export const sherloFetch = mocking.fetch;

type StoryRun = {
  storyId: string;
  run: Run;
  // Whether every import the fakes name has answered. Before that a fake is filed under no module,
  // which looks like a fake that failed, so nothing is told of the run.
  installed: boolean;
  // Whether the screen has been judged: its stillness check ran. An app first imports a mocked module
  // as it renders, so only from then on is a fake no read reached one that reached nothing. A ready
  // wait that ran out judges nothing: the screen that would use the mock never came.
  settled: boolean;
  // The fakes of the story or its file. A fake of the project is a default most stories never read,
  // so reaching nothing fails the story only for these.
  own: ModuleMockDeclaration[];
  // Every fake of the run, in list order.
  declarations: (MockDeclaration | StartState)[];
  // None for a story.
  scene?: SceneDifferences;
  // The fields already logged as read of a partial fake, each once a run.
  loggedPartialReads: Set<string>;
};

/** What sets a scene apart (builtIn/scenes/differences.ts). One nothing used fails the scene. */
export type SceneDifferences = {
  /** "Screen/Scene", as a failure names it. */
  title: string;
  differences: { name: string; held: MockDeclaration[] }[];
};

// The story whose fakes are on, or null when none are.
let active: StoryRun | null = null;

// The story last put on screen, kept after its fakes are off: Storybook does not render a story
// again when it is selected while already on screen, so what its one render read still counts.
let lastOnScreen: StoryRun | undefined;

// Settles once the fakes of the latest run are in place; null when they already are.
let latestInstalled: Promise<void> | null = null;

// A discover launch: a request no fake answers waits forever, so every request the app makes is
// listed.
let discover = false;

/** Turn discover mode on or off; it outlasts the runs. */
export function setDiscover(on: boolean): void {
  discover = on;
}

/**
 * Switch on `declarations` for `storyId`, in list order with a later one winning, in place of the
 * fakes on before. `own` are those of them the story or its file declares, and `filePath` the file
 * that declares them. Every request no fake answers, and what a start state threw, goes to
 * `recordError`.
 *
 * Null when all is in place already, so the story may render at once. Else a promise that settles
 * once it is. A run a newer one overtook settles only once the newer one is in place: its caller
 * renders the story when it settles, and a story rendered before then reads the real module.
 */
export function startStoryRun({
  storyId,
  declarations,
  own,
  filePath,
  scene,
  recordError,
}: {
  storyId: string;
  declarations: (MockDeclaration | StartState)[];
  own: MockDeclaration[];
  filePath: string | undefined;
  scene?: SceneDifferences;
  recordError: (error: unknown) => void;
}): Promise<void> | null {
  logPartialReads();

  const sameScreen = lastOnScreen?.storyId === storyId;
  const run = mocking.start(declarations, {
    // Only a story with a network fake has its requests answered, so only its are held.
    unanswered:
      discover && declarations.some(({ kind }) => kind === 'request' || kind === 'socket')
        ? 'held'
        : 'refused',
    sockets: isACapture() ? 'listed' : 'real',
    declaredIn: filePath,
    sameScreen,
    onRefusal: recordError,
  });

  const started: StoryRun = {
    storyId,
    run,
    installed: run.installed === null,
    settled: sameScreen && lastOnScreen?.settled === true,
    own: own.filter((declaration) => declaration.kind === 'module'),
    declarations,
    scene,
    loggedPartialReads: new Set(),
  };
  active = started;
  lastOnScreen = started;

  latestInstalled =
    run.installed &&
    run.installed.then(
      () => {
        if (active !== started) return latestInstalled ?? undefined;
        started.installed = true;
      },
      (error: unknown) => {
        if (active !== started) return latestInstalled ?? undefined;
        recordError(error instanceof MockingError && error.cause ? error.cause : error);
      }
    );
  return latestInstalled;
}

/** What the caller of an earlier startStoryRun waits on: null when the fakes are in place. */
export function latestRunInstalled(): Promise<void> | null {
  return latestInstalled;
}

/** Switch every fake off: the real modules, clock, fetch and XMLHttpRequest are back. */
export function clearMocks(): void {
  logPartialReads();
  active?.run.end();
  active = null;
  latestInstalled = null;
}

/** The screen of the story whose fakes are on has been judged (StoryRun's `settled`). */
export function markStorySettled(): void {
  if (!active) return;
  active.settled = true;
  logPartialReads();
}

/**
 * Positive proof that `storyId`'s fakes are the ones on: how many module fakes, request rules and
 * socket rules went in. A record that says nothing of its rules cannot tell a scene with none from
 * a scene whose rules never went in.
 */
export function rulesInstalledProof(storyId: string): RulesInstalledProof {
  const fakesOn = active?.storyId === storyId && active.installed ? active.run.fakesOn() : null;
  return fakesOn
    ? { installed: true, ...fakesOn }
    : { installed: false, modules: 0, requests: 0, sockets: 0 };
}

/**
 * The rules never used: a module fake the story declares that no read reached, and a request or
 * socket rule nothing matched.
 */
export function rulesNeverMatched(): string[] {
  const declaredByStory = keysDeclaredByStory();
  const modules = findingsOnceInstalled().flatMap((finding) =>
    isModuleFinding(finding) &&
    declaredByStory.has(finding.installedKey) &&
    // A module whose real import threw was read.
    !finding.message.includes(' could not be mocked: its real import threw ')
      ? [`module ${finding.moduleKey}`]
      : []
  );
  const rules = findingsOf('unmatched-rule').map(({ rule }) => rule);
  return [...modules, ...rules];
}

/**
 * Why `storyId`'s mocks did not take effect, or undefined when they did - or when they are not the
 * mocks in effect. Read with the story's own errors (../storyErrors), so the core reports it as
 * what the story threw.
 *
 * It is worked out at each read, never stored: the core reads a story's errors while it waits for
 * the story's views too, and under inlineRequires a module is first required while the story
 * renders, so an answer kept from before the story settled would fail a mock that applies. After
 * the story settled, a mock the story or its file declares that no read reached has reached
 * nothing; a project mock no read reached is a default the story did not need.
 */
export function mockFailureOf(storyId: string): StoryError | undefined {
  if (active?.storyId !== storyId) return undefined;
  const declaredByStory = keysDeclaredByStory();
  const judged = screenWasJudged(active);

  const moduleSentences = findingsOnceInstalled()
    .filter(isModuleFinding)
    .filter(
      ({ kind, installedKey }) =>
        kind === 'mock-failed' || (judged && declaredByStory.has(installedKey))
    )
    // The engine knows no story, so the story is named here.
    .map(({ message }) => message.replace(/: nothing read it$/, ': nothing in the story read it'));
  const sentences = [...moduleSentences, ...(judged ? neverUsedSentences(active) : [])];
  if (sentences.length === 0) return undefined;

  return {
    // The CLI prints its own screen for 'MockedModuleError'.
    name: moduleSentences.length > 0 ? 'MockedModuleError' : 'UnusedMockError',
    message: sentences.join('\n'),
    stack: '',
    componentStack: '',
  };
}

/**
 * Logs one line (./unusedFakeLine) for each fake of the story on screen that no read reached, with
 * the layer that declared it, at the end of a scene: the logged errors carry it to the Mac, which
 * puts it in the scene's record. Then a line for each Difference only native code may have used.
 * None before the screen was judged.
 */
export function logUnusedFakes(): void {
  logPartialReads();
  if (!active || !screenWasJudged(active)) return;
  const declaredByStory = keysDeclaredByStory();
  findingsOnceInstalled().forEach((finding) => {
    if (finding.kind !== 'unreached-mock') return;
    const layer = layerOfMock(finding.installedKey, declaredByStory);
    console.error(unusedFakeLine(finding.moduleKey, layer));
  });
  const { scene } = active;
  if (!scene) return;
  const mayBeUsed = scene.differences.filter(({ held }) => held.some(mayBeUsedByNative));
  neverUsedOf(active, mayBeUsed).forEach((name) => {
    console.error(maybeUnusedLine(scene.title, name));
  });
}

/** Every request no fake answered while the story's fakes were on, in the order made. */
export function unansweredRequests(): RefusedRequest[] {
  return findingsOf('unanswered-request').map(({ request, refusal }) => {
    // What the request got, and that native code made it, are the engine's own words: the record
    // says neither.
    const { outcome: _outcome, native: _native, ...recorded } = request;
    return { ...recorded, ...refusal };
  });
}

/** What the faked GraphQL answers given to the story lack, in the order given. */
export function answerFindings(): AnswerFinding[] {
  return findingsOf('answer-shape').map(({ kind: _kind, problem, ...where }) => ({
    kind: problem as AnswerFinding['kind'],
    ...where,
  }));
}

/**
 * The paths of the modules the current story ran as real code, from the project root with no
 * leading './' - and never a module the story mocks.
 */
export function stillRealModulesOfStory(): string[] {
  return findingsOf('still-real').map(({ modulePath }) => modulePath);
}

/** The requests the story made that have no answer yet. */
export function requestsInFlight(): PendingRequest[] {
  return active?.run.pending() ?? [];
}

/* ========================================================================== */

type ModuleFinding = Extract<Finding, { kind: 'mock-failed' | 'unreached-mock' }>;

function isModuleFinding(finding: Finding): finding is ModuleFinding {
  return finding.kind === 'mock-failed' || finding.kind === 'unreached-mock';
}

function findingsOf<K extends Finding['kind']>(kind: K): Extract<Finding, { kind: K }>[] {
  const findings = active?.run.findings() ?? [];
  return findings.filter(
    (finding): finding is Extract<Finding, { kind: K }> => finding.kind === kind
  );
}

function findingsOnceInstalled(): Finding[] {
  return active?.installed ? active.run.findings() : [];
}

// Outside testing mode no stillness check runs, so the screen is judged at each read.
function screenWasJudged({ settled }: StoryRun): boolean {
  return settled || SherloModule.getMode() !== 'testing';
}

// The names the fakes of the story or its file are installed under.
function keysDeclaredByStory(): Set<string> {
  if (!active) return new Set();
  const { own, run } = active;
  return new Set(
    own.map((declaration) => run.installedKeyOf(declaration) ?? declaration.moduleKey)
  );
}

// One sentence for each Difference of the scene that nothing used.
function neverUsedSentences(story: StoryRun): string[] {
  const { scene } = story;
  if (!scene) return [];
  const judged = scene.differences.filter(({ held }) => !held.some(mayBeUsedByNative));
  return neverUsedOf(story, judged).map((name) => neverUsed(scene.title, name));
}

// The names of those of `differences` that no JavaScript used.
function neverUsedOf(
  { installed, declarations, run }: StoryRun,
  differences: SceneDifferences['differences']
): string[] {
  if (!installed) return [];
  const unreadModules = new Set(
    findingsOf('unreached-mock').map(({ installedKey }) => installedKey)
  );
  return neverUsedDifferences<MockDeclaration | StartState>(differences, {
    declared: declarations,
    unmatchedRules: findingsOf('unmatched-rule').map(({ rule }) => rule),
    isUnreadModule: (mock) =>
      mock.kind === 'module' && unreadModules.has(run.installedKeyOf(mock) ?? mock.moduleKey),
  });
}

// Whether native code was handed this mock's rule. Native answers requests of its own with it, such
// as an image loader's, and does not say which rule answered: unused in JavaScript proves nothing.
// The engine hands over every request rule but one that names a GraphQL operation.
function mayBeUsedByNative(mock: MockDeclaration): boolean {
  if (mock.kind !== 'request') return false;
  const { matcher } = mock.rule as { matcher?: { operationName?: string } };
  return (
    matcher?.operationName === undefined &&
    typeof NativeSherloModule?.setNativeRequestAnswers === 'function'
  );
}

// Logs each field a partial fake was read for and lacks, once a run, so a run finds every field the
// screen read and not only the one it stopped at. The CLI reads the line
// (cli/src/render/partialRead.ts).
function logPartialReads(): void {
  if (!active) return;
  const { loggedPartialReads } = active;
  findingsOf('partial-read').forEach(({ field }) => {
    if (loggedPartialReads.has(field)) return;
    loggedPartialReads.add(field);
    console.error(partialReadLine(field));
  });
}

/**
 * Whether this JavaScript runs in a capture, the one place that lists what a story requested: the
 * polyfill's own answer (metro/polyfill.js), so the network and the modules are watched by the same
 * sign. A cloud test run reports testing mode too, and is never a capture.
 */
function isACapture(): boolean {
  try {
    const { __sherloStillReal: watcher } = globalThis as {
      __sherloStillReal?: { isTesting: boolean; isCapture?: () => boolean };
    };
    return watcher?.isTesting === true && watcher.isCapture?.() === true;
  } catch {
    // Watching never breaks the story: no answer is no capture.
    return false;
  }
}
