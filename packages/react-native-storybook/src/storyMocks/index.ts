/**
 * The one path that installs ONE story's merged mock set. Sherlo's decorator
 * (../getStorybook/sherloAnnotation) calls it for every story Storybook is about to render, in testing mode and
 * Storybook mode alike, and the sealed core reaches it through its host.
 *
 * Its three levels - the project's, the file's and the story's - all come from what Storybook's
 * start() was handed (../mocking/storyMocksOf), so they are all there on the first pass.
 *
 * A scene's mocks, which no Storybook knows, are installed through the same path by the early-boot
 * module (../sceneBoot), from the scene's own file.
 */
import {
  declarationsOf,
  latestRunInstalled,
  mergeStoryMocks,
  startStoryRun,
  storyMockLevelsOf,
} from '../mocking';
import type { MockDeclaration, SceneDifferences, StartState } from '../mocking';
import { byDifference } from '../builtIn/scenes';
import { startStoryRecording } from '../nativeRecording';
import { storyAboutToRender } from '../storyReady';
import type { PreconditionParts } from '../preconditions';
import { recordStoryError } from '../storyErrors';
import { readStorybookFacts } from '../storybook';

// The scene this launch switched on at boot (../sceneBoot), whose mocks stay on for the launch.
let sceneOnSinceBoot: string | undefined;

/**
 * Install `storyId`'s merged mocks, and say when they ARE installed: null when that has already
 * happened - the object form, and a story with no mocks at all - or the promise that settles
 * once it has, for declarations, whose modules are only named once their imports resolve.
 *
 * THE STORY MUST NOT RENDER WHILE THAT PROMISE IS OUTSTANDING. A story that renders first reads
 * the real module, and a capture that renders once and never again would record the real value.
 * Sherlo's decorator renders the story only once the promise settles.
 */
export function activateMocksForStory(storyId: string | undefined): Promise<void> | null {
  if (!storyId) return null;
  const installed = installedMocksOf(storyId);
  // Whatever is about to be photographed is proven ready afresh first, and its steps and its
  // stillness check wait for the promise returned here (../storyReady): the steps were skipped in
  // 2 of 27 captures when they only ran after the call.
  storyAboutToRender(storyId, installed);
  return installed;
}

function installedMocksOf(storyId: string): Promise<void> | null {
  // A scene's mocks went on before the app's first module, and its launch shows that scene alone:
  // activating it again would install what Storybook knows of it, which is nothing.
  if (storyId === sceneOnSinceBoot) return latestRunInstalled();

  const { project, own = [] } = storyMockLevelsOf(storyId);
  const storyFilePath = readStorybookFacts()?.storyIndex[storyId]?.importPath;
  return installMocks(storyId, mergeStoryMocks(project, own), own, storyFilePath);
}

/**
 * Install the launched scene's preconditions - its `given` list, flattened (../preconditions) - at
 * boot, before the app's first module runs (../sceneBoot): the fakes and request fakes in list
 * order, with a later one winning, and then the start states, in list order, inside the same run so
 * clearing the mocks undoes them. Every module mock whose stand-in the bundler's scan named when it
 * started is in effect when this returns: no import is waited for, as a module that reads a mocked
 * module as it loads runs straight after. The imports are then awaited as a story's are, which
 * names an import that reached no stand-in in the scene's failure.
 */
export function activateSceneMocks(
  sceneId: string,
  parts: PreconditionParts[],
  sceneFilePath: string,
  /** "Screen/Scene", as a failure names it. */
  title = sceneId
): void {
  sceneOnSinceBoot = sceneId;
  const mocksOfParts = parts.map(({ mocks = [], origin, difference }) => ({
    declarations: declarationsOf(mocks),
    origin,
    difference,
  }));
  const mocks = mocksOfParts.flatMap(({ declarations }) => declarations);
  // The scene file's own entries are what the scene must reach: a shared precondition's fakes are
  // defaults, which a scene may leave alone.
  const ownMocks = mocksOfParts
    .filter(({ origin }) => origin !== 'shared')
    .flatMap(({ declarations }) => declarations);
  const startStates = parts.flatMap((part) => part.startStates ?? []);
  const differences = byDifference(
    mocksOfParts.map(({ declarations, difference }) => ({ held: declarations, difference }))
  );
  // Each lazily imported mock is a split bundle of its own, and its landing loads the module it
  // mocks. The scene's first step waits for them all (../playSteps, ../storyReady), so none lands
  // while a step opens a screen.
  storyAboutToRender(
    sceneId,
    installMocks(sceneId, [...mocks, ...startStates], ownMocks, sceneFilePath, {
      title,
      differences,
    })
  );
}

// Installs `declarations` for `storyId`, as activateMocksForStory says, each mocked module named as
// `filePath` wrote it. `own` is the part of them the story itself declares, which is failed for
// reaching nothing.
function installMocks(
  storyId: string,
  declarations: (MockDeclaration | StartState)[],
  own: MockDeclaration[],
  filePath: string | undefined,
  scene?: SceneDifferences
): Promise<void> | null {
  // What the phone does from here on is this story's own (../nativeRecording).
  startStoryRecording(storyId);
  return startStoryRun({
    storyId,
    declarations,
    own,
    filePath,
    scene,
    recordError: (error) => recordMockError(storyId, error),
  });
}

/**
 * A request no rule matched, or what a start state threw, is recorded exactly the way a render
 * error is, in the one registry the error boundary fills (../storyErrors). That is what makes the
 * capture and the test run both report the story as one that threw, with the error's own name and
 * message: there is ONE way of knowing a story is broken in this SDK, and a mock is another writer
 * of it.
 */
function recordMockError(storyId: string, thrown: unknown): void {
  const error = thrown instanceof Error ? thrown : new Error(String(thrown));
  recordStoryError(storyId, {
    name: error.name,
    message: error.message,
    stack: error.stack ?? '',
    componentStack: '',
  });
}
